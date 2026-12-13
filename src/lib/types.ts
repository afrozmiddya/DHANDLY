export type CurrencyCode = "INR";

export interface Shop {
  id: string;
  name: string;
  slug: string;
  owner_id: string;
  phone: string | null;
  address: string | null;
  currency: string;
  geniffy_space_id: string;
  status?: "active" | "suspended" | "deactivated";
  is_active?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  shop_id: string;
  name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  credit_limit: number;
  created_at: string;
  updated_at: string;
}

export interface CustomerWithBalance extends Customer {
  total_billed: number;
  total_paid: number;
  outstanding_balance: number;
}

export interface Product {
  id: string;
  shop_id: string;
  category_id: string | null;
  name: string;
  sku: string | null;
  unit: string;
  price: number;
  cost_price: number;
  stock_qty: number;
  low_stock_threshold: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  shop_id: string;
  order_id: string;
  product_id: string;
  product_name: string;
  unit: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  created_at: string;
}

export interface Order {
  id: string;
  shop_id: string;
  customer_id: string;
  customer_name?: string;
  order_number: string;
  status: "draft" | "confirmed" | "packed" | "out_for_delivery" | "delivered" | "cancelled";
  delivery_status: "pending" | "scheduled" | "delivered" | "pickup";
  delivery_date: string | null;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  notes: string | null;
  source: "chat" | "manual" | "repeat";
  created_at: string;
  updated_at: string;
  items?: OrderItem[];
}

export interface Invoice {
  id: string;
  shop_id: string;
  customer_id: string;
  customer_name?: string;
  order_id: string | null;
  invoice_number: string;
  status: "unpaid" | "partial" | "paid" | "void";
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  shop_id: string;
  customer_id: string;
  customer_name?: string;
  invoice_id: string | null;
  order_id: string | null;
  amount: number;
  method: "cash" | "upi" | "bank_transfer" | "card" | "other";
  reference: string | null;
  notes: string | null;
  paid_at: string;
  created_at: string;
}

export interface StockMovement {
  id: string;
  shop_id: string;
  product_id: string;
  product_name?: string;
  movement_type: "purchase" | "sale" | "adjustment" | "return";
  quantity_delta: number;
  balance_after: number;
  reference_type: string | null;
  reference_id: string | null;
  notes: string | null;
  created_at: string;
}

export interface Expense {
  id: string;
  shop_id: string;
  category: string;
  description: string;
  amount: number;
  payment_method: string;
  expense_date: string;
  created_at: string;
  updated_at: string;
}

export interface Reminder {
  id: string;
  shop_id: string;
  customer_id: string;
  customer_name?: string;
  reminder_type: "payment_due" | "delivery" | "promise_followup";
  due_date: string | null;
  amount_due: number;
  draft_message: string;
  status: "draft" | "sent" | "resolved" | "dismissed";
  created_at: string;
  updated_at: string;
}

export interface ActivityLog {
  id: string;
  shop_id: string;
  actor_user_id: string | null;
  action_type: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface BusinessSettings {
  id: string;
  shop_id: string;
  invoice_prefix: string;
  default_tax_rate: number;
  delivery_cutoff_hour: number;
  reminder_tone: string;
  auto_generate_invoice: boolean;
}

export interface ExecutedAction {
  tool: string;
  status: "success" | "needs_confirmation" | "needs_clarification" | "error";
  summary: string;
  data?: Record<string, unknown>;
}

export interface ChatTurnResponse {
  conversationId: string;
  reply: string;
  actions: ExecutedAction[];
  memoryContext: {
    used: boolean;
    provider: "geniffy" | "unavailable";
    spaceId: string;
    customerId?: string;
    customerName?: string;
    briefingSnippet?: string;
    savedCount: number;
    correctedCount: number;
    error?: string;
  };
  pendingConfirmation?: {
    token: string;
    actionName: string;
    description: string;
    payload: Record<string, unknown>;
  };
}
