import { randomUUID } from "node:crypto";
import { fromPaise, toPaise } from "@/lib/finance/calculator";
import type {
  ActivityLog,
  BusinessSettings,
  ChatTurnResponse,
  Customer,
  CustomerLedgerEntry,
  CustomerWithBalance,
  Expense,
  Invoice,
  InvoiceItem,
  Order,
  OrderItem,
  Payment,
  Product,
  ProductReturn,
  Purchase,
  PurchaseItem,
  Reminder,
  ReturnItem,
  Shop,
  StockMovement,
  Supplier,
  SupplierLedgerEntry,
  SupplierPayment,
} from "@/lib/types";

export interface LocalChatMessage {
  id: string;
  shop_id: string;
  conversation_id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  tool_calls?: unknown;
  action_results?: unknown;
  created_at: string;
}

export interface LocalChatRequestLock {
  shop_id: string;
  message_id: string;
  conversation_id: string;
  user_id: string;
  status: "processing" | "completed" | "failed";
  response?: ChatTurnResponse;
  error_message?: string;
  has_financial_mutation: boolean;
  lease_token: string;
  lease_expires_at: string;
  fence_version: number;
  created_at: string;
  updated_at: string;
}

export interface LocalConversation {
  id: string;
  shop_id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface GeniffyMemoryRef {
  id: string;
  shop_id: string;
  customer_id: string | null;
  entity_type: string;
  entity_id: string | null;
  memory_id: string;
  content_summary: string;
  is_corrected: boolean;
  created_at: string;
}

export interface ShopDataset {
  shop: Shop;
  settings: BusinessSettings;
  customers: Customer[];
  customerLedger: CustomerLedgerEntry[];
  products: Product[];
  orders: Order[];
  orderItems: OrderItem[];
  invoices: Invoice[];
  invoiceItems: InvoiceItem[];
  payments: Payment[];
  returns: ProductReturn[];
  returnItems: ReturnItem[];
  suppliers: Supplier[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  supplierPayments: SupplierPayment[];
  supplierLedger: SupplierLedgerEntry[];
  stockMovements: StockMovement[];
  expenses: Expense[];
  reminders: Reminder[];
  conversations: LocalConversation[];
  chatMessages: LocalChatMessage[];
  activityLogs: ActivityLog[];
  idempotencyKeys: Map<string, Record<string, unknown>>;
  idempotencyMeta: Map<string, { operation: string; payloadHash: string }>;
  chatRequestLocks: Map<string, LocalChatRequestLock>;
  geniffyRefs: GeniffyMemoryRef[];
}

const globalForStore = globalThis as unknown as {
  __dhandlyLocalStore?: Map<string, ShopDataset>;
};

function getStoreMap(): Map<string, ShopDataset> {
  if (!globalForStore.__dhandlyLocalStore) {
    globalForStore.__dhandlyLocalStore = new Map();
    seedDefaultShop(globalForStore.__dhandlyLocalStore);
  }
  return globalForStore.__dhandlyLocalStore;
}

export const DEMO_SHOP_ID = "11111111-1111-4111-8111-111111111111";
export const DEMO_USER_ID = "00000000-0000-0000-0000-000000000001";

function seedDefaultShop(store: Map<string, ShopDataset>) {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  const shop: Shop = {
    id: DEMO_SHOP_ID,
    name: "Maa Tara Store",
    slug: "maa-tara-store",
    owner_id: DEMO_USER_ID,
    phone: "+91 98300 00001",
    address: "14B Rashbehari Avenue, Kolkata",
    currency: "INR",
    geniffy_space_id: `shop_${DEMO_SHOP_ID}`,
    status: "active",
    is_active: true,
    created_at: now,
    updated_at: now,
  };

  const settings: BusinessSettings = {
    id: randomUUID(),
    shop_id: DEMO_SHOP_ID,
    business_name: "Maa Tara Store",
    address: "14B Rashbehari Avenue, Kolkata",
    phone: "+91 98300 00001",
    currency: "INR",
    timezone: "Asia/Kolkata",
    invoice_prefix: "DHN",
    invoice_next_number: 1001,
    default_tax_rate: 0,
    delivery_cutoff_hour: 19,
    reminder_tone: "polite",
    default_payment_terms: "Due on receipt",
    invoice_footer: "Thank you for your business!",
    return_policy: "Returns accepted within 7 days with original invoice.",
    default_low_stock_threshold: 5,
    auto_generate_invoice: true,
  };

  const prodRiceId = "33333333-3333-4333-8333-333333333301";
  const prodSugarId = "33333333-3333-4333-8333-333333333302";
  const prodAttaId = "33333333-3333-4333-8333-333333333303";
  const prodOilId = "33333333-3333-4333-8333-333333333304";
  const prodDalId = "33333333-3333-4333-8333-333333333305";
  const prodTeaId = "33333333-3333-4333-8333-333333333306";

  const products: Product[] = [
    {
      id: prodRiceId,
      shop_id: DEMO_SHOP_ID,
      category_id: null,
      category_name: "Grains & Staples",
      name: "Basmati Rice",
      sku: "RICE-KG",
      unit: "kg",
      price: 80,
      cost_price: 68,
      wholesale_price: 76,
      tax_rate: 0,
      default_discount: 0,
      stock_qty: 120,
      low_stock_threshold: 15,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: prodSugarId,
      shop_id: DEMO_SHOP_ID,
      category_id: null,
      category_name: "Kitchen Essentials",
      name: "Sugar",
      sku: "SUGAR-KG",
      unit: "kg",
      price: 50,
      cost_price: 42,
      wholesale_price: 48,
      tax_rate: 0,
      default_discount: 0,
      stock_qty: 80,
      low_stock_threshold: 10,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: prodAttaId,
      shop_id: DEMO_SHOP_ID,
      category_id: null,
      category_name: "Grains & Staples",
      name: "Whole Wheat Atta",
      sku: "ATTA-KG",
      unit: "kg",
      price: 45,
      cost_price: 38,
      wholesale_price: 42,
      tax_rate: 0,
      default_discount: 0,
      stock_qty: 100,
      low_stock_threshold: 15,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: prodOilId,
      shop_id: DEMO_SHOP_ID,
      category_id: null,
      category_name: "Kitchen Essentials",
      name: "Mustard Oil",
      sku: "OIL-LTR",
      unit: "litre",
      price: 160,
      cost_price: 140,
      wholesale_price: 154,
      tax_rate: 0,
      default_discount: 0,
      stock_qty: 40,
      low_stock_threshold: 8,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: prodDalId,
      shop_id: DEMO_SHOP_ID,
      category_id: null,
      category_name: "Grains & Staples",
      name: "Masoor Dal",
      sku: "DAL-KG",
      unit: "kg",
      price: 110,
      cost_price: 92,
      wholesale_price: 105,
      tax_rate: 0,
      default_discount: 0,
      stock_qty: 60,
      low_stock_threshold: 10,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    {
      id: prodTeaId,
      shop_id: DEMO_SHOP_ID,
      category_id: null,
      category_name: "Kitchen Essentials",
      name: "Assam Tea Pack",
      sku: "TEA-PKT",
      unit: "pack",
      price: 120,
      cost_price: 95,
      wholesale_price: 112,
      tax_rate: 0,
      default_discount: 0,
      stock_qty: 6,
      low_stock_threshold: 10,
      is_active: true,
      created_at: now,
      updated_at: now,
    },
  ];

  const custPriyaId = "44444444-4444-4444-8444-444444444401";
  const custAmitId = "44444444-4444-4444-8444-444444444402";

  const customers: Customer[] = [
    {
      id: custPriyaId,
      shop_id: DEMO_SHOP_ID,
      name: "Priya Sen",
      phone: "+91 98300 11223",
      address: "22 Lake Gardens, Kolkata",
      customer_type: "retail",
      notes: "Prefers morning delivery before 11 AM",
      credit_limit: 5000,
      is_active: true,
      opening_balance_type: "none",
      opening_balance_amount: 0,
      opening_balance_set: false,
      created_at: now,
      updated_at: now,
    },
    {
      id: custAmitId,
      shop_id: DEMO_SHOP_ID,
      name: "Amit Roy",
      phone: "+91 98300 44556",
      address: "8 Gariahat Road, Kolkata",
      customer_type: "wholesale",
      notes: "Regular wholesale buyer",
      credit_limit: 10000,
      is_active: true,
      opening_balance_type: "none",
      opening_balance_amount: 0,
      opening_balance_set: false,
      created_at: now,
      updated_at: now,
    },
  ];

  const orderPriyaId = "55555555-5555-4555-8555-555555555501";
  const invPriyaId = "66666666-6666-4666-8666-666666666601";

  const orderItems: OrderItem[] = [
    {
      id: randomUUID(),
      shop_id: DEMO_SHOP_ID,
      order_id: orderPriyaId,
      product_id: prodRiceId,
      product_name: "Basmati Rice",
      unit: "kg",
      quantity: 5,
      unit_price: 80,
      line_total: 400,
      created_at: now,
    },
    {
      id: randomUUID(),
      shop_id: DEMO_SHOP_ID,
      order_id: orderPriyaId,
      product_id: prodSugarId,
      product_name: "Sugar",
      unit: "kg",
      quantity: 1,
      unit_price: 50,
      line_total: 50,
      created_at: now,
    },
    {
      id: randomUUID(),
      shop_id: DEMO_SHOP_ID,
      order_id: orderPriyaId,
      product_id: prodAttaId,
      product_name: "Whole Wheat Atta",
      unit: "kg",
      quantity: 2,
      unit_price: 45,
      line_total: 90,
      created_at: now,
    },
  ];

  const invoiceItems: InvoiceItem[] = orderItems.map((oi) => ({
    id: randomUUID(),
    shop_id: DEMO_SHOP_ID,
    invoice_id: invPriyaId,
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
  }));

  const orders: Order[] = [
    {
      id: orderPriyaId,
      shop_id: DEMO_SHOP_ID,
      customer_id: custPriyaId,
      customer_name: "Priya Sen",
      order_number: "ORD-SEED-001",
      status: "confirmed",
      delivery_status: "scheduled",
      delivery_date: today,
      subtotal: 540,
      tax_amount: 0,
      discount_amount: 0,
      total_amount: 540,
      notes: "Morning delivery",
      source: "manual",
      created_at: now,
      updated_at: now,
      items: orderItems,
    },
  ];

  const invoices: Invoice[] = [
    {
      id: invPriyaId,
      shop_id: DEMO_SHOP_ID,
      customer_id: custPriyaId,
      customer_name: "Priya Sen",
      order_id: orderPriyaId,
      invoice_number: "INV-SEED-001",
      status: "partial",
      subtotal: 540,
      tax_amount: 0,
      discount_amount: 0,
      discount_percent: 0,
      additional_charges: 0,
      advance_used: 0,
      total_amount: 540,
      paid_amount: 90,
      invoice_date: today,
      due_date: today,
      created_at: now,
      updated_at: now,
    },
  ];

  const payments: Payment[] = [
    {
      id: randomUUID(),
      shop_id: DEMO_SHOP_ID,
      customer_id: custPriyaId,
      customer_name: "Priya Sen",
      invoice_id: invPriyaId,
      order_id: orderPriyaId,
      amount: 90,
      method: "upi",
      reference: "UPI-SEED-001",
      notes: "Initial partial payment",
      paid_at: now,
      created_at: now,
    },
  ];

  const customerLedger: CustomerLedgerEntry[] = [
    {
      id: randomUUID(),
      shop_id: DEMO_SHOP_ID,
      customer_id: custPriyaId,
      entry_date: now,
      entry_type: "invoice_debit",
      reference_type: "invoice",
      reference_id: invPriyaId,
      reference_number: "INV-SEED-001",
      debit: 540,
      credit: 0,
      description: "Invoice INV-SEED-001",
      created_by: DEMO_USER_ID,
      created_at: now,
    },
    {
      id: randomUUID(),
      shop_id: DEMO_SHOP_ID,
      customer_id: custPriyaId,
      entry_date: now,
      entry_type: "payment_credit",
      reference_type: "payment",
      reference_id: payments[0].id,
      reference_number: "UPI-SEED-001",
      debit: 0,
      credit: 90,
      description: "Initial partial payment (upi)",
      created_by: DEMO_USER_ID,
      created_at: now,
    },
  ];

  const stockMovements: StockMovement[] = products.map((p) => ({
    id: randomUUID(),
    shop_id: DEMO_SHOP_ID,
    product_id: p.id,
    product_name: p.name,
    movement_type: "purchase",
    quantity_delta: p.stock_qty,
    balance_after: p.stock_qty,
    reference_type: "opening_stock",
    reference_id: null,
    notes: "Opening synthetic inventory",
    created_at: now,
  }));

  const activityLogs: ActivityLog[] = [
    {
      id: randomUUID(),
      shop_id: DEMO_SHOP_ID,
      actor_user_id: DEMO_USER_ID,
      action_type: "seed.initialized",
      entity_type: "shop",
      entity_id: DEMO_SHOP_ID,
      summary: "Initialized Maa Tara Store synthetic demo dataset",
      metadata: { products: products.length, customers: customers.length },
      created_at: now,
    },
  ];

  store.set(DEMO_SHOP_ID, {
    shop,
    settings,
    customers,
    customerLedger,
    products,
    orders,
    orderItems,
    invoices,
    invoiceItems,
    payments,
    returns: [],
    returnItems: [],
    suppliers: [],
    purchases: [],
    purchaseItems: [],
    supplierPayments: [],
    supplierLedger: [],
    stockMovements,
    expenses: [
      {
        id: randomUUID(),
        shop_id: DEMO_SHOP_ID,
        category: "transport",
        description: "Wholesale market tempo delivery",
        vendor: "Kolkata Tempo Union",
        status: "active",
        amount: 350,
        payment_method: "cash",
        expense_date: today,
        created_at: now,
        updated_at: now,
      },
    ],
    reminders: [],
    conversations: [],
    chatMessages: [],
    activityLogs,
    idempotencyKeys: new Map(),
    idempotencyMeta: new Map(),
    chatRequestLocks: new Map(),
    geniffyRefs: [],
  });
}

export function getOrCreateShopDataset(shopId: string, shopName = "My Shop", ownerId = DEMO_USER_ID): ShopDataset {
  const store = getStoreMap();
  const existing = store.get(shopId);
  if (existing) return existing;

  const now = new Date().toISOString();
  const dataset: ShopDataset = {
    shop: {
      id: shopId,
      name: shopName,
      slug: shopName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      owner_id: ownerId,
      phone: null,
      address: null,
      currency: "INR",
      geniffy_space_id: `shop_${shopId}`,
      status: "active",
      is_active: true,
      created_at: now,
      updated_at: now,
    },
    settings: {
      id: randomUUID(),
      shop_id: shopId,
      business_name: shopName,
      currency: "INR",
      timezone: "Asia/Kolkata",
      invoice_prefix: "DHN",
      invoice_next_number: 1001,
      default_tax_rate: 0,
      delivery_cutoff_hour: 19,
      reminder_tone: "polite",
      default_payment_terms: "Due on receipt",
      invoice_footer: "Thank you for your business!",
      return_policy: "Returns accepted within 7 days with original invoice.",
      default_low_stock_threshold: 5,
      auto_generate_invoice: true,
    },
    customers: [],
    customerLedger: [],
    products: [],
    orders: [],
    orderItems: [],
    invoices: [],
    invoiceItems: [],
    payments: [],
    returns: [],
    returnItems: [],
    suppliers: [],
    purchases: [],
    purchaseItems: [],
    supplierPayments: [],
    supplierLedger: [],
    stockMovements: [],
    expenses: [],
    reminders: [],
    conversations: [],
    chatMessages: [],
    activityLogs: [],
    idempotencyKeys: new Map(),
    idempotencyMeta: new Map(),
    chatRequestLocks: new Map(),
    geniffyRefs: [],
  };
  store.set(shopId, dataset);
  return dataset;
}

export function resetLocalDemoStore() {
  globalForStore.__dhandlyLocalStore = new Map();
  seedDefaultShop(globalForStore.__dhandlyLocalStore);
}

export function listAllLocalShops() {
  const store = getStoreMap();
  return Array.from(store.values()).map((ds) => ({
    shop: ds.shop,
    customerCount: ds.customers.length,
    orderCount: ds.orders.length,
    invoiceCount: ds.invoices.length,
    productCount: ds.products.length,
  }));
}

export function setLocalShopStatus(
  shopId: string,
  status: "active" | "suspended" | "deactivated"
) {
  const ds = getStoreMap().get(shopId);
  if (!ds) return null;
  ds.shop.status = status;
  ds.shop.is_active = status === "active";
  ds.shop.updated_at = new Date().toISOString();
  return ds.shop;
}

export function listAllLocalActivityLogs(limit = 50): ActivityLog[] {
  const store = getStoreMap();
  const all: ActivityLog[] = [];
  for (const ds of store.values()) {
    all.push(...ds.activityLogs);
  }
  return all.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
}

export function computeCustomerBalances(dataset: ShopDataset): CustomerWithBalance[] {
  return dataset.customers.map((c) => {
    const activeInvoices = dataset.invoices.filter(
      (inv) => inv.customer_id === c.id && inv.status !== "void" && inv.status !== "cancelled"
    );
    const totalBilledPaise = activeInvoices.reduce((sum, inv) => sum + toPaise(Number(inv.total_amount)), 0);

    const totalPaidPaise = dataset.payments
      .filter((p) => p.customer_id === c.id)
      .reduce((sum, p) => sum + toPaise(Number(p.amount) * (p.is_reversal ? -1 : 1)), 0);

    const totalReturnsPaise = dataset.returns
      .filter((r) => r.customer_id === c.id && r.status === "accepted")
      .reduce((sum, r) => sum + toPaise(Number(r.total_amount)), 0);

    const openingDuePaise =
      c.opening_balance_type === "due" ? toPaise(Number(c.opening_balance_amount ?? 0)) : 0;
    const openingAdvancePaise =
      c.opening_balance_type === "advance" ? toPaise(Number(c.opening_balance_amount ?? 0)) : 0;

    // Net positive = customer owes shop; net negative = customer has advance credit
    const netPaise = openingDuePaise + totalBilledPaise - openingAdvancePaise - totalPaidPaise - totalReturnsPaise;

    return {
      ...c,
      total_billed: fromPaise(totalBilledPaise),
      total_paid: fromPaise(totalPaidPaise),
      total_returns: fromPaise(totalReturnsPaise),
      outstanding_balance: netPaise > 0 ? fromPaise(netPaise) : 0,
      advance_balance: netPaise < 0 ? fromPaise(Math.abs(netPaise)) : 0,
    };
  });
}
