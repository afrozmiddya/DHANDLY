-- ============================================================================
-- DHANDLY Phase 1.4.2 Migration (0005): Strict Message-Level Replay Protection
-- 1. Add payload_hash to idempotency_keys for canonical payload fingerprinting
-- 2. Add chat_request_locks for persistent serverless request-level replay protection
-- 3. Update create_order_tx, record_payment_tx, correct_order_item_tx,
--    create_product_return_tx to enforce payload fingerprint & replay flags
-- 4. Lock down all SECURITY DEFINER RPCs to service_role only
-- ============================================================================

ALTER TABLE public.idempotency_keys
  ADD COLUMN IF NOT EXISTS payload_hash text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.chat_request_locks (
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  message_id uuid NOT NULL,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('processing', 'completed', 'failed')),
  response jsonb,
  error_message text,
  has_financial_mutation boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, message_id)
);

ALTER TABLE public.chat_request_locks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chat_request_locks_isolation ON public.chat_request_locks;
CREATE POLICY chat_request_locks_isolation ON public.chat_request_locks
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

-- ----------------------------------------------------------------------------
-- 1. Hardened Order Creation with Payload Fingerprint
-- ----------------------------------------------------------------------------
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
SET search_path = public
AS $$
DECLARE
  v_existing jsonb;
  v_existing_op text;
  v_existing_hash text;
  v_payload_hash text;
  v_claimed boolean := false;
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
  IF p_shop_id IS NULL OR p_customer_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID and Customer ID are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required for order.create';
  END IF;

  v_payload_hash := encode(
    sha256(
      convert_to(
        jsonb_build_object(
          'shop_id', p_shop_id,
          'customer_id', p_customer_id,
          'items', COALESCE(p_items, '[]'::jsonb),
          'payment_amount', round(COALESCE(p_payment_amount, 0), 2),
          'payment_method', COALESCE(p_payment_method, 'cash')
        )::text,
        'UTF8'
      )
    ),
    'hex'
  );

  INSERT INTO public.idempotency_keys (shop_id, key, operation, payload_hash, response)
  VALUES (p_shop_id, p_idempotency_key, 'order.create', v_payload_hash, '{"__pending": true}'::jsonb)
  ON CONFLICT (shop_id, key) DO NOTHING;

  IF FOUND THEN
    v_claimed := true;
  ELSE
    SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;

    IF v_existing_op IS DISTINCT FROM 'order.create' THEN
      RAISE EXCEPTION 'Idempotency key % already used for operation %', p_idempotency_key, v_existing_op;
    END IF;
    IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different order payload', p_idempotency_key;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotent_replay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate order request in progress for key %', p_idempotency_key;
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
    v_qty := (v_item->>'quantity')::numeric(12, 3);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be positive';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'product_id')::uuid AND shop_id = p_shop_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % not found in shop', COALESCE(v_item->>'product_id', '<NULL>');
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

  IF COALESCE(p_payment_amount, 0) > v_subtotal THEN
    RAISE EXCEPTION 'Payment amount (%) exceeds order total (%)', p_payment_amount, v_subtotal;
  END IF;

  IF COALESCE(p_payment_amount, 0) <= 0 THEN
    v_invoice_status := 'unpaid';
  ELSIF p_payment_amount >= v_subtotal THEN
    v_invoice_status := 'paid';
  ELSE
    v_invoice_status := 'partial';
  END IF;

  UPDATE public.invoices
  SET subtotal = v_subtotal,
      total_amount = v_subtotal,
      paid_amount = COALESCE(p_payment_amount, 0),
      status = v_invoice_status,
      updated_at = now()
  WHERE id = v_invoice_id;

  IF COALESCE(p_payment_amount, 0) > 0 THEN
    INSERT INTO public.payments (shop_id, customer_id, invoice_id, order_id, amount, method, notes)
    VALUES (p_shop_id, p_customer_id, v_invoice_id, v_order_id, p_payment_amount, COALESCE(p_payment_method, 'cash'), 'Payment with order ' || v_order_number)
    RETURNING id INTO v_payment_id;
  END IF;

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

  IF v_claimed THEN
    UPDATE public.idempotency_keys
    SET response = v_result, updated_at = now()
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;
  END IF;

  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Hardened Payment Recording with Payload Fingerprint
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_payment_tx(
  p_shop_id uuid,
  p_customer_id uuid,
  p_amount numeric,
  p_method text DEFAULT 'cash',
  p_invoice_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing jsonb;
  v_existing_op text;
  v_existing_hash text;
  v_payload_hash text;
  v_claimed boolean := false;
  v_shop_exists boolean;
  v_customer_exists boolean;
  v_payment_id uuid;
  v_payment_row jsonb;
  v_remaining numeric;
  v_inv record;
  v_due numeric;
  v_applied numeric;
  v_new_paid numeric;
  v_new_status text;
  v_outstanding numeric := 0;
  v_result jsonb;
BEGIN
  IF p_shop_id IS NULL OR p_customer_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID and Customer ID are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  SELECT EXISTS(SELECT 1 FROM public.shops WHERE id = p_shop_id) INTO v_shop_exists;
  IF NOT v_shop_exists THEN
    RAISE EXCEPTION 'Shop not found';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required for payment.record';
  END IF;

  v_payload_hash := encode(
    sha256(
      convert_to(
        jsonb_build_object(
          'shop_id', p_shop_id,
          'customer_id', p_customer_id,
          'amount', round(p_amount, 2),
          'method', COALESCE(p_method, 'cash'),
          'invoice_id', p_invoice_id
        )::text,
        'UTF8'
      )
    ),
    'hex'
  );

  INSERT INTO public.idempotency_keys (shop_id, key, operation, payload_hash, response)
  VALUES (p_shop_id, p_idempotency_key, 'payment.record', v_payload_hash, '{"__pending": true}'::jsonb)
  ON CONFLICT (shop_id, key) DO NOTHING;

  IF FOUND THEN
    v_claimed := true;
  ELSE
    SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;

    IF v_existing_op IS DISTINCT FROM 'payment.record' THEN
      RAISE EXCEPTION 'Idempotency key % already used for operation %', p_idempotency_key, v_existing_op;
    END IF;
    IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different payment payload', p_idempotency_key;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate payment request in progress for key %', p_idempotency_key;
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.customers WHERE id = p_customer_id AND shop_id = p_shop_id
  ) INTO v_customer_exists;

  IF NOT v_customer_exists THEN
    RAISE EXCEPTION 'Customer not found in shop';
  END IF;

  IF p_invoice_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.invoices WHERE id = p_invoice_id AND shop_id = p_shop_id AND customer_id = p_customer_id
  ) THEN
    RAISE EXCEPTION 'Invoice not found for customer in shop';
  END IF;

  INSERT INTO public.payments (
    shop_id, customer_id, invoice_id, amount, method, notes
  ) VALUES (
    p_shop_id,
    p_customer_id,
    p_invoice_id,
    round(p_amount, 2),
    COALESCE(p_method, 'cash'),
    COALESCE(p_notes, 'Customer payment recorded')
  )
  RETURNING id, to_jsonb(payments.*) INTO v_payment_id, v_payment_row;

  IF to_regclass('public.customer_ledger_entries') IS NOT NULL THEN
    INSERT INTO public.customer_ledger_entries (
      shop_id, customer_id, entry_date, entry_type, reference_type,
      reference_id, reference_number, debit, credit, description
    ) VALUES (
      p_shop_id,
      p_customer_id,
      now(),
      'payment_credit',
      'payment',
      v_payment_id,
      'PAYMENT',
      0,
      round(p_amount, 2),
      COALESCE(p_notes, 'Payment (' || COALESCE(p_method, 'cash') || ')')
    );
  END IF;

  v_remaining := round(p_amount, 2);
  FOR v_inv IN
    SELECT id, total_amount, paid_amount
    FROM public.invoices
    WHERE shop_id = p_shop_id
      AND customer_id = p_customer_id
      AND status IN ('unpaid', 'partial', 'issued', 'partially_paid', 'overdue')
    ORDER BY created_at ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    DECLARE
      v_adv_used numeric := 0;
    BEGIN
      IF EXISTS(
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'invoices' AND column_name = 'advance_used'
      ) THEN
        EXECUTE 'SELECT COALESCE(advance_used, 0) FROM public.invoices WHERE id = $1'
          INTO v_adv_used USING v_inv.id;
      END IF;

      v_due := GREATEST(COALESCE(v_inv.total_amount, 0) - (COALESCE(v_inv.paid_amount, 0) + v_adv_used), 0);
      IF v_due > 0 THEN
        v_applied := LEAST(v_due, v_remaining);
        v_new_paid := round(COALESCE(v_inv.paid_amount, 0) + v_applied, 2);
        v_new_status := CASE
          WHEN (v_new_paid + v_adv_used) >= COALESCE(v_inv.total_amount, 0) THEN 'paid'
          ELSE 'partial'
        END;

        UPDATE public.invoices
        SET paid_amount = v_new_paid,
            status = v_new_status,
            updated_at = now()
        WHERE id = v_inv.id;

        v_remaining := round(v_remaining - v_applied, 2);
      END IF;
    END;
  END LOOP;

  SELECT COALESCE(outstanding_balance, 0)
  INTO v_outstanding
  FROM public.customer_balances_v
  WHERE shop_id = p_shop_id AND customer_id = p_customer_id;

  v_result := jsonb_build_object(
    'payment', v_payment_row,
    'customerOutstanding', COALESCE(v_outstanding, 0)
  );

  IF v_claimed THEN
    UPDATE public.idempotency_keys
    SET response = v_result, updated_at = now()
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;
  END IF;

  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Hardened Order Item Correction with Payload Fingerprint
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.correct_order_item_tx(
  p_shop_id uuid,
  p_order_id uuid,
  p_product_id uuid,
  p_new_quantity numeric,
  p_reason text DEFAULT 'Order quantity correction',
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing jsonb;
  v_existing_op text;
  v_existing_hash text;
  v_payload_hash text;
  v_claimed boolean := false;
  v_shop_exists boolean;
  v_order record;
  v_item record;
  v_invoice record;
  v_product record;
  v_qty_delta numeric;
  v_new_line_total numeric;
  v_old_subtotal numeric;
  v_new_subtotal numeric;
  v_new_order_tax numeric;
  v_new_order_discount numeric;
  v_old_order_total numeric;
  v_new_order_total numeric;
  v_old_inv_total numeric;
  v_new_inv_tax numeric;
  v_new_inv_discount numeric;
  v_inv_charges numeric := 0;
  v_inv_adv_used numeric := 0;
  v_new_inv_total numeric;
  v_inv_settled numeric;
  v_new_inv_status text;
  v_payable_delta numeric;
  v_new_stock numeric;
  v_outstanding numeric := 0;
  v_has_erp_cols boolean;
  v_result jsonb;
BEGIN
  IF p_shop_id IS NULL OR p_order_id IS NULL OR p_product_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID, Order ID, and Product ID are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  SELECT EXISTS(SELECT 1 FROM public.shops WHERE id = p_shop_id) INTO v_shop_exists;
  IF NOT v_shop_exists THEN
    RAISE EXCEPTION 'Shop not found';
  END IF;

  IF p_new_quantity IS NULL OR p_new_quantity <= 0 THEN
    RAISE EXCEPTION 'Corrected quantity must be greater than zero';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required for order.correct';
  END IF;

  v_payload_hash := encode(
    sha256(
      convert_to(
        jsonb_build_object(
          'shop_id', p_shop_id,
          'order_id', p_order_id,
          'product_id', p_product_id,
          'new_quantity', round(p_new_quantity, 3)
        )::text,
        'UTF8'
      )
    ),
    'hex'
  );

  INSERT INTO public.idempotency_keys (shop_id, key, operation, payload_hash, response)
  VALUES (p_shop_id, p_idempotency_key, 'order.correct', v_payload_hash, '{"__pending": true}'::jsonb)
  ON CONFLICT (shop_id, key) DO NOTHING;

  IF FOUND THEN
    v_claimed := true;
  ELSE
    SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;

    IF v_existing_op IS DISTINCT FROM 'order.correct' THEN
      RAISE EXCEPTION 'Idempotency key % already used for operation %', p_idempotency_key, v_existing_op;
    END IF;
    IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different correction payload', p_idempotency_key;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate order correction request in progress for key %', p_idempotency_key;
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id AND shop_id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found in shop'; END IF;
  IF v_order.status = 'cancelled' THEN RAISE EXCEPTION 'Cannot correct a cancelled order'; END IF;

  SELECT * INTO v_item FROM public.order_items WHERE order_id = p_order_id AND product_id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found in order'; END IF;

  SELECT * INTO v_product FROM public.products WHERE id = p_product_id AND shop_id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found in shop'; END IF;

  v_qty_delta := round(p_new_quantity - v_item.quantity, 3);
  IF v_qty_delta = 0 THEN RAISE EXCEPTION 'New quantity matches existing quantity'; END IF;
  IF v_qty_delta > 0 AND v_product.stock_qty < v_qty_delta THEN
    RAISE EXCEPTION 'Insufficient stock for % (available: %, additional needed: %)', v_product.name, v_product.stock_qty, v_qty_delta;
  END IF;

  v_old_subtotal := COALESCE(v_order.subtotal, 0);
  v_old_order_total := COALESCE(v_order.total_amount, 0);
  v_new_line_total := round(p_new_quantity * v_item.unit_price, 2);

  UPDATE public.order_items SET quantity = p_new_quantity, line_total = v_new_line_total WHERE id = v_item.id;
  SELECT COALESCE(SUM(line_total), 0) INTO v_new_subtotal FROM public.order_items WHERE order_id = p_order_id;

  v_new_order_tax := CASE
    WHEN v_old_subtotal > 0 AND COALESCE(v_order.tax_amount, 0) > 0
      THEN round(v_new_subtotal * (v_order.tax_amount / v_old_subtotal), 2)
    ELSE COALESCE(v_order.tax_amount, 0)
  END;
  v_new_order_discount := LEAST(COALESCE(v_order.discount_amount, 0), v_new_subtotal);
  v_new_order_total := GREATEST(round(v_new_subtotal + v_new_order_tax - v_new_order_discount, 2), 0);

  UPDATE public.orders
  SET subtotal = v_new_subtotal, tax_amount = v_new_order_tax, discount_amount = v_new_order_discount,
      total_amount = v_new_order_total, updated_at = now()
  WHERE id = p_order_id;

  SELECT * INTO v_invoice FROM public.invoices WHERE order_id = p_order_id AND shop_id = p_shop_id FOR UPDATE;
  IF FOUND THEN
    v_old_inv_total := COALESCE(v_invoice.total_amount, 0);
    SELECT EXISTS(
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'invoices' AND column_name = 'additional_charges'
    ) INTO v_has_erp_cols;

    IF v_has_erp_cols THEN
      EXECUTE $sql$
        UPDATE public.invoice_items
        SET quantity = $1,
            discount_amount = round(round($1 * unit_price, 2) * COALESCE(discount_percent, 0) / 100.0, 2),
            tax_amount = round(
              GREATEST(round($1 * unit_price, 2) - round(round($1 * unit_price, 2) * COALESCE(discount_percent, 0) / 100.0, 2), 0)
              * COALESCE(tax_rate, 0) / 100.0, 2
            ),
            line_total = round(
              GREATEST(round($1 * unit_price, 2) - round(round($1 * unit_price, 2) * COALESCE(discount_percent, 0) / 100.0, 2), 0)
              + round(
                  GREATEST(round($1 * unit_price, 2) - round(round($1 * unit_price, 2) * COALESCE(discount_percent, 0) / 100.0, 2), 0)
                  * COALESCE(tax_rate, 0) / 100.0, 2
                ), 2
            )
        WHERE invoice_id = $2 AND product_id = $3
      $sql$ USING p_new_quantity, v_invoice.id, p_product_id;

      EXECUTE $sql$
        SELECT COALESCE(SUM(GREATEST(round(quantity * unit_price, 2) - COALESCE(discount_amount, 0), 0)), 0),
               COALESCE(SUM(COALESCE(tax_amount, 0)), 0)
        FROM public.invoice_items WHERE invoice_id = $1
      $sql$ INTO v_new_subtotal, v_new_inv_tax USING v_invoice.id;

      IF v_new_inv_tax = 0 AND COALESCE(v_invoice.subtotal, 0) > 0 AND COALESCE(v_invoice.tax_amount, 0) > 0 THEN
        v_new_inv_tax := round(v_new_subtotal * (v_invoice.tax_amount / v_invoice.subtotal), 2);
      END IF;

      EXECUTE 'SELECT COALESCE(additional_charges, 0), COALESCE(advance_used, 0) FROM public.invoices WHERE id = $1'
        INTO v_inv_charges, v_inv_adv_used USING v_invoice.id;
    ELSE
      UPDATE public.invoice_items SET quantity = p_new_quantity, line_total = v_new_line_total
      WHERE invoice_id = v_invoice.id AND product_id = p_product_id;
      v_new_inv_tax := CASE
        WHEN COALESCE(v_invoice.subtotal, 0) > 0 AND COALESCE(v_invoice.tax_amount, 0) > 0
          THEN round(v_new_subtotal * (v_invoice.tax_amount / v_invoice.subtotal), 2)
        ELSE COALESCE(v_invoice.tax_amount, 0)
      END;
    END IF;

    v_new_inv_discount := LEAST(COALESCE(v_invoice.discount_amount, 0), v_new_subtotal);
    v_new_inv_total := GREATEST(round(v_new_subtotal + v_new_inv_tax - v_new_inv_discount + v_inv_charges, 2), 0);
    v_inv_settled := COALESCE(v_invoice.paid_amount, 0) + v_inv_adv_used;
    v_new_inv_status := CASE WHEN v_inv_settled >= v_new_inv_total THEN 'paid' WHEN v_inv_settled > 0 THEN 'partial' ELSE 'unpaid' END;

    UPDATE public.invoices
    SET subtotal = v_new_subtotal, tax_amount = v_new_inv_tax, discount_amount = v_new_inv_discount,
        total_amount = v_new_inv_total, status = v_new_inv_status, updated_at = now()
    WHERE id = v_invoice.id;

    v_payable_delta := round(v_new_inv_total - v_old_inv_total, 2);
  ELSE
    v_payable_delta := round(v_new_order_total - v_old_order_total, 2);
  END IF;

  v_new_stock := round(v_product.stock_qty - v_qty_delta, 3);
  UPDATE public.products SET stock_qty = v_new_stock, updated_at = now() WHERE id = p_product_id;

  INSERT INTO public.stock_movements (shop_id, product_id, movement_type, quantity_delta, balance_after, reference_type, reference_id, notes)
  VALUES (p_shop_id, p_product_id, 'adjustment', -v_qty_delta, v_new_stock, 'order', p_order_id, COALESCE(p_reason, 'Order quantity correction: ' || v_order.order_number));

  IF to_regclass('public.customer_ledger_entries') IS NOT NULL AND v_payable_delta <> 0 THEN
    INSERT INTO public.customer_ledger_entries (
      shop_id, customer_id, entry_date, entry_type, reference_type, reference_id, reference_number, debit, credit, description
    ) VALUES (
      p_shop_id, v_order.customer_id, now(), 'manual_adjustment', 'order', p_order_id, v_order.order_number,
      CASE WHEN v_payable_delta > 0 THEN v_payable_delta ELSE 0 END,
      CASE WHEN v_payable_delta < 0 THEN ABS(v_payable_delta) ELSE 0 END,
      COALESCE(p_reason, 'Order quantity correction') || ': ' || v_product.name || ' ' || v_item.quantity || ' -> ' || p_new_quantity
    );
  END IF;

  SELECT COALESCE(outstanding_balance, 0) INTO v_outstanding FROM public.customer_balances_v WHERE shop_id = p_shop_id AND customer_id = v_order.customer_id;

  v_result := jsonb_build_object(
    'orderId', p_order_id, 'orderNumber', v_order.order_number,
    'invoiceId', v_invoice.id, 'invoiceNumber', v_invoice.invoice_number,
    'productId', p_product_id, 'productName', v_product.name,
    'oldQuantity', v_item.quantity, 'newQuantity', p_new_quantity,
    'oldTotal', COALESCE(v_old_inv_total, v_old_order_total),
    'newTotal', COALESCE(v_new_inv_total, v_new_order_total),
    'stockDelta', -v_qty_delta, 'customerOutstanding', COALESCE(v_outstanding, 0)
  );

  IF v_claimed THEN
    UPDATE public.idempotency_keys SET response = v_result, updated_at = now() WHERE shop_id = p_shop_id AND key = p_idempotency_key;
  END IF;
  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Hardened Product Return Creation with Payload Fingerprint
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_product_return_tx(
  p_shop_id uuid,
  p_invoice_id uuid,
  p_items jsonb,
  p_settlement_type text DEFAULT 'advance',
  p_restore_stock boolean DEFAULT true,
  p_status text DEFAULT 'accepted',
  p_reason text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing jsonb;
  v_existing_op text;
  v_existing_hash text;
  v_payload_hash text;
  v_claimed boolean := false;
  v_invoice record;
  v_req jsonb;
  v_product_id uuid;
  v_req_qty numeric;
  v_orig_item record;
  v_prior_returned numeric;
  v_max_returnable numeric;
  v_effective_unit numeric;
  v_line_total numeric;
  v_total_amount numeric := 0;
  v_return_id uuid;
  v_return_number text;
  v_ret_row jsonb;
  v_ret_items jsonb := '[]'::jsonb;
  v_prod record;
  v_next_stock numeric;
  v_outstanding numeric := 0;
  v_advance numeric := 0;
  v_result jsonb;
BEGIN
  IF p_shop_id IS NULL OR p_invoice_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID and Invoice ID are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  IF NOT EXISTS(SELECT 1 FROM public.shops WHERE id = p_shop_id) THEN
    RAISE EXCEPTION 'Shop not found';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Select at least one returned item';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required for return.create';
  END IF;

  v_payload_hash := encode(
    sha256(
      convert_to(
        jsonb_build_object(
          'shop_id', p_shop_id,
          'invoice_id', p_invoice_id,
          'items', p_items,
          'settlement_type', COALESCE(p_settlement_type, 'advance'),
          'restore_stock', COALESCE(p_restore_stock, true),
          'status', COALESCE(p_status, 'accepted')
        )::text,
        'UTF8'
      )
    ),
    'hex'
  );

  INSERT INTO public.idempotency_keys (shop_id, key, operation, payload_hash, response)
  VALUES (p_shop_id, p_idempotency_key, 'return.create', v_payload_hash, '{"__pending": true}'::jsonb)
  ON CONFLICT (shop_id, key) DO NOTHING;

  IF FOUND THEN
    v_claimed := true;
  ELSE
    SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;

    IF v_existing_op IS DISTINCT FROM 'return.create' THEN
      RAISE EXCEPTION 'Idempotency key % already used for operation %', p_idempotency_key, v_existing_op;
    END IF;
    IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different return payload', p_idempotency_key;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate return request in progress for key %', p_idempotency_key;
  END IF;

  SELECT * INTO v_invoice FROM public.invoices WHERE id = p_invoice_id AND shop_id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found in shop'; END IF;
  IF v_invoice.status IN ('cancelled', 'void') THEN RAISE EXCEPTION 'Cannot process a return on a cancelled invoice'; END IF;

  v_return_number := 'RET-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(gen_random_uuid()::text, 1, 5));

  INSERT INTO public.returns (
    shop_id, customer_id, invoice_id, return_number, status,
    settlement_type, restore_stock, total_amount, reason, created_by
  ) VALUES (
    p_shop_id, v_invoice.customer_id, v_invoice.id, v_return_number,
    COALESCE(p_status, 'accepted'), COALESCE(p_settlement_type, 'advance'),
    COALESCE(p_restore_stock, true), 0, p_reason, p_user_id
  )
  RETURNING id INTO v_return_id;

  FOR v_req IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := (v_req->>'productId')::uuid;
    v_req_qty := (v_req->>'quantity')::numeric;
    IF v_req_qty IS NULL OR v_req_qty <= 0 THEN RAISE EXCEPTION 'Return quantity must be positive'; END IF;

    SELECT * INTO v_orig_item FROM public.invoice_items WHERE invoice_id = v_invoice.id AND product_id = v_product_id LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product % was not part of invoice %', v_product_id, v_invoice.invoice_number; END IF;

    SELECT COALESCE(SUM(ri.quantity), 0) INTO v_prior_returned
    FROM public.return_items ri
    JOIN public.returns r ON r.id = ri.return_id
    WHERE r.shop_id = p_shop_id AND r.invoice_id = v_invoice.id AND r.status = 'accepted' AND r.id <> v_return_id AND ri.product_id = v_product_id;

    v_max_returnable := round(v_orig_item.quantity - v_prior_returned, 3);
    IF v_req_qty > v_max_returnable THEN
      RAISE EXCEPTION 'Cannot return % of %; max returnable remaining is %', v_req_qty, v_orig_item.description, v_max_returnable;
    END IF;

    v_effective_unit := CASE WHEN v_orig_item.quantity > 0 THEN v_orig_item.line_total / v_orig_item.quantity ELSE v_orig_item.unit_price END;
    v_line_total := round(v_effective_unit * v_req_qty, 2);
    v_total_amount := round(v_total_amount + v_line_total, 2);

    INSERT INTO public.return_items (shop_id, return_id, product_id, product_name, quantity, unit_price, line_total)
    VALUES (p_shop_id, v_return_id, v_product_id, v_orig_item.description, v_req_qty, round(v_effective_unit, 2), v_line_total);

    v_ret_items := v_ret_items || jsonb_build_object(
      'product_id', v_product_id, 'product_name', v_orig_item.description,
      'quantity', v_req_qty, 'unit_price', round(v_effective_unit, 2), 'line_total', v_line_total
    );

    IF COALESCE(p_status, 'accepted') = 'accepted' AND COALESCE(p_restore_stock, true) THEN
      SELECT * INTO v_prod FROM public.products WHERE id = v_product_id AND shop_id = p_shop_id FOR UPDATE;
      IF FOUND THEN
        v_next_stock := round(v_prod.stock_qty + v_req_qty, 3);
        UPDATE public.products SET stock_qty = v_next_stock, updated_at = now() WHERE id = v_prod.id;
        INSERT INTO public.stock_movements (shop_id, product_id, movement_type, quantity_delta, balance_after, reference_type, reference_id, notes)
        VALUES (p_shop_id, v_prod.id, 'return', v_req_qty, v_next_stock, 'return', v_return_id, 'Return ' || v_return_number);
      END IF;
    END IF;
  END LOOP;

  UPDATE public.returns SET total_amount = v_total_amount WHERE id = v_return_id RETURNING to_jsonb(returns.*) INTO v_ret_row;

  IF COALESCE(p_status, 'accepted') = 'accepted' AND to_regclass('public.customer_ledger_entries') IS NOT NULL THEN
    INSERT INTO public.customer_ledger_entries (
      shop_id, customer_id, entry_date, entry_type, reference_type,
      reference_id, reference_number, debit, credit, description, created_by
    ) VALUES (
      p_shop_id, v_invoice.customer_id, now(), 'return_credit', 'return',
      v_return_id, v_return_number, 0, v_total_amount,
      'Return ' || v_return_number || ' against ' || v_invoice.invoice_number, p_user_id
    );
  END IF;

  SELECT COALESCE(outstanding_balance, 0), COALESCE(advance_balance, 0)
  INTO v_outstanding, v_advance
  FROM public.customer_balances_v
  WHERE shop_id = p_shop_id AND customer_id = v_invoice.customer_id;

  v_result := jsonb_build_object(
    'returnRecord', v_ret_row || jsonb_build_object('items', v_ret_items, 'invoice_number', v_invoice.invoice_number),
    'customerOutstanding', COALESCE(v_outstanding, 0),
    'customerAdvance', COALESCE(v_advance, 0)
  );

  IF v_claimed THEN
    UPDATE public.idempotency_keys SET response = v_result, updated_at = now() WHERE shop_id = p_shop_id AND key = p_idempotency_key;
  END IF;

  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Strict Privilege Lock-down (Service Role Only)
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.create_order_tx(uuid, uuid, jsonb, numeric, text, date, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_tx(uuid, uuid, jsonb, numeric, text, date, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.record_payment_tx(uuid, uuid, numeric, text, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_payment_tx(uuid, uuid, numeric, text, uuid, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.correct_order_item_tx(uuid, uuid, uuid, numeric, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.correct_order_item_tx(uuid, uuid, uuid, numeric, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.create_product_return_tx(uuid, uuid, jsonb, text, boolean, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_product_return_tx(uuid, uuid, jsonb, text, boolean, text, text, text, uuid) TO service_role;
