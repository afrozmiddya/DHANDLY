import { randomUUID } from "node:crypto";
import type {
  ActivityLog,
  BusinessSettings,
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

interface ShopDataset {
  shop: Shop;
  settings: BusinessSettings;
  customers: Customer[];
  products: Product[];
  orders: Order[];
  orderItems: OrderItem[];
  invoices: Invoice[];
  payments: Payment[];
  stockMovements: StockMovement[];
  expenses: Expense[];
  reminders: Reminder[];
  conversations: LocalConversation[];
  chatMessages: LocalChatMessage[];
  activityLogs: ActivityLog[];
  idempotencyKeys: Map<string, Record<string, unknown>>;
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
    invoice_prefix: "DHN",
    default_tax_rate: 0,
    delivery_cutoff_hour: 19,
    reminder_tone: "polite",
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
      name: "Basmati Rice",
      sku: "RICE-KG",
      unit: "kg",
      price: 80,
      cost_price: 68,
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
      name: "Sugar",
      sku: "SUGAR-KG",
      unit: "kg",
      price: 50,
      cost_price: 42,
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
      name: "Whole Wheat Atta",
      sku: "ATTA-KG",
      unit: "kg",
      price: 45,
      cost_price: 38,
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
      name: "Mustard Oil",
      sku: "OIL-LTR",
      unit: "litre",
      price: 160,
      cost_price: 140,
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
      name: "Masoor Dal",
      sku: "DAL-KG",
      unit: "kg",
      price: 110,
      cost_price: 92,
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
      name: "Assam Tea Pack",
      sku: "TEA-PKT",
      unit: "pack",
      price: 120,
      cost_price: 95,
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
      notes: "Prefers morning delivery before 11 AM",
      credit_limit: 5000,
      created_at: now,
      updated_at: now,
    },
    {
      id: custAmitId,
      shop_id: DEMO_SHOP_ID,
      name: "Amit Roy",
      phone: "+91 98300 44556",
      address: "8 Gariahat Road, Kolkata",
      notes: "Regular wholesale buyer",
      credit_limit: 10000,
      created_at: now,
      updated_at: now,
    },
  ];

  // Synthetic transaction for Priya Sen: 5 kg rice (400) + 1 kg sugar (50) + 2 kg atta (90) = 540, paid 90 -> ₹450 outstanding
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
      total_amount: 540,
      paid_amount: 90,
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
    products,
    orders,
    orderItems,
    invoices,
    payments,
    stockMovements,
    expenses: [
      {
        id: randomUUID(),
        shop_id: DEMO_SHOP_ID,
        category: "transport",
        description: "Wholesale market tempo delivery",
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
      created_at: now,
      updated_at: now,
    },
    settings: {
      id: randomUUID(),
      shop_id: shopId,
      invoice_prefix: "DHN",
      default_tax_rate: 0,
      delivery_cutoff_hour: 19,
      reminder_tone: "polite",
      auto_generate_invoice: true,
    },
    customers: [],
    products: [],
    orders: [],
    orderItems: [],
    invoices: [],
    payments: [],
    stockMovements: [],
    expenses: [],
    reminders: [],
    conversations: [],
    chatMessages: [],
    activityLogs: [],
    idempotencyKeys: new Map(),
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
    const total_billed = dataset.invoices
      .filter((inv) => inv.customer_id === c.id && inv.status !== "void")
      .reduce((sum, inv) => sum + Number(inv.total_amount), 0);
    const total_paid = dataset.payments
      .filter((p) => p.customer_id === c.id)
      .reduce((sum, p) => sum + Number(p.amount), 0);
    const outstanding_balance = Math.max(Number((total_billed - total_paid).toFixed(2)), 0);
    return {
      ...c,
      total_billed: Number(total_billed.toFixed(2)),
      total_paid: Number(total_paid.toFixed(2)),
      outstanding_balance,
    };
  });
}
