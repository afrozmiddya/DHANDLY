import { businessDate } from "@/lib/business-date";
import { createHash, randomUUID } from "node:crypto";
import { getIntegrationStatus } from "@/lib/env";
import { calculateInvoice } from "@/lib/finance/calculator";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  computeCustomerBalances,
  DEMO_SHOP_ID,
  getOrCreateShopDataset,
  type GeniffyMemoryRef,
  type LocalChatMessage,
  type LocalConversation,
  type ShopDataset,
} from "@/lib/db/local-store";
import type {
  ActivityLog,
  BusinessSettings,
  ChatTurnResponse,
  Customer,
  CustomerWithBalance,
  Expense,
  Invoice,
  Order,
  OrderItem,
  Payment,
  Product,
  Reminder,
  Shop,
  StockMovement,
} from "@/lib/types";

export class DhandlyError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "UNAUTHORIZED"
      | "FORBIDDEN"
      | "NOT_FOUND"
      | "VALIDATION"
      | "INSUFFICIENT_STOCK"
      | "CONFLICT"
      | "CONFIG_ERROR"
      | "SERVICE_UNAVAILABLE" = "VALIDATION"
  ) {
    super(message);
    this.name = "DhandlyError";
  }
}

export interface CreateOrderInput {
  shopId: string;
  customerId?: string;
  newCustomerName?: string;
  items: Array<{ productId: string; quantity: number; expected?: { price: number; unit: string; name: string } }>;
  paymentAmount?: number;
  paymentMethod?: "cash" | "upi" | "bank_transfer" | "card" | "other";
  deliveryDate?: string;
  notes?: string;
  source?: "chat" | "manual" | "repeat";
  idempotencyKey?: string;
}

export interface CreateOrderResult {
  customerId?: string;
  orderId: string;
  orderNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  paymentId: string | null;
  totalAmount: number;
  paidAmount: number;
  invoiceStatus: "unpaid" | "partial" | "paid";
  items: Array<{
    productId: string;
    productName: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  customerOutstanding: number;
  idempotentReplay?: boolean;
}

function canonicalizeForHash(value: unknown): unknown {
  if (value === null || value === undefined || typeof value !== "object") {
    return value;
  }
  if (typeof (value as { toJSON?: unknown }).toJSON === "function") {
    return canonicalizeForHash((value as { toJSON: () => unknown }).toJSON());
  }
  if (Array.isArray(value)) {
    return value.map((item) =>
      item === undefined || typeof item === "function" || typeof item === "symbol"
        ? null
        : canonicalizeForHash(item)
    );
  }
  const obj = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort()) {
    const val = obj[key];
    if (val !== undefined && typeof val !== "function" && typeof val !== "symbol") {
      sorted[key] = canonicalizeForHash(val);
    }
  }
  return sorted;
}

export function computePayloadHash(payload: unknown): string {
  const serialized = JSON.stringify(canonicalizeForHash(payload)) ?? "null";
  return createHash("sha256").update(serialized).digest("hex");
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export function checkLocalIdempotency<T>(
  ds: ShopDataset,
  key: string,
  operation: string,
  payloadHash: string
): (T & { idempotentReplay: true }) | null {
  if (!ds.idempotencyKeys.has(key)) return null;
  const meta = ds.idempotencyMeta.get(key);
  if (meta) {
    if (meta.operation !== operation) {
      throw new DhandlyError(
        `Idempotency key ${key} already used for operation ${meta.operation}`,
        "CONFLICT"
      );
    }
    if (meta.payloadHash !== payloadHash) {
      throw new DhandlyError(
        `Idempotency conflict: key ${key} was already used with a different ${operation} payload`,
        "CONFLICT"
      );
    }
  }
  const cached = ds.idempotencyKeys.get(key) as unknown as T;
  return { ...cached, idempotentReplay: true };
}

export function saveLocalIdempotency(
  ds: ShopDataset,
  key: string,
  operation: string,
  payloadHash: string,
  response: unknown
): void {
  ds.idempotencyMeta.set(key, { operation, payloadHash });
  ds.idempotencyKeys.set(key, response as Record<string, unknown>);
}

function shouldUseLocalStore(): boolean {
  const status = getIntegrationStatus();
  const schemaMissing = (globalThis as { __dhandlySupabaseSchemaMissing?: boolean })
    .__dhandlySupabaseSchemaMissing;
  if (status.supabaseAdminConfigured && !schemaMissing) return false;
  if (status.localDemoEnabled) return true;
  if (process.env.NODE_ENV === "test") return true;
  throw new DhandlyError(
    "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in .env.local (or set DHANDLY_ALLOW_LOCAL_DEMO=true for local synthetic demo).",
    "CONFIG_ERROR"
  );
}

function getAdmin() {
  const client = createSupabaseAdminClient();
  if (!client) {
    throw new DhandlyError("Supabase admin client unavailable", "CONFIG_ERROR");
  }
  return client;
}

export async function getShopById(shopId: string): Promise<Shop | null> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    return ds.shop;
  }
  const db = getAdmin();
  const { data } = await db.from("shops").select("*").eq("id", shopId).maybeSingle();
  return data;
}

export async function listCustomers(shopId: string, query?: string): Promise<CustomerWithBalance[]> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    const balances = computeCustomerBalances(ds);
    if (!query) return balances;
    const q = query.trim().toLowerCase();
    return balances.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.toLowerCase().includes(q))
    );
  }
  const db = getAdmin();
  let req = db
    .from("customer_balances_v")
    .select("*")
    .eq("shop_id", shopId)
    .order("name", { ascending: true });
  if (query) {
    req = req.or(`name.ilike.%${query}%,phone.ilike.%${query}%`);
  }
  const { data, error } = await req;
  if (error) throw new Error(error.message);

  const { data: custRows } = await db.from("customers").select("*").eq("shop_id", shopId);
  const custMap = new Map((custRows || []).map((c) => [c.id, c]));

  return (data || []).map((row) => {
    const base = custMap.get(row.customer_id);
    return {
      id: row.customer_id,
      shop_id: row.shop_id,
      name: row.name,
      phone: row.phone,
      address: base?.address ?? null,
      notes: base?.notes ?? null,
      credit_limit: Number(base?.credit_limit ?? 0),
      created_at: base?.created_at ?? new Date().toISOString(),
      updated_at: base?.updated_at ?? new Date().toISOString(),
      total_billed: Number(row.total_billed ?? 0),
      total_paid: Number(row.total_paid ?? 0),
      outstanding_balance: Number(row.outstanding_balance ?? 0),
    };
  });
}

export async function createCustomer(
  shopId: string,
  input: { name: string; phone?: string; address?: string; notes?: string }
): Promise<Customer> {
  const cleanName = input.name.trim();
  if (!cleanName) throw new DhandlyError("Customer name is required", "VALIDATION");

  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    const existing = ds.customers.find(
      (c) => c.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (existing) return existing;
    const now = new Date().toISOString();
    const cust: Customer = {
      id: randomUUID(),
      shop_id: shopId,
      name: cleanName,
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      notes: input.notes?.trim() || null,
      credit_limit: 0,
      created_at: now,
      updated_at: now,
    };
    ds.customers.push(cust);
    return cust;
  }

  const db = getAdmin();
  const { data: existingList } = await db
    .from("customers")
    .select("*")
    .eq("shop_id", shopId);
  const existing = (existingList || []).find(
    (c: Customer) => c.name.trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (existing) return existing;

  const { data, error } = await db
    .from("customers")
    .insert({
      shop_id: shopId,
      name: cleanName,
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      notes: input.notes?.trim() || null,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function listProducts(shopId: string, query?: string): Promise<Product[]> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    if (!query) return ds.products;
    const q = query.trim().toLowerCase();
    return ds.products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q))
    );
  }
  const db = getAdmin();
  let req = db.from("products").select("*").eq("shop_id", shopId).order("name", { ascending: true });
  if (query) {
    req = req.or(`name.ilike.%${query}%,sku.ilike.%${query}%`);
  }
  const { data, error } = await req;
  if (error) throw new Error(error.message);
  return (data || []).map((p) => ({
    ...p,
    price: Number(p.price),
    cost_price: Number(p.cost_price ?? 0),
    stock_qty: Number(p.stock_qty),
    low_stock_threshold: Number(p.low_stock_threshold),
  }));
}

export async function createProduct(
  shopId: string,
  input: {
    name: string;
    unit?: string;
    price: number;
    costPrice?: number;
    stockQty?: number;
    lowStockThreshold?: number;
    sku?: string;
  }
): Promise<Product> {
  if (input.price < 0) throw new DhandlyError("Price cannot be negative", "VALIDATION");
  const stockQty = input.stockQty ?? 0;
  if (stockQty < 0) throw new DhandlyError("Stock cannot be negative", "VALIDATION");

  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    const now = new Date().toISOString();
    const product: Product = {
      id: randomUUID(),
      shop_id: shopId,
      category_id: null,
      name: input.name.trim(),
      sku: input.sku?.trim() || null,
      unit: input.unit?.trim() || "kg",
      price: Number(input.price.toFixed(2)),
      cost_price: Number((input.costPrice ?? 0).toFixed(2)),
      stock_qty: stockQty,
      low_stock_threshold: input.lowStockThreshold ?? 5,
      is_active: true,
      created_at: now,
      updated_at: now,
    };
    ds.products.push(product);
    if (stockQty > 0) {
      ds.stockMovements.unshift({
        id: randomUUID(),
        shop_id: shopId,
        product_id: product.id,
        product_name: product.name,
        movement_type: "purchase",
        quantity_delta: stockQty,
        balance_after: stockQty,
        reference_type: "product_create",
        reference_id: product.id,
        notes: "Initial stock",
        created_at: now,
      });
    }
    return product;
  }

  const db = getAdmin();
  const { data, error } = await db
    .from("products")
    .insert({
      shop_id: shopId,
      name: input.name.trim(),
      sku: input.sku?.trim() || null,
      unit: input.unit?.trim() || "kg",
      price: input.price,
      cost_price: input.costPrice ?? 0,
      stock_qty: stockQty,
      low_stock_threshold: input.lowStockThreshold ?? 5,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);

  if (stockQty > 0) {
    await db.from("stock_movements").insert({
      shop_id: shopId,
      product_id: data.id,
      movement_type: "purchase",
      quantity_delta: stockQty,
      balance_after: stockQty,
      reference_type: "product_create",
      reference_id: data.id,
      notes: "Initial stock",
    });
  }
  return {
    ...data,
    price: Number(data.price),
    cost_price: Number(data.cost_price ?? 0),
    stock_qty: Number(data.stock_qty),
    low_stock_threshold: Number(data.low_stock_threshold),
  };
}

export async function updateProduct(
  shopId: string,
  productId: string,
  input: {
    price?: number;
    addStock?: number;
    lowStockThreshold?: number;
    notes?: string;
    approvedVersion?: string;
  }
): Promise<Product> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    const product = ds.products.find((p) => p.id === productId);
    if (!product) throw new DhandlyError("Product not found in shop", "NOT_FOUND");
    if (product.stock_qty + (input.addStock ?? 0) < 0) throw new DhandlyError("Stock cannot drop below zero", "INSUFFICIENT_STOCK");
    if (input.price !== undefined) {
      if (input.price < 0) throw new DhandlyError("Price cannot be negative", "VALIDATION");
      product.price = Number(input.price.toFixed(2));
    }
    if (input.lowStockThreshold !== undefined) {
      product.low_stock_threshold = input.lowStockThreshold;
    }
    if (input.addStock !== undefined && input.addStock !== 0) {
      const nextStock = product.stock_qty + input.addStock;
      if (nextStock < 0) throw new DhandlyError("Stock cannot drop below zero", "INSUFFICIENT_STOCK");
      product.stock_qty = nextStock;
      ds.stockMovements.unshift({
        id: randomUUID(),
        shop_id: shopId,
        product_id: product.id,
        product_name: product.name,
        movement_type: input.addStock > 0 ? "purchase" : "adjustment",
        quantity_delta: input.addStock,
        balance_after: nextStock,
        reference_type: "manual_adjustment",
        reference_id: product.id,
        notes: input.notes || "Stock updated",
        created_at: new Date().toISOString(),
      });
    }
    product.updated_at = new Date().toISOString();
    return product;
  }

  const db = getAdmin();
  const { data: existing, error: fetchErr } = await db
    .from("products")
    .select("*")
    .eq("id", productId)
    .eq("shop_id", shopId)
    .maybeSingle();
  if (fetchErr || !existing) throw new DhandlyError("Product not found in shop", "NOT_FOUND");

  if (input.approvedVersion && input.approvedVersion !== JSON.stringify([existing.id, existing.name,
      existing.unit, Number(existing.price), Number(existing.stock_qty)])) {
    throw new DhandlyError("Product changed. Request a new preview.", "CONFLICT");
  }
  const nextPrice = input.price !== undefined ? input.price : Number(existing.price);
  const nextThreshold =
    input.lowStockThreshold !== undefined
      ? input.lowStockThreshold
      : Number(existing.low_stock_threshold);
  const delta = input.addStock ?? 0;
  const nextStock = Number(existing.stock_qty) + delta;
  if (nextStock < 0) throw new DhandlyError("Stock cannot drop below zero", "INSUFFICIENT_STOCK");

  const { data: updated, error: updErr } = await db
    .from("products")
    .update({
      price: nextPrice,
      low_stock_threshold: nextThreshold,
      stock_qty: nextStock,
      updated_at: new Date().toISOString(),
    })
    .eq("id", productId)
    .eq("shop_id", shopId)
    .eq("updated_at", existing.updated_at)
    .eq("stock_qty", existing.stock_qty)
    .eq("price", existing.price)
    .select("*")
    .maybeSingle();
  if (updErr) throw new Error(updErr.message);
  if (!updated) throw new DhandlyError("Product changed. Request a new preview.", "CONFLICT");

  if (delta !== 0) {
    await db.from("stock_movements").insert({
      shop_id: shopId,
      product_id: productId,
      movement_type: delta > 0 ? "purchase" : "adjustment",
      quantity_delta: delta,
      balance_after: nextStock,
      reference_type: "manual_adjustment",
      reference_id: productId,
      notes: input.notes || "Stock updated",
    });
  }

  return {
    ...updated,
    price: Number(updated.price),
    cost_price: Number(updated.cost_price ?? 0),
    stock_qty: Number(updated.stock_qty),
    low_stock_threshold: Number(updated.low_stock_threshold),
  };
}

export async function createOrderTransaction(input: CreateOrderInput): Promise<CreateOrderResult> {
  if (input.items.length === 0) {
    throw new DhandlyError("Order must contain at least one item", "VALIDATION");
  }
  if (input.paymentAmount !== undefined && input.paymentAmount < 0) {
    throw new DhandlyError("Payment amount cannot be negative", "VALIDATION");
  }
  if (!input.idempotencyKey || !input.idempotencyKey.trim()) {
    throw new DhandlyError("Idempotency key is required for order creation", "VALIDATION");
  }
  if (!input.customerId && (!input.newCustomerName || !input.newCustomerName.trim())) {
    throw new DhandlyError("Customer ID or new customer name is required", "VALIDATION");
  }

  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(input.shopId);
    const payloadHash = computePayloadHash({
      shopId: input.shopId,
      customerId: input.customerId ?? null,
      newCustomerName: input.customerId ? null : input.newCustomerName?.trim().toLowerCase() || null,
      items: input.items,
      paymentAmount: Number((input.paymentAmount ?? 0).toFixed(2)),
      paymentMethod: input.paymentMethod ?? "cash",
    });
    let replayed: CreateOrderResult | null = null;
    try {
      replayed = checkLocalIdempotency<CreateOrderResult>(
        ds,
        input.idempotencyKey,
        "order.create",
        payloadHash
      );
    } catch (err) {
      if (input.customerId && err instanceof DhandlyError && err.code === "CONFLICT") {
        const meta = ds.idempotencyMeta.get(input.idempotencyKey);
        const existingCustomer = ds.customers.find((c) => c.id === input.customerId);
        const prevResult = ds.idempotencyKeys.get(input.idempotencyKey) as CreateOrderResult | undefined;
        if (meta && existingCustomer && prevResult?.customerId === input.customerId) {
          const altHash = computePayloadHash({
            shopId: input.shopId,
            customerId: null,
            newCustomerName: existingCustomer.name.trim().toLowerCase(),
            items: input.items,
            paymentAmount: Number((input.paymentAmount ?? 0).toFixed(2)),
            paymentMethod: input.paymentMethod ?? "cash",
          });
          if (altHash === meta.payloadHash) {
            replayed = { ...prevResult, idempotentReplay: true };
          }
        }
      }
      if (!replayed) throw err;
    }
    if (replayed) return replayed;

    const resolvedCustomer = input.customerId
      ? ds.customers.find((c) => c.id === input.customerId)
      : undefined;
    if (input.customerId && !resolvedCustomer) {
      throw new DhandlyError("Customer not found in shop", "NOT_FOUND");
    }

    // Validate all products & stock BEFORE mutating anything (atomic check)
    const resolvedItems: Array<{
      product: Product;
      quantity: number;
      lineTotal: number;
    }> = [];

    for (const item of input.items) {
      if (item.quantity <= 0) {
        throw new DhandlyError("Quantity must be greater than zero", "VALIDATION");
      }
      const product = ds.products.find((p) => p.id === item.productId);
      if (!product) {
        throw new DhandlyError(`Product ${item.productId} not found in shop`, "NOT_FOUND");
      }
      if (item.expected && (!product.is_active || product.price !== item.expected.price ||
          product.name !== item.expected.name || product.unit !== item.expected.unit)) {
        throw new DhandlyError("Order details or prices changed. Please request a fresh preview.", "CONFLICT");
      }
      if (product.stock_qty < item.quantity) {
        throw new DhandlyError(
          `Insufficient stock for ${product.name} (available: ${product.stock_qty} ${product.unit}, requested: ${item.quantity} ${product.unit})`,
          "INSUFFICIENT_STOCK"
        );
      }
      resolvedItems.push({
        product,
        quantity: item.quantity,
        lineTotal: Number((item.quantity * product.price).toFixed(2)),
      });
    }

    const now = new Date().toISOString();
    const customer: Customer =
      resolvedCustomer ??
      (() => {
        const created: Customer = {
          id: randomUUID(),
          shop_id: input.shopId,
          name: input.newCustomerName!.trim(),
          phone: null,
          address: null,
          notes: null,
          credit_limit: 0,
          created_at: now,
          updated_at: now,
        };
        ds.customers.push(created);
        return created;
      })();
    const today = input.deliveryDate || businessDate(now);
    const orderId = randomUUID();
    const invoiceId = randomUUID();
    const suffix = orderId.slice(0, 6).toUpperCase();
    const orderNumber = `ORD-${today.replace(/-/g, "")}-${suffix}`;
    const invoiceNumber = `INV-${today.replace(/-/g, "")}-${suffix}`;

    const totalAmount = Number(
      resolvedItems.reduce((sum, i) => sum + i.lineTotal, 0).toFixed(2)
    );
    const paidAmount = Number((input.paymentAmount ?? 0).toFixed(2));

    const orderItems: OrderItem[] = resolvedItems.map(({ product, quantity, lineTotal }) => {
      const newStock = Number((product.stock_qty - quantity).toFixed(3));
      product.stock_qty = newStock;
      product.updated_at = now;

      ds.stockMovements.unshift({
        id: randomUUID(),
        shop_id: input.shopId,
        product_id: product.id,
        product_name: product.name,
        movement_type: "sale",
        quantity_delta: -quantity,
        balance_after: newStock,
        reference_type: "order",
        reference_id: orderId,
        notes: `Order ${orderNumber}`,
        created_at: now,
      });

      return {
        id: randomUUID(),
        shop_id: input.shopId,
        order_id: orderId,
        product_id: product.id,
        product_name: product.name,
        unit: product.unit,
        quantity,
        unit_price: product.price,
        line_total: lineTotal,
        created_at: now,
      };
    });

    const order: Order = {
      id: orderId,
      shop_id: input.shopId,
      customer_id: customer.id,
      customer_name: customer.name,
      order_number: orderNumber,
      status: "confirmed",
      delivery_status: "scheduled",
      delivery_date: today,
      subtotal: totalAmount,
      tax_amount: 0,
      discount_amount: 0,
      total_amount: totalAmount,
      notes: input.notes || null,
      source: input.source || "chat",
      created_at: now,
      updated_at: now,
      items: orderItems,
    };

    const invoiceStatus: "unpaid" | "partial" | "paid" =
      paidAmount >= totalAmount ? "paid" : paidAmount > 0 ? "partial" : "unpaid";

    const invoice: Invoice = {
      id: invoiceId,
      shop_id: input.shopId,
      customer_id: customer.id,
      customer_name: customer.name,
      order_id: orderId,
      invoice_number: invoiceNumber,
      status: invoiceStatus,
      subtotal: totalAmount,
      tax_amount: 0,
      discount_amount: 0,
      total_amount: totalAmount,
      paid_amount: Math.min(paidAmount, totalAmount),
      due_date: today,
      created_at: now,
      updated_at: now,
    };

    let paymentId: string | null = null;
    if (paidAmount > 0) {
      paymentId = randomUUID();
      ds.payments.unshift({
        id: paymentId,
        shop_id: input.shopId,
        customer_id: customer.id,
        customer_name: customer.name,
        invoice_id: invoiceId,
        order_id: orderId,
        amount: paidAmount,
        method: input.paymentMethod || "cash",
        reference: null,
        notes: `Payment with order ${orderNumber}`,
        paid_at: now,
        created_at: now,
      });
    }

    ds.orders.unshift(order);
    ds.orderItems.push(...orderItems);
    ds.invoices.unshift(invoice);
    ds.invoiceItems.push(
      ...orderItems.map((oi) => ({
        id: randomUUID(),
        shop_id: input.shopId,
        invoice_id: invoiceId,
        product_id: oi.product_id,
        description: oi.product_name,
        unit: oi.unit,
        quantity: oi.quantity,
        unit_price: oi.unit_price,
        discount_percent: 0,
        discount_amount: 0,
        tax_rate: 0,
        tax_amount: 0,
        line_total: oi.line_total,
        created_at: now,
      }))
    );
    ds.customerLedger.push({
      id: randomUUID(),
      shop_id: input.shopId,
      customer_id: customer.id,
      entry_date: now,
      entry_type: "invoice_debit",
      reference_type: "invoice",
      reference_id: invoiceId,
      reference_number: invoiceNumber,
      debit: totalAmount,
      credit: 0,
      description: `Invoice ${invoiceNumber} (${orderNumber})`,
      created_by: null,
      created_at: now,
    });
    if (paymentId && paidAmount > 0) {
      ds.customerLedger.push({
        id: randomUUID(),
        shop_id: input.shopId,
        customer_id: customer.id,
        entry_date: now,
        entry_type: "payment_credit",
        reference_type: "payment",
        reference_id: paymentId,
        reference_number: invoiceNumber,
        debit: 0,
        credit: paidAmount,
        description: `Payment (${input.paymentMethod || "cash"}) for ${invoiceNumber}`,
        created_by: null,
        created_at: now,
      });
    }

    const custBal = computeCustomerBalances(ds).find((b) => b.id === customer.id);

    const result: CreateOrderResult = {
      customerId: customer.id,
      orderId,
      orderNumber,
      invoiceId,
      invoiceNumber,
      paymentId,
      totalAmount,
      paidAmount,
      invoiceStatus,
      items: orderItems.map((i) => ({
        productId: i.product_id,
        productName: i.product_name,
        unit: i.unit,
        quantity: i.quantity,
        unitPrice: i.unit_price,
        lineTotal: i.line_total,
      })),
      customerOutstanding: custBal?.outstanding_balance ?? Math.max(totalAmount - paidAmount, 0),
    };

    if (input.idempotencyKey) {
      const payloadHash = computePayloadHash({
        shopId: input.shopId,
        customerId: input.customerId ?? null,
        newCustomerName: input.customerId ? null : input.newCustomerName?.trim().toLowerCase() || null,
        items: input.items,
        paymentAmount: Number((input.paymentAmount ?? 0).toFixed(2)),
        paymentMethod: input.paymentMethod ?? "cash",
      });
      saveLocalIdempotency(ds, input.idempotencyKey, "order.create", payloadHash, result);
    }

    return result;
  }

  const db = getAdmin();
  const { data, error } = await db.rpc(input.items.some(i => i.expected) ? "create_quoted_order_tx" : "create_order_tx", {
    p_shop_id: input.shopId,
    p_customer_id: input.customerId || null,
    p_items: input.items.map((i) => ({ product_id: i.productId, quantity: i.quantity,
      expected_price: i.expected?.price, expected_unit: i.expected?.unit, expected_name: i.expected?.name })),
    p_payment_amount: input.paymentAmount ?? 0,
    p_payment_method: input.paymentMethod ?? "cash",
    p_delivery_date: input.deliveryDate ?? businessDate(),
    p_notes: input.notes ?? null,
    p_source: input.source ?? "chat",
    p_idempotency_key: input.idempotencyKey ?? null,
    p_new_customer_name: input.customerId ? null : (input.newCustomerName?.trim() || null),
  });

  if (error) {
    if (error.message.includes("prices changed")) throw new DhandlyError(error.message, "CONFLICT");
    if (error.message.includes("Insufficient stock")) {
      throw new DhandlyError(error.message, "INSUFFICIENT_STOCK");
    }
    if (
      error.message.includes("Idempotency conflict") ||
      error.message.includes("already used for operation") ||
      error.message.includes("Concurrent duplicate")
    ) {
      throw new DhandlyError(error.message, "CONFLICT");
    }
    if (error.message.toLowerCase().includes("not found")) {
      throw new DhandlyError(error.message, "NOT_FOUND");
    }
    if (
      error.message.includes("invalid input syntax for type uuid") ||
      error.message.includes("required") ||
      error.message.includes("must be positive") ||
      error.message.includes("exceeds order total")
    ) {
      throw new DhandlyError(error.message, "VALIDATION");
    }
    throw new Error(error.message);
  }

  const effectiveCustomerId = (data.customer_id as string | undefined) || input.customerId!;

  const { data: orderItemsRows } = await db
    .from("order_items")
    .select("*")
    .eq("order_id", data.order_id);

  const { data: balRow } = await db
    .from("customer_balances_v")
    .select("outstanding_balance")
    .eq("shop_id", input.shopId)
    .eq("customer_id", effectiveCustomerId)
    .maybeSingle();

  return {
    customerId: effectiveCustomerId,
    orderId: data.order_id,
    orderNumber: data.order_number,
    invoiceId: data.invoice_id,
    invoiceNumber: data.invoice_number,
    paymentId: data.payment_id,
    totalAmount: Number(data.total_amount),
    paidAmount: Number(data.paid_amount),
    invoiceStatus: data.invoice_status,
    idempotentReplay: Boolean(data.idempotent_replay),
    items: (orderItemsRows || []).map((r) => ({
      productId: r.product_id,
      productName: r.product_name,
      unit: r.unit,
      quantity: Number(r.quantity),
      unitPrice: Number(r.unit_price),
      lineTotal: Number(r.line_total),
    })),
    customerOutstanding: Number(balRow?.outstanding_balance ?? 0),
  };
}

export async function recordPayment(input: {
  shopId: string;
  customerId: string;
  amount: number;
  method?: "cash" | "upi" | "bank_transfer" | "card" | "other";
  invoiceId?: string;
  notes?: string;
  idempotencyKey?: string;
}): Promise<{ payment: Payment; customerOutstanding: number; idempotentReplay?: boolean }> {
  if (input.amount <= 0) {
    throw new DhandlyError("Payment amount must be greater than zero", "VALIDATION");
  }
  if (!input.idempotencyKey || !input.idempotencyKey.trim()) {
    throw new DhandlyError("Idempotency key is required for payment recording", "VALIDATION");
  }

  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(input.shopId);
    const payloadHash = computePayloadHash({
      shopId: input.shopId,
      customerId: input.customerId,
      amount: Number(input.amount.toFixed(2)),
      method: input.method ?? "cash",
      invoiceId: input.invoiceId ?? null,
    });
    const replayed = checkLocalIdempotency<{ payment: Payment; customerOutstanding: number }>(
      ds,
      input.idempotencyKey,
      "payment.record",
      payloadHash
    );
    if (replayed) return replayed;

    const customer = ds.customers.find((c) => c.id === input.customerId);
    if (!customer) throw new DhandlyError("Customer not found in shop", "NOT_FOUND");

    const now = new Date().toISOString();
    const payment: Payment = {
      id: randomUUID(),
      shop_id: input.shopId,
      customer_id: customer.id,
      customer_name: customer.name,
      invoice_id: input.invoiceId || null,
      order_id: null,
      amount: Number(input.amount.toFixed(2)),
      method: input.method || "cash",
      reference: null,
      notes: input.notes || "Customer payment recorded",
      paid_at: now,
      created_at: now,
    };
    ds.payments.unshift(payment);
    ds.customerLedger.push({
      id: randomUUID(),
      shop_id: input.shopId,
      customer_id: customer.id,
      entry_date: now,
      entry_type: "payment_credit",
      reference_type: "payment",
      reference_id: payment.id,
      reference_number: payment.reference || "PAYMENT",
      debit: 0,
      credit: payment.amount,
      description: payment.notes || `Payment (${payment.method})`,
      created_by: null,
      created_at: now,
    });

    // Apply payment to open invoices FIFO
    let remainingToApply = payment.amount;
    const openInvoices = ds.invoices
      .filter(
        (inv) =>
          inv.customer_id === customer.id &&
          inv.status !== "paid" &&
          inv.status !== "void" &&
          inv.status !== "cancelled"
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    for (const inv of openInvoices) {
      if (remainingToApply <= 0) break;
      const due = Math.max(inv.total_amount - inv.paid_amount, 0);
      const applied = Math.min(due, remainingToApply);
      inv.paid_amount = Number((inv.paid_amount + applied).toFixed(2));
      inv.status = inv.paid_amount >= inv.total_amount ? "paid" : "partial";
      inv.updated_at = now;
      remainingToApply = Number((remainingToApply - applied).toFixed(2));
    }

    const custBal = computeCustomerBalances(ds).find((b) => b.id === customer.id);
    const res = {
      payment,
      customerOutstanding: custBal?.outstanding_balance ?? 0,
    };

    if (input.idempotencyKey) {
      saveLocalIdempotency(ds, input.idempotencyKey, "payment.record", payloadHash, res);
    }
    return res;
  }

  const db = getAdmin();
  const { data: rpcData, error: rpcError } = await db.rpc("record_payment_tx", {
    p_shop_id: input.shopId,
    p_customer_id: input.customerId,
    p_amount: input.amount,
    p_method: input.method ?? "cash",
    p_invoice_id: input.invoiceId ?? null,
    p_notes: input.notes ?? null,
    p_idempotency_key: input.idempotencyKey ?? null,
  });

  if (!rpcError && rpcData) {
    const parsed = rpcData as { payment: Payment; customerOutstanding: number; idempotentReplay?: boolean };
    return {
      payment: { ...parsed.payment, amount: Number(parsed.payment.amount) },
      customerOutstanding: Number(parsed.customerOutstanding ?? 0),
      idempotentReplay: Boolean(parsed.idempotentReplay),
    };
  }

  // Fail closed when atomic payment RPC is not yet deployed in Supabase
  const missingRpc =
    rpcError?.code === "PGRST202" ||
    rpcError?.message?.includes("record_payment_tx");
  if (missingRpc) {
    throw new DhandlyError(
      "Database migration 0004 (record_payment_tx) is required for atomic payment recording.",
      "CONFIG_ERROR"
    );
  }
  if (rpcError) {
    if (rpcError.message.includes("not found")) {
      throw new DhandlyError(rpcError.message, "NOT_FOUND");
    }
    if (rpcError.message.includes("Idempotency conflict") || rpcError.message.includes("already used for operation")) {
      throw new DhandlyError(rpcError.message, "CONFLICT");
    }
    throw new DhandlyError(rpcError.message, "VALIDATION");
  }

  throw new DhandlyError("Payment RPC returned no data.", "CONFIG_ERROR");
}

export interface PaymentCorrectionResult {
  adjustmentPayment: Payment;
  oldAmount: number;
  newAmount: number;
  deltaAmount: number;
  customerOutstanding: number;
  advanceBalance: number;
  idempotentReplay?: boolean;
}

export async function correctPaymentAmount(input: {
  shopId: string;
  customerId: string;
  paymentId: string;
  newAmount: number;
  reason?: string;
  idempotencyKey?: string;
}): Promise<PaymentCorrectionResult> {
  if (input.newAmount < 0) {
    throw new DhandlyError("Corrected payment amount cannot be negative", "VALIDATION");
  }
  if (!input.idempotencyKey || !input.idempotencyKey.trim()) {
    throw new DhandlyError("Idempotency key is required for payment correction", "VALIDATION");
  }

  const roundedNew = Number(input.newAmount.toFixed(2));

  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(input.shopId);
    const payloadHash = computePayloadHash({
      shopId: input.shopId,
      customerId: input.customerId,
      paymentId: input.paymentId,
      newAmount: roundedNew,
    });
    const replayed = checkLocalIdempotency<PaymentCorrectionResult>(
      ds,
      input.idempotencyKey,
      "payment.correct",
      payloadHash
    );
    if (replayed) return replayed;

    const customer = ds.customers.find((c) => c.id === input.customerId);
    if (!customer) throw new DhandlyError("Customer not found in shop", "NOT_FOUND");

    const orig = ds.payments.find(
      (p) =>
        p.id === input.paymentId &&
        p.customer_id === customer.id &&
        !p.is_reversal &&
        !p.reversed_payment_id
    );
    if (!orig) throw new DhandlyError("Original payment not found for customer", "NOT_FOUND");

    const priorAdjustments = ds.payments
      .filter(
        (p) =>
          p.customer_id === customer.id &&
          p.id !== orig.id &&
          (p.reversed_payment_id === orig.id || p.reference === orig.id)
      )
      .reduce((sum, p) => sum + (p.is_reversal ? -p.amount : p.amount), 0);

    const effectiveOld = Number((orig.amount + priorAdjustments).toFixed(2));
    if (effectiveOld <= 0 && roundedNew <= 0) {
      throw new DhandlyError("Payment is already fully reversed (effective amount is 0)", "VALIDATION");
    }

    const delta = Number((roundedNew - effectiveOld).toFixed(2));
    if (Math.abs(delta) < 0.01) {
      throw new DhandlyError(
        `Corrected payment amount matches the current effective payment amount (₹${effectiveOld})`,
        "VALIDATION"
      );
    }

    const now = new Date().toISOString();
    const isReversal = delta < 0;
    const absDelta = Number(Math.abs(delta).toFixed(2));

    const adjustmentPayment: Payment = {
      id: randomUUID(),
      shop_id: input.shopId,
      customer_id: customer.id,
      customer_name: customer.name,
      invoice_id: orig.invoice_id || null,
      order_id: orig.order_id || null,
      amount: absDelta,
      method: orig.method,
      reference: orig.id,
      reversed_payment_id: orig.id,
      notes: input.reason || `Payment correction (${effectiveOld} -> ${roundedNew})`,
      paid_at: now,
      created_at: now,
      is_reversal: isReversal,
    };
    ds.payments.unshift(adjustmentPayment);

    ds.customerLedger.push({
      id: randomUUID(),
      shop_id: input.shopId,
      customer_id: customer.id,
      entry_date: now,
      entry_type: isReversal ? "payment_reversal" : "payment_credit",
      reference_type: "payment",
      reference_id: adjustmentPayment.id,
      reference_number: orig.reference || "PAYMENT-CORRECTION",
      debit: isReversal ? absDelta : 0,
      credit: isReversal ? 0 : absDelta,
      description:
        input.reason ||
        `Payment correction from ₹${effectiveOld} to ₹${roundedNew}`,
      created_by: null,
      created_at: now,
    });

    if (isReversal) {
      let remainingToUnapply = absDelta;
      const paidInvoices = ds.invoices
        .filter(
          (inv) =>
            inv.customer_id === customer.id &&
            inv.paid_amount > 0 &&
            inv.status !== "void" &&
            inv.status !== "cancelled"
        )
        .sort((a, b) => {
          if (orig.invoice_id) {
            if (a.id === orig.invoice_id) return -1;
            if (b.id === orig.invoice_id) return 1;
          }
          return b.created_at.localeCompare(a.created_at);
        });
      for (const inv of paidInvoices) {
        if (remainingToUnapply <= 0) break;
        const reduce = Math.min(inv.paid_amount, remainingToUnapply);
        inv.paid_amount = Number((inv.paid_amount - reduce).toFixed(2));
        const settled = inv.paid_amount + (inv.advance_used ?? 0);
        inv.status =
          settled <= 0
            ? "unpaid"
            : settled >= inv.total_amount
              ? "paid"
              : "partial";
        inv.updated_at = now;
        remainingToUnapply = Number((remainingToUnapply - reduce).toFixed(2));
      }
    } else {
      let remainingToApply = absDelta;
      const openInvoices = ds.invoices
        .filter(
          (inv) =>
            inv.customer_id === customer.id &&
            inv.status !== "paid" &&
            inv.status !== "void" &&
            inv.status !== "cancelled"
        )
        .sort((a, b) => {
          if (orig.invoice_id) {
            if (a.id === orig.invoice_id) return -1;
            if (b.id === orig.invoice_id) return 1;
          }
          return a.created_at.localeCompare(b.created_at);
        });
      for (const inv of openInvoices) {
        if (remainingToApply <= 0) break;
        const due = Math.max(inv.total_amount - (inv.paid_amount + (inv.advance_used ?? 0)), 0);
        const applied = Math.min(due, remainingToApply);
        inv.paid_amount = Number((inv.paid_amount + applied).toFixed(2));
        const settled = inv.paid_amount + (inv.advance_used ?? 0);
        inv.status = settled >= inv.total_amount ? "paid" : "partial";
        inv.updated_at = now;
        remainingToApply = Number((remainingToApply - applied).toFixed(2));
      }
    }

    const custBal = computeCustomerBalances(ds).find((b) => b.id === customer.id);
    const res: PaymentCorrectionResult = {
      adjustmentPayment,
      oldAmount: effectiveOld,
      newAmount: roundedNew,
      deltaAmount: delta,
      customerOutstanding: custBal?.outstanding_balance ?? 0,
      advanceBalance: custBal?.advance_balance ?? 0,
    };

    if (input.idempotencyKey) {
      saveLocalIdempotency(ds, input.idempotencyKey, "payment.correct", payloadHash, res);
    }
    return res;
  }

  const db = getAdmin();
  const { data: rpcData, error: rpcError } = await db.rpc("correct_payment_tx", {
    p_shop_id: input.shopId,
    p_customer_id: input.customerId,
    p_payment_id: input.paymentId,
    p_new_amount: roundedNew,
    p_reason: input.reason ?? null,
    p_idempotency_key: input.idempotencyKey,
  });

  if (!rpcError && rpcData) {
    const parsed = rpcData as PaymentCorrectionResult;
    return {
      adjustmentPayment: {
        ...parsed.adjustmentPayment,
        amount: Number(parsed.adjustmentPayment.amount),
      },
      oldAmount: Number(parsed.oldAmount),
      newAmount: Number(parsed.newAmount),
      deltaAmount: Number(parsed.deltaAmount),
      customerOutstanding: Number(parsed.customerOutstanding ?? 0),
      advanceBalance: Number(parsed.advanceBalance ?? 0),
      idempotentReplay: Boolean(parsed.idempotentReplay),
    };
  }

  const missingRpc =
    rpcError?.code === "PGRST202" ||
    rpcError?.message?.includes("correct_payment_tx");
  if (missingRpc) {
    throw new DhandlyError(
      "Database migration 0009 (correct_payment_tx) is required for atomic payment correction.",
      "CONFIG_ERROR"
    );
  }
  if (rpcError) {
    if (rpcError.message.toLowerCase().includes("not found")) {
      throw new DhandlyError(rpcError.message, "NOT_FOUND");
    }
    if (
      rpcError.message.includes("Idempotency conflict") ||
      rpcError.message.includes("already used for operation") ||
      rpcError.message.includes("Concurrent duplicate")
    ) {
      throw new DhandlyError(rpcError.message, "CONFLICT");
    }
    throw new DhandlyError(rpcError.message, "VALIDATION");
  }

  throw new DhandlyError("Payment correction RPC returned no data.", "CONFIG_ERROR");
}

export interface OrderCorrectionResult {
  orderId: string;
  orderNumber: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  productId: string;
  productName: string;
  oldQuantity: number;
  newQuantity: number;
  removed?: boolean;
  oldTotal: number;
  newTotal: number;
  stockDelta: number;
  customerOutstanding: number;
  idempotentReplay?: boolean;
}

export async function correctOrderItemQuantity(input: {
  shopId: string;
  orderId: string;
  productId: string;
  newQuantity: number;
  reason?: string;
  idempotencyKey?: string;
}): Promise<OrderCorrectionResult> {
  if (input.newQuantity < 0) {
    throw new DhandlyError("Corrected quantity cannot be negative", "VALIDATION");
  }
  if (!input.idempotencyKey || !input.idempotencyKey.trim()) {
    throw new DhandlyError("Idempotency key is required for order correction", "VALIDATION");
  }

  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(input.shopId);
    const payloadHash = computePayloadHash({
      shopId: input.shopId,
      orderId: input.orderId,
      productId: input.productId,
      newQuantity: Number(input.newQuantity.toFixed(3)),
    });
    const replayed = checkLocalIdempotency<OrderCorrectionResult>(
      ds,
      input.idempotencyKey,
      "order.correct",
      payloadHash
    );
    if (replayed) return replayed;
    const order = ds.orders.find((o) => o.id === input.orderId);
    if (!order) throw new DhandlyError("Order not found in shop", "NOT_FOUND");
    if (order.status === "cancelled") {
      throw new DhandlyError("Cannot correct a cancelled order", "VALIDATION");
    }

    const orderItemsForOrder = ds.orderItems.filter((oi) => oi.order_id === order.id);
    const item = orderItemsForOrder.find((oi) => oi.product_id === input.productId);
    if (!item) throw new DhandlyError("Product not found in order", "NOT_FOUND");

    const removed = input.newQuantity === 0;
    if (removed && orderItemsForOrder.length <= 1) {
      throw new DhandlyError(
        "Cannot remove the only item in an order. Cancel the order/invoice instead.",
        "VALIDATION"
      );
    }

    const product = ds.products.find((p) => p.id === input.productId);
    if (!product) throw new DhandlyError("Product not found in shop", "NOT_FOUND");

    const qtyDelta = Number((input.newQuantity - item.quantity).toFixed(3));
    if (qtyDelta === 0) {
      throw new DhandlyError("New quantity matches existing quantity", "VALIDATION");
    }
    if (qtyDelta > 0 && product.stock_qty < qtyDelta) {
      throw new DhandlyError(
        `Insufficient stock for ${product.name} (available: ${product.stock_qty}, additional needed: ${qtyDelta})`,
        "INSUFFICIENT_STOCK"
      );
    }

    const now = new Date().toISOString();
    const oldQuantity = item.quantity;
    const oldSubtotal = order.subtotal;
    const oldTotal = order.total_amount;
    if (removed) {
      const idx = ds.orderItems.indexOf(item);
      if (idx >= 0) ds.orderItems.splice(idx, 1);
    } else {
      item.quantity = input.newQuantity;
      item.line_total = Number((input.newQuantity * item.unit_price).toFixed(2));
    }

    const newSubtotal = Number(
      ds.orderItems
        .filter((oi) => oi.order_id === order.id)
        .reduce((sum, oi) => sum + oi.line_total, 0)
        .toFixed(2)
    );
    const newOrderTax =
      oldSubtotal > 0 && order.tax_amount > 0
        ? Number((newSubtotal * (order.tax_amount / oldSubtotal)).toFixed(2))
        : order.tax_amount;
    const newOrderDiscount = Math.min(order.discount_amount, newSubtotal);
    const newTotal = Math.max(
      Number((newSubtotal + newOrderTax - newOrderDiscount).toFixed(2)),
      0
    );
    order.subtotal = newSubtotal;
    order.tax_amount = newOrderTax;
    order.discount_amount = newOrderDiscount;
    order.total_amount = newTotal;
    order.updated_at = now;

    const invoice = ds.invoices.find((inv) => inv.order_id === order.id) || null;
    const oldInvTotal = invoice ? invoice.total_amount : oldTotal;
    let newInvTotal = newTotal;
    if (invoice) {
      if (removed) {
        const invIdx = ds.invoiceItems.findIndex(
          (ii) => ii.invoice_id === invoice.id && ii.product_id === input.productId
        );
        if (invIdx >= 0) ds.invoiceItems.splice(invIdx, 1);
      } else {
        const targetInvItem = ds.invoiceItems.find(
          (ii) => ii.invoice_id === invoice.id && ii.product_id === input.productId
        );
        if (targetInvItem) {
          targetInvItem.quantity = input.newQuantity;
          const gross = Number((input.newQuantity * targetInvItem.unit_price).toFixed(2));
          const discPct = targetInvItem.discount_percent ?? 0;
          const itemDisc = Number(((gross * discPct) / 100).toFixed(2));
          const taxable = Math.max(0, Number((gross - itemDisc).toFixed(2)));
          const taxRate = targetInvItem.tax_rate ?? 0;
          const itemTax = Number(((taxable * taxRate) / 100).toFixed(2));
          targetInvItem.discount_amount = itemDisc;
          targetInvItem.tax_amount = itemTax;
          targetInvItem.line_total = Number((taxable + itemTax).toFixed(2));
        }
      }

      const invItems = ds.invoiceItems.filter((ii) => ii.invoice_id === invoice.id);
      const invSubtotal =
        invItems.length > 0
          ? Number(
              invItems
                .reduce((sum, ii) => {
                  const g = Number((ii.quantity * ii.unit_price).toFixed(2));
                  return sum + Math.max(0, g - (ii.discount_amount ?? 0));
                }, 0)
                .toFixed(2)
            )
          : newSubtotal;
      const itemTaxSum = Number(
        invItems.reduce((sum, ii) => sum + (ii.tax_amount ?? 0), 0).toFixed(2)
      );
      const oldInvSubtotal = invoice.subtotal;
      const newInvTax =
        itemTaxSum > 0
          ? itemTaxSum
          : oldInvSubtotal > 0 && invoice.tax_amount > 0
            ? Number((invSubtotal * (invoice.tax_amount / oldInvSubtotal)).toFixed(2))
            : invoice.tax_amount;
      const newInvDiscount = Math.min(invoice.discount_amount, invSubtotal);
      const charges = invoice.additional_charges ?? 0;
      const advUsed = invoice.advance_used ?? 0;
      newInvTotal = Math.max(
        Number((invSubtotal - newInvDiscount + newInvTax + charges).toFixed(2)),
        0
      );
      const settled = invoice.paid_amount + advUsed;
      invoice.subtotal = invSubtotal;
      invoice.tax_amount = newInvTax;
      invoice.discount_amount = newInvDiscount;
      invoice.total_amount = newInvTotal;
      invoice.status =
        settled >= newInvTotal
          ? "paid"
          : settled > 0
            ? "partial"
            : "unpaid";
      invoice.updated_at = now;
    }

    product.stock_qty = Number((product.stock_qty - qtyDelta).toFixed(3));
    product.updated_at = now;

    ds.stockMovements.push({
      id: randomUUID(),
      shop_id: input.shopId,
      product_id: product.id,
      movement_type: "adjustment",
      quantity_delta: -qtyDelta,
      balance_after: product.stock_qty,
      reference_type: "order",
      reference_id: order.id,
      notes:
        input.reason ||
        (removed
          ? `Removed item from ${order.order_number}`
          : `Order quantity correction: ${order.order_number}`),
      created_at: now,
    });

    const totalDelta = Number((newInvTotal - oldInvTotal).toFixed(2));
    if (totalDelta !== 0) {
      ds.customerLedger.push({
        id: randomUUID(),
        shop_id: input.shopId,
        customer_id: order.customer_id,
        entry_date: now,
        entry_type: "manual_adjustment",
        reference_type: "order",
        reference_id: order.id,
        reference_number: order.order_number,
        debit: totalDelta > 0 ? totalDelta : 0,
        credit: totalDelta < 0 ? Math.abs(totalDelta) : 0,
        description: `${
          input.reason || (removed ? "Removed item from order" : "Order quantity correction")
        }: ${product.name} ${oldQuantity} -> ${input.newQuantity}`,
        created_by: null,
        created_at: now,
      });
    }

    const custBal = computeCustomerBalances(ds).find((b) => b.id === order.customer_id);
    const result: OrderCorrectionResult = {
      orderId: order.id,
      orderNumber: order.order_number,
      invoiceId: invoice?.id || null,
      invoiceNumber: invoice?.invoice_number || null,
      productId: product.id,
      productName: product.name,
      oldQuantity,
      newQuantity: input.newQuantity,
      removed,
      oldTotal: oldInvTotal,
      newTotal: newInvTotal,
      stockDelta: -qtyDelta,
      customerOutstanding: custBal?.outstanding_balance ?? 0,
    };
    saveLocalIdempotency(ds, input.idempotencyKey, "order.correct", payloadHash, result);
    return result;
  }

  const db = getAdmin();
  const { data, error } = await db.rpc("correct_order_item_tx", {
    p_shop_id: input.shopId,
    p_order_id: input.orderId,
    p_product_id: input.productId,
    p_new_quantity: input.newQuantity,
    p_reason: input.reason ?? "Order quantity correction",
    p_idempotency_key: input.idempotencyKey,
  });
  if (error) {
    if (error.message.includes("not found")) {
      throw new DhandlyError(error.message, "NOT_FOUND");
    }
    if (error.message.includes("Idempotency conflict") || error.message.includes("already used for operation")) {
      throw new DhandlyError(error.message, "CONFLICT");
    }
    throw new DhandlyError(error.message, "VALIDATION");
  }
  return data as OrderCorrectionResult;
}

export interface AddOrderItemInput {
  shopId: string;
  orderId?: string;
  invoiceId?: string;
  productId: string;
  quantity: number;
  reason?: string;
  idempotencyKey?: string;
}

export interface AddOrderItemResult {
  orderId: string | null;
  orderNumber: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  productId: string;
  productName: string;
  addedQuantity: number;
  newItemQuantity: number;
  oldTotal: number;
  newTotal: number;
  stockDelta: number;
  customerOutstanding: number;
  idempotentReplay?: boolean;
}

export async function addOrderItem(input: AddOrderItemInput): Promise<AddOrderItemResult> {
  if (!input.orderId && !input.invoiceId) {
    throw new DhandlyError("Order ID or Invoice ID is required", "VALIDATION");
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new DhandlyError("Added quantity must be greater than zero", "VALIDATION");
  }
  if (!input.idempotencyKey || !input.idempotencyKey.trim()) {
    throw new DhandlyError("Idempotency key is required for adding order items", "VALIDATION");
  }

  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(input.shopId);
    const payloadHash = computePayloadHash({
      shopId: input.shopId,
      orderId: input.orderId ?? null,
      invoiceId: input.invoiceId ?? null,
      productId: input.productId,
      quantity: Number(input.quantity.toFixed(3)),
    });
    const replayed = checkLocalIdempotency<AddOrderItemResult>(
      ds,
      input.idempotencyKey,
      "order.add_item",
      payloadHash
    );
    if (replayed) return replayed;

    let order = input.orderId ? ds.orders.find((o) => o.id === input.orderId) : undefined;
    if (input.orderId && !order) throw new DhandlyError("Order not found in shop", "NOT_FOUND");

    const invoice = input.invoiceId
      ? ds.invoices.find((i) => i.id === input.invoiceId)
      : order
        ? ds.invoices.find((i) => i.order_id === order!.id)
        : undefined;
    if (input.invoiceId && !invoice) throw new DhandlyError("Invoice not found in shop", "NOT_FOUND");
    if (!order && invoice?.order_id) {
      order = ds.orders.find((o) => o.id === invoice.order_id);
    }

    if (order && order.status === "cancelled") {
      throw new DhandlyError("Cannot add items to a cancelled order", "CONFLICT");
    }
    if (invoice && (invoice.status === "cancelled" || invoice.status === "void")) {
      throw new DhandlyError("Cannot add items to a cancelled or void invoice", "CONFLICT");
    }

    const product = ds.products.find((p) => p.id === input.productId);
    if (!product) throw new DhandlyError("Product not found in shop", "NOT_FOUND");
    if (product.stock_qty < input.quantity) {
      throw new DhandlyError(
        `Insufficient stock for ${product.name} (available: ${product.stock_qty} ${product.unit}, requested: ${input.quantity} ${product.unit})`,
        "INSUFFICIENT_STOCK"
      );
    }

    const now = new Date().toISOString();
    const customerId = order?.customer_id || invoice!.customer_id;
    const refType: "order" | "invoice" = order ? "order" : "invoice";
    const refId = order ? order.id : invoice!.id;
    const refNumber = order ? order.order_number : invoice!.invoice_number;

    const oldOrderTotal = order?.total_amount ?? 0;
    let newOrderTotal = oldOrderTotal;
    let newItemQty = Number(input.quantity.toFixed(3));

    if (order) {
      const existingOrderItem = ds.orderItems.find(
        (oi) => oi.order_id === order!.id && oi.product_id === product.id
      );
      if (existingOrderItem) {
        newItemQty = Number((existingOrderItem.quantity + input.quantity).toFixed(3));
        existingOrderItem.quantity = newItemQty;
        existingOrderItem.line_total = Number((newItemQty * existingOrderItem.unit_price).toFixed(2));
      } else {
        ds.orderItems.push({
          id: randomUUID(),
          shop_id: input.shopId,
          order_id: order.id,
          product_id: product.id,
          product_name: product.name,
          unit: product.unit,
          quantity: newItemQty,
          unit_price: product.price,
          line_total: Number((newItemQty * product.price).toFixed(2)),
          created_at: now,
        });
      }

      const orderItems = ds.orderItems.filter((oi) => oi.order_id === order!.id);
      const oldOrderSubtotal = order.subtotal;
      const newOrderSubtotal = Number(
        orderItems.reduce((sum, oi) => sum + oi.line_total, 0).toFixed(2)
      );
      const newOrderTax =
        oldOrderSubtotal > 0 && order.tax_amount > 0
          ? Number((newOrderSubtotal * (order.tax_amount / oldOrderSubtotal)).toFixed(2))
          : order.tax_amount;
      const newOrderDiscount = Math.min(order.discount_amount, newOrderSubtotal);
      newOrderTotal = Math.max(
        Number((newOrderSubtotal + newOrderTax - newOrderDiscount).toFixed(2)),
        0
      );
      order.subtotal = newOrderSubtotal;
      order.tax_amount = newOrderTax;
      order.discount_amount = newOrderDiscount;
      order.total_amount = newOrderTotal;
      order.updated_at = now;
    }

    const oldInvTotal = invoice?.total_amount ?? oldOrderTotal;
    let newInvTotal = newOrderTotal;

    if (invoice) {
      const existingInvItem = ds.invoiceItems.find(
        (ii) => ii.invoice_id === invoice.id && ii.product_id === product.id
      );
      if (existingInvItem) {
        newItemQty = Number((existingInvItem.quantity + input.quantity).toFixed(3));
        existingInvItem.quantity = newItemQty;
      } else {
        ds.invoiceItems.push({
          id: randomUUID(),
          shop_id: input.shopId,
          invoice_id: invoice.id,
          product_id: product.id,
          description: product.name,
          unit: product.unit,
          quantity: newItemQty,
          unit_price: product.price,
          discount_percent: 0,
          discount_amount: 0,
          tax_rate: product.tax_rate ?? 0,
          tax_amount: 0,
          line_total: 0,
          created_at: now,
        });
      }

      const invItems = ds.invoiceItems.filter((ii) => ii.invoice_id === invoice.id);
      const calc = calculateInvoice({
        items: invItems.map((ii) => ({
          productId: ii.product_id || product.id,
          productName: ii.description,
          unit: ii.unit,
          quantity: ii.quantity,
          unitPrice: ii.unit_price,
          discountPercent: ii.discount_percent ?? 0,
          taxRate: ii.tax_rate ?? 0,
        })),
        invoiceDiscountAmount: invoice.discount_amount ?? 0,
        additionalCharges: invoice.additional_charges ?? 0,
        availableAdvance: invoice.advance_used ?? 0,
        useAdvance: (invoice.advance_used ?? 0) > 0,
        requestedAdvanceAmount: invoice.advance_used ?? 0,
        immediatePayment: invoice.paid_amount ?? 0,
      });

      invItems.forEach((ii, idx) => {
        const calcItem = calc.items[idx];
        if (calcItem) {
          ii.discount_amount = calcItem.discountAmount;
          ii.tax_amount = calcItem.taxAmount;
          ii.line_total = calcItem.lineTotal;
        }
      });

      const hasItemTax = calc.items.some((ci) => ci.taxAmount > 0);
      const preservedInvTax =
        !hasItemTax && invoice.subtotal > 0 && invoice.tax_amount > 0
          ? Number((calc.subtotal * (invoice.tax_amount / invoice.subtotal)).toFixed(2))
          : calc.taxAmount;

      newInvTotal = hasItemTax
        ? calc.grandTotal
        : Math.max(
            Number(
              (
                calc.subtotal -
                calc.discountAmount +
                preservedInvTax +
                (invoice.additional_charges ?? 0)
              ).toFixed(2)
            ),
            0
          );

      const settled = (invoice.paid_amount ?? 0) + (invoice.advance_used ?? 0);
      invoice.subtotal = calc.subtotal;
      invoice.tax_amount = preservedInvTax;
      invoice.discount_amount = calc.discountAmount;
      invoice.total_amount = newInvTotal;
      invoice.status =
        settled >= newInvTotal ? "paid" : settled > 0 ? "partial" : "unpaid";
      invoice.updated_at = now;
    }

    product.stock_qty = Number((product.stock_qty - input.quantity).toFixed(3));
    product.updated_at = now;

    ds.stockMovements.unshift({
      id: randomUUID(),
      shop_id: input.shopId,
      product_id: product.id,
      product_name: product.name,
      movement_type: "sale",
      quantity_delta: -input.quantity,
      balance_after: product.stock_qty,
      reference_type: refType,
      reference_id: refId,
      notes: input.reason || `Added item to ${refNumber}`,
      created_at: now,
    });

    const totalDelta = Number((newInvTotal - oldInvTotal).toFixed(2));
    if (totalDelta !== 0) {
      ds.customerLedger.push({
        id: randomUUID(),
        shop_id: input.shopId,
        customer_id: customerId,
        entry_date: now,
        entry_type: "manual_adjustment",
        reference_type: refType,
        reference_id: refId,
        reference_number: refNumber,
        debit: totalDelta > 0 ? totalDelta : 0,
        credit: totalDelta < 0 ? Math.abs(totalDelta) : 0,
        description: `${input.reason || "Added item"}: +${input.quantity} ${product.unit} ${product.name}`,
        created_by: null,
        created_at: now,
      });
    }

    const custBal = computeCustomerBalances(ds).find((b) => b.id === customerId);
    const result: AddOrderItemResult = {
      orderId: order?.id || null,
      orderNumber: order?.order_number || null,
      invoiceId: invoice?.id || null,
      invoiceNumber: invoice?.invoice_number || null,
      productId: product.id,
      productName: product.name,
      addedQuantity: Number(input.quantity.toFixed(3)),
      newItemQuantity: newItemQty,
      oldTotal: oldInvTotal,
      newTotal: newInvTotal,
      stockDelta: -Number(input.quantity.toFixed(3)),
      customerOutstanding: custBal?.outstanding_balance ?? 0,
      idempotentReplay: false,
    };
    saveLocalIdempotency(ds, input.idempotencyKey, "order.add_item", payloadHash, result);
    return result;
  }

  const db = getAdmin();
  const { data, error } = await db.rpc("add_order_item_tx", {
    p_shop_id: input.shopId,
    p_order_id: input.orderId ?? null,
    p_product_id: input.productId,
    p_quantity: input.quantity,
    p_reason: input.reason ?? "Added item to order",
    p_idempotency_key: input.idempotencyKey,
    p_invoice_id: input.invoiceId ?? null,
  });
  if (error) {
    if (error.message.includes("not found")) {
      throw new DhandlyError(error.message, "NOT_FOUND");
    }
    if (error.message.includes("Insufficient stock")) {
      throw new DhandlyError(error.message, "INSUFFICIENT_STOCK");
    }
    if (
      error.message.includes("Idempotency conflict") ||
      error.message.includes("already used for operation") ||
      error.message.includes("cancelled") ||
      error.message.includes("Concurrent duplicate")
    ) {
      throw new DhandlyError(error.message, "CONFLICT");
    }
    throw new DhandlyError(error.message, "VALIDATION");
  }
  return data as AddOrderItemResult;
}

export async function listOrders(shopId: string, customerId?: string): Promise<Order[]> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    const custMap = new Map(ds.customers.map((c) => [c.id, c.name]));
    return ds.orders
      .filter((o) => !customerId || o.customer_id === customerId)
      .map((o) => ({
        ...o,
        customer_name: custMap.get(o.customer_id) || o.customer_name,
        items: ds.orderItems.filter((oi) => oi.order_id === o.id),
      }));
  }

  const db = getAdmin();
  let req = db
    .from("orders")
    .select("*, customers(name), order_items(*)")
    .eq("shop_id", shopId)
    .order("created_at", { ascending: false });
  if (customerId) req = req.eq("customer_id", customerId);
  const { data, error } = await req;
  if (error) throw new Error(error.message);

  return (data || []).map((o) => ({
    ...o,
    customer_name: (o.customers as { name?: string } | null)?.name,
    subtotal: Number(o.subtotal),
    tax_amount: Number(o.tax_amount),
    discount_amount: Number(o.discount_amount),
    total_amount: Number(o.total_amount),
    items: ((o.order_items as OrderItem[]) || []).map((i) => ({
      ...i,
      quantity: Number(i.quantity),
      unit_price: Number(i.unit_price),
      line_total: Number(i.line_total),
    })),
  }));
}

export async function listInvoices(shopId: string, withItems = false): Promise<Invoice[]> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    const custMap = new Map(ds.customers.map((c) => [c.id, c.name]));
    return ds.invoices.map((inv) => ({
      ...inv,
      customer_name: custMap.get(inv.customer_id) || inv.customer_name,
      ...(withItems ? {items: ds.invoiceItems.filter(i => i.invoice_id === inv.id)} : {}),
    }));
  }
  const db = getAdmin();
  const query = db.from("invoices");
  const { data, error } = await (withItems
    ? query.select("*, customers(name), items:invoice_items(*)")
    : query.select("*, customers(name)")).eq("shop_id", shopId).order("created_at", {ascending:false});
  if (error) throw new Error(error.message);
  return (data || []).map((inv) => ({
    ...inv,
    customer_name: (inv.customers as { name?: string } | null)?.name,
    subtotal: Number(inv.subtotal),
    tax_amount: Number(inv.tax_amount),
    discount_amount: Number(inv.discount_amount),
    total_amount: Number(inv.total_amount),
    paid_amount: Number(inv.paid_amount),
  }));
}

export async function listPayments(shopId: string): Promise<Payment[]> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    const custMap = new Map(ds.customers.map((c) => [c.id, c.name]));
    return ds.payments.map((p) => ({
      ...p,
      customer_name: custMap.get(p.customer_id) || p.customer_name,
    }));
  }
  const db = getAdmin();
  const { data, error } = await db
    .from("payments")
    .select("*, customers(name)")
    .eq("shop_id", shopId)
    .order("paid_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map((p) => ({
    ...p,
    customer_name: (p.customers as { name?: string } | null)?.name,
    amount: Number(p.amount),
  }));
}

export async function listStockMovements(shopId: string): Promise<StockMovement[]> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    const prodMap = new Map(ds.products.map((p) => [p.id, p.name]));
    return ds.stockMovements.map((m) => ({
      ...m,
      product_name: prodMap.get(m.product_id) || m.product_name,
    }));
  }
  const db = getAdmin();
  const { data, error } = await db
    .from("stock_movements")
    .select("*, products(name)")
    .eq("shop_id", shopId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data || []).map((m) => ({
    ...m,
    product_name: (m.products as { name?: string } | null)?.name,
    quantity_delta: Number(m.quantity_delta),
    balance_after: Number(m.balance_after),
  }));
}

export async function listExpenses(shopId: string): Promise<Expense[]> {
  if (shouldUseLocalStore()) {
    return getOrCreateShopDataset(shopId).expenses;
  }
  const db = getAdmin();
  const { data, error } = await db
    .from("expenses")
    .select("*")
    .eq("shop_id", shopId)
    .order("expense_date", { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map((e) => ({ ...e, amount: Number(e.amount) }));
}

export async function createExpense(
  shopId: string,
  input: {
    category: string;
    description: string;
    amount: number;
    paymentMethod?: string;
    expenseDate?: string;
    vendor?: string;
    referenceNumber?: string;
    notes?: string;
    idempotencyKey?: string;
  }
): Promise<Expense & { idempotentReplay?: boolean }> {
  if (input.amount <= 0) throw new DhandlyError("Expense amount must be positive", "VALIDATION");
  if (!input.description || !input.description.trim()) {
    throw new DhandlyError("Expense description is required", "VALIDATION");
  }
  if (!input.idempotencyKey || !input.idempotencyKey.trim()) {
    throw new DhandlyError("Idempotency key is required for expense creation", "VALIDATION");
  }

  const today = input.expenseDate || businessDate();
  const category = input.category?.trim() || "general";
  const description = input.description.trim();
  const paymentMethod = input.paymentMethod?.trim() || "cash";
  const amount = Number(input.amount.toFixed(2));
  const vendor = input.vendor?.trim() || null;
  const referenceNumber = input.referenceNumber?.trim() || null;
  const notes = input.notes?.trim() || null;

  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    const payloadHash = computePayloadHash({
      shopId,
      category,
      description,
      amount,
      paymentMethod,
      expenseDate: today,
      vendor,
      referenceNumber,
      notes,
    });
    const replayed = checkLocalIdempotency<Expense & { idempotentReplay?: boolean }>(
      ds,
      input.idempotencyKey,
      "expense.create",
      payloadHash
    );
    if (replayed) return replayed;

    const now = new Date().toISOString();
    const exp: Expense = {
      id: randomUUID(),
      shop_id: shopId,
      category,
      description,
      amount,
      payment_method: paymentMethod,
      expense_date: today,
      vendor,
      reference_number: referenceNumber,
      notes,
      status: "active",
      created_at: now,
      updated_at: now,
    };
    ds.expenses.unshift(exp);
    saveLocalIdempotency(ds, input.idempotencyKey, "expense.create", payloadHash, exp);
    return { ...exp, idempotentReplay: false };
  }

  const db = getAdmin();
  const { data, error } = await db.rpc("create_expense_tx", {
    p_shop_id: shopId,
    p_category: category,
    p_description: description,
    p_amount: amount,
    p_payment_method: paymentMethod,
    p_expense_date: today,
    p_vendor: vendor,
    p_reference_number: referenceNumber,
    p_notes: notes,
    p_idempotency_key: input.idempotencyKey,
  });

  if (error) {
    if (error.message.includes("Idempotency conflict") || error.message.includes("already used for operation")) {
      throw new DhandlyError(error.message, "CONFLICT");
    }
    if (error.message.includes("must be positive") || error.message.includes("required")) {
      throw new DhandlyError(error.message, "VALIDATION");
    }
    throw new Error(error.message);
  }

  const row = (data as { expense: Expense; idempotentReplay?: boolean }).expense;
  return {
    ...row,
    amount: Number(row.amount),
    idempotentReplay: Boolean((data as { idempotentReplay?: boolean }).idempotentReplay),
  };
}

export async function listReminders(shopId: string): Promise<Reminder[]> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    const custMap = new Map(ds.customers.map((c) => [c.id, c.name]));
    return ds.reminders.map((r) => ({ ...r, customer_name: custMap.get(r.customer_id) || r.customer_name }));
  }
  const db = getAdmin();
  const { data, error } = await db
    .from("reminders")
    .select("*, customers(name)")
    .eq("shop_id", shopId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map((r) => ({
    ...r,
    customer_name: (r.customers as { name?: string } | null)?.name,
    amount_due: Number(r.amount_due ?? 0),
  }));
}

export async function createReminder(
  shopId: string,
  input: {
    customerId: string;
    reminderType?: "payment_due" | "delivery" | "promise_followup";
    amountDue: number;
    draftMessage: string;
    dueDate?: string;
  }
): Promise<Reminder> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    const cust = ds.customers.find((c) => c.id === input.customerId);
    const now = new Date().toISOString();
    const reminder: Reminder = {
      id: randomUUID(),
      shop_id: shopId,
      customer_id: input.customerId,
      customer_name: cust?.name,
      reminder_type: input.reminderType || "payment_due",
      due_date: input.dueDate || businessDate(now),
      amount_due: Number(input.amountDue.toFixed(2)),
      draft_message: input.draftMessage,
      status: "draft",
      created_at: now,
      updated_at: now,
    };
    ds.reminders.unshift(reminder);
    return reminder;
  }

  const db = getAdmin();
  const { data, error } = await db
    .from("reminders")
    .insert({
      shop_id: shopId,
      customer_id: input.customerId,
      reminder_type: input.reminderType || "payment_due",
      amount_due: input.amountDue,
      draft_message: input.draftMessage,
      due_date: input.dueDate || businessDate(),
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return { ...data, amount_due: Number(data.amount_due ?? 0) };
}

export async function logActivity(
  shopId: string,
  input: {
    actorUserId?: string | null;
    actionType: string;
    entityType: string;
    entityId?: string | null;
    summary: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    ds.activityLogs.unshift({
      id: randomUUID(),
      shop_id: shopId,
      actor_user_id: input.actorUserId ?? null,
      action_type: input.actionType,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      summary: input.summary,
      metadata: input.metadata || {},
      created_at: new Date().toISOString(),
    });
    return;
  }
  const db = getAdmin();
  await db.from("activity_logs").insert({
    shop_id: shopId,
    actor_user_id: input.actorUserId ?? null,
    action_type: input.actionType,
    entity_type: input.entityType,
    entity_id: input.entityId ?? null,
    summary: input.summary,
    metadata: input.metadata || {},
  });
}

export async function listActivityLogs(shopId: string, limit = 25): Promise<ActivityLog[]> {
  if (shouldUseLocalStore()) {
    return getOrCreateShopDataset(shopId).activityLogs.slice(0, limit);
  }
  const db = getAdmin();
  const { data, error } = await db
    .from("activity_logs")
    .select("*")
    .eq("shop_id", shopId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return data || [];
}

export async function getOrCreateConversation(
  shopId: string,
  userId: string,
  conversationId?: string
): Promise<LocalConversation> {
  if (conversationId !== undefined && conversationId !== "") {
    if (!isValidUuid(conversationId)) {
      throw new DhandlyError("Invalid conversationId format", "VALIDATION");
    }
  }

  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    if (conversationId) {
      const found = ds.conversations.find((c) => c.id === conversationId && c.shop_id === shopId);
      if (!found) {
        throw new DhandlyError("Conversation not found in shop", "NOT_FOUND");
      }
      return found;
    }
    const now = new Date().toISOString();
    const conv: LocalConversation = {
      id: randomUUID(),
      shop_id: shopId,
      user_id: userId,
      title: "Business Assistant",
      created_at: now,
      updated_at: now,
    };
    ds.conversations.unshift(conv);
    return conv;
  }

  const db = getAdmin();
  if (conversationId) {
    const { data, error } = await db
      .from("conversations")
      .select("*")
      .eq("id", conversationId)
      .eq("shop_id", shopId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) {
      throw new DhandlyError("Conversation not found in shop", "NOT_FOUND");
    }
    return data;
  }

  const { data, error } = await db
    .from("conversations")
    .insert({ shop_id: shopId, user_id: userId, title: "Business Assistant" })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function appendChatMessage(
  shopId: string,
  conversationId: string,
  role: "user" | "assistant" | "system" | "tool",
  content: string,
  actionResults?: unknown,
  messageId?: string
): Promise<LocalChatMessage> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    if (messageId) {
      const existing = ds.chatMessages.find(
        (m) => m.id === messageId && m.shop_id === shopId && m.conversation_id === conversationId
      );
      if (existing) return existing;
    }
    const now = new Date().toISOString();
    const msg: LocalChatMessage = {
      id: messageId || randomUUID(),
      shop_id: shopId,
      conversation_id: conversationId,
      role,
      content,
      action_results: actionResults,
      created_at: now,
    };
    ds.chatMessages.push(msg);
    const conv = ds.conversations.find((c) => c.id === conversationId);
    if (conv) {
      conv.updated_at = now;
      ds.conversations.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    }
    return msg;
  }

  const db = getAdmin();
  if (messageId) {
    const { data: existing } = await db
      .from("chat_messages")
      .select("*")
      .eq("id", messageId)
      .eq("shop_id", shopId)
      .eq("conversation_id", conversationId)
      .maybeSingle();
    if (existing) return existing;
  }
  const { data, error } = await db
    .from("chat_messages")
    .insert({
      ...(messageId ? { id: messageId } : {}),
      shop_id: shopId,
      conversation_id: conversationId,
      role,
      content,
      action_results: actionResults ?? null,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  await db
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .eq("shop_id", shopId);
  return data;
}

export async function listChatMessages(
  shopId: string,
  conversationId?: string
): Promise<{ conversations: LocalConversation[]; messages: LocalChatMessage[] }> {
  if (conversationId !== undefined && conversationId !== "") {
    if (!isValidUuid(conversationId)) {
      throw new DhandlyError("Invalid conversationId format", "VALIDATION");
    }
  }

  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    if (conversationId) {
      const found = ds.conversations.find((c) => c.id === conversationId && c.shop_id === shopId);
      if (!found) {
        throw new DhandlyError("Conversation not found in shop", "NOT_FOUND");
      }
    }
    const targetConvId = conversationId || ds.conversations[0]?.id;
    return {
      conversations: ds.conversations,
      messages: targetConvId
        ? ds.chatMessages.filter((m) => m.conversation_id === targetConvId)
        : [],
    };
  }
  const db = getAdmin();
  if (conversationId) {
    const { data: convCheck, error: cErr } = await db
      .from("conversations")
      .select("id")
      .eq("id", conversationId)
      .eq("shop_id", shopId)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!convCheck) {
      throw new DhandlyError("Conversation not found in shop", "NOT_FOUND");
    }
  }
  const { data: convs } = await db
    .from("conversations")
    .select("*")
    .eq("shop_id", shopId)
    .order("updated_at", { ascending: false })
    .limit(20);
  const targetConvId = conversationId || convs?.[0]?.id;
  if (!targetConvId) return { conversations: [], messages: [] };
  const { data: msgs } = await db
    .from("chat_messages")
    .select("*")
    .eq("shop_id", shopId)
    .eq("conversation_id", targetConvId)
    .order("created_at", { ascending: true });
  return { conversations: convs || [], messages: msgs || [] };
}

export async function saveGeniffyMemoryRef(input: {
  shopId: string;
  customerId: string | null;
  entityType: string;
  entityId: string | null;
  memoryId: string;
  contentSummary: string;
}): Promise<void> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(input.shopId);
    ds.geniffyRefs.unshift({
      id: randomUUID(),
      shop_id: input.shopId,
      customer_id: input.customerId,
      entity_type: input.entityType,
      entity_id: input.entityId,
      memory_id: input.memoryId,
      content_summary: input.contentSummary,
      is_corrected: false,
      created_at: new Date().toISOString(),
    });
    return;
  }
  const db = getAdmin();
  await db.from("geniffy_memory_refs").insert({
    shop_id: input.shopId,
    customer_id: input.customerId,
    entity_type: input.entityType,
    entity_id: input.entityId,
    memory_id: input.memoryId,
    content_summary: input.contentSummary,
  });
}

export async function listGeniffyMemoryRefs(
  shopId: string,
  customerId?: string
): Promise<GeniffyMemoryRef[]> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    return ds.geniffyRefs.filter(
      (r) => !r.is_corrected && (!customerId || r.customer_id === customerId)
    );
  }
  const db = getAdmin();
  let req = db
    .from("geniffy_memory_refs")
    .select("*")
    .eq("shop_id", shopId)
    .eq("is_corrected", false)
    .order("created_at", { ascending: false })
    .limit(10);
  if (customerId) req = req.eq("customer_id", customerId);
  const { data } = await req;
  return data || [];
}

export async function markGeniffyMemoryCorrected(shopId: string, memoryId: string): Promise<void> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    for (const ref of ds.geniffyRefs) {
      if (ref.memory_id === memoryId) ref.is_corrected = true;
    }
    return;
  }
  const db = getAdmin();
  await db
    .from("geniffy_memory_refs")
    .update({ is_corrected: true })
    .eq("shop_id", shopId)
    .eq("memory_id", memoryId);
}

export async function getBusinessSettings(shopId: string): Promise<BusinessSettings> {
  if (shouldUseLocalStore()) {
    return getOrCreateShopDataset(shopId).settings;
  }
  const db = getAdmin();
  const { data } = await db
    .from("business_settings")
    .select("*")
    .eq("shop_id", shopId)
    .maybeSingle();
  return (
    data || {
      id: DEMO_SHOP_ID,
      shop_id: shopId,
      invoice_prefix: "DHN",
      default_tax_rate: 0,
      delivery_cutoff_hour: 19,
      reminder_tone: "polite",
      auto_generate_invoice: true,
    }
  );
}

export async function updateBusinessSettings(
  shopId: string,
  patch: Partial<Omit<BusinessSettings, "id" | "shop_id">>
): Promise<BusinessSettings> {
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(shopId);
    ds.settings = { ...ds.settings, ...patch };
    return ds.settings;
  }
  const db = getAdmin();
  const { data, error } = await db
    .from("business_settings")
    .upsert({ shop_id: shopId, ...patch, updated_at: new Date().toISOString() }, { onConflict: "shop_id" })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export type ChatRequestClaimResult =
  | { state: "claimed"; leaseToken: string; fenceVersion: number }
  | { state: "completed"; response: ChatTurnResponse };

export async function claimChatRequest(params: {
  shopId: string;
  messageId: string;
  conversationId: string;
  userId: string;
  leaseSeconds?: number;
}): Promise<ChatRequestClaimResult> {
  const leaseSeconds = Math.max(params.leaseSeconds ?? 120, 1);
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const leaseExpiresAt = new Date(nowMs + leaseSeconds * 1000).toISOString();

  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(params.shopId);
    const existing = ds.chatRequestLocks.get(params.messageId);
    if (!existing) {
      const leaseToken = randomUUID();
      ds.chatRequestLocks.set(params.messageId, {
        shop_id: params.shopId,
        message_id: params.messageId,
        conversation_id: params.conversationId,
        user_id: params.userId,
        status: "processing",
        has_financial_mutation: false,
        lease_token: leaseToken,
        lease_expires_at: leaseExpiresAt,
        fence_version: 1,
        created_at: now,
        updated_at: now,
      });
      return { state: "claimed", leaseToken, fenceVersion: 1 };
    }
    if (existing.status === "completed" && existing.response) {
      return { state: "completed", response: existing.response };
    }
    if (existing.has_financial_mutation) {
      throw new DhandlyError(
        "A previous attempt for this message already recorded a financial mutation. Please refresh your ledger before retrying.",
        "CONFLICT"
      );
    }
    if (existing.status === "processing" && existing.lease_expires_at > now) {
      throw new DhandlyError("This message is already being processed. Please wait.", "CONFLICT");
    }
    const newLease = randomUUID();
    existing.status = "processing";
    existing.lease_token = newLease;
    existing.lease_expires_at = leaseExpiresAt;
    existing.fence_version += 1;
    existing.updated_at = now;
    existing.error_message = undefined;
    return { state: "claimed", leaseToken: newLease, fenceVersion: existing.fence_version };
  }

  const db = getAdmin();
  const { data, error } = await db.rpc("claim_chat_request_tx", {
    p_shop_id: params.shopId,
    p_message_id: params.messageId,
    p_conversation_id: params.conversationId,
    p_user_id: params.userId,
    p_lease_seconds: leaseSeconds,
  });

  if (error) {
    if (
      error.message.includes("already being processed") ||
      error.message.includes("already recorded a financial mutation")
    ) {
      throw new DhandlyError(error.message, "CONFLICT");
    }
    throw new Error(error.message);
  }

  const res = data as ChatRequestClaimResult;
  return res;
}

export async function markChatRequestMutated(params: {
  shopId: string;
  messageId: string;
  leaseToken: string;
}): Promise<void> {
  const now = new Date().toISOString();
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(params.shopId);
    const existing = ds.chatRequestLocks.get(params.messageId);
    if (
      !existing ||
      existing.lease_token !== params.leaseToken ||
      existing.status !== "processing" ||
      existing.lease_expires_at <= now
    ) {
      throw new DhandlyError("Chat request lease lost or expired; aborting mutation", "CONFLICT");
    }
    existing.has_financial_mutation = true;
    existing.updated_at = now;
    return;
  }

  const db = getAdmin();
  const { error } = await db.rpc("mark_chat_request_mutated_tx", {
    p_shop_id: params.shopId,
    p_message_id: params.messageId,
    p_lease_token: params.leaseToken,
  });
  if (error) {
    if (error.message.includes("ownership lost") || error.message.includes("lease lost")) {
      throw new DhandlyError(error.message, "CONFLICT");
    }
    throw new Error(error.message);
  }
}

export async function completeChatRequest(params: {
  shopId: string;
  messageId: string;
  leaseToken: string;
  response: ChatTurnResponse;
  hasFinancialMutation: boolean;
}): Promise<void> {
  const now = new Date().toISOString();
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(params.shopId);
    const existing = ds.chatRequestLocks.get(params.messageId);
    if (
      !existing ||
      existing.lease_token !== params.leaseToken ||
      existing.status !== "processing" ||
      existing.lease_expires_at <= now
    ) {
      throw new DhandlyError("Chat request ownership lost or expired; cannot complete", "CONFLICT");
    }
    existing.status = "completed";
    existing.response = params.response;
    existing.has_financial_mutation = existing.has_financial_mutation || params.hasFinancialMutation;
    existing.updated_at = now;
    return;
  }

  const db = getAdmin();
  const { error } = await db.rpc("complete_chat_request_tx", {
    p_shop_id: params.shopId,
    p_message_id: params.messageId,
    p_lease_token: params.leaseToken,
    p_response: params.response,
    p_has_financial_mutation: params.hasFinancialMutation,
  });
  if (error) {
    if (error.message.includes("ownership lost")) {
      throw new DhandlyError(error.message, "CONFLICT");
    }
    throw new Error(error.message);
  }
}

export async function failChatRequest(params: {
  shopId: string;
  messageId: string;
  leaseToken: string;
  errorMessage: string;
  hasFinancialMutation: boolean;
}): Promise<void> {
  const now = new Date().toISOString();
  if (shouldUseLocalStore()) {
    const ds = getOrCreateShopDataset(params.shopId);
    const existing = ds.chatRequestLocks.get(params.messageId);
    if (
      existing &&
      existing.lease_token === params.leaseToken &&
      existing.status === "processing" &&
      existing.lease_expires_at > now
    ) {
      existing.status = "failed";
      existing.error_message = params.errorMessage;
      existing.has_financial_mutation = existing.has_financial_mutation || params.hasFinancialMutation;
      existing.updated_at = now;
    }
    return;
  }

  const db = getAdmin();
  await db.rpc("fail_chat_request_tx", {
    p_shop_id: params.shopId,
    p_message_id: params.messageId,
    p_lease_token: params.leaseToken,
    p_error_message: params.errorMessage,
    p_has_financial_mutation: params.hasFinancialMutation,
  });
}
