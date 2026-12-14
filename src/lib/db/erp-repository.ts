import { randomUUID } from "node:crypto";
import { getIntegrationStatus } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { calculateInvoice, fromPaise, toPaise } from "@/lib/finance/calculator";
import { computeCustomerBalances, getOrCreateShopDataset } from "@/lib/db/local-store";
import {
  DhandlyError,
  getBusinessSettings,
  getShopById,
  listCustomers,
  logActivity,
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
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const cust = ds.customers.find((c) => c.id === customerId);
    if (!cust) throw new DhandlyError("Customer not found", "NOT_FOUND");
    Object.assign(cust, patch, { updated_at: new Date().toISOString() });
    return cust;
  }

  const db = getAdmin();
  const { data, error } = await db
    .from("customers")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", customerId)
    .eq("shop_id", shopId)
    .select("*")
    .maybeSingle();
  if (error || !data) throw new DhandlyError(error?.message || "Customer not found", "NOT_FOUND");
  return data;
}

export async function setCustomerOpeningBalance(
  shopId: string,
  customerId: string,
  input: { type: "none" | "due" | "advance"; amount: number; userId?: string }
): Promise<{ customer: CustomerWithBalance; entry: CustomerLedgerEntry | null }> {
  if (input.amount < 0) {
    throw new DhandlyError("Opening balance amount cannot be negative. Select Due or Advance.", "VALIDATION");
  }
  if (input.type === "none" && input.amount !== 0) {
    throw new DhandlyError("Select Due or Advance for a non-zero opening balance.", "VALIDATION");
  }

  const now = new Date().toISOString();

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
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
    return { customer: updated, entry };
  }

  const db = getAdmin();
  const { data: cust, error: cErr } = await db
    .from("customers")
    .select("*")
    .eq("id", customerId)
    .eq("shop_id", shopId)
    .maybeSingle();
  if (cErr || !cust) throw new DhandlyError("Customer not found", "NOT_FOUND");
  if (cust.opening_balance_set) {
    throw new DhandlyError("Opening balance has already been initialized for this customer.", "CONFLICT");
  }

  const amt = Number(input.amount.toFixed(2));
  const { error: uErr } = await db
    .from("customers")
    .update({
      opening_balance_type: input.type,
      opening_balance_amount: amt,
      opening_balance_set: true,
      updated_at: now,
    })
    .eq("id", customerId)
    .eq("shop_id", shopId);
  if (uErr) throw new Error(uErr.message);

  let entry: CustomerLedgerEntry | null = null;
  if (amt > 0 && (input.type === "due" || input.type === "advance")) {
    const { data: ledgerRow, error: lErr } = await db
      .from("customer_ledger_entries")
      .insert({
        shop_id: shopId,
        customer_id: customerId,
        entry_date: now,
        entry_type: input.type === "due" ? "opening_due" : "opening_advance",
        reference_type: "opening_balance",
        reference_id: customerId,
        reference_number: "OPENING",
        debit: input.type === "due" ? amt : 0,
        credit: input.type === "advance" ? amt : 0,
        description:
          input.type === "due" ? `Opening due balance ₹${amt}` : `Opening advance credit ₹${amt}`,
        created_by: input.userId ?? null,
      })
      .select("*")
      .single();
    if (lErr) throw new Error(lErr.message);
    entry = ledgerRow;
  }

  const refreshed = (await listCustomersWithAdvances(shopId)).find((c) => c.id === customerId)!;
  return { customer: refreshed, entry };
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
  const invDate = input.invoiceDate || now.slice(0, 10);
  const dueDate = input.dueDate || invDate;

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(input.shopId);
    if (input.idempotencyKey && ds.idempotencyKeys.has(input.idempotencyKey)) {
      return ds.idempotencyKeys.get(input.idempotencyKey)!;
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
    };
    if (input.idempotencyKey) ds.idempotencyKeys.set(input.idempotencyKey, res);
    return res;
  }

  // Supabase PostgreSQL path
  const db = getAdmin();
  if (input.idempotencyKey) {
    const { data: existing } = await db
      .from("idempotency_keys")
      .select("response")
      .eq("shop_id", input.shopId)
      .eq("key", input.idempotencyKey)
      .maybeSingle();
    if (existing?.response) return existing.response;
  }

  const { data: prodRows } = await db.from("products").select("*").eq("shop_id", input.shopId);
  const prodMap = new Map((prodRows || []).map((p) => [p.id, p]));

  const lineInputs = input.items.map((item) => {
    const prod = prodMap.get(item.productId);
    if (!prod) throw new DhandlyError(`Product ${item.productId} not found.`, "NOT_FOUND");
    if (input.status !== "draft" && Number(prod.stock_qty) < item.quantity) {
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
      unitPrice: Number(prod.price),
      discountPercent: item.discountPercent ?? Number(prod.default_discount ?? 0),
      taxRate: item.taxRate ?? Number(prod.tax_rate ?? settings.default_tax_rate ?? 0),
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

  const seq = settings.invoice_next_number ?? 1001;
  const invoiceNumber = `${settings.invoice_prefix || "DHN"}-${seq}`;
  await db
    .from("business_settings")
    .update({ invoice_next_number: seq + 1 })
    .eq("shop_id", input.shopId);

  const finalStatus = input.status === "draft" ? "draft" : calc.status;
  const { data: inv, error: invErr } = await db
    .from("invoices")
    .insert({
      shop_id: input.shopId,
      customer_id: customer.id,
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
    })
    .select("*")
    .single();
  if (invErr) throw new Error(invErr.message);

  const itemInserts = calc.items.map((ci) => ({
    shop_id: input.shopId,
    invoice_id: inv.id,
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
  }));
  const { data: insertedItems } = await db.from("invoice_items").insert(itemInserts).select("*");

  if (finalStatus !== "draft") {
    for (const ci of calc.items) {
      const prod = prodMap.get(ci.productId)!;
      const nextStock = Number((Number(prod.stock_qty) - ci.quantity).toFixed(3));
      await db.from("products").update({ stock_qty: nextStock, updated_at: now }).eq("id", prod.id).eq("shop_id", input.shopId);
      await db.from("stock_movements").insert({
        shop_id: input.shopId,
        product_id: prod.id,
        movement_type: "sale",
        quantity_delta: -ci.quantity,
        balance_after: nextStock,
        reference_type: "invoice",
        reference_id: inv.id,
        notes: `Invoice ${invoiceNumber}`,
      });
    }

    await db.from("customer_ledger_entries").insert({
      shop_id: input.shopId,
      customer_id: customer.id,
      entry_date: now,
      entry_type: "invoice_debit",
      reference_type: "invoice",
      reference_id: inv.id,
      reference_number: invoiceNumber,
      debit: calc.grandTotal,
      credit: 0,
      description: `Invoice ${invoiceNumber}`,
      created_by: input.userId ?? null,
    });

    if (calc.paidAmount > 0) {
      const { data: pay } = await db
        .from("payments")
        .insert({
          shop_id: input.shopId,
          customer_id: customer.id,
          invoice_id: inv.id,
          amount: calc.paidAmount,
          method: input.paymentMethod || "cash",
          reference: invoiceNumber,
          notes: `Payment on invoice ${invoiceNumber}`,
        })
        .select("*")
        .single();
      await db.from("customer_ledger_entries").insert({
        shop_id: input.shopId,
        customer_id: customer.id,
        entry_date: now,
        entry_type: "payment_credit",
        reference_type: "payment",
        reference_id: pay?.id ?? null,
        reference_number: invoiceNumber,
        debit: 0,
        credit: calc.paidAmount,
        description: `Payment (${input.paymentMethod || "cash"}) for ${invoiceNumber}`,
        created_by: input.userId ?? null,
      });
    }
  }

  const updatedCust = (await listCustomersWithAdvances(input.shopId)).find((c) => c.id === customer.id)!;
  const res = {
    invoice: inv,
    items: insertedItems || [],
    customerOutstanding: updatedCust.outstanding_balance,
    customerAdvance: updatedCust.advance_balance ?? 0,
  };
  if (input.idempotencyKey) {
    await db.from("idempotency_keys").insert({
      shop_id: input.shopId,
      key: input.idempotencyKey,
      operation: "invoice.create",
      response: res,
    });
  }
  return res;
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
  userId?: string
): Promise<Invoice> {
  const now = new Date().toISOString();
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
    const inv = ds.invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new DhandlyError("Invoice not found", "NOT_FOUND");
    if (inv.status === "cancelled" || inv.status === "void") {
      throw new DhandlyError("Invoice is already cancelled.", "CONFLICT");
    }
    const wasDraft = inv.status === "draft";
    inv.status = "cancelled";
    inv.cancelled_at = now;
    inv.cancel_reason = reason;
    inv.updated_at = now;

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
            notes: `Cancelled ${inv.invoice_number}: ${reason}`,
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
        description: `Cancelled ${inv.invoice_number}: ${reason}`,
        created_by: userId ?? null,
        created_at: now,
      });
    }
    return inv;
  }

  const db = getAdmin();
  const { data: rpcInv, error: rpcErr } = await db.rpc("cancel_invoice_tx", {
    p_shop_id: shopId,
    p_invoice_id: invoiceId,
    p_reason: reason,
    p_user_id: userId ?? null,
  });
  if (!rpcErr && rpcInv) {
    return rpcInv;
  }
  if (rpcErr && !isMissingTableErr(rpcErr.message) && !rpcErr.message.includes("cancel_invoice_tx")) {
    if (rpcErr.message.includes("already cancelled")) throw new DhandlyError(rpcErr.message, "CONFLICT");
    if (rpcErr.message.includes("not found")) throw new DhandlyError(rpcErr.message, "NOT_FOUND");
    throw new Error(rpcErr.message);
  }

  const { data: inv } = await db
    .from("invoices")
    .select("*")
    .eq("id", invoiceId)
    .eq("shop_id", shopId)
    .maybeSingle();
  if (!inv) throw new DhandlyError("Invoice not found", "NOT_FOUND");
  if (inv.status === "cancelled" || inv.status === "void") {
    throw new DhandlyError("Invoice is already cancelled.", "CONFLICT");
  }
  const wasDraft = inv.status === "draft";

  const { data: updated, error } = await db
    .from("invoices")
    .update({ status: "cancelled", cancelled_at: now, cancel_reason: reason, updated_at: now })
    .eq("id", invoiceId)
    .eq("shop_id", shopId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);

  if (!wasDraft) {
    const { data: items } = await db.from("invoice_items").select("*").eq("invoice_id", invoiceId).eq("shop_id", shopId);
    for (const it of items || []) {
      if (!it.product_id) continue;
      const { data: prod } = await db.from("products").select("stock_qty, name").eq("id", it.product_id).eq("shop_id", shopId).maybeSingle();
      if (prod) {
        const nextStock = Number((Number(prod.stock_qty) + Number(it.quantity)).toFixed(3));
        await db.from("products").update({ stock_qty: nextStock, updated_at: now }).eq("id", it.product_id).eq("shop_id", shopId);
        await db.from("stock_movements").insert({
          shop_id: shopId,
          product_id: it.product_id,
          movement_type: "return",
          quantity_delta: Number(it.quantity),
          balance_after: nextStock,
          reference_type: "invoice_cancellation",
          reference_id: invoiceId,
          notes: `Cancelled ${inv.invoice_number}: ${reason}`,
        });
      }
    }
    await db.from("customer_ledger_entries").insert({
      shop_id: shopId,
      customer_id: inv.customer_id,
      entry_date: now,
      entry_type: "invoice_cancellation",
      reference_type: "invoice",
      reference_id: invoiceId,
      reference_number: inv.invoice_number,
      debit: 0,
      credit: Number(inv.total_amount),
      description: `Cancelled ${inv.invoice_number}: ${reason}`,
      created_by: userId ?? null,
    });
  }
  return updated;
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
}): Promise<{ returnRecord: ProductReturn; customerOutstanding: number; customerAdvance: number }> {
  if (input.items.length === 0) throw new DhandlyError("Select at least one returned item.", "VALIDATION");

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
  const returnNumber = `RET-${now.slice(0, 10).replace(/-/g, "")}-${randomUUID().slice(0, 5).toUpperCase()}`;

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(input.shopId);
    if (input.idempotencyKey && ds.idempotencyKeys.has(input.idempotencyKey)) {
      return ds.idempotencyKeys.get(input.idempotencyKey) as unknown as {
        returnRecord: ProductReturn;
        customerOutstanding: number;
        customerAdvance: number;
      };
    }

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
      ds.idempotencyKeys.set(input.idempotencyKey, res as unknown as Record<string, unknown>);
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
    };
    return {
      returnRecord: { ...parsed.returnRecord, customer_name: customer.name },
      customerOutstanding: Number(parsed.customerOutstanding ?? 0),
      customerAdvance: Number(parsed.customerAdvance ?? 0),
    };
  }

  const missingRpc =
    rpcError?.code === "PGRST202" ||
    rpcError?.message?.includes("create_product_return_tx");
  if (rpcError && !missingRpc) {
    if (rpcError.message.includes("not found")) {
      throw new DhandlyError(rpcError.message, "NOT_FOUND");
    }
    if (rpcError.message.includes("max returnable") || rpcError.message.includes("cancelled")) {
      throw new DhandlyError(rpcError.message, "CONFLICT");
    }
    throw new DhandlyError(rpcError.message, "VALIDATION");
  }

  if (input.idempotencyKey) {
    const { data: existing } = await db
      .from("idempotency_keys")
      .select("response")
      .eq("shop_id", input.shopId)
      .eq("key", input.idempotencyKey)
      .maybeSingle();
    if (existing?.response) return existing.response as { returnRecord: ProductReturn; customerOutstanding: number; customerAdvance: number };
  }

  const { data: retRow, error: rErr } = await db
    .from("returns")
    .insert({
      shop_id: input.shopId,
      customer_id: customer.id,
      invoice_id: invoice.id,
      return_number: returnNumber,
      status,
      settlement_type: settlementType,
      restore_stock: restoreStock,
      total_amount: totalAmount,
      reason: input.reason || null,
      created_by: input.userId ?? null,
    })
    .select("*")
    .single();
  if (rErr) throw new Error(rErr.message);

  const { data: retItems } = await db
    .from("return_items")
    .insert(
      resolvedReturnItems.map((ri) => ({
        shop_id: input.shopId,
        return_id: retRow.id,
        product_id: ri.productId,
        product_name: ri.productName,
        quantity: ri.quantity,
        unit_price: ri.unitPrice,
        line_total: ri.lineTotal,
      }))
    )
    .select("*");

  if (status === "accepted") {
    if (restoreStock) {
      for (const ri of resolvedReturnItems) {
        const { data: prod } = await db.from("products").select("stock_qty").eq("id", ri.productId).eq("shop_id", input.shopId).maybeSingle();
        if (prod) {
          const nextStock = Number((Number(prod.stock_qty) + ri.quantity).toFixed(3));
          await db.from("products").update({ stock_qty: nextStock, updated_at: now }).eq("id", ri.productId).eq("shop_id", input.shopId);
          await db.from("stock_movements").insert({
            shop_id: input.shopId,
            product_id: ri.productId,
            movement_type: "return",
            quantity_delta: ri.quantity,
            balance_after: nextStock,
            reference_type: "return",
            reference_id: retRow.id,
            notes: `Return ${returnNumber}`,
          });
        }
      }
    }

    await db.from("customer_ledger_entries").insert({
      shop_id: input.shopId,
      customer_id: customer.id,
      entry_date: now,
      entry_type: "return_credit",
      reference_type: "return",
      reference_id: retRow.id,
      reference_number: returnNumber,
      debit: 0,
      credit: totalAmount,
      description: `Return ${returnNumber} against ${invoice.invoice_number}`,
      created_by: input.userId ?? null,
    });
  }

  const updatedCust = (await listCustomersWithAdvances(input.shopId)).find((c) => c.id === customer.id)!;
  const res = {
    returnRecord: { ...retRow, items: retItems || [], customer_name: customer.name, invoice_number: invoice.invoice_number },
    customerOutstanding: updatedCust.outstanding_balance,
    customerAdvance: updatedCust.advance_balance ?? 0,
  };
  if (input.idempotencyKey) {
    await db.from("idempotency_keys").insert({
      shop_id: input.shopId,
      key: input.idempotencyKey,
      operation: "return.create",
      response: res,
    });
  }
  return res;
}

// ------------------------------------------------------------------------------
// 4. Inventory Stock Adjustment (with mandatory reason)
// ------------------------------------------------------------------------------

export async function adjustProductStock(
  shopId: string,
  productId: string,
  input: { delta: number; reason: string; userId?: string }
): Promise<Product> {
  if (!input.reason.trim()) throw new DhandlyError("Reason is required for stock adjustment.", "VALIDATION");
  if (input.delta === 0) throw new DhandlyError("Adjustment delta cannot be zero.", "VALIDATION");
  const now = new Date().toISOString();

  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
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
    return prod;
  }

  const db = getAdmin();
  const { data: prod } = await db
    .from("products")
    .select("*")
    .eq("id", productId)
    .eq("shop_id", shopId)
    .maybeSingle();
  if (!prod) throw new DhandlyError("Product not found.", "NOT_FOUND");
  const nextStock = Number((Number(prod.stock_qty) + input.delta).toFixed(3));
  if (nextStock < 0) {
    throw new DhandlyError(`Insufficient stock for ${prod.name}. Current: ${prod.stock_qty}`, "INSUFFICIENT_STOCK");
  }
  const { data: updated, error } = await db
    .from("products")
    .update({ stock_qty: nextStock, updated_at: now })
    .eq("id", productId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);

  await db.from("stock_movements").insert({
    shop_id: shopId,
    product_id: productId,
    movement_type: input.delta > 0 ? "purchase" : "adjustment",
    quantity_delta: input.delta,
    balance_after: nextStock,
    reference_type: "manual_adjustment",
    reference_id: productId,
    notes: input.reason.trim(),
  });
  await logActivity(shopId, {
    actorUserId: input.userId,
    actionType: "inventory.adjust",
    entityType: "product",
    entityId: productId,
    summary: `Adjusted ${prod.name} by ${input.delta > 0 ? "+" : ""}${input.delta} (${input.reason})`,
  });
  return updated;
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
    items: Array<{ productId: string; quantity: number; unitCost: number }>;
  }
): Promise<Purchase> {
  if (input.items.length === 0) throw new DhandlyError("Purchase must contain at least one item.", "VALIDATION");
  const now = new Date().toISOString();
  const purDate = input.purchaseDate || now.slice(0, 10);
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
    return purchase;
  }

  const db = getAdmin();
  const { data: sup } = await db.from("suppliers").select("id, name").eq("id", input.supplierId).eq("shop_id", shopId).maybeSingle();
  if (!sup) throw new DhandlyError("Supplier not found.", "NOT_FOUND");

  const { data: purRow, error: pErr } = await db
    .from("purchases")
    .insert({
      shop_id: shopId,
      supplier_id: sup.id,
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
    })
    .select("*")
    .single();
  if (pErr) throw new Error(pErr.message);

  const itemInserts: Array<Record<string, unknown>> = [];
  for (const it of input.items) {
    const { data: prod } = await db.from("products").select("id, name, stock_qty").eq("id", it.productId).eq("shop_id", shopId).maybeSingle();
    if (!prod) throw new DhandlyError("Product not found.", "NOT_FOUND");
    const nextStock = Number((Number(prod.stock_qty) + it.quantity).toFixed(3));
    await db.from("products").update({ stock_qty: nextStock, cost_price: it.unitCost, updated_at: now }).eq("id", prod.id);
    await db.from("stock_movements").insert({
      shop_id: shopId,
      product_id: prod.id,
      movement_type: "purchase",
      quantity_delta: it.quantity,
      balance_after: nextStock,
      reference_type: "purchase",
      reference_id: purRow.id,
      notes: `Purchase ${purchaseNumber} from ${sup.name}`,
    });
    itemInserts.push({
      shop_id: shopId,
      purchase_id: purRow.id,
      product_id: prod.id,
      product_name: prod.name,
      quantity: it.quantity,
      unit_cost: it.unitCost,
      line_total: fromPaise(Math.round(toPaise(it.unitCost) * it.quantity)),
    });
  }
  const { data: insertedItems } = await db.from("purchase_items").insert(itemInserts).select("*");
  await db.from("supplier_ledger_entries").insert({
    shop_id: shopId,
    supplier_id: sup.id,
    entry_date: now,
    entry_type: "purchase_credit",
    reference_number: purchaseNumber,
    debit: 0,
    credit: totalAmount,
    description: `Purchase ${purchaseNumber}`,
  });

  if (paidAmount > 0) {
    await db.from("supplier_payments").insert({
      shop_id: shopId,
      supplier_id: sup.id,
      purchase_id: purRow.id,
      amount: paidAmount,
      method: input.paymentMethod || "bank_transfer",
      reference: purchaseNumber,
      notes: `Paid on ${purchaseNumber}`,
    });
    await db.from("supplier_ledger_entries").insert({
      shop_id: shopId,
      supplier_id: sup.id,
      entry_date: now,
      entry_type: "payment_debit",
      reference_number: purchaseNumber,
      debit: paidAmount,
      credit: 0,
      description: `Payment on ${purchaseNumber}`,
    });
  }

  return { ...purRow, supplier_name: sup.name, items: insertedItems || [] };
}

export async function recordSupplierPayment(
  shopId: string,
  input: { supplierId: string; amount: number; method?: string; reference?: string; notes?: string }
): Promise<SupplierPayment> {
  if (input.amount <= 0) throw new DhandlyError("Payment amount must be positive.", "VALIDATION");
  const now = new Date().toISOString();
  if (shouldUseLocal()) {
    const ds = getOrCreateShopDataset(shopId);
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
    return pay;
  }

  const db = getAdmin();
  const { data: pay, error } = await db
    .from("supplier_payments")
    .insert({
      shop_id: shopId,
      supplier_id: input.supplierId,
      amount: input.amount,
      method: input.method || "bank_transfer",
      reference: input.reference || null,
      notes: input.notes || null,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  await db.from("supplier_ledger_entries").insert({
    shop_id: shopId,
    supplier_id: input.supplierId,
    entry_date: now,
    entry_type: "payment_debit",
    reference_number: input.reference || "SUP-PAY",
    debit: input.amount,
    credit: 0,
    description: `Supplier payment (${input.method || "bank_transfer"})`,
  });
  return pay;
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
