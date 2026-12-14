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
  email?: string | null;
  address: string | null;
  shipping_address?: string | null;
  business_name?: string | null;
  gstin?: string | null;
  customer_type?: string;
  notes: string | null;
  credit_limit: number;
  is_active?: boolean;
  opening_balance_type?: "none" | "due" | "advance";
  opening_balance_amount?: number;
  opening_balance_set?: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomerWithBalance extends Customer {
  total_billed: number;
  total_paid: number;
  total_returns?: number;
  outstanding_balance: number;
  advance_balance?: number;
}

export type CustomerLedgerEntryType =
  | "opening_due"
  | "opening_advance"
  | "invoice_debit"
  | "payment_credit"
  | "return_credit"
  | "advance_applied"
  | "payment_reversal"
  | "invoice_cancellation"
  | "manual_adjustment";

export interface CustomerLedgerEntry {
  id: string;
  shop_id: string;
  customer_id: string;
  entry_date: string;
  entry_type: CustomerLedgerEntryType;
  reference_type: string | null;
  reference_id: string | null;
  reference_number: string | null;
  debit: number;
  credit: number;
  running_balance?: number;
  balance_type?: "due" | "advance" | "settled";
  description: string;
  created_by: string | null;
  created_at: string;
}

export interface Product {
  id: string;
  shop_id: string;
  category_id: string | null;
  category_name?: string | null;
  name: string;
  sku: string | null;
  barcode?: string | null;
  description?: string | null;
  unit: string;
  price: number;
  cost_price: number;
  wholesale_price?: number;
  tax_rate?: number;
  default_discount?: number;
  image_url?: string | null;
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

export interface InvoiceItem {
  id: string;
  shop_id: string;
  invoice_id: string;
  product_id: string | null;
  description: string;
  unit: string;
  quantity: number;
  unit_price: number;
  discount_percent?: number;
  discount_amount?: number;
  tax_rate?: number;
  tax_amount?: number;
  line_total: number;
  created_at: string;
}

export interface Invoice {
  id: string;
  shop_id: string;
  customer_id: string;
  customer_name?: string;
  order_id: string | null;
  invoice_number: string;
  status: "draft" | "issued" | "unpaid" | "partial" | "paid" | "overdue" | "cancelled" | "void";
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  discount_percent?: number;
  additional_charges?: number;
  advance_used?: number;
  total_amount: number;
  paid_amount: number;
  invoice_date?: string;
  due_date: string | null;
  payment_terms?: string | null;
  notes?: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  items?: InvoiceItem[];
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
  is_reversal?: boolean;
  reversed_payment_id?: string | null;
  paid_at: string;
  created_at: string;
}

export interface ReturnItem {
  id: string;
  shop_id: string;
  return_id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  created_at: string;
}

export interface ProductReturn {
  id: string;
  shop_id: string;
  customer_id: string;
  customer_name?: string;
  invoice_id: string;
  invoice_number?: string;
  return_number: string;
  status: "accepted" | "rejected";
  settlement_type: "advance" | "cash" | "upi" | "bank_transfer" | "card";
  restore_stock: boolean;
  total_amount: number;
  reason: string | null;
  items?: ReturnItem[];
  created_at: string;
}

export interface Supplier {
  id: string;
  shop_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  gstin: string | null;
  notes: string | null;
  is_active: boolean;
  total_purchased?: number;
  total_paid?: number;
  outstanding_balance?: number;
  created_at: string;
  updated_at: string;
}

export interface PurchaseItem {
  id: string;
  shop_id: string;
  purchase_id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_cost: number;
  line_total: number;
  created_at: string;
}

export interface Purchase {
  id: string;
  shop_id: string;
  supplier_id: string;
  supplier_name?: string;
  purchase_number: string;
  supplier_invoice_ref: string | null;
  purchase_date: string;
  subtotal: number;
  tax_amount: number;
  other_charges: number;
  total_amount: number;
  paid_amount: number;
  status: "received" | "partial" | "paid";
  notes: string | null;
  items?: PurchaseItem[];
  created_at: string;
}

export interface SupplierPayment {
  id: string;
  shop_id: string;
  supplier_id: string;
  supplier_name?: string;
  purchase_id: string | null;
  amount: number;
  method: string;
  reference: string | null;
  notes: string | null;
  paid_at: string;
  created_at: string;
}

export interface SupplierLedgerEntry {
  id: string;
  shop_id: string;
  supplier_id: string;
  entry_date: string;
  entry_type: "purchase_credit" | "payment_debit" | "manual_adjustment";
  reference_number: string | null;
  debit: number;
  credit: number;
  running_balance?: number;
  description: string;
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
  vendor?: string | null;
  reference_number?: string | null;
  notes?: string | null;
  receipt_url?: string | null;
  status?: "active" | "reversed";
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
  business_name?: string | null;
  logo_url?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  gstin?: string | null;
  currency?: string;
  timezone?: string;
  invoice_prefix: string;
  invoice_next_number?: number;
  default_tax_rate: number;
  delivery_cutoff_hour: number;
  reminder_tone: string;
  default_payment_terms?: string | null;
  invoice_footer?: string | null;
  return_policy?: string | null;
  default_low_stock_threshold?: number;
  auto_generate_invoice: boolean;
}

export interface ExecutedAction {
  tool: string;
  status: "success" | "needs_confirmation" | "needs_clarification" | "error";
  summary: string;
  data?: Record<string, unknown>;
}

export interface WhatsAppConnection {
  id: string;
  shop_id: string;
  phone_number_id: string;
  display_phone_number: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface WhatsAppDraftItem {
  extracted_name: string;
  quantity: number | null;
  unit: string | null;
  matched_product_id: string | null;
  matched_product_name: string | null;
  match_status: "matched" | "ambiguous" | "unmatched";
  uncertain?: boolean;
}

export interface WhatsAppOrderDraft {
  id: string;
  shop_id: string;
  message_id: string;
  customer_id: string | null;
  extracted_customer_name: string | null;
  extracted_customer_phone: string | null;
  delivery_date: string | null;
  notes: string | null;
  items: WhatsAppDraftItem[];
  uncertain_fields: string[];
  status: "pending" | "confirmed" | "dismissed";
  confirmed_order_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface WhatsAppInboxMessage {
  id: string;
  shop_id: string;
  phone_number_id: string;
  wamid: string;
  sender_phone: string;
  sender_name: string | null;
  message_type: string;
  text_body: string | null;
  message_timestamp: string;
  processing_status: "new" | "extracted" | "needs_attention" | "reviewed" | "confirmed" | "ignored" | "error";
  processing_error: string | null;
  matched_customer_id: string | null;
  matched_customer_name?: string | null;
  draft?: WhatsAppOrderDraft | null;
  created_at: string;
  updated_at: string;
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
