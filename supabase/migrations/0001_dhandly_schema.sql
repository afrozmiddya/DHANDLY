-- ==============================================================================
-- DHANDLY — PostgreSQL / Supabase Schema, RLS, Views & Transactional RPCs
-- Buildathon 2026 | PS-02: Digital Khata for Neighbourhood Retail
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ------------------------------------------------------------------------------
-- 1. Core Tenant & Identity Tables
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  owner_id uuid NOT NULL,
  phone text,
  address text,
  currency text NOT NULL DEFAULT 'INR',
  geniffy_space_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shop_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'manager', 'staff')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.business_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL UNIQUE REFERENCES public.shops(id) ON DELETE CASCADE,
  invoice_prefix text NOT NULL DEFAULT 'INV',
  default_tax_rate numeric(5, 2) NOT NULL DEFAULT 0.00,
  delivery_cutoff_hour integer NOT NULL DEFAULT 18,
  reminder_tone text NOT NULL DEFAULT 'polite',
  auto_generate_invoice boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 2. Customers & Catalogue
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text,
  address text,
  notes text,
  credit_limit numeric(12, 2) DEFAULT 0.00,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customers_shop_name ON public.customers(shop_id, lower(name));
CREATE INDEX IF NOT EXISTS idx_customers_shop_phone ON public.customers(shop_id, phone);

CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, name)
);

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  sku text,
  unit text NOT NULL DEFAULT 'kg',
  price numeric(12, 2) NOT NULL CHECK (price >= 0),
  cost_price numeric(12, 2) DEFAULT 0.00 CHECK (cost_price >= 0),
  stock_qty numeric(12, 3) NOT NULL DEFAULT 0.000,
  low_stock_threshold numeric(12, 3) NOT NULL DEFAULT 5.000,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_shop_name ON public.products(shop_id, lower(name));

-- ------------------------------------------------------------------------------
-- 3. Orders, Invoices & Payments
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  order_number text NOT NULL,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('draft', 'confirmed', 'packed', 'out_for_delivery', 'delivered', 'cancelled')),
  delivery_status text NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'scheduled', 'delivered', 'pickup')),
  delivery_date date DEFAULT CURRENT_DATE,
  subtotal numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (subtotal >= 0),
  tax_amount numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (tax_amount >= 0),
  discount_amount numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (discount_amount >= 0),
  total_amount numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (total_amount >= 0),
  notes text,
  source text NOT NULL DEFAULT 'chat' CHECK (source IN ('chat', 'manual', 'repeat')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, order_number)
);

CREATE INDEX IF NOT EXISTS idx_orders_shop_customer ON public.orders(shop_id, customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_shop_delivery ON public.orders(shop_id, delivery_date, delivery_status);

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name text NOT NULL,
  unit text NOT NULL,
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
  line_total numeric(12, 2) NOT NULL CHECK (line_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items(order_id);

CREATE TABLE IF NOT EXISTS public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  invoice_number text NOT NULL,
  status text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partial', 'paid', 'void')),
  subtotal numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (subtotal >= 0),
  tax_amount numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (tax_amount >= 0),
  discount_amount numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (discount_amount >= 0),
  total_amount numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (total_amount >= 0),
  paid_amount numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (paid_amount >= 0),
  due_date date DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, invoice_number)
);

CREATE INDEX IF NOT EXISTS idx_invoices_shop_customer ON public.invoices(shop_id, customer_id, status);

CREATE TABLE IF NOT EXISTS public.invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  description text NOT NULL,
  unit text NOT NULL DEFAULT 'unit',
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
  line_total numeric(12, 2) NOT NULL CHECK (line_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  method text NOT NULL DEFAULT 'cash' CHECK (method IN ('cash', 'upi', 'bank_transfer', 'card', 'other')),
  reference text,
  notes text,
  paid_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_shop_customer ON public.payments(shop_id, customer_id, paid_at DESC);

-- ------------------------------------------------------------------------------
-- 4. Inventory Ledger, Expenses & Reminders
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  movement_type text NOT NULL CHECK (movement_type IN ('purchase', 'sale', 'adjustment', 'return')),
  quantity_delta numeric(12, 3) NOT NULL,
  balance_after numeric(12, 3) NOT NULL,
  reference_type text,
  reference_id uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_shop_product ON public.stock_movements(shop_id, product_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'general',
  description text NOT NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  payment_method text NOT NULL DEFAULT 'cash',
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  reminder_type text NOT NULL DEFAULT 'payment_due' CHECK (reminder_type IN ('payment_due', 'delivery', 'promise_followup')),
  due_date date,
  amount_due numeric(12, 2) DEFAULT 0.00,
  draft_message text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'resolved', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 5. AI Chat, Audit Logs, Idempotency & Geniffy Memory Refs
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  title text NOT NULL DEFAULT 'Business Assistant',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
  content text NOT NULL,
  tool_calls jsonb,
  action_results jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_conv ON public.chat_messages(conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  actor_user_id uuid,
  action_type text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  summary text NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_shop ON public.activity_logs(shop_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  key text NOT NULL,
  operation text NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, key)
);

CREATE TABLE IF NOT EXISTS public.geniffy_memory_refs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id uuid,
  memory_id text NOT NULL,
  content_summary text NOT NULL,
  is_corrected boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_geniffy_refs_shop_customer ON public.geniffy_memory_refs(shop_id, customer_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 6. Authoritative Financial Views
-- ------------------------------------------------------------------------------

CREATE OR REPLACE VIEW public.customer_balances_v AS
SELECT
  c.id AS customer_id,
  c.shop_id,
  c.name,
  c.phone,
  COALESCE(inv.total_billed, 0.00)::numeric(12, 2) AS total_billed,
  COALESCE(pay.total_paid, 0.00)::numeric(12, 2) AS total_paid,
  GREATEST(COALESCE(inv.total_billed, 0.00) - COALESCE(pay.total_paid, 0.00), 0.00)::numeric(12, 2) AS outstanding_balance
FROM public.customers c
LEFT JOIN (
  SELECT customer_id, shop_id, SUM(total_amount) AS total_billed
  FROM public.invoices
  WHERE status <> 'void'
  GROUP BY customer_id, shop_id
) inv ON inv.customer_id = c.id AND inv.shop_id = c.shop_id
LEFT JOIN (
  SELECT customer_id, shop_id, SUM(amount) AS total_paid
  FROM public.payments
  GROUP BY customer_id, shop_id
) pay ON pay.customer_id = c.id AND pay.shop_id = c.shop_id;

-- ------------------------------------------------------------------------------
-- 7. Row Level Security (RLS)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_shop_member(target_shop_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.shop_members sm
    WHERE sm.shop_id = target_shop_id
      AND sm.user_id = auth.uid()
  );
$$;

ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.geniffy_memory_refs ENABLE ROW LEVEL SECURITY;

CREATE POLICY shops_member_access ON public.shops
  FOR ALL USING (owner_id = auth.uid() OR public.is_shop_member(id));

CREATE POLICY shop_members_access ON public.shop_members
  FOR ALL USING (user_id = auth.uid() OR public.is_shop_member(shop_id));

CREATE POLICY business_settings_isolation ON public.business_settings
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY customers_isolation ON public.customers
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY categories_isolation ON public.categories
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY products_isolation ON public.products
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY orders_isolation ON public.orders
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY order_items_isolation ON public.order_items
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY invoices_isolation ON public.invoices
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY invoice_items_isolation ON public.invoice_items
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY payments_isolation ON public.payments
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY stock_movements_isolation ON public.stock_movements
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY expenses_isolation ON public.expenses
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY reminders_isolation ON public.reminders
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY conversations_isolation ON public.conversations
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY chat_messages_isolation ON public.chat_messages
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY activity_logs_isolation ON public.activity_logs
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY idempotency_keys_isolation ON public.idempotency_keys
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY geniffy_memory_refs_isolation ON public.geniffy_memory_refs
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

-- ------------------------------------------------------------------------------
-- 8. Transactional RPC: Create Order + Invoice + Stock Movements + Optional Payment
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_order_tx(
  p_shop_id uuid,
  p_customer_id uuid,
  p_items jsonb,
  p_payment_amount numeric DEFAULT 0,
  p_payment_method text DEFAULT 'cash',
  p_delivery_date date DEFAULT CURRENT_DATE,
  p_notes text DEFAULT NULL,
  p_source text DEFAULT 'chat',
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing jsonb;
  v_order_id uuid;
  v_invoice_id uuid;
  v_payment_id uuid;
  v_order_number text;
  v_invoice_number text;
  v_subtotal numeric(12, 2) := 0.00;
  v_item jsonb;
  v_product record;
  v_qty numeric(12, 3);
  v_line_total numeric(12, 2);
  v_new_stock numeric(12, 3);
  v_invoice_status text;
  v_result jsonb;
BEGIN
  IF p_idempotency_key IS NOT NULL THEN
    SELECT response INTO v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;
    IF v_existing IS NOT NULL THEN
      RETURN v_existing;
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.customers WHERE id = p_customer_id AND shop_id = p_shop_id) THEN
    RAISE EXCEPTION 'Customer not found in shop';
  END IF;

  v_order_number := 'ORD-' || to_char(now(), 'YYYYMMDD') || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
  v_invoice_number := 'INV-' || to_char(now(), 'YYYYMMDD') || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);

  INSERT INTO public.orders (shop_id, customer_id, order_number, status, delivery_status, delivery_date, notes, source)
  VALUES (p_shop_id, p_customer_id, v_order_number, 'confirmed', 'scheduled', COALESCE(p_delivery_date, CURRENT_DATE), p_notes, p_source)
  RETURNING id INTO v_order_id;

  INSERT INTO public.invoices (shop_id, customer_id, order_id, invoice_number, status, due_date)
  VALUES (p_shop_id, p_customer_id, v_order_id, v_invoice_number, 'unpaid', COALESCE(p_delivery_date, CURRENT_DATE))
  RETURNING id INTO v_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::uuid AND shop_id = p_shop_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % not found in shop', v_item->>'product_id';
    END IF;

    v_qty := (v_item->>'quantity')::numeric(12, 3);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Quantity must be positive';
    END IF;

    IF v_product.stock_qty < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (available: %, requested: %)', v_product.name, v_product.stock_qty, v_qty;
    END IF;

    v_line_total := round(v_qty * v_product.price, 2);
    v_subtotal := v_subtotal + v_line_total;
    v_new_stock := v_product.stock_qty - v_qty;

    INSERT INTO public.order_items (shop_id, order_id, product_id, product_name, unit, quantity, unit_price, line_total)
    VALUES (p_shop_id, v_order_id, v_product.id, v_product.name, v_product.unit, v_qty, v_product.price, v_line_total);

    INSERT INTO public.invoice_items (shop_id, invoice_id, product_id, description, unit, quantity, unit_price, line_total)
    VALUES (p_shop_id, v_invoice_id, v_product.id, v_product.name, v_product.unit, v_qty, v_product.price, v_line_total);

    UPDATE public.products SET stock_qty = v_new_stock, updated_at = now() WHERE id = v_product.id;

    INSERT INTO public.stock_movements (shop_id, product_id, movement_type, quantity_delta, balance_after, reference_type, reference_id, notes)
    VALUES (p_shop_id, v_product.id, 'sale', -v_qty, v_new_stock, 'order', v_order_id, 'Order ' || v_order_number);
  END LOOP;

  UPDATE public.orders
  SET subtotal = v_subtotal, total_amount = v_subtotal, updated_at = now()
  WHERE id = v_order_id;

  IF COALESCE(p_payment_amount, 0) > 0 THEN
    INSERT INTO public.payments (shop_id, customer_id, invoice_id, order_id, amount, method, notes)
    VALUES (p_shop_id, p_customer_id, v_invoice_id, v_order_id, p_payment_amount, COALESCE(p_payment_method, 'cash'), 'Payment with order ' || v_order_number)
    RETURNING id INTO v_payment_id;
  END IF;

  v_invoice_status := CASE
    WHEN COALESCE(p_payment_amount, 0) >= v_subtotal THEN 'paid'
    WHEN COALESCE(p_payment_amount, 0) > 0 THEN 'partial'
    ELSE 'unpaid'
  END;

  UPDATE public.invoices
  SET subtotal = v_subtotal,
      total_amount = v_subtotal,
      paid_amount = LEAST(COALESCE(p_payment_amount, 0), v_subtotal),
      status = v_invoice_status,
      updated_at = now()
  WHERE id = v_invoice_id;

  v_result := jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'invoice_id', v_invoice_id,
    'invoice_number', v_invoice_number,
    'payment_id', v_payment_id,
    'total_amount', v_subtotal,
    'paid_amount', COALESCE(p_payment_amount, 0),
    'invoice_status', v_invoice_status
  );

  IF p_idempotency_key IS NOT NULL THEN
    INSERT INTO public.idempotency_keys (shop_id, key, operation, response)
    VALUES (p_shop_id, p_idempotency_key, 'order.create', v_result);
  END IF;

  RETURN v_result;
END;
$$;
