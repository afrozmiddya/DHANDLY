import { businessDate } from "@/lib/business-date";
import { randomUUID } from "node:crypto";
import { getIntegrationStatus } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { calculateInvoice, fromPaise, toPaise } from "@/lib/finance/calculator";
import { computeCustomerBalances, getOrCreateShopDataset } from "@/lib/db/local-store";
import {
  checkLocalIdempotency,
  computePayloadHash,
  DhandlyError,
  getBusinessSettings,
  getShopById,
  listCustomers,
  logActivity,
  saveLocalIdempotency,
} from "@/lib/db/repository";
import type {
  BusinessSettings,
  Customer,
  CustomerLedgerEntry,
  CustomerWithBalance,
  Expense,
  Invoice,
  InvoiceItem,
  Product,
  ProductReturn,
  Purchase,
  PurchaseItem,
  ReturnItem,
  Shop,
  Supplier,
  SupplierPayment,
} from "@/lib/types";

function shouldUseLocal(): boolean {
  const status = getIntegrationStatus();
  const schemaMissing = (globalThis as { __dhandlySupabaseSchemaMissing?: boolean })
    .__dhandlySupabaseSchemaMissing;
  if (status.supabaseAdminConfigured && !schemaMissing) return false;
  if (status.localDemoEnabled || process.env.NODE_ENV === "test") return true;
  throw new DhandlyError("Supabase is not configured.", "CONFIG_ERROR");
}

function getAdmin() {
  const client = createSupabaseAdminClient();
  if (!client) throw new DhandlyError("Supabase admin client unavailable", "CONFIG_ERROR");
  return client;
}

function isMissingTableErr(message?: string): boolean {
  if (!message) return false;
  return (
    message.includes("schema cache") ||
    message.includes("does not exist") ||
    message.includes("relation")
  );
}

function computeRunningLedger(entries: CustomerLedgerEntry[]): CustomerLedgerEntry[] {
  const sorted = [...entries].sort((a, b) => a.entry_date.localeCompare(b.entry_date));
  let runningPaise = 0;
  return sorted.map((e) => {
    runningPaise += toPaise(Number(e.debit)) - toPaise(Number(e.credit));
    const bal = fromPaise(Math.abs(runningPaise));
    return {
      ...e,
      debit: Number(e.debit),
      credit: Number(e.credit),
      running_balance: bal,
      balance_type: runningPaise > 0 ? "due" : runningPaise < 0 ? "advance" : "settled",
    };
  });
}

function mapPhase3RpcError(
  rpcError: { code?: string; message?: string } | null,
  rpcName: string
): never {
  if (!rpcError) {
    throw new DhandlyError(`RPC ${rpcName} returned no data.`, "CONFIG_ERROR");
  }
  const msg = rpcError.message || "Database error";
  if (rpcError.code === "PGRST202" || msg.includes(rpcName)) {
    throw new DhandlyError(
      `Database migration 0009 (${rpcName}) is required for atomic operation.`,
      "CONFIG_ERROR"
    );
  }
  if (msg.includes("Insufficient stock")) {
    throw new DhandlyError(msg, "INSUFFICIENT_STOCK");
  }
  if (
    msg.includes("Idempotency conflict") ||
    msg.includes("already used for operation") ||
    msg.includes("Concurrent duplicate") ||
    msg.includes("already been initialized")
  ) {
    throw new DhandlyError(msg, "CONFLICT");
  }
  if (msg.toLowerCase().includes("not found")) {
    throw new DhandlyError(msg, "NOT_FOUND");
  }
  if (
    msg.includes("required") ||
    msg.includes("positive") ||
    msg.includes("negative") ||
    msg.includes("cannot be zero") ||
    msg.includes("Invalid") ||
    msg.includes("Select Due") ||
    msg.includes("contain at least")
  ) {
    throw new DhandlyError(msg, "VALIDATION");
  }
  throw new Error(msg);
}

// ------------------------------------------------------------------------------
// 1. Customer Profile, Opening Balance & Ledger
// ------------------------------------------------------------------------------

export async function updateCustomerDetails(
  shopId: string,
  customerId: string,
  patch: Partial<{
    name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    shipping_address: string | null;
    business_name: string | null;
    gstin: string | null;
    customer_type: string;
    notes: string | null;
    credit_limit: number;
    is_active: boolean;
  }>
): Promise<Customer> {
  const cleanPatch = { ...patch };
  if (cleanPatch.name !== undefined) {
    cleanPatch.name = cleanPatch.name.trim();
    if (!cleanPatch.name) {
      throw new DhandlyError("Customer name cannot be empty.", "VALIDATION");
    }
  }

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const cust = ds.customers.find((c) => c.id === customerId);
    if (!cust) throw new DhandlyError("Customer not found", "NOT_FOUND");
    if (cleanPatch.name) {
      const targetLower = cleanPatch.name.toLowerCase();
      const dup = ds.customers.find(
        (c) => c.id !== customerId && c.name.trim().toLowerCase() === targetLower
      );
      if (dup) {
        throw new DhandlyError(
          `Another customer named "${dup.name}" already exists.`,
          "CONFLICT"
        );
      }
    }
    Object.assign(cust, cleanPatch, { updated_at: new Date().toISOString() });
    return cust;
  }

  const db = getAdmin();
  if (cleanPatch.name) {
    const targetLower = cleanPatch.name.toLowerCase();
    const { data: existingList } = await db
      .from("customers")
      .select("id, name")
      .eq("shop_id", shopId);
    const dup = (existingList || []).find(
      (c: { id: string; name: string }) =>
        c.id !== customerId && c.name.trim().toLowerCase() === targetLower
    );
    if (dup) {
      throw new DhandlyError(
        `Another customer named "${dup.name}" already exists.`,
        "CONFLICT"
      );
    }
  }

  const { data, error } = await db
    .from("customers")
    .update({ ...cleanPatch, updated_at: new Date().toISOString() })
    .eq("id", customerId)
    .eq("shop_id", shopId)
    .select("*")
    .maybeSingle();
  if (error) {
    if (error.code === "23505") {
      throw new DhandlyError("A customer with this name already exists.", "CONFLICT");
    }
    throw new DhandlyError(error.message, "VALIDATION");
  }
  if (!data) throw new DhandlyError("Customer not found", "NOT_FOUND");
  return data;
}

export async function setCustomerOpeningBalance(
  shopId: string,
  customerId: string,
  input: { type: "none" | "due" | "advance"; amount: number; userId?: string; idempotencyKey?: string }
): Promise<{ customer: CustomerWithBalance; entry: CustomerLedgerEntry | null; idempotentReplay?: boolean }> {
  if (input.amount < 0) {
    throw new DhandlyError("Opening balance amount cannot be negative. Select Due or Advance.", "VALIDATION");
  }
  if (input.type === "none" && input.amount !== 0) {
    throw new DhandlyError("Select Due or Advance for a non-zero opening balance.", "VALIDATION");
  }
  const effectiveKey = input.idempotencyKey?.trim();
  if (!effectiveKey) {
    throw new DhandlyError("Idempotency key is required for opening balance initialization.", "VALIDATION");
  }

  const now = new Date().toISOString();

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const payloadHash = computePayloadHash({
      shopId,
      customerId,
      type: input.type,
      amount: Number(input.amount.toFixed(2)),
    });
    if (input.idempotencyKey?.trim()) {
      const replayed = checkLocalIdempotency<{
        customer: CustomerWithBalance;
        entry: CustomerLedgerEntry | null;
      }>(ds, input.idempotencyKey.trim(), "customer.opening_balance", payloadHash);
      if (replayed) return replayed;
    }

    const cust = ds.customers.find((c) => c.id === customerId);
    if (!cust) throw new DhandlyError("Customer not found", "NOT_FOUND");
    if (cust.opening_balance_set) {
      throw new DhandlyError("Opening balance has already been initialized for this customer.", "CONFLICT");
    }
    cust.opening_balance_type = input.type;
    cust.opening_balance_amount = Number(input.amount.toFixed(2));
    cust.opening_balance_set = true;
    cust.updated_at = now;

    let entry: CustomerLedgerEntry | null = null;
    if (input.amount > 0 && (input.type === "due" || input.type === "advance")) {
      entry = {
        id: randomUUID(),
        shop_id: shopId,
        customer_id: customerId,
        entry_date: now,
        entry_type: input.type === "due" ? "opening_due" : "opening_advance",
        reference_type: "opening_balance",
        reference_id: customerId,
        reference_number: "OPENING",
        debit: input.type === "due" ? cust.opening_balance_amount : 0,
        credit: input.type === "advance" ? cust.opening_balance_amount : 0,
        description:
          input.type === "due"
            ? `Opening due balance ₹${cust.opening_balance_amount}`
            : `Opening advance credit ₹${cust.opening_balance_amount}`,
        created_by: input.userId ?? null,
        created_at: now,
      };
      ds.customerLedger.push(entry);
    }

    const updated = computeCustomerBalances(ds).find((c) => c.id === customerId)!;
    const result = { customer: updated, entry, idempotentReplay: false };
    if (input.idempotencyKey?.trim()) {
      saveLocalIdempotency(ds, input.idempotencyKey.trim(), "customer.opening_balance", payloadHash, result);
    }
    return result;
  }

  const db = getAdmin();
  const { data: rpcRes, error: rpcErr } = await db.rpc("set_opening_balance_tx", {
    p_shop_id: shopId,
    p_customer_id: customerId,
    p_type: input.type,
    p_amount: Number(input.amount.toFixed(2)),
    p_user_id: input.userId ?? null,
    p_idempotency_key: effectiveKey,
  });
  if (rpcErr || !rpcRes) {
    mapPhase3RpcError(rpcErr, "set_opening_balance_tx");
  }
  const parsed = rpcRes as {
    customer: CustomerWithBalance;
    entry: CustomerLedgerEntry | null;
    idempotentReplay?: boolean;
  };
  return {
    customer: {
      ...parsed.customer,
      total_billed: Number(parsed.customer.total_billed ?? 0),
      total_paid: Number(parsed.customer.total_paid ?? 0),
      outstanding_balance: Number(parsed.customer.outstanding_balance ?? 0),
      advance_balance: Number(parsed.customer.advance_balance ?? 0),
    },
    entry: parsed.entry,
    idempotentReplay: Boolean(parsed.idempotentReplay),
  };
}

export async function listCustomersWithAdvances(shopId: string, query?: string): Promise<CustomerWithBalance[]> {
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const balances = computeCustomerBalances(ds);
    if (!query) return balances;
    const q = query.trim().toLowerCase();
    return balances.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        (c.business_name && c.business_name.toLowerCase().includes(q))
    );
  }

  const baseCustomers = await listCustomers(shopId, query);
  const db = getAdmin();
  const [{ data: invRows }, { data: payRows }, { data: retRows, error: retErr }, { data: custRows }] = await Promise.all([
    db.from("invoices").select("customer_id, total_amount, status").eq("shop_id", shopId),
    db.from("payments").select("customer_id, amount, is_reversal").eq("shop_id", shopId),
    db.from("returns").select("customer_id, total_amount, status").eq("shop_id", shopId),
    db.from("customers").select("*").eq("shop_id", shopId),
  ]);
  const safeRetRows = retErr && isMissingTableErr(retErr.message) ? [] : retRows || [];

  const custDetailMap = new Map((custRows || []).map((c) => [c.id, c]));

  return baseCustomers.map((c) => {
    const detail = custDetailMap.get(c.id);
    const billedPaise = (invRows || [])
      .filter((i) => i.customer_id === c.id && i.status !== "void" && i.status !== "cancelled")
      .reduce((s, i) => s + toPaise(Number(i.total_amount)), 0);
    const paidPaise = (payRows || [])
      .filter((p) => p.customer_id === c.id)
      .reduce((s, p) => s + toPaise(Number(p.amount) * (p.is_reversal ? -1 : 1)), 0);
    const retPaise = safeRetRows
      .filter((r) => r.customer_id === c.id && r.status === "accepted")
      .reduce((s, r) => s + toPaise(Number(r.total_amount)), 0);
    const openDuePaise =
      detail?.opening_balance_type === "due" ? toPaise(Number(detail.opening_balance_amount ?? 0)) : 0;
    const openAdvPaise =
      detail?.opening_balance_type === "advance" ? toPaise(Number(detail.opening_balance_amount ?? 0)) : 0;

    const netPaise = openDuePaise + billedPaise - openAdvPaise - paidPaise - retPaise;

    return {
      ...c,
      email: detail?.email ?? null,
      shipping_address: detail?.shipping_address ?? null,
      business_name: detail?.business_name ?? null,
      gstin: detail?.gstin ?? null,
      customer_type: detail?.customer_type ?? "retail",
      is_active: detail?.is_active !== false,
      opening_balance_type: detail?.opening_balance_type ?? "none",
      opening_balance_amount: Number(detail?.opening_balance_amount ?? 0),
      opening_balance_set: Boolean(detail?.opening_balance_set),
      total_billed: fromPaise(billedPaise),
      total_paid: fromPaise(paidPaise),
      total_returns: fromPaise(retPaise),
      outstanding_balance: netPaise > 0 ? fromPaise(netPaise) : 0,
      advance_balance: netPaise < 0 ? fromPaise(Math.abs(netPaise)) : 0,
    };
  });
}

export async function listCustomerLedger(
  shopId: string,
  customerId: string,
  filters?: { fromDate?: string; toDate?: string; entryType?: string }
): Promise<CustomerLedgerEntry[]> {
  let raw: CustomerLedgerEntry[] = [];
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    raw = ds.customerLedger.filter((e) => e.customer_id === customerId);
  } else {
    const db = getAdmin();
    const { data, error } = await db
      .from("customer_ledger_entries")
      .select("*")
      .eq("shop_id", shopId)
      .eq("customer_id", customerId)
      .order("entry_date", { ascending: true });
    if (error) {
      if (isMissingTableErr(error.message)) return [];
      throw new Error(error.message);
    }
    raw = data || [];
  }

  const withRunning = computeRunningLedger(raw);
  return withRunning.filter((e) => {
    const d = e.entry_date.slice(0, 10);
    if (filters?.fromDate && d < filters.fromDate) return false;
    if (filters?.toDate && d > filters.toDate) return false;
    if (filters?.entryType && filters.entryType !== "all" && e.entry_type !== filters.entryType) {
      return false;
    }
    return true;
  });
}

export async function getCustomerProfile(shopId: string, customerId: string) {
  const customers = await listCustomersWithAdvances(shopId);
  const customer = customers.find((c) => c.id === customerId);
  if (!customer) throw new DhandlyError("Customer not found", "NOT_FOUND");

  const [ledger, returns] = await Promise.all([
    listCustomerLedger(shopId, customerId),
    listReturns(shopId, customerId),
  ]);

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    return {
      customer,
      invoices: ds.invoices.filter((i) => i.customer_id === customerId),
      payments: ds.payments.filter((p) => p.customer_id === customerId),
      returns,
      ledger,
      activity: ds.activityLogs.filter((a) => a.entity_id === customerId || a.summary.includes(customer.name)),
    };
  }

  const db = getAdmin();
  const [invRes, payRes, actRes] = await Promise.all([
    db.from("invoices").select("*").eq("shop_id", shopId).eq("customer_id", customerId).order("created_at", { ascending: false }),
    db.from("payments").select("*").eq("shop_id", shopId).eq("customer_id", customerId).order("paid_at", { ascending: false }),
    db.from("activity_logs").select("*").eq("shop_id", shopId).order("created_at", { ascending: false }).limit(30),
  ]);

  return {
    customer,
    invoices: (invRes.data || []).map((i) => ({ ...i, total_amount: Number(i.total_amount), paid_amount: Number(i.paid_amount) })),
    payments: (payRes.data || []).map((p) => ({ ...p, amount: Number(p.amount) })),
    returns,
    ledger,
    activity: (actRes.data || []).filter((a) => a.entity_id === customerId || a.summary.includes(customer.name)),
  };
}

// ------------------------------------------------------------------------------
// 2. Pro Standalone Invoice Creation, Detail & Cancellation
// ------------------------------------------------------------------------------

export interface CreateStandaloneInvoiceInput {
  shopId: string;
  customerId: string;
  items: Array<{
    productId: string;
    quantity: number;
    discountPercent?: number;
    taxRate?: number;
  }>;
  invoiceDiscountAmount?: number;
  invoiceDiscountPercent?: number;
  additionalCharges?: number;
  useAdvance?: boolean;
  requestedAdvanceAmount?: number;
  immediatePayment?: number;
  paymentMethod?: "cash" | "upi" | "bank_transfer" | "card" | "other";
  invoiceDate?: string;
  dueDate?: string;
  paymentTerms?: string;
  notes?: string;
  status?: "draft" | "issued";
  idempotencyKey?: string;
  userId?: string;
}

export async function createStandaloneInvoice(input: CreateStandaloneInvoiceInput) {
  if (input.items.length === 0) {
    throw new DhandlyError("Invoice must contain at least one item.", "VALIDATION");
  }

  const customers = await listCustomersWithAdvances(input.shopId);
  const customer = customers.find((c) => c.id === input.customerId);
  if (!customer) throw new DhandlyError("Customer not found in shop.", "NOT_FOUND");

  const settings = await getBusinessSettings(input.shopId);
  const now = new Date().toISOString();
  const invDate = input.invoiceDate || businessDate(now);
  const dueDate = input.dueDate || invDate;

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(input.shopId);
    const payloadHash = computePayloadHash({
      shopId: input.shopId,
      customerId: input.customerId,
      items: input.items,
      invoiceDiscountAmount: Number((input.invoiceDiscountAmount ?? 0).toFixed(2)),
      invoiceDiscountPercent: Number((input.invoiceDiscountPercent ?? 0).toFixed(2)),
      additionalCharges: Number((input.additionalCharges ?? 0).toFixed(2)),
      useAdvance: Boolean(input.useAdvance),
      requestedAdvanceAmount: input.requestedAdvanceAmount ?? null,
      immediatePayment: Number((input.immediatePayment ?? 0).toFixed(2)),
      paymentMethod: input.paymentMethod ?? "cash",
      status: input.status ?? "issued",
    });
    if (input.idempotencyKey?.trim()) {
      const replayed = checkLocalIdempotency<{
        invoice: Invoice;
        items: InvoiceItem[];
        customerOutstanding: number;
        customerAdvance: number;
      }>(ds, input.idempotencyKey.trim(), "invoice.create", payloadHash);
      if (replayed) return replayed;
    }

    const lineInputs = input.items.map((item) => {
      if (item.quantity <= 0) throw new DhandlyError("Quantity must be positive.", "VALIDATION");
      const prod = ds.products.find((p) => p.id === item.productId);
      if (!prod) throw new DhandlyError(`Product ${item.productId} not found.`, "NOT_FOUND");
      if (input.status !== "draft" && prod.stock_qty < item.quantity) {
        throw new DhandlyError(
          `Insufficient stock for ${prod.name} (available: ${prod.stock_qty}, requested: ${item.quantity}).`,
          "INSUFFICIENT_STOCK"
        );
      }
      return {
        productId: prod.id,
        productName: prod.name,
        unit: prod.unit,
        quantity: item.quantity,
        unitPrice: prod.price,
        discountPercent: item.discountPercent ?? prod.default_discount ?? 0,
        taxRate: item.taxRate ?? prod.tax_rate ?? settings.default_tax_rate ?? 0,
      };
    });

    const calc = calculateInvoice({
      items: lineInputs,
      invoiceDiscountAmount: input.invoiceDiscountAmount,
      invoiceDiscountPercent: input.invoiceDiscountPercent,
      additionalCharges: input.additionalCharges,
      availableAdvance: customer.advance_balance ?? 0,
      useAdvance: input.useAdvance,
      requestedAdvanceAmount: input.requestedAdvanceAmount,
      immediatePayment: input.immediatePayment,
    });

    const invoiceId = randomUUID();
    const seq = settings.invoice_next_number ?? 1001;
    const invoiceNumber = `${settings.invoice_prefix || "DHN"}-${seq}`;
    ds.settings.invoice_next_number = seq + 1;

    const finalStatus = input.status === "draft" ? "draft" : calc.status;

    const invoice: Invoice = {
      id: invoiceId,
      shop_id: input.shopId,
      customer_id: customer.id,
      customer_name: customer.name,
      order_id: null,
      invoice_number: invoiceNumber,
      status: finalStatus,
      subtotal: calc.subtotal,
      tax_amount: calc.taxAmount,
      discount_amount: calc.discountAmount,
      discount_percent: input.invoiceDiscountPercent ?? 0,
      additional_charges: calc.additionalCharges,
      advance_used: calc.advanceUsed,
      total_amount: calc.grandTotal,
      paid_amount: calc.paidAmount,
      invoice_date: invDate,
      due_date: dueDate,
      payment_terms: input.paymentTerms || settings.default_payment_terms || "Due on receipt",
      notes: input.notes || null,
      created_at: now,
      updated_at: now,
    };

    const invItems: InvoiceItem[] = calc.items.map((ci) => ({
      id: randomUUID(),
      shop_id: input.shopId,
      invoice_id: invoiceId,
      product_id: ci.productId,
      description: ci.productName,
      unit: ci.unit,
      quantity: ci.quantity,
      unit_price: ci.unitPrice,
      discount_percent: ci.discountPercent ?? 0,
      discount_amount: ci.discountAmount,
      tax_rate: ci.taxRate ?? 0,
      tax_amount: ci.taxAmount,
      line_total: ci.lineTotal,
      created_at: now,
    }));

    ds.invoices.unshift(invoice);
    ds.invoiceItems.push(...invItems);

    if (finalStatus !== "draft") {
      for (const ci of calc.items) {
        const prod = ds.products.find((p) => p.id === ci.productId)!;
        prod.stock_qty = Number((prod.stock_qty - ci.quantity).toFixed(3));
        prod.updated_at = now;
        ds.stockMovements.unshift({
          id: randomUUID(),
          shop_id: input.shopId,
          product_id: prod.id,
          product_name: prod.name,
          movement_type: "sale",
          quantity_delta: -ci.quantity,
          balance_after: prod.stock_qty,
          reference_type: "invoice",
          reference_id: invoiceId,
          notes: `Invoice ${invoiceNumber}`,
          created_at: now,
        });
      }

      ds.customerLedger.push({
        id: randomUUID(),
        shop_id: input.shopId,
        customer_id: customer.id,
        entry_date: now,
        entry_type: "invoice_debit",
        reference_type: "invoice",
        reference_id: invoiceId,
        reference_number: invoiceNumber,
        debit: calc.grandTotal,
        credit: 0,
        description: `Invoice ${invoiceNumber}`,
        created_by: input.userId ?? null,
        created_at: now,
      });

      if (calc.paidAmount > 0) {
        const payId = randomUUID();
        ds.payments.unshift({
          id: payId,
          shop_id: input.shopId,
          customer_id: customer.id,
          customer_name: customer.name,
          invoice_id: invoiceId,
          order_id: null,
          amount: calc.paidAmount,
          method: input.paymentMethod || "cash",
          reference: invoiceNumber,
          notes: `Payment on invoice ${invoiceNumber}`,
          paid_at: now,
          created_at: now,
        });
        ds.customerLedger.push({
          id: randomUUID(),
          shop_id: input.shopId,
          customer_id: customer.id,
          entry_date: now,
          entry_type: "payment_credit",
          reference_type: "payment",
          reference_id: payId,
          reference_number: invoiceNumber,
          debit: 0,
          credit: calc.paidAmount,
          description: `Payment (${input.paymentMethod || "cash"}) for ${invoiceNumber}`,
          created_by: input.userId ?? null,
          created_at: now,
        });
      }
    }

    const updatedCust = computeCustomerBalances(ds).find((c) => c.id === customer.id)!;
    const res = {
      invoice,
      items: invItems,
      customerOutstanding: updatedCust.outstanding_balance,
      customerAdvance: updatedCust.advance_balance ?? 0,
      idempotentReplay: false,
    };
    if (input.idempotencyKey?.trim()) {
      saveLocalIdempotency(ds, input.idempotencyKey.trim(), "invoice.create", payloadHash, res);
    }
    return res;
  }

  if (!input.idempotencyKey?.trim()) {
    throw new DhandlyError("Idempotency key is required for invoice creation.", "VALIDATION");
  }

  const db = getAdmin();
  const { data: rpcRes, error: rpcErr } = await db.rpc("create_standalone_invoice_tx", {
    p_shop_id: input.shopId,
    p_customer_id: input.customerId,
    p_items: input.items,
    p_invoice_discount_amount: input.invoiceDiscountAmount ?? 0,
    p_invoice_discount_percent: input.invoiceDiscountPercent ?? 0,
    p_additional_charges: input.additionalCharges ?? 0,
    p_use_advance: input.useAdvance ?? false,
    p_requested_advance_amount: input.requestedAdvanceAmount ?? null,
    p_immediate_payment: input.immediatePayment ?? 0,
    p_payment_method: input.paymentMethod ?? "cash",
    p_invoice_date: invDate,
    p_due_date: dueDate,
    p_payment_terms: input.paymentTerms ?? null,
    p_notes: input.notes ?? null,
    p_status: input.status ?? "issued",
    p_idempotency_key: input.idempotencyKey.trim(),
    p_user_id: input.userId ?? null,
  });
  if (rpcErr || !rpcRes) {
    mapPhase3RpcError(rpcErr, "create_standalone_invoice_tx");
  }
  const parsed = rpcRes as {
    invoice: Invoice;
    items: InvoiceItem[];
    customerOutstanding: number;
    customerAdvance: number;
    idempotentReplay?: boolean;
  };
  return {
    invoice: {
      ...parsed.invoice,
      subtotal: Number(parsed.invoice.subtotal),
      tax_amount: Number(parsed.invoice.tax_amount),
      discount_amount: Number(parsed.invoice.discount_amount),
      additional_charges: Number(parsed.invoice.additional_charges ?? 0),
      advance_used: Number(parsed.invoice.advance_used ?? 0),
      total_amount: Number(parsed.invoice.total_amount),
      paid_amount: Number(parsed.invoice.paid_amount),
    },
    items: (parsed.items || []).map((it) => ({
      ...it,
      quantity: Number(it.quantity),
      unit_price: Number(it.unit_price),
      discount_amount: Number(it.discount_amount ?? 0),
      tax_amount: Number(it.tax_amount ?? 0),
      line_total: Number(it.line_total),
    })),
    customerOutstanding: Number(parsed.customerOutstanding ?? 0),
    customerAdvance: Number(parsed.customerAdvance ?? 0),
    idempotentReplay: Boolean(parsed.idempotentReplay),
  };
}

export async function getInvoiceDetail(shopId: string, invoiceId: string): Promise<{
  invoice: Invoice;
  items: InvoiceItem[];
  customer: CustomerWithBalance;
  shop: Shop;
  settings: BusinessSettings;
}> {
  const shop = await getShopById(shopId);
  if (!shop) throw new DhandlyError("Shop not found", "NOT_FOUND");
  const settings = await getBusinessSettings(shopId);
  const customers = await listCustomersWithAdvances(shopId);

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const inv = ds.invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new DhandlyError("Invoice not found", "NOT_FOUND");
    const items = ds.invoiceItems.filter((it) => it.invoice_id === invoiceId);
    const customer = customers.find((c) => c.id === inv.customer_id);
    if (!customer) throw new DhandlyError("Customer not found", "NOT_FOUND");
    return { invoice: inv, items, customer, shop, settings };
  }

  const db = getAdmin();
  const { data: inv, error } = await db
    .from("invoices")
    .select("*")
    .eq("id", invoiceId)
    .eq("shop_id", shopId)
    .maybeSingle();
  if (error || !inv) throw new DhandlyError("Invoice not found", "NOT_FOUND");
  const { data: items } = await db.from("invoice_items").select("*").eq("invoice_id", invoiceId);
  const customer = customers.find((c) => c.id === inv.customer_id);
  if (!customer) throw new DhandlyError("Customer not found", "NOT_FOUND");

  return {
    invoice: {
      ...inv,
      subtotal: Number(inv.subtotal),
      tax_amount: Number(inv.tax_amount),
      discount_amount: Number(inv.discount_amount),
      additional_charges: Number(inv.additional_charges ?? 0),
      advance_used: Number(inv.advance_used ?? 0),
      total_amount: Number(inv.total_amount),
      paid_amount: Number(inv.paid_amount),
    },
    items: (items || []).map((it) => ({
      ...it,
      quantity: Number(it.quantity),
      unit_price: Number(it.unit_price),
      discount_percent: Number(it.discount_percent ?? 0),
      discount_amount: Number(it.discount_amount ?? 0),
      tax_rate: Number(it.tax_rate ?? 0),
      tax_amount: Number(it.tax_amount ?? 0),
      line_total: Number(it.line_total),
    })),
    customer,
    shop,
    settings,
  };
}

export async function cancelInvoice(
  shopId: string,
  invoiceId: string,
  reason: string,
  userId?: string,
  idempotencyKey?: string
): Promise<Invoice & { idempotentReplay?: boolean }> {
  const cleanReason = reason?.trim();
  if (!cleanReason) {
    throw new DhandlyError("Cancellation reason is required", "VALIDATION");
  }
  const effectiveKey = idempotencyKey?.trim();
  if (!effectiveKey) {
    throw new DhandlyError("Idempotency key is required for invoice cancellation", "VALIDATION");
  }

  const now = new Date().toISOString();
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const payloadHash = computePayloadHash({
      shopId,
      invoiceId,
      reason: cleanReason,
    });
    const replayed = checkLocalIdempotency<Invoice & { idempotentReplay?: boolean }>(
      ds,
      effectiveKey,
      "invoice.cancel",
      payloadHash
    );
    if (replayed) return replayed;

    const inv = ds.invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new DhandlyError("Invoice not found", "NOT_FOUND");
    if (inv.status === "cancelled" || inv.status === "void") {
      throw new DhandlyError("Invoice is already cancelled.", "CONFLICT");
    }
    const wasDraft = inv.status === "draft";
    inv.status = "cancelled";
    inv.cancelled_at = now;
    inv.cancel_reason = cleanReason;
    inv.updated_at = now;

    if (inv.order_id) {
      const ord = ds.orders.find((o) => o.id === inv.order_id);
      if (ord) {
        ord.status = "cancelled";
        ord.updated_at = now;
      }
    }

    if (!wasDraft) {
      const items = ds.invoiceItems.filter((it) => it.invoice_id === invoiceId);
      for (const it of items) {
        if (!it.product_id) continue;
        const prod = ds.products.find((p) => p.id === it.product_id);
        if (prod) {
          prod.stock_qty = Number((prod.stock_qty + it.quantity).toFixed(3));
          prod.updated_at = now;
          ds.stockMovements.unshift({
            id: randomUUID(),
            shop_id: shopId,
            product_id: prod.id,
            product_name: prod.name,
            movement_type: "return",
            quantity_delta: it.quantity,
            balance_after: prod.stock_qty,
            reference_type: "invoice_cancellation",
            reference_id: invoiceId,
            notes: `Cancelled ${inv.invoice_number}: ${cleanReason}`,
            created_at: now,
          });
        }
      }
      ds.customerLedger.push({
        id: randomUUID(),
        shop_id: shopId,
        customer_id: inv.customer_id,
        entry_date: now,
        entry_type: "invoice_cancellation",
        reference_type: "invoice",
        reference_id: invoiceId,
        reference_number: inv.invoice_number,
        debit: 0,
        credit: inv.total_amount,
        description: `Cancelled ${inv.invoice_number}: ${cleanReason}`,
        created_by: userId ?? null,
        created_at: now,
      });
    }
    saveLocalIdempotency(ds, effectiveKey, "invoice.cancel", payloadHash, inv);
    return { ...inv, idempotentReplay: false };
  }

  const db = getAdmin();
  const { data: rpcRes, error: rpcErr } = await db.rpc("cancel_invoice_tx", {
    p_shop_id: shopId,
    p_invoice_id: invoiceId,
    p_reason: cleanReason,
    p_user_id: userId ?? null,
    p_idempotency_key: effectiveKey,
  });
  if (!rpcErr && rpcRes) {
    const wrapped = rpcRes as { invoice?: Invoice; idempotentReplay?: boolean } & Partial<Invoice>;
    if (wrapped.invoice) {
      return { ...wrapped.invoice, idempotentReplay: Boolean(wrapped.idempotentReplay) };
    }
    return { ...(rpcRes as Invoice), idempotentReplay: false };
  }
  const missingCancelRpc =
    rpcErr?.code === "PGRST202" ||
    rpcErr?.message?.includes("cancel_invoice_tx");
  if (missingCancelRpc) {
    throw new DhandlyError(
      "Database migration 0007 (cancel_invoice_tx) is required for atomic invoice cancellation.",
      "CONFIG_ERROR"
    );
  }
  if (rpcErr) {
    if (
      rpcErr.message.includes("already cancelled") ||
      rpcErr.message.includes("Idempotency conflict") ||
      rpcErr.message.includes("already used for operation") ||
      rpcErr.message.includes("Concurrent duplicate")
    ) {
      throw new DhandlyError(rpcErr.message, "CONFLICT");
    }
    if (rpcErr.message.includes("not found")) throw new DhandlyError(rpcErr.message, "NOT_FOUND");
    if (rpcErr.message.includes("required")) throw new DhandlyError(rpcErr.message, "VALIDATION");
    throw new Error(rpcErr.message);
  }
  throw new DhandlyError("Invoice cancellation RPC returned no data.", "CONFIG_ERROR");
}

// ------------------------------------------------------------------------------
// 3. Product Returns & Refunds
// ------------------------------------------------------------------------------

export async function listReturns(shopId: string, customerId?: string): Promise<ProductReturn[]> {
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const custMap = new Map(ds.customers.map((c) => [c.id, c.name]));
    const invMap = new Map(ds.invoices.map((i) => [i.id, i.invoice_number]));
    return ds.returns
      .filter((r) => !customerId || r.customer_id === customerId)
      .map((r) => ({
        ...r,
        customer_name: custMap.get(r.customer_id),
        invoice_number: invMap.get(r.invoice_id),
        items: ds.returnItems.filter((ri) => ri.return_id === r.id),
      }));
  }

  const db = getAdmin();
  let req = db
    .from("returns")
    .select("*, customers(name), invoices(invoice_number), return_items(*)")
    .eq("shop_id", shopId)
    .order("created_at", { ascending: false });
  if (customerId) req = req.eq("customer_id", customerId);
  const { data, error } = await req;
  if (error) {
    if (isMissingTableErr(error.message)) return [];
    throw new Error(error.message);
  }
  return (data || []).map((r) => ({
    ...r,
    customer_name: (r.customers as { name?: string } | null)?.name,
    invoice_number: (r.invoices as { invoice_number?: string } | null)?.invoice_number,
    total_amount: Number(r.total_amount),
    items: (r.return_items as ReturnItem[]) || [],
  }));
}

export async function createProductReturn(input: {
  shopId: string;
  invoiceId: string;
  items: Array<{ productId: string; quantity: number }>;
  settlementType?: "advance" | "cash" | "upi" | "bank_transfer" | "card";
  restoreStock?: boolean;
  status?: "accepted" | "rejected";
  reason?: string;
  idempotencyKey?: string;
  userId?: string;
}): Promise<{ returnRecord: ProductReturn; customerOutstanding: number; customerAdvance: number; idempotentReplay?: boolean }> {
  if (input.items.length === 0) throw new DhandlyError("Select at least one returned item.", "VALIDATION");
  if (!input.idempotencyKey || !input.idempotencyKey.trim()) {
    throw new DhandlyError("Idempotency key is required for product returns.", "VALIDATION");
  }

  const { invoice, items: invItems, customer } = await getInvoiceDetail(input.shopId, input.invoiceId);
  if (invoice.status === "cancelled" || invoice.status === "void") {
    throw new DhandlyError("Cannot process a return on a cancelled invoice.", "CONFLICT");
  }

  const existingReturns = await listReturns(input.shopId, customer.id);
  const priorReturnedQty = new Map<string, number>();
  for (const ret of existingReturns.filter((r) => r.invoice_id === invoice.id && r.status === "accepted")) {
    for (const ri of ret.items || []) {
      priorReturnedQty.set(ri.product_id, (priorReturnedQty.get(ri.product_id) || 0) + Number(ri.quantity));
    }
  }

  const invItemMap = new Map(invItems.filter((i) => i.product_id).map((i) => [i.product_id!, i]));
  let totalPaise = 0;
  const resolvedReturnItems: Array<{
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }> = [];

  for (const reqItem of input.items) {
    if (reqItem.quantity <= 0) throw new DhandlyError("Return quantity must be positive.", "VALIDATION");
    const orig = invItemMap.get(reqItem.productId);
    if (!orig) {
      throw new DhandlyError(`Product ${reqItem.productId} was not part of invoice ${invoice.invoice_number}.`, "VALIDATION");
    }
    const alreadyReturned = priorReturnedQty.get(reqItem.productId) || 0;
    const maxReturnable = Number((orig.quantity - alreadyReturned).toFixed(3));
    if (reqItem.quantity > maxReturnable) {
      throw new DhandlyError(
        `Cannot return ${reqItem.quantity} of ${orig.description}; max returnable remaining is ${maxReturnable}.`,
        "CONFLICT"
      );
    }
    const effectiveUnitPrice = orig.quantity > 0 ? orig.line_total / orig.quantity : orig.unit_price;
    const linePaise = Math.round(toPaise(effectiveUnitPrice) * reqItem.quantity);
    totalPaise += linePaise;
    resolvedReturnItems.push({
      productId: reqItem.productId,
      productName: orig.description,
      quantity: reqItem.quantity,
      unitPrice: Number(effectiveUnitPrice.toFixed(2)),
      lineTotal: fromPaise(linePaise),
    });
  }

  const totalAmount = fromPaise(totalPaise);
  const now = new Date().toISOString();
  const status = input.status ?? "accepted";
  const restoreStock = input.restoreStock !== false;
  const settlementType = input.settlementType ?? "advance";
  const returnNumber = `RET-${businessDate(now).replace(/-/g, "")}-${randomUUID().slice(0, 5).toUpperCase()}`;

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(input.shopId);
    const payloadHash = computePayloadHash({
      shopId: input.shopId,
      invoiceId: input.invoiceId,
      items: input.items,
      settlementType,
      restoreStock,
      status,
    });
    const replayed = checkLocalIdempotency<{
      returnRecord: ProductReturn;
      customerOutstanding: number;
      customerAdvance: number;
    }>(ds, input.idempotencyKey, "return.create", payloadHash);
    if (replayed) return replayed;

    const retId = randomUUID();
    const retItems: ReturnItem[] = resolvedReturnItems.map((ri) => ({
      id: randomUUID(),
      shop_id: input.shopId,
      return_id: retId,
      product_id: ri.productId,
      product_name: ri.productName,
      quantity: ri.quantity,
      unit_price: ri.unitPrice,
      line_total: ri.lineTotal,
      created_at: now,
    }));

    const retRecord: ProductReturn = {
      id: retId,
      shop_id: input.shopId,
      customer_id: customer.id,
      customer_name: customer.name,
      invoice_id: invoice.id,
      invoice_number: invoice.invoice_number,
      return_number: returnNumber,
      status,
      settlement_type: settlementType,
      restore_stock: restoreStock,
      total_amount: totalAmount,
      reason: input.reason || null,
      items: retItems,
      created_at: now,
    };

    ds.returns.unshift(retRecord);
    ds.returnItems.push(...retItems);

    if (status === "accepted") {
      if (restoreStock) {
        for (const ri of resolvedReturnItems) {
          const prod = ds.products.find((p) => p.id === ri.productId);
          if (prod) {
            prod.stock_qty = Number((prod.stock_qty + ri.quantity).toFixed(3));
            prod.updated_at = now;
            ds.stockMovements.unshift({
              id: randomUUID(),
              shop_id: input.shopId,
              product_id: prod.id,
              product_name: prod.name,
              movement_type: "return",
              quantity_delta: ri.quantity,
              balance_after: prod.stock_qty,
              reference_type: "return",
              reference_id: retId,
              notes: `Return ${returnNumber} (${invoice.invoice_number})`,
              created_at: now,
            });
          }
        }
      }

      ds.customerLedger.push({
        id: randomUUID(),
        shop_id: input.shopId,
        customer_id: customer.id,
        entry_date: now,
        entry_type: "return_credit",
        reference_type: "return",
        reference_id: retId,
        reference_number: returnNumber,
        debit: 0,
        credit: totalAmount,
        description: `Return ${returnNumber} against ${invoice.invoice_number} (${settlementType})`,
        created_by: input.userId ?? null,
        created_at: now,
      });
    }

    const updatedCust = computeCustomerBalances(ds).find((c) => c.id === customer.id)!;
    const res = {
      returnRecord: retRecord,
      customerOutstanding: updatedCust.outstanding_balance,
      customerAdvance: updatedCust.advance_balance ?? 0,
    };
    if (input.idempotencyKey) {
      const payloadHash = computePayloadHash({
        shopId: input.shopId,
        invoiceId: input.invoiceId,
        items: input.items,
        settlementType,
        restoreStock,
        status,
      });
      saveLocalIdempotency(ds, input.idempotencyKey, "return.create", payloadHash, res);
    }
    return res;
  }

  const db = getAdmin();
  const { data: rpcData, error: rpcError } = await db.rpc("create_product_return_tx", {
    p_shop_id: input.shopId,
    p_invoice_id: input.invoiceId,
    p_items: input.items,
    p_settlement_type: settlementType,
    p_restore_stock: restoreStock,
    p_status: status,
    p_reason: input.reason ?? null,
    p_idempotency_key: input.idempotencyKey ?? null,
    p_user_id: input.userId ?? null,
  });

  if (!rpcError && rpcData) {
    const parsed = rpcData as {
      returnRecord: ProductReturn;
      customerOutstanding: number;
      customerAdvance: number;
      idempotentReplay?: boolean;
    };
    return {
      returnRecord: { ...parsed.returnRecord, customer_name: customer.name },
      customerOutstanding: Number(parsed.customerOutstanding ?? 0),
      customerAdvance: Number(parsed.customerAdvance ?? 0),
      idempotentReplay: Boolean(parsed.idempotentReplay),
    };
  }

  const missingRpc =
    rpcError?.code === "PGRST202" ||
    rpcError?.message?.includes("create_product_return_tx");
  if (missingRpc) {
    throw new DhandlyError(
      "Database migration 0004 (create_product_return_tx) is required for atomic product returns.",
      "CONFIG_ERROR"
    );
  }
  if (rpcError) {
    if (rpcError.message.includes("not found")) {
      throw new DhandlyError(rpcError.message, "NOT_FOUND");
    }
    if (
      rpcError.message.includes("max returnable") ||
      rpcError.message.includes("cancelled") ||
      rpcError.message.includes("Idempotency conflict") ||
      rpcError.message.includes("already used for operation")
    ) {
      throw new DhandlyError(rpcError.message, "CONFLICT");
    }
    throw new DhandlyError(rpcError.message, "VALIDATION");
  }

  throw new DhandlyError("Product return RPC returned no data.", "CONFIG_ERROR");
}

// ------------------------------------------------------------------------------
// 4. Inventory Stock Adjustment (with mandatory reason)
// ------------------------------------------------------------------------------

export async function adjustProductStock(
  shopId: string,
  productId: string,
  input: { delta: number; reason: string; userId?: string; idempotencyKey?: string }
): Promise<Product & { idempotentReplay?: boolean }> {
  if (!input.reason.trim()) throw new DhandlyError("Reason is required for stock adjustment.", "VALIDATION");
  if (input.delta === 0) throw new DhandlyError("Adjustment delta cannot be zero.", "VALIDATION");
  const effectiveKey = input.idempotencyKey?.trim();
  if (!effectiveKey) {
    throw new DhandlyError("Idempotency key is required for stock adjustment.", "VALIDATION");
  }
  const now = new Date().toISOString();

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const payloadHash = computePayloadHash({
      shopId,
      productId,
      delta: Number(input.delta.toFixed(3)),
      reason: input.reason.trim(),
    });
    if (input.idempotencyKey?.trim()) {
      const replayed = checkLocalIdempotency<{ product: Product }>(
        ds,
        input.idempotencyKey.trim(),
        "inventory.adjust",
        payloadHash
      );
      if (replayed) return { ...replayed.product, idempotentReplay: true };
    }

    const prod = ds.products.find((p) => p.id === productId);
    if (!prod) throw new DhandlyError("Product not found.", "NOT_FOUND");
    const nextStock = Number((prod.stock_qty + input.delta).toFixed(3));
    if (nextStock < 0) {
      throw new DhandlyError(`Insufficient stock for ${prod.name}. Current: ${prod.stock_qty}`, "INSUFFICIENT_STOCK");
    }
    prod.stock_qty = nextStock;
    prod.updated_at = now;
    ds.stockMovements.unshift({
      id: randomUUID(),
      shop_id: shopId,
      product_id: prod.id,
      product_name: prod.name,
      movement_type: input.delta > 0 ? "purchase" : "adjustment",
      quantity_delta: input.delta,
      balance_after: nextStock,
      reference_type: "manual_adjustment",
      reference_id: prod.id,
      notes: input.reason.trim(),
      created_at: now,
    });
    await logActivity(shopId, {
      actorUserId: input.userId,
      actionType: "inventory.adjust",
      entityType: "product",
      entityId: prod.id,
      summary: `Adjusted ${prod.name} by ${input.delta > 0 ? "+" : ""}${input.delta} (${input.reason})`,
    });
    if (input.idempotencyKey?.trim()) {
      saveLocalIdempotency(ds, input.idempotencyKey.trim(), "inventory.adjust", payloadHash, {
        product: prod,
      });
    }
    return { ...prod, idempotentReplay: false };
  }

  const db = getAdmin();
  const { data: rpcRes, error: rpcErr } = await db.rpc("adjust_stock_tx", {
    p_shop_id: shopId,
    p_product_id: productId,
    p_delta: input.delta,
    p_reason: input.reason.trim(),
    p_user_id: input.userId ?? null,
    p_idempotency_key: effectiveKey,
  });
  if (rpcErr || !rpcRes) {
    mapPhase3RpcError(rpcErr, "adjust_stock_tx");
  }
  const parsed = rpcRes as { product: Product; idempotentReplay?: boolean };
  const product: Product & { idempotentReplay?: boolean } = {
    ...parsed.product,
    price: Number(parsed.product.price),
    cost_price: Number(parsed.product.cost_price ?? 0),
    stock_qty: Number(parsed.product.stock_qty),
    low_stock_threshold: Number(parsed.product.low_stock_threshold),
    idempotentReplay: Boolean(parsed.idempotentReplay),
  };
  if (!product.idempotentReplay) {
    await logActivity(shopId, {
      actorUserId: input.userId,
      actionType: "inventory.adjust",
      entityType: "product",
      entityId: productId,
      summary: `Adjusted ${product.name} by ${input.delta > 0 ? "+" : ""}${input.delta} (${input.reason})`,
    });
  }
  return product;
}

// ------------------------------------------------------------------------------
// 5. Suppliers & Purchases
// ------------------------------------------------------------------------------

export async function listSuppliers(shopId: string): Promise<Supplier[]> {
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    return ds.suppliers.map((s) => {
      const totalPurchased = ds.purchases
        .filter((p) => p.supplier_id === s.id)
        .reduce((acc, p) => acc + p.total_amount, 0);
      const totalPaid = ds.supplierPayments
        .filter((p) => p.supplier_id === s.id)
        .reduce((acc, p) => acc + p.amount, 0);
      return {
        ...s,
        total_purchased: Number(totalPurchased.toFixed(2)),
        total_paid: Number(totalPaid.toFixed(2)),
        outstanding_balance: Math.max(Number((totalPurchased - totalPaid).toFixed(2)), 0),
      };
    });
  }

  const db = getAdmin();
  const [{ data: sups, error: sErr }, { data: purs }, { data: pays }] = await Promise.all([
    db.from("suppliers").select("*").eq("shop_id", shopId).order("name"),
    db.from("purchases").select("supplier_id, total_amount").eq("shop_id", shopId),
    db.from("supplier_payments").select("supplier_id, amount").eq("shop_id", shopId),
  ]);
  if (sErr && isMissingTableErr(sErr.message)) return [];

  return (sups || []).map((s) => {
    const totalPurchased = (purs || [])
      .filter((p) => p.supplier_id === s.id)
      .reduce((acc, p) => acc + Number(p.total_amount), 0);
    const totalPaid = (pays || [])
      .filter((p) => p.supplier_id === s.id)
      .reduce((acc, p) => acc + Number(p.amount), 0);
    return {
      ...s,
      total_purchased: Number(totalPurchased.toFixed(2)),
      total_paid: Number(totalPaid.toFixed(2)),
      outstanding_balance: Math.max(Number((totalPurchased - totalPaid).toFixed(2)), 0),
    };
  });
}

export async function createSupplier(
  shopId: string,
  input: { name: string; phone?: string; email?: string; address?: string; gstin?: string; notes?: string }
): Promise<Supplier> {
  const now = new Date().toISOString();
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const sup: Supplier = {
      id: randomUUID(),
      shop_id: shopId,
      name: input.name.trim(),
      phone: input.phone || null,
      email: input.email || null,
      address: input.address || null,
      gstin: input.gstin || null,
      notes: input.notes || null,
      is_active: true,
      created_at: now,
      updated_at: now,
    };
    ds.suppliers.push(sup);
    return sup;
  }

  const db = getAdmin();
  const { data, error } = await db
    .from("suppliers")
    .insert({
      shop_id: shopId,
      name: input.name.trim(),
      phone: input.phone || null,
      email: input.email || null,
      address: input.address || null,
      gstin: input.gstin || null,
      notes: input.notes || null,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function listPurchases(shopId: string): Promise<Purchase[]> {
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const supMap = new Map(ds.suppliers.map((s) => [s.id, s.name]));
    return ds.purchases.map((p) => ({
      ...p,
      supplier_name: supMap.get(p.supplier_id),
      items: ds.purchaseItems.filter((pi) => pi.purchase_id === p.id),
    }));
  }

  const db = getAdmin();
  const { data, error } = await db
    .from("purchases")
    .select("*, suppliers(name), purchase_items(*)")
    .eq("shop_id", shopId)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableErr(error.message)) return [];
    throw new Error(error.message);
  }
  return (data || []).map((p) => ({
    ...p,
    supplier_name: (p.suppliers as { name?: string } | null)?.name,
    subtotal: Number(p.subtotal),
    tax_amount: Number(p.tax_amount),
    other_charges: Number(p.other_charges),
    total_amount: Number(p.total_amount),
    paid_amount: Number(p.paid_amount),
    items: (p.purchase_items as PurchaseItem[]) || [],
  }));
}

export async function createPurchase(
  shopId: string,
  input: {
    supplierId: string;
    supplierInvoiceRef?: string;
    purchaseDate?: string;
    taxAmount?: number;
    otherCharges?: number;
    paidAmount?: number;
    paymentMethod?: string;
    notes?: string;
    idempotencyKey?: string;
    items: Array<{ productId: string; quantity: number; unitCost: number }>;
  }
): Promise<Purchase & { idempotentReplay?: boolean }> {
  if (input.items.length === 0) throw new DhandlyError("Purchase must contain at least one item.", "VALIDATION");
  const now = new Date().toISOString();
  const purDate = input.purchaseDate || businessDate(now);
  const purchaseNumber = `PUR-${purDate.replace(/-/g, "")}-${randomUUID().slice(0, 5).toUpperCase()}`;

  let subtotalPaise = 0;
  for (const it of input.items) {
    if (it.quantity <= 0 || it.unitCost < 0) throw new DhandlyError("Invalid item quantity or cost.", "VALIDATION");
    subtotalPaise += Math.round(toPaise(it.unitCost) * it.quantity);
  }
  const taxPaise = toPaise(input.taxAmount ?? 0);
  const otherPaise = toPaise(input.otherCharges ?? 0);
  const totalPaise = subtotalPaise + taxPaise + otherPaise;
  const totalAmount = fromPaise(totalPaise);
  const paidAmount = Math.min(totalAmount, Math.max(0, input.paidAmount ?? 0));
  const status: "received" | "partial" | "paid" =
    paidAmount >= totalAmount ? "paid" : paidAmount > 0 ? "partial" : "received";

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const payloadHash = computePayloadHash({
      shopId,
      supplierId: input.supplierId,
      items: input.items,
      taxAmount: Number((input.taxAmount ?? 0).toFixed(2)),
      otherCharges: Number((input.otherCharges ?? 0).toFixed(2)),
      paidAmount: Number((input.paidAmount ?? 0).toFixed(2)),
    });
    if (input.idempotencyKey?.trim()) {
      const replayed = checkLocalIdempotency<Purchase>(
        ds,
        input.idempotencyKey.trim(),
        "purchase.create",
        payloadHash
      );
      if (replayed) return replayed;
    }

    const sup = ds.suppliers.find((s) => s.id === input.supplierId);
    if (!sup) throw new DhandlyError("Supplier not found.", "NOT_FOUND");
    const purId = randomUUID();
    const purItems: PurchaseItem[] = input.items.map((it) => {
      const prod = ds.products.find((p) => p.id === it.productId);
      if (!prod) throw new DhandlyError("Product not found.", "NOT_FOUND");
      prod.stock_qty = Number((prod.stock_qty + it.quantity).toFixed(3));
      prod.cost_price = it.unitCost;
      prod.updated_at = now;
      ds.stockMovements.unshift({
        id: randomUUID(),
        shop_id: shopId,
        product_id: prod.id,
        product_name: prod.name,
        movement_type: "purchase",
        quantity_delta: it.quantity,
        balance_after: prod.stock_qty,
        reference_type: "purchase",
        reference_id: purId,
        notes: `Purchase ${purchaseNumber} from ${sup.name}`,
        created_at: now,
      });
      return {
        id: randomUUID(),
        shop_id: shopId,
        purchase_id: purId,
        product_id: prod.id,
        product_name: prod.name,
        quantity: it.quantity,
        unit_cost: it.unitCost,
        line_total: fromPaise(Math.round(toPaise(it.unitCost) * it.quantity)),
        created_at: now,
      };
    });

    const purchase: Purchase = {
      id: purId,
      shop_id: shopId,
      supplier_id: sup.id,
      supplier_name: sup.name,
      purchase_number: purchaseNumber,
      supplier_invoice_ref: input.supplierInvoiceRef || null,
      purchase_date: purDate,
      subtotal: fromPaise(subtotalPaise),
      tax_amount: fromPaise(taxPaise),
      other_charges: fromPaise(otherPaise),
      total_amount: totalAmount,
      paid_amount: paidAmount,
      status,
      notes: input.notes || null,
      items: purItems,
      created_at: now,
    };
    ds.purchases.unshift(purchase);
    ds.purchaseItems.push(...purItems);
    ds.supplierLedger.push({
      id: randomUUID(),
      shop_id: shopId,
      supplier_id: sup.id,
      entry_date: now,
      entry_type: "purchase_credit",
      reference_number: purchaseNumber,
      debit: 0,
      credit: totalAmount,
      description: `Purchase ${purchaseNumber}`,
      created_at: now,
    });
    if (paidAmount > 0) {
      ds.supplierPayments.unshift({
        id: randomUUID(),
        shop_id: shopId,
        supplier_id: sup.id,
        purchase_id: purId,
        amount: paidAmount,
        method: input.paymentMethod || "bank_transfer",
        reference: purchaseNumber,
        notes: `Paid on ${purchaseNumber}`,
        paid_at: now,
        created_at: now,
      });
      ds.supplierLedger.push({
        id: randomUUID(),
        shop_id: shopId,
        supplier_id: sup.id,
        entry_date: now,
        entry_type: "payment_debit",
        reference_number: purchaseNumber,
        debit: paidAmount,
        credit: 0,
        description: `Payment on ${purchaseNumber}`,
        created_at: now,
      });
    }
    if (input.idempotencyKey?.trim()) {
      saveLocalIdempotency(ds, input.idempotencyKey.trim(), "purchase.create", payloadHash, purchase);
    }
    return { ...purchase, idempotentReplay: false };
  }

  if (!input.idempotencyKey?.trim()) {
    throw new DhandlyError("Idempotency key is required for purchase creation.", "VALIDATION");
  }

  const db = getAdmin();
  const { data: rpcRes, error: rpcErr } = await db.rpc("create_purchase_tx", {
    p_shop_id: shopId,
    p_supplier_id: input.supplierId,
    p_items: input.items,
    p_supplier_invoice_ref: input.supplierInvoiceRef ?? null,
    p_purchase_date: purDate,
    p_tax_amount: input.taxAmount ?? 0,
    p_other_charges: input.otherCharges ?? 0,
    p_paid_amount: input.paidAmount ?? 0,
    p_payment_method: input.paymentMethod ?? "bank_transfer",
    p_notes: input.notes ?? null,
    p_idempotency_key: input.idempotencyKey.trim(),
  });
  if (rpcErr || !rpcRes) {
    mapPhase3RpcError(rpcErr, "create_purchase_tx");
  }
  const parsed = rpcRes as Purchase & { idempotentReplay?: boolean };
  return {
    ...parsed,
    subtotal: Number(parsed.subtotal),
    tax_amount: Number(parsed.tax_amount),
    other_charges: Number(parsed.other_charges),
    total_amount: Number(parsed.total_amount),
    paid_amount: Number(parsed.paid_amount),
    idempotentReplay: Boolean(parsed.idempotentReplay),
  };
}

export async function recordSupplierPayment(
  shopId: string,
  input: {
    supplierId: string;
    amount: number;
    method?: string;
    reference?: string;
    notes?: string;
    idempotencyKey?: string;
  }
): Promise<SupplierPayment & { idempotentReplay?: boolean }> {
  if (input.amount <= 0) throw new DhandlyError("Payment amount must be positive.", "VALIDATION");
  const now = new Date().toISOString();
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const payloadHash = computePayloadHash({
      shopId,
      supplierId: input.supplierId,
      amount: Number(input.amount.toFixed(2)),
      method: input.method || "bank_transfer",
      reference: input.reference || null,
    });
    if (input.idempotencyKey?.trim()) {
      const replayed = checkLocalIdempotency<{ payment: SupplierPayment }>(
        ds,
        input.idempotencyKey.trim(),
        "supplier.payment",
        payloadHash
      );
      if (replayed) return { ...replayed.payment, idempotentReplay: true };
    }

    const sup = ds.suppliers.find((s) => s.id === input.supplierId);
    if (!sup) throw new DhandlyError("Supplier not found.", "NOT_FOUND");
    const pay: SupplierPayment = {
      id: randomUUID(),
      shop_id: shopId,
      supplier_id: sup.id,
      supplier_name: sup.name,
      purchase_id: null,
      amount: Number(input.amount.toFixed(2)),
      method: input.method || "bank_transfer",
      reference: input.reference || null,
      notes: input.notes || null,
      paid_at: now,
      created_at: now,
    };
    ds.supplierPayments.unshift(pay);
    ds.supplierLedger.push({
      id: randomUUID(),
      shop_id: shopId,
      supplier_id: sup.id,
      entry_date: now,
      entry_type: "payment_debit",
      reference_number: pay.reference || "SUP-PAY",
      debit: pay.amount,
      credit: 0,
      description: `Supplier payment (${pay.method})`,
      created_at: now,
    });
    if (input.idempotencyKey?.trim()) {
      saveLocalIdempotency(ds, input.idempotencyKey.trim(), "supplier.payment", payloadHash, {
        payment: pay,
      });
    }
    return { ...pay, idempotentReplay: false };
  }

  if (!input.idempotencyKey?.trim()) {
    throw new DhandlyError("Idempotency key is required for supplier payment.", "VALIDATION");
  }

  const db = getAdmin();
  const { data: rpcRes, error: rpcErr } = await db.rpc("record_supplier_payment_tx", {
    p_shop_id: shopId,
    p_supplier_id: input.supplierId,
    p_amount: Number(input.amount.toFixed(2)),
    p_method: input.method || "bank_transfer",
    p_reference: input.reference ?? null,
    p_notes: input.notes ?? null,
    p_idempotency_key: input.idempotencyKey.trim(),
  });
  if (rpcErr || !rpcRes) {
    mapPhase3RpcError(rpcErr, "record_supplier_payment_tx");
  }
  const parsed = rpcRes as { payment: SupplierPayment; idempotentReplay?: boolean };
  return {
    ...parsed.payment,
    amount: Number(parsed.payment.amount),
    idempotentReplay: Boolean(parsed.idempotentReplay),
  };
}

// ------------------------------------------------------------------------------
// 6. Expense Edit & Reversal
// ------------------------------------------------------------------------------

export async function updateExpenseDetails(
  shopId: string,
  expenseId: string,
  patch: Partial<{
    category: string;
    description: string;
    vendor: string | null;
    reference_number: string | null;
    notes: string | null;
    amount: number;
    payment_method: string;
    expense_date: string;
  }>,
  userId?: string
): Promise<Expense> {
  const now = new Date().toISOString();
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const exp = ds.expenses.find((e) => e.id === expenseId);
    if (!exp) throw new DhandlyError("Expense not found.", "NOT_FOUND");
    Object.assign(exp, patch, { updated_at: now });
    await logActivity(shopId, {
      actorUserId: userId,
      actionType: "expense.update",
      entityType: "expense",
      entityId: expenseId,
      summary: `Updated expense: ${exp.description} (₹${exp.amount})`,
    });
    return exp;
  }

  const db = getAdmin();
  const { data, error } = await db
    .from("expenses")
    .update({ ...patch, updated_at: now })
    .eq("id", expenseId)
    .eq("shop_id", shopId)
    .select("*")
    .maybeSingle();
  if (error || !data) throw new DhandlyError(error?.message || "Expense not found", "NOT_FOUND");
  await logActivity(shopId, {
    actorUserId: userId,
    actionType: "expense.update",
    entityType: "expense",
    entityId: expenseId,
    summary: `Updated expense: ${data.description} (₹${data.amount})`,
  });
  return { ...data, amount: Number(data.amount) };
}


// ------------------------------------------------------------------------------
// 7. Operational Updates: Delivery Status, Collection Reminders, Suppliers, Purchase Returns
// ------------------------------------------------------------------------------

export async function updateOrderDeliveryStatus(
  shopId: string,
  orderId: string,
  input: {
    deliveryStatus: "pending" | "scheduled" | "delivered" | "pickup";
    deliveryDate?: string | null;
    userId?: string;
  }
) {
  const now = new Date().toISOString();
  const nextStatus = input.deliveryStatus === "delivered" ? "delivered" : undefined;

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const order = ds.orders.find((o) => o.id === orderId);
    if (!order) throw new DhandlyError("Order not found.", "NOT_FOUND");
    if (order.status === "cancelled") {
      throw new DhandlyError("Cannot update delivery status on a cancelled order.", "CONFLICT");
    }
    order.delivery_status = input.deliveryStatus;
    if (input.deliveryDate !== undefined) order.delivery_date = input.deliveryDate;
    if (nextStatus) order.status = nextStatus;
    order.updated_at = now;
    await logActivity(shopId, {
      actorUserId: input.userId,
      actionType: "order.delivery_update",
      entityType: "order",
      entityId: order.id,
      summary: `Updated delivery status for ${order.order_number} to ${input.deliveryStatus}`,
    });
    return order;
  }

  const db = getAdmin();
  const { data: existing, error: fetchErr } = await db
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("shop_id", shopId)
    .maybeSingle();
  if (fetchErr || !existing) throw new DhandlyError("Order not found.", "NOT_FOUND");
  if (existing.status === "cancelled") {
    throw new DhandlyError("Cannot update delivery status on a cancelled order.", "CONFLICT");
  }

  const patch: Record<string, unknown> = {
    delivery_status: input.deliveryStatus,
    updated_at: now,
  };
  if (input.deliveryDate !== undefined) patch.delivery_date = input.deliveryDate;
  if (nextStatus) patch.status = nextStatus;

  const { data, error } = await db
    .from("orders")
    .update(patch)
    .eq("id", orderId)
    .eq("shop_id", shopId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  await logActivity(shopId, {
    actorUserId: input.userId,
    actionType: "order.delivery_update",
    entityType: "order",
    entityId: orderId,
    summary: `Updated delivery status for ${data.order_number} to ${input.deliveryStatus}`,
  });
  return data;
}

export async function updateReminderStatus(
  shopId: string,
  reminderId: string,
  status: "draft" | "sent" | "resolved" | "dismissed",
  userId?: string
) {
  const now = new Date().toISOString();
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const rem = ds.reminders.find((r) => r.id === reminderId);
    if (!rem) throw new DhandlyError("Reminder not found.", "NOT_FOUND");
    rem.status = status;
    rem.updated_at = now;
    await logActivity(shopId, {
      actorUserId: userId,
      actionType: "reminder.status_update",
      entityType: "reminder",
      entityId: rem.id,
      summary: `Updated reminder status to ${status}`,
    });
    return rem;
  }

  const db = getAdmin();
  const { data, error } = await db
    .from("reminders")
    .update({ status, updated_at: now })
    .eq("id", reminderId)
    .eq("shop_id", shopId)
    .select("*")
    .maybeSingle();
  if (error || !data) throw new DhandlyError(error?.message || "Reminder not found", "NOT_FOUND");
  await logActivity(shopId, {
    actorUserId: userId,
    actionType: "reminder.status_update",
    entityType: "reminder",
    entityId: reminderId,
    summary: `Updated reminder status to ${status}`,
  });
  return data;
}

export async function updateSupplierDetails(
  shopId: string,
  supplierId: string,
  patch: Partial<{
    name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    gstin: string | null;
    notes: string | null;
    is_active: boolean;
  }>,
  userId?: string
): Promise<Supplier> {
  const now = new Date().toISOString();
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const sup = ds.suppliers.find((s) => s.id === supplierId);
    if (!sup) throw new DhandlyError("Supplier not found.", "NOT_FOUND");
    Object.assign(sup, patch, { updated_at: now });
    await logActivity(shopId, {
      actorUserId: userId,
      actionType: "supplier.update",
      entityType: "supplier",
      entityId: supplierId,
      summary: `Updated supplier ${sup.name}`,
    });
    return sup;
  }

  const db = getAdmin();
  const { data, error } = await db
    .from("suppliers")
    .update({ ...patch, updated_at: now })
    .eq("id", supplierId)
    .eq("shop_id", shopId)
    .select("*")
    .maybeSingle();
  if (error || !data) throw new DhandlyError(error?.message || "Supplier not found", "NOT_FOUND");
  await logActivity(shopId, {
    actorUserId: userId,
    actionType: "supplier.update",
    entityType: "supplier",
    entityId: supplierId,
    summary: `Updated supplier ${data.name}`,
  });
  return data;
}

export async function returnPurchaseItems(
  shopId: string,
  input: {
    purchaseId: string;
    items: Array<{ productId: string; quantity: number }>;
    reason?: string;
    idempotencyKey: string;
    userId?: string;
  }
): Promise<{
  purchaseId: string;
  returnAmount: number;
  adjustedTotal: number;
  idempotentReplay?: boolean;
}> {
  if (input.items.length === 0) {
    throw new DhandlyError("At least one item is required for purchase return.", "VALIDATION");
  }
  if (!input.idempotencyKey.trim()) {
    throw new DhandlyError("idempotencyKey is required for purchase return.", "VALIDATION");
  }
  const now = new Date().toISOString();
  const payloadHash = computePayloadHash({
    shopId,
    purchaseId: input.purchaseId,
    items: input.items,
  });

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const replayed = checkLocalIdempotency<{
      purchaseId: string;
      returnAmount: number;
      adjustedTotal: number;
      idempotentReplay?: boolean;
    }>(ds, input.idempotencyKey.trim(), "purchase.return", payloadHash);
    if (replayed) return replayed;

    const pur = ds.purchases.find((p) => p.id === input.purchaseId);
    if (!pur) throw new DhandlyError("Purchase not found.", "NOT_FOUND");
    const purItems = ds.purchaseItems.filter((pi) => pi.purchase_id === pur.id);

    let returnPaise = 0;
    for (const reqItem of input.items) {
      if (reqItem.quantity <= 0) throw new DhandlyError("Return quantity must be positive.", "VALIDATION");
      const pItem = purItems.find((pi) => pi.product_id === reqItem.productId);
      if (!pItem) throw new DhandlyError("Product not found on this purchase.", "VALIDATION");
      if (reqItem.quantity > pItem.quantity) {
        throw new DhandlyError("Return quantity exceeds purchased quantity.", "VALIDATION");
      }
      const prod = ds.products.find((p) => p.id === reqItem.productId);
      if (!prod || prod.stock_qty < reqItem.quantity) {
        throw new DhandlyError("Insufficient stock to return purchased items.", "INSUFFICIENT_STOCK");
      }
      const lineReturn = Math.round(toPaise(pItem.unit_cost) * reqItem.quantity);
      returnPaise += lineReturn;
      pItem.quantity = Number((pItem.quantity - reqItem.quantity).toFixed(3));
      pItem.line_total = fromPaise(Math.round(toPaise(pItem.unit_cost) * pItem.quantity));
      prod.stock_qty = Number((prod.stock_qty - reqItem.quantity).toFixed(3));
      prod.updated_at = now;
      ds.stockMovements.unshift({
        id: randomUUID(),
        shop_id: shopId,
        product_id: prod.id,
        product_name: prod.name,
        movement_type: "return",
        quantity_delta: -reqItem.quantity,
        balance_after: prod.stock_qty,
        reference_type: "purchase_return",
        reference_id: pur.id,
        notes: input.reason || `Purchase return on ${pur.purchase_number}`,
        created_at: now,
      });
    }

    const returnAmount = fromPaise(returnPaise);
    pur.total_amount = Math.max(0, Number((pur.total_amount - returnAmount).toFixed(2)));

    ds.supplierLedger.unshift({
      id: randomUUID(),
      shop_id: shopId,
      supplier_id: pur.supplier_id,
      entry_type: "manual_adjustment",
      reference_number: pur.purchase_number,
      debit: returnAmount,
      credit: 0,
      description: `Purchase return on ${pur.purchase_number}${input.reason ? `: ${input.reason}` : ""}`,
      entry_date: businessDate(now),
      created_at: now,
    });

    await logActivity(shopId, {
      actorUserId: input.userId,
      actionType: "purchase.return",
      entityType: "purchase",
      entityId: pur.id,
      summary: `Returned ₹${returnAmount} on purchase ${pur.purchase_number}`,
    });

    const out = { purchaseId: pur.id, returnAmount, adjustedTotal: pur.total_amount };
    saveLocalIdempotency(ds, input.idempotencyKey.trim(), "purchase.return", payloadHash, out);
    return out;
  }

  const db = getAdmin();
  const { data: existingIdem } = await db
    .from("idempotency_keys")
    .select("response")
    .eq("shop_id", shopId)
    .eq("key", input.idempotencyKey.trim())
    .eq("operation", "purchase.return")
    .maybeSingle();
  if (existingIdem?.response) {
    return { ...(existingIdem.response as { purchaseId: string; returnAmount: number; adjustedTotal: number }), idempotentReplay: true };
  }

  const { data: pur, error: pErr } = await db
    .from("purchases")
    .select("*")
    .eq("id", input.purchaseId)
    .eq("shop_id", shopId)
    .maybeSingle();
  if (pErr || !pur) throw new DhandlyError("Purchase not found.", "NOT_FOUND");

  const { data: purItems } = await db
    .from("purchase_items")
    .select("*")
    .eq("purchase_id", pur.id)
    .eq("shop_id", shopId);

  let returnPaise = 0;
  for (const reqItem of input.items) {
    if (reqItem.quantity <= 0) throw new DhandlyError("Return quantity must be positive.", "VALIDATION");
    const pItem = (purItems || []).find((pi) => pi.product_id === reqItem.productId);
    if (!pItem) throw new DhandlyError("Product not found on this purchase.", "VALIDATION");
    if (reqItem.quantity > Number(pItem.quantity)) {
      throw new DhandlyError("Return quantity exceeds purchased quantity.", "VALIDATION");
    }
    const { data: prod } = await db
      .from("products")
      .select("id, stock_qty")
      .eq("id", reqItem.productId)
      .eq("shop_id", shopId)
      .maybeSingle();
    if (!prod || Number(prod.stock_qty) < reqItem.quantity) {
      throw new DhandlyError("Insufficient stock to return purchased items.", "INSUFFICIENT_STOCK");
    }

    const lineReturn = Math.round(toPaise(Number(pItem.unit_cost)) * reqItem.quantity);
    returnPaise += lineReturn;
    const nextQty = Number((Number(pItem.quantity) - reqItem.quantity).toFixed(3));
    await db
      .from("purchase_items")
      .update({
        quantity: nextQty,
        line_total: fromPaise(Math.round(toPaise(Number(pItem.unit_cost)) * nextQty)),
      })
      .eq("id", pItem.id)
      .eq("shop_id", shopId);
    await db
      .from("products")
      .update({ stock_qty: Number((Number(prod.stock_qty) - reqItem.quantity).toFixed(3)), updated_at: now })
      .eq("id", prod.id)
      .eq("shop_id", shopId);
    await db.from("stock_movements").insert({
      shop_id: shopId,
      product_id: prod.id,
      movement_type: "return",
      quantity_delta: -reqItem.quantity,
      reference_type: "purchase_return",
      reference_id: pur.id,
      reason: input.reason || `Purchase return on ${pur.purchase_number}`,
    });
  }

  const returnAmount = fromPaise(returnPaise);
  const adjustedTotal = Math.max(0, Number((Number(pur.total_amount) - returnAmount).toFixed(2)));
  await db
    .from("purchases")
    .update({ total_amount: adjustedTotal })
    .eq("id", pur.id)
    .eq("shop_id", shopId);

  await db.from("supplier_ledger_entries").insert({
    shop_id: shopId,
    supplier_id: pur.supplier_id,
    entry_type: "manual_adjustment",
    reference_type: "purchase_return",
    reference_id: pur.id,
    debit_amount: returnAmount,
    credit_amount: 0,
    description: `Purchase return on ${pur.purchase_number}${input.reason ? `: ${input.reason}` : ""}`,
    entry_date: businessDate(now),
  });

  await logActivity(shopId, {
    actorUserId: input.userId,
    actionType: "purchase.return",
    entityType: "purchase",
    entityId: pur.id,
    summary: `Returned ₹${returnAmount} on purchase ${pur.purchase_number}`,
  });

  const out = { purchaseId: pur.id, returnAmount, adjustedTotal };
  await db.from("idempotency_keys").insert({
    shop_id: shopId,
    key: input.idempotencyKey.trim(),
    operation: "purchase.return",
    response: out,
  });
  return out;
}
