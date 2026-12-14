-- ==============================================================================
-- DHANDLY — Wholesale ERP Upgrade Migration (Idempotent, Re-run Safe & ACID)
-- ==============================================================================

-- 1. Extend Customers
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS shipping_address text,
  ADD COLUMN IF NOT EXISTS business_name text,
  ADD COLUMN IF NOT EXISTS gstin text,
  ADD COLUMN IF NOT EXISTS customer_type text NOT NULL DEFAULT 'retail',
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS opening_balance_type text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS opening_balance_amount numeric(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS opening_balance_set boolean NOT NULL DEFAULT false;

DO $$ BEGIN
  ALTER TABLE public.customers DROP CONSTRAINT IF EXISTS customers_opening_balance_type_check;
  ALTER TABLE public.customers
    ADD CONSTRAINT customers_opening_balance_type_check
    CHECK (opening_balance_type IN ('none', 'due', 'advance'));
  ALTER TABLE public.customers DROP CONSTRAINT IF EXISTS customers_opening_balance_amount_check;
  ALTER TABLE public.customers
    ADD CONSTRAINT customers_opening_balance_amount_check
    CHECK (opening_balance_amount >= 0);
END $$;

-- Composite unique keys on parent tables to enforce same-shop foreign keys
CREATE UNIQUE INDEX IF NOT EXISTS uq_customers_shop_id ON public.customers(shop_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_shop_id ON public.products(shop_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_shop_id ON public.invoices(shop_id, id);

-- 2. Extend Products
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS barcode text,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS category_name text,
  ADD COLUMN IF NOT EXISTS wholesale_price numeric(12, 2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS tax_rate numeric(5, 2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS default_discount numeric(5, 2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS image_url text;

-- 3. Extend Invoices & Invoice Items
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS discount_percent numeric(5, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS additional_charges numeric(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS advance_used numeric(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS invoice_date date NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS payment_terms text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_reason text;

ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS invoices_status_check;
ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_status_check
  CHECK (status IN ('draft', 'issued', 'unpaid', 'partial', 'paid', 'overdue', 'cancelled', 'void'));

ALTER TABLE public.invoice_items
  ADD COLUMN IF NOT EXISTS discount_percent numeric(5, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS discount_amount numeric(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS tax_rate numeric(5, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS tax_amount numeric(12, 2) NOT NULL DEFAULT 0.00;

-- 4. Extend Payments
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS is_reversal boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reversed_payment_id uuid REFERENCES public.payments(id) ON DELETE RESTRICT;

-- 5. Extend Expenses
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS vendor text,
  ADD COLUMN IF NOT EXISTS reference_number text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS receipt_url text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

ALTER TABLE public.expenses DROP CONSTRAINT IF EXISTS expenses_status_check;
ALTER TABLE public.expenses
  ADD CONSTRAINT expenses_status_check CHECK (status IN ('active', 'reversed'));

-- 6. Extend Business Settings
ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS business_name text,
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS website text,
  ADD COLUMN IF NOT EXISTS gstin text,
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  ADD COLUMN IF NOT EXISTS invoice_next_number integer NOT NULL DEFAULT 1001,
  ADD COLUMN IF NOT EXISTS default_payment_terms text DEFAULT 'Due on receipt',
  ADD COLUMN IF NOT EXISTS invoice_footer text DEFAULT 'Thank you for your business!',
  ADD COLUMN IF NOT EXISTS return_policy text DEFAULT 'Returns accepted within 7 days with original invoice.',
  ADD COLUMN IF NOT EXISTS default_low_stock_threshold numeric(12, 3) NOT NULL DEFAULT 5.000;

-- 7. Auditable Customer Ledger Entries (ON DELETE RESTRICT preserves financial history)
CREATE TABLE IF NOT EXISTS public.customer_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  entry_date timestamptz NOT NULL DEFAULT now(),
  entry_type text NOT NULL CHECK (entry_type IN (
    'opening_due', 'opening_advance', 'invoice_debit', 'payment_credit',
    'return_credit', 'advance_applied', 'payment_reversal',
    'invoice_cancellation', 'manual_adjustment'
  )),
  reference_type text,
  reference_id uuid,
  reference_number text,
  debit numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (debit >= 0),
  credit numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (credit >= 0),
  description text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_cust_ledger_same_shop FOREIGN KEY (shop_id, customer_id)
    REFERENCES public.customers(shop_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_cust_ledger_shop_customer ON public.customer_ledger_entries(shop_id, customer_id, entry_date ASC);

-- 8. Product Returns & Refunds (same-shop composite FKs + ON DELETE RESTRICT)
CREATE TABLE IF NOT EXISTS public.returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  return_number text NOT NULL,
  status text NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted', 'rejected')),
  settlement_type text NOT NULL DEFAULT 'advance' CHECK (settlement_type IN ('advance', 'cash', 'upi', 'bank_transfer', 'card')),
  restore_stock boolean NOT NULL DEFAULT true,
  total_amount numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (total_amount >= 0),
  reason text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, return_number),
  CONSTRAINT fk_returns_customer_same_shop FOREIGN KEY (shop_id, customer_id)
    REFERENCES public.customers(shop_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_returns_invoice_same_shop FOREIGN KEY (shop_id, invoice_id)
    REFERENCES public.invoices(shop_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_returns_shop_id ON public.returns(shop_id, id);
CREATE INDEX IF NOT EXISTS idx_returns_shop_customer ON public.returns(shop_id, customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.return_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  return_id uuid NOT NULL,
  product_id uuid NOT NULL,
  product_name text NOT NULL,
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
  line_total numeric(12, 2) NOT NULL CHECK (line_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_return_items_return_same_shop FOREIGN KEY (shop_id, return_id)
    REFERENCES public.returns(shop_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_return_items_product_same_shop FOREIGN KEY (shop_id, product_id)
    REFERENCES public.products(shop_id, id) ON DELETE RESTRICT
);

-- 9. Suppliers & Purchase Management (same-shop composite FKs + ON DELETE RESTRICT)
CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text,
  email text,
  address text,
  gstin text,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_suppliers_shop_id ON public.suppliers(shop_id, id);

CREATE TABLE IF NOT EXISTS public.purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL,
  purchase_number text NOT NULL,
  supplier_invoice_ref text,
  purchase_date date NOT NULL DEFAULT CURRENT_DATE,
  subtotal numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (subtotal >= 0),
  tax_amount numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (tax_amount >= 0),
  other_charges numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (other_charges >= 0),
  total_amount numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (total_amount >= 0),
  paid_amount numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (paid_amount >= 0),
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'partial', 'paid')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, purchase_number),
  CONSTRAINT fk_purchases_supplier_same_shop FOREIGN KEY (shop_id, supplier_id)
    REFERENCES public.suppliers(shop_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_purchases_shop_id ON public.purchases(shop_id, id);
CREATE INDEX IF NOT EXISTS idx_purchases_shop_supplier ON public.purchases(shop_id, supplier_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.purchase_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  purchase_id uuid NOT NULL,
  product_id uuid NOT NULL,
  product_name text NOT NULL,
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  unit_cost numeric(12, 2) NOT NULL CHECK (unit_cost >= 0),
  line_total numeric(12, 2) NOT NULL CHECK (line_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_purchase_items_purchase_same_shop FOREIGN KEY (shop_id, purchase_id)
    REFERENCES public.purchases(shop_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_purchase_items_product_same_shop FOREIGN KEY (shop_id, product_id)
    REFERENCES public.products(shop_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.supplier_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL,
  purchase_id uuid,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  method text NOT NULL DEFAULT 'bank_transfer',
  reference text,
  notes text,
  paid_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_sup_pay_supplier_same_shop FOREIGN KEY (shop_id, supplier_id)
    REFERENCES public.suppliers(shop_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.supplier_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL,
  entry_date timestamptz NOT NULL DEFAULT now(),
  entry_type text NOT NULL CHECK (entry_type IN ('purchase_credit', 'payment_debit', 'manual_adjustment')),
  reference_number text,
  debit numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (debit >= 0),
  credit numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (credit >= 0),
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_sup_ledger_same_shop FOREIGN KEY (shop_id, supplier_id)
    REFERENCES public.suppliers(shop_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_sup_ledger_shop_supplier ON public.supplier_ledger_entries(shop_id, supplier_id, entry_date ASC);

-- 10. Reconciled Customer Balances View (preserves 0001 columns + adds returns & advance)
CREATE OR REPLACE VIEW public.customer_balances_v AS
WITH billed AS (
  SELECT customer_id, shop_id, SUM(total_amount) AS total_billed
  FROM public.invoices
  WHERE status NOT IN ('void', 'cancelled', 'draft')
  GROUP BY customer_id, shop_id
),
paid AS (
  SELECT customer_id, shop_id, SUM(CASE WHEN is_reversal THEN -amount ELSE amount END) AS total_paid
  FROM public.payments
  GROUP BY customer_id, shop_id
),
ret AS (
  SELECT customer_id, shop_id, SUM(total_amount) AS total_returns
  FROM public.returns
  WHERE status = 'accepted'
  GROUP BY customer_id, shop_id
),
net AS (
  SELECT
    c.id AS customer_id,
    c.shop_id,
    c.name,
    c.phone,
    COALESCE(b.total_billed, 0.00)::numeric(12, 2) AS total_billed,
    COALESCE(p.total_paid, 0.00)::numeric(12, 2) AS total_paid,
    (
      CASE WHEN c.opening_balance_type = 'due' THEN COALESCE(c.opening_balance_amount, 0.00) ELSE 0.00 END
      + COALESCE(b.total_billed, 0.00)
      - CASE WHEN c.opening_balance_type = 'advance' THEN COALESCE(c.opening_balance_amount, 0.00) ELSE 0.00 END
      - COALESCE(p.total_paid, 0.00)
      - COALESCE(r.total_returns, 0.00)
    )::numeric(12, 2) AS net_balance,
    COALESCE(r.total_returns, 0.00)::numeric(12, 2) AS total_returns
  FROM public.customers c
  LEFT JOIN billed b ON b.customer_id = c.id AND b.shop_id = c.shop_id
  LEFT JOIN paid p ON p.customer_id = c.id AND p.shop_id = c.shop_id
  LEFT JOIN ret r ON r.customer_id = c.id AND r.shop_id = c.shop_id
)
SELECT
  customer_id,
  shop_id,
  name,
  phone,
  total_billed,
  total_paid,
  GREATEST(net_balance, 0.00)::numeric(12, 2) AS outstanding_balance,
  total_returns,
  GREATEST(-net_balance, 0.00)::numeric(12, 2) AS advance_balance
FROM net;

-- 11. RLS Policies on New Tables (Idempotent DROP IF EXISTS + CREATE)
ALTER TABLE public.customer_ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_ledger_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS customer_ledger_isolation ON public.customer_ledger_entries;
CREATE POLICY customer_ledger_isolation ON public.customer_ledger_entries
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS returns_isolation ON public.returns;
CREATE POLICY returns_isolation ON public.returns
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS return_items_isolation ON public.return_items;
CREATE POLICY return_items_isolation ON public.return_items
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS suppliers_isolation ON public.suppliers;
CREATE POLICY suppliers_isolation ON public.suppliers
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS purchases_isolation ON public.purchases;
CREATE POLICY purchases_isolation ON public.purchases
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS purchase_items_isolation ON public.purchase_items;
CREATE POLICY purchase_items_isolation ON public.purchase_items
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS supplier_payments_isolation ON public.supplier_payments;
CREATE POLICY supplier_payments_isolation ON public.supplier_payments
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS supplier_ledger_isolation ON public.supplier_ledger_entries;
CREATE POLICY supplier_ledger_isolation ON public.supplier_ledger_entries
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

-- 12. Atomic Transactional RPCs for Invoice Cancellation, Returns & Purchases
CREATE OR REPLACE FUNCTION public.cancel_invoice_tx(
  p_shop_id uuid,
  p_invoice_id uuid,
  p_reason text,
  p_user_id uuid DEFAULT NULL
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_inv public.invoices%ROWTYPE;
  v_was_draft boolean;
  v_item record;
  v_prod record;
  v_next_stock numeric(12, 3);
BEGIN
  SELECT * INTO v_inv
  FROM public.invoices
  WHERE id = p_invoice_id AND shop_id = p_shop_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found in shop';
  END IF;
  IF v_inv.status IN ('cancelled', 'void') THEN
    RAISE EXCEPTION 'Invoice is already cancelled';
  END IF;
  v_was_draft := (v_inv.status = 'draft');

  UPDATE public.invoices
  SET status = 'cancelled', cancelled_at = now(), cancel_reason = p_reason, updated_at = now()
  WHERE id = p_invoice_id AND shop_id = p_shop_id
  RETURNING * INTO v_inv;

  IF NOT v_was_draft THEN
    FOR v_item IN SELECT * FROM public.invoice_items WHERE invoice_id = p_invoice_id AND shop_id = p_shop_id
    LOOP
      IF v_item.product_id IS NOT NULL THEN
        SELECT * INTO v_prod FROM public.products
        WHERE id = v_item.product_id AND shop_id = p_shop_id FOR UPDATE;
        IF FOUND THEN
          v_next_stock := v_prod.stock_qty + v_item.quantity;
          UPDATE public.products SET stock_qty = v_next_stock, updated_at = now() WHERE id = v_prod.id;
          INSERT INTO public.stock_movements (shop_id, product_id, movement_type, quantity_delta, balance_after, reference_type, reference_id, notes)
          VALUES (p_shop_id, v_prod.id, 'return', v_item.quantity, v_next_stock, 'invoice_cancellation', p_invoice_id, 'Cancelled ' || v_inv.invoice_number || ': ' || p_reason);
        END IF;
      END IF;
    END LOOP;

    INSERT INTO public.customer_ledger_entries (shop_id, customer_id, entry_type, reference_type, reference_id, reference_number, debit, credit, description, created_by)
    VALUES (p_shop_id, v_inv.customer_id, 'invoice_cancellation', 'invoice', p_invoice_id, v_inv.invoice_number, 0, v_inv.total_amount, 'Cancelled ' || v_inv.invoice_number || ': ' || p_reason, p_user_id);
  END IF;

  RETURN v_inv;
END;
$$;
