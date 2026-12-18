-- ============================================================================
-- DHANDLY Phase 3 Financial Hardening & Atomicity Migration (0009)
-- 1. Atomic, idempotent payment correction RPC (correct_payment_tx) with net
--    effective amount tracking & invoice reconciliation (P3-001, P3-002)
-- 2. Atomic, idempotent ERP RPCs: create_standalone_invoice_tx,
--    create_purchase_tx, record_supplier_payment_tx, set_opening_balance_tx,
--    adjust_stock_tx (P3-003)
-- 3. Multi-product order item removal support (new_quantity = 0) in
--    correct_order_item_tx (P3-012)
-- 4. Conditional unique customer name index (P3-014)
-- 5. Strict SECURITY DEFINER + service_role-only execution lock-down
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Atomic Payment Correction with Net Effective Amount & Invoice Reconciliation
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.correct_payment_tx(
  p_shop_id uuid,
  p_customer_id uuid,
  p_payment_id uuid,
  p_new_amount numeric,
  p_reason text DEFAULT NULL,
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
  v_customer record;
  v_orig record;
  v_prior_adj numeric := 0;
  v_effective_old numeric;
  v_rounded_new numeric;
  v_delta numeric;
  v_is_reversal boolean;
  v_abs_delta numeric;
  v_adj_row jsonb;
  v_adj_id uuid;
  v_inv record;
  v_remaining numeric;
  v_reduce numeric;
  v_due numeric;
  v_applied numeric;
  v_new_paid numeric;
  v_inv_settled numeric;
  v_new_status text;
  v_adv_used numeric := 0;
  v_has_adv_col boolean := false;
  v_outstanding numeric := 0;
  v_advance numeric := 0;
  v_desc text;
  v_result jsonb;
BEGIN
  IF p_shop_id IS NULL OR p_customer_id IS NULL OR p_payment_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID, Customer ID, and Payment ID are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  SELECT EXISTS(SELECT 1 FROM public.shops WHERE id = p_shop_id) INTO v_shop_exists;
  IF NOT v_shop_exists THEN
    RAISE EXCEPTION 'Shop not found';
  END IF;

  IF p_new_amount IS NULL OR p_new_amount < 0 THEN
    RAISE EXCEPTION 'Corrected payment amount cannot be negative';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required for payment.correct';
  END IF;

  v_rounded_new := round(p_new_amount, 2);

  v_payload_hash := encode(
    sha256(
      convert_to(
        jsonb_build_object(
          'shop_id', p_shop_id,
          'customer_id', p_customer_id,
          'payment_id', p_payment_id,
          'new_amount', v_rounded_new
        )::text,
        'UTF8'
      )
    ),
    'hex'
  );

  INSERT INTO public.idempotency_keys (shop_id, key, operation, payload_hash, response)
  VALUES (p_shop_id, p_idempotency_key, 'payment.correct', v_payload_hash, '{"__pending": true}'::jsonb)
  ON CONFLICT (shop_id, key) DO NOTHING;

  IF FOUND THEN
    v_claimed := true;
  ELSE
    SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;

    IF v_existing_op IS DISTINCT FROM 'payment.correct' THEN
      RAISE EXCEPTION 'Idempotency key % already used for operation %', p_idempotency_key, v_existing_op;
    END IF;
    IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different payment correction payload', p_idempotency_key;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate payment correction request in progress for key %', p_idempotency_key;
  END IF;

  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id AND shop_id = p_shop_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found in shop';
  END IF;

  SELECT * INTO v_orig
  FROM public.payments
  WHERE id = p_payment_id AND shop_id = p_shop_id AND customer_id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND OR COALESCE(v_orig.is_reversal, false) OR v_orig.reversed_payment_id IS NOT NULL THEN
    RAISE EXCEPTION 'Original payment not found for customer';
  END IF;

  -- Lock & sum all prior adjustments linked to this original payment so repeated corrections stay mathematically exact
  PERFORM id FROM public.payments
  WHERE shop_id = p_shop_id
    AND customer_id = p_customer_id
    AND (reversed_payment_id = v_orig.id OR reference = v_orig.id::text)
    AND id <> v_orig.id
  FOR UPDATE;

  SELECT COALESCE(SUM(CASE WHEN COALESCE(is_reversal, false) THEN -amount ELSE amount END), 0)
  INTO v_prior_adj
  FROM public.payments
  WHERE shop_id = p_shop_id
    AND customer_id = p_customer_id
    AND (reversed_payment_id = v_orig.id OR reference = v_orig.id::text)
    AND id <> v_orig.id;

  v_effective_old := round(v_orig.amount + v_prior_adj, 2);

  IF v_effective_old <= 0 AND v_rounded_new <= 0 THEN
    RAISE EXCEPTION 'Payment is already fully reversed (effective amount is 0)';
  END IF;

  v_delta := round(v_rounded_new - v_effective_old, 2);
  IF abs(v_delta) < 0.01 THEN
    RAISE EXCEPTION 'Corrected payment amount matches the current effective payment amount (%)', v_effective_old;
  END IF;

  v_is_reversal := (v_delta < 0);
  v_abs_delta := round(abs(v_delta), 2);
  v_desc := COALESCE(
    NULLIF(trim(COALESCE(p_reason, '')), ''),
    'Payment correction from ₹' || v_effective_old || ' to ₹' || v_rounded_new
  );

  INSERT INTO public.payments (
    shop_id, customer_id, invoice_id, order_id, amount, method, reference, notes, is_reversal, reversed_payment_id, paid_at
  ) VALUES (
    p_shop_id,
    p_customer_id,
    v_orig.invoice_id,
    v_orig.order_id,
    v_abs_delta,
    COALESCE(v_orig.method, 'cash'),
    v_orig.id::text,
    v_desc,
    v_is_reversal,
    v_orig.id,
    now()
  )
  RETURNING id, to_jsonb(payments.*) INTO v_adj_id, v_adj_row;

  IF to_regclass('public.customer_ledger_entries') IS NOT NULL THEN
    INSERT INTO public.customer_ledger_entries (
      shop_id, customer_id, entry_date, entry_type, reference_type,
      reference_id, reference_number, debit, credit, description
    ) VALUES (
      p_shop_id,
      p_customer_id,
      now(),
      CASE WHEN v_is_reversal THEN 'payment_reversal' ELSE 'payment_credit' END,
      'payment',
      v_adj_id,
      COALESCE(NULLIF(v_orig.reference, ''), 'PAYMENT-CORRECTION'),
      CASE WHEN v_is_reversal THEN v_abs_delta ELSE 0 END,
      CASE WHEN NOT v_is_reversal THEN v_abs_delta ELSE 0 END,
      v_desc
    );
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'invoices' AND column_name = 'advance_used'
  ) INTO v_has_adv_col;

  v_remaining := v_abs_delta;

  IF v_is_reversal THEN
    FOR v_inv IN
      SELECT id, total_amount, paid_amount
      FROM public.invoices
      WHERE shop_id = p_shop_id
        AND customer_id = p_customer_id
        AND paid_amount > 0
        AND status NOT IN ('void', 'cancelled', 'draft')
      ORDER BY (CASE WHEN id = v_orig.invoice_id THEN 0 ELSE 1 END), created_at DESC
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining <= 0;
      v_adv_used := 0;
      IF v_has_adv_col THEN
        EXECUTE 'SELECT COALESCE(advance_used, 0) FROM public.invoices WHERE id = $1'
          INTO v_adv_used USING v_inv.id;
      END IF;
      v_reduce := LEAST(COALESCE(v_inv.paid_amount, 0), v_remaining);
      IF v_reduce > 0 THEN
        v_new_paid := round(COALESCE(v_inv.paid_amount, 0) - v_reduce, 2);
        v_inv_settled := v_new_paid + v_adv_used;
        v_new_status := CASE
          WHEN v_inv_settled <= 0 THEN 'unpaid'
          WHEN v_inv_settled >= COALESCE(v_inv.total_amount, 0) THEN 'paid'
          ELSE 'partial'
        END;
        UPDATE public.invoices
        SET paid_amount = v_new_paid, status = v_new_status, updated_at = now()
        WHERE id = v_inv.id;
        v_remaining := round(v_remaining - v_reduce, 2);
      END IF;
    END LOOP;
  ELSE
    FOR v_inv IN
      SELECT id, total_amount, paid_amount
      FROM public.invoices
      WHERE shop_id = p_shop_id
        AND customer_id = p_customer_id
        AND status IN ('unpaid', 'partial', 'issued', 'partially_paid', 'overdue')
      ORDER BY (CASE WHEN id = v_orig.invoice_id THEN 0 ELSE 1 END), created_at ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining <= 0;
      v_adv_used := 0;
      IF v_has_adv_col THEN
        EXECUTE 'SELECT COALESCE(advance_used, 0) FROM public.invoices WHERE id = $1'
          INTO v_adv_used USING v_inv.id;
      END IF;
      v_due := GREATEST(COALESCE(v_inv.total_amount, 0) - (COALESCE(v_inv.paid_amount, 0) + v_adv_used), 0);
      IF v_due > 0 THEN
        v_applied := LEAST(v_due, v_remaining);
        v_new_paid := round(COALESCE(v_inv.paid_amount, 0) + v_applied, 2);
        v_inv_settled := v_new_paid + v_adv_used;
        v_new_status := CASE
          WHEN v_inv_settled >= COALESCE(v_inv.total_amount, 0) THEN 'paid'
          ELSE 'partial'
        END;
        UPDATE public.invoices
        SET paid_amount = v_new_paid, status = v_new_status, updated_at = now()
        WHERE id = v_inv.id;
        v_remaining := round(v_remaining - v_applied, 2);
      END IF;
    END LOOP;
  END IF;

  SELECT COALESCE(outstanding_balance, 0), COALESCE(advance_balance, 0)
  INTO v_outstanding, v_advance
  FROM public.customer_balances_v
  WHERE shop_id = p_shop_id AND customer_id = p_customer_id;

  v_result := jsonb_build_object(
    'adjustmentPayment', v_adj_row,
    'oldAmount', v_effective_old,
    'newAmount', v_rounded_new,
    'deltaAmount', v_delta,
    'customerOutstanding', COALESCE(v_outstanding, 0),
    'advanceBalance', COALESCE(v_advance, 0),
    'idempotentReplay', false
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
-- 2. Atomic, Idempotent Standalone Invoice Creation (P3-003)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_standalone_invoice_tx(
  p_shop_id uuid,
  p_customer_id uuid,
  p_items jsonb,
  p_invoice_discount_amount numeric DEFAULT 0,
  p_invoice_discount_percent numeric DEFAULT 0,
  p_additional_charges numeric DEFAULT 0,
  p_use_advance boolean DEFAULT false,
  p_requested_advance_amount numeric DEFAULT NULL,
  p_immediate_payment numeric DEFAULT 0,
  p_payment_method text DEFAULT 'cash',
  p_invoice_date date DEFAULT CURRENT_DATE,
  p_due_date date DEFAULT CURRENT_DATE,
  p_payment_terms text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_status text DEFAULT 'issued',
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
  v_customer record;
  v_settings record;
  v_avail_advance numeric := 0;
  v_avail_adv_paise bigint := 0;
  v_req_adv_paise bigint := 0;
  v_adv_used_paise bigint := 0;
  v_item jsonb;
  v_product record;
  v_qty numeric(12, 3);
  v_disc_pct numeric;
  v_tax_rate numeric;
  v_unit_paise bigint;
  v_gross_paise bigint;
  v_disc_paise bigint;
  v_taxable_paise bigint;
  v_tax_paise bigint;
  v_line_paise bigint;
  v_subtotal_paise bigint := 0;
  v_line_tax_paise bigint := 0;
  v_inv_disc_paise bigint := 0;
  v_additional_paise bigint := 0;
  v_grand_total_paise bigint := 0;
  v_rem_after_adv_paise bigint := 0;
  v_imm_pay_paise bigint := 0;
  v_paid_paise bigint := 0;
  v_settled_paise bigint := 0;
  v_bal_due_paise bigint := 0;
  v_calc_status text;
  v_final_status text;
  v_invoice_number text;
  v_invoice_id uuid;
  v_inv_row jsonb;
  v_inv_items jsonb := '[]'::jsonb;
  v_item_row jsonb;
  v_next_stock numeric(12, 3);
  v_pay_id uuid;
  v_outstanding numeric := 0;
  v_advance numeric := 0;
  v_seq integer;
  v_prefix text;
  v_terms text;
  v_line_inputs jsonb := '[]'::jsonb;
  v_li jsonb;
  v_result jsonb;
BEGIN
  IF p_shop_id IS NULL OR p_customer_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID and Customer ID are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  IF NOT EXISTS(SELECT 1 FROM public.shops WHERE id = p_shop_id) THEN
    RAISE EXCEPTION 'Shop not found';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Invoice must contain at least one item.';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required for invoice.create';
  END IF;

  v_payload_hash := encode(
    sha256(
      convert_to(
        jsonb_build_object(
          'shop_id', p_shop_id,
          'customer_id', p_customer_id,
          'items', p_items,
          'invoice_discount_amount', round(COALESCE(p_invoice_discount_amount, 0), 2),
          'invoice_discount_percent', round(COALESCE(p_invoice_discount_percent, 0), 2),
          'additional_charges', round(COALESCE(p_additional_charges, 0), 2),
          'use_advance', COALESCE(p_use_advance, false),
          'requested_advance_amount', p_requested_advance_amount,
          'immediate_payment', round(COALESCE(p_immediate_payment, 0), 2),
          'payment_method', COALESCE(p_payment_method, 'cash'),
          'status', COALESCE(p_status, 'issued')
        )::text,
        'UTF8'
      )
    ),
    'hex'
  );

  INSERT INTO public.idempotency_keys (shop_id, key, operation, payload_hash, response)
  VALUES (p_shop_id, p_idempotency_key, 'invoice.create', v_payload_hash, '{"__pending": true}'::jsonb)
  ON CONFLICT (shop_id, key) DO NOTHING;

  IF FOUND THEN
    v_claimed := true;
  ELSE
    SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;

    IF v_existing_op IS DISTINCT FROM 'invoice.create' THEN
      RAISE EXCEPTION 'Idempotency key % already used for operation %', p_idempotency_key, v_existing_op;
    END IF;
    IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different invoice payload', p_idempotency_key;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate invoice request in progress for key %', p_idempotency_key;
  END IF;

  SELECT * INTO v_customer FROM public.customers WHERE id = p_customer_id AND shop_id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found in shop.';
  END IF;

  SELECT * INTO v_settings FROM public.business_settings WHERE shop_id = p_shop_id FOR UPDATE;
  v_seq := COALESCE(v_settings.invoice_next_number, 1001);
  v_prefix := COALESCE(NULLIF(v_settings.invoice_prefix, ''), 'DHN');
  v_terms := COALESCE(NULLIF(trim(COALESCE(p_payment_terms, '')), ''), v_settings.default_payment_terms, 'Due on receipt');
  v_invoice_number := v_prefix || '-' || v_seq;

  SELECT COALESCE(advance_balance, 0) INTO v_avail_advance
  FROM public.customer_balances_v
  WHERE shop_id = p_shop_id AND customer_id = p_customer_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::numeric(12, 3);
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Quantity must be positive.';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'productId')::uuid AND shop_id = p_shop_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % not found.', COALESCE(v_item->>'productId', '<NULL>');
    END IF;

    IF COALESCE(p_status, 'issued') <> 'draft' AND v_product.stock_qty < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (available: %, requested: %).', v_product.name, v_product.stock_qty, v_qty;
    END IF;

    v_disc_pct := LEAST(100, GREATEST(0, COALESCE((v_item->>'discountPercent')::numeric, v_product.default_discount, 0)));
    v_tax_rate := LEAST(100, GREATEST(0, COALESCE((v_item->>'taxRate')::numeric, v_product.tax_rate, v_settings.default_tax_rate, 0)));

    v_unit_paise := round(v_product.price * 100)::bigint;
    v_gross_paise := round(v_unit_paise * v_qty)::bigint;
    v_disc_paise := round((v_gross_paise * v_disc_pct) / 100.0)::bigint;
    v_taxable_paise := GREATEST(0, v_gross_paise - v_disc_paise);
    v_tax_paise := round((v_taxable_paise * v_tax_rate) / 100.0)::bigint;
    v_line_paise := v_taxable_paise + v_tax_paise;

    v_subtotal_paise := v_subtotal_paise + v_taxable_paise;
    v_line_tax_paise := v_line_tax_paise + v_tax_paise;

    v_line_inputs := v_line_inputs || jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'unit', v_product.unit,
      'quantity', v_qty,
      'unit_price', v_product.price,
      'discount_percent', v_disc_pct,
      'discount_amount', round(v_disc_paise / 100.0, 2),
      'tax_rate', v_tax_rate,
      'tax_amount', round(v_tax_paise / 100.0, 2),
      'line_total', round(v_line_paise / 100.0, 2),
      'stock_qty', v_product.stock_qty
    );
  END LOOP;

  v_inv_disc_paise := round(COALESCE(p_invoice_discount_amount, 0) * 100)::bigint;
  IF v_inv_disc_paise = 0 AND COALESCE(p_invoice_discount_percent, 0) > 0 THEN
    v_inv_disc_paise := round((v_subtotal_paise * LEAST(100, GREATEST(0, p_invoice_discount_percent))) / 100.0)::bigint;
  END IF;
  v_inv_disc_paise := LEAST(v_inv_disc_paise, v_subtotal_paise);

  v_additional_paise := GREATEST(0, round(COALESCE(p_additional_charges, 0) * 100)::bigint);
  v_grand_total_paise := GREATEST(0, v_subtotal_paise - v_inv_disc_paise + v_line_tax_paise + v_additional_paise);

  v_avail_adv_paise := GREATEST(0, round(COALESCE(v_avail_advance, 0) * 100)::bigint);
  IF COALESCE(p_use_advance, false) AND v_avail_adv_paise > 0 THEN
    v_req_adv_paise := CASE
      WHEN p_requested_advance_amount IS NOT NULL THEN GREATEST(0, round(p_requested_advance_amount * 100)::bigint)
      ELSE v_avail_adv_paise
    END;
    v_adv_used_paise := LEAST(v_avail_adv_paise, v_req_adv_paise, v_grand_total_paise);
  END IF;

  v_rem_after_adv_paise := GREATEST(0, v_grand_total_paise - v_adv_used_paise);
  v_imm_pay_paise := GREATEST(0, round(COALESCE(p_immediate_payment, 0) * 100)::bigint);
  v_paid_paise := LEAST(v_imm_pay_paise, v_rem_after_adv_paise);
  v_settled_paise := LEAST(v_grand_total_paise, v_adv_used_paise + v_imm_pay_paise);
  v_bal_due_paise := GREATEST(0, v_grand_total_paise - v_settled_paise);

  v_calc_status := CASE
    WHEN v_bal_due_paise = 0 AND (v_settled_paise > 0 OR v_grand_total_paise = 0) THEN 'paid'
    WHEN v_settled_paise > 0 THEN 'partial'
    ELSE 'unpaid'
  END;
  v_final_status := CASE WHEN COALESCE(p_status, 'issued') = 'draft' THEN 'draft' ELSE v_calc_status END;

  IF v_settings.id IS NOT NULL THEN
    UPDATE public.business_settings SET invoice_next_number = v_seq + 1, updated_at = now()
    WHERE shop_id = p_shop_id;
  END IF;

  INSERT INTO public.invoices (
    shop_id, customer_id, invoice_number, status,
    subtotal, tax_amount, discount_amount, discount_percent, additional_charges,
    advance_used, total_amount, paid_amount, invoice_date, due_date, payment_terms, notes
  ) VALUES (
    p_shop_id, p_customer_id, v_invoice_number, v_final_status,
    round(v_subtotal_paise / 100.0, 2),
    round(v_line_tax_paise / 100.0, 2),
    round(v_inv_disc_paise / 100.0, 2),
    COALESCE(p_invoice_discount_percent, 0),
    round(v_additional_paise / 100.0, 2),
    round(v_adv_used_paise / 100.0, 2),
    round(v_grand_total_paise / 100.0, 2),
    round(v_paid_paise / 100.0, 2),
    COALESCE(p_invoice_date, CURRENT_DATE),
    COALESCE(p_due_date, COALESCE(p_invoice_date, CURRENT_DATE)),
    v_terms,
    NULLIF(trim(COALESCE(p_notes, '')), '')
  )
  RETURNING id, to_jsonb(invoices.*) INTO v_invoice_id, v_inv_row;

  FOR v_li IN SELECT * FROM jsonb_array_elements(v_line_inputs)
  LOOP
    INSERT INTO public.invoice_items (
      shop_id, invoice_id, product_id, description, unit, quantity, unit_price,
      discount_percent, discount_amount, tax_rate, tax_amount, line_total
    ) VALUES (
      p_shop_id,
      v_invoice_id,
      (v_li->>'product_id')::uuid,
      v_li->>'product_name',
      v_li->>'unit',
      (v_li->>'quantity')::numeric,
      (v_li->>'unit_price')::numeric,
      (v_li->>'discount_percent')::numeric,
      (v_li->>'discount_amount')::numeric,
      (v_li->>'tax_rate')::numeric,
      (v_li->>'tax_amount')::numeric,
      (v_li->>'line_total')::numeric
    )
    RETURNING to_jsonb(invoice_items.*) INTO v_item_row;

    v_inv_items := v_inv_items || v_item_row;

    IF v_final_status <> 'draft' THEN
      v_next_stock := round((v_li->>'stock_qty')::numeric - (v_li->>'quantity')::numeric, 3);
      UPDATE public.products SET stock_qty = v_next_stock, updated_at = now()
      WHERE id = (v_li->>'product_id')::uuid AND shop_id = p_shop_id;

      INSERT INTO public.stock_movements (
        shop_id, product_id, movement_type, quantity_delta, balance_after, reference_type, reference_id, notes
      ) VALUES (
        p_shop_id, (v_li->>'product_id')::uuid, 'sale', -(v_li->>'quantity')::numeric, v_next_stock,
        'invoice', v_invoice_id, 'Invoice ' || v_invoice_number
      );
    END IF;
  END LOOP;

  IF v_final_status <> 'draft' THEN
    INSERT INTO public.customer_ledger_entries (
      shop_id, customer_id, entry_date, entry_type, reference_type, reference_id,
      reference_number, debit, credit, description, created_by
    ) VALUES (
      p_shop_id, p_customer_id, now(), 'invoice_debit', 'invoice', v_invoice_id,
      v_invoice_number, round(v_grand_total_paise / 100.0, 2), 0,
      'Invoice ' || v_invoice_number, p_user_id
    );

    IF v_paid_paise > 0 THEN
      INSERT INTO public.payments (
        shop_id, customer_id, invoice_id, amount, method, reference, notes
      ) VALUES (
        p_shop_id, p_customer_id, v_invoice_id, round(v_paid_paise / 100.0, 2),
        COALESCE(p_payment_method, 'cash'), v_invoice_number, 'Payment on invoice ' || v_invoice_number
      )
      RETURNING id INTO v_pay_id;

      INSERT INTO public.customer_ledger_entries (
        shop_id, customer_id, entry_date, entry_type, reference_type, reference_id,
        reference_number, debit, credit, description, created_by
      ) VALUES (
        p_shop_id, p_customer_id, now(), 'payment_credit', 'payment', v_pay_id,
        v_invoice_number, 0, round(v_paid_paise / 100.0, 2),
        'Payment (' || COALESCE(p_payment_method, 'cash') || ') for ' || v_invoice_number, p_user_id
      );
    END IF;
  END IF;

  SELECT COALESCE(outstanding_balance, 0), COALESCE(advance_balance, 0)
  INTO v_outstanding, v_advance
  FROM public.customer_balances_v
  WHERE shop_id = p_shop_id AND customer_id = p_customer_id;

  v_result := jsonb_build_object(
    'invoice', v_inv_row || jsonb_build_object('customer_name', v_customer.name),
    'items', v_inv_items,
    'customerOutstanding', COALESCE(v_outstanding, 0),
    'customerAdvance', COALESCE(v_advance, 0),
    'idempotentReplay', false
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
-- 3. Atomic, Idempotent Purchase Creation (P3-003)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_purchase_tx(
  p_shop_id uuid,
  p_supplier_id uuid,
  p_items jsonb,
  p_supplier_invoice_ref text DEFAULT NULL,
  p_purchase_date date DEFAULT CURRENT_DATE,
  p_tax_amount numeric DEFAULT 0,
  p_other_charges numeric DEFAULT 0,
  p_paid_amount numeric DEFAULT 0,
  p_payment_method text DEFAULT 'bank_transfer',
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
  v_supplier record;
  v_pur_date date := COALESCE(p_purchase_date, CURRENT_DATE);
  v_purchase_number text;
  v_subtotal_paise bigint := 0;
  v_tax_paise bigint;
  v_other_paise bigint;
  v_total_paise bigint;
  v_total_amount numeric(12, 2);
  v_paid_amount numeric(12, 2);
  v_status text;
  v_pur_id uuid;
  v_pur_row jsonb;
  v_pur_items jsonb := '[]'::jsonb;
  v_item_row jsonb;
  v_item jsonb;
  v_product record;
  v_qty numeric(12, 3);
  v_unit_cost numeric(12, 2);
  v_line_paise bigint;
  v_next_stock numeric(12, 3);
  v_line_inputs jsonb := '[]'::jsonb;
  v_li jsonb;
  v_result jsonb;
BEGIN
  IF p_shop_id IS NULL OR p_supplier_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID and Supplier ID are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Purchase must contain at least one item.';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required for purchase.create';
  END IF;

  v_payload_hash := encode(
    sha256(
      convert_to(
        jsonb_build_object(
          'shop_id', p_shop_id,
          'supplier_id', p_supplier_id,
          'items', p_items,
          'tax_amount', round(COALESCE(p_tax_amount, 0), 2),
          'other_charges', round(COALESCE(p_other_charges, 0), 2),
          'paid_amount', round(COALESCE(p_paid_amount, 0), 2)
        )::text,
        'UTF8'
      )
    ),
    'hex'
  );

  INSERT INTO public.idempotency_keys (shop_id, key, operation, payload_hash, response)
  VALUES (p_shop_id, p_idempotency_key, 'purchase.create', v_payload_hash, '{"__pending": true}'::jsonb)
  ON CONFLICT (shop_id, key) DO NOTHING;

  IF FOUND THEN
    v_claimed := true;
  ELSE
    SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;

    IF v_existing_op IS DISTINCT FROM 'purchase.create' THEN
      RAISE EXCEPTION 'Idempotency key % already used for operation %', p_idempotency_key, v_existing_op;
    END IF;
    IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different purchase payload', p_idempotency_key;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate purchase request in progress for key %', p_idempotency_key;
  END IF;

  SELECT * INTO v_supplier FROM public.suppliers WHERE id = p_supplier_id AND shop_id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Supplier not found.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::numeric(12, 3);
    v_unit_cost := (v_item->>'unitCost')::numeric(12, 2);
    IF v_qty IS NULL OR v_qty <= 0 OR v_unit_cost IS NULL OR v_unit_cost < 0 THEN
      RAISE EXCEPTION 'Invalid item quantity or cost.';
    END IF;

    SELECT * INTO v_product FROM public.products WHERE id = (v_item->>'productId')::uuid AND shop_id = p_shop_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product not found.';
    END IF;

    v_line_paise := round(round(v_unit_cost * 100)::bigint * v_qty)::bigint;
    v_subtotal_paise := v_subtotal_paise + v_line_paise;
    v_line_inputs := v_line_inputs || jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'quantity', v_qty,
      'unit_cost', v_unit_cost,
      'line_total', round(v_line_paise / 100.0, 2)
    );
  END LOOP;

  v_tax_paise := GREATEST(0, round(COALESCE(p_tax_amount, 0) * 100)::bigint);
  v_other_paise := GREATEST(0, round(COALESCE(p_other_charges, 0) * 100)::bigint);
  v_total_paise := v_subtotal_paise + v_tax_paise + v_other_paise;
  v_total_amount := round(v_total_paise / 100.0, 2);
  v_paid_amount := LEAST(v_total_amount, GREATEST(0, round(COALESCE(p_paid_amount, 0), 2)));
  v_status := CASE WHEN v_paid_amount >= v_total_amount THEN 'paid' WHEN v_paid_amount > 0 THEN 'partial' ELSE 'received' END;
  v_purchase_number := 'PUR-' || to_char(v_pur_date, 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));

  INSERT INTO public.purchases (
    shop_id, supplier_id, purchase_number, supplier_invoice_ref, purchase_date,
    subtotal, tax_amount, other_charges, total_amount, paid_amount, status, notes
  ) VALUES (
    p_shop_id, p_supplier_id, v_purchase_number, NULLIF(trim(COALESCE(p_supplier_invoice_ref, '')), ''),
    v_pur_date, round(v_subtotal_paise / 100.0, 2), round(v_tax_paise / 100.0, 2),
    round(v_other_paise / 100.0, 2), v_total_amount, v_paid_amount, v_status,
    NULLIF(trim(COALESCE(p_notes, '')), '')
  )
  RETURNING id, to_jsonb(purchases.*) INTO v_pur_id, v_pur_row;

  FOR v_li IN SELECT * FROM jsonb_array_elements(v_line_inputs)
  LOOP
    SELECT * INTO v_product FROM public.products WHERE id = (v_li->>'product_id')::uuid AND shop_id = p_shop_id FOR UPDATE;
    v_next_stock := round(v_product.stock_qty + (v_li->>'quantity')::numeric, 3);
    UPDATE public.products
    SET stock_qty = v_next_stock, cost_price = (v_li->>'unit_cost')::numeric, updated_at = now()
    WHERE id = v_product.id;

    INSERT INTO public.stock_movements (
      shop_id, product_id, movement_type, quantity_delta, balance_after, reference_type, reference_id, notes
    ) VALUES (
      p_shop_id, v_product.id, 'purchase', (v_li->>'quantity')::numeric, v_next_stock,
      'purchase', v_pur_id, 'Purchase ' || v_purchase_number || ' from ' || v_supplier.name
    );

    INSERT INTO public.purchase_items (
      shop_id, purchase_id, product_id, product_name, quantity, unit_cost, line_total
    ) VALUES (
      p_shop_id, v_pur_id, v_product.id, v_product.name,
      (v_li->>'quantity')::numeric, (v_li->>'unit_cost')::numeric, (v_li->>'line_total')::numeric
    )
    RETURNING to_jsonb(purchase_items.*) INTO v_item_row;

    v_pur_items := v_pur_items || v_item_row;
  END LOOP;

  INSERT INTO public.supplier_ledger_entries (
    shop_id, supplier_id, entry_date, entry_type, reference_number, debit, credit, description
  ) VALUES (
    p_shop_id, p_supplier_id, now(), 'purchase_credit', v_purchase_number, 0, v_total_amount,
    'Purchase ' || v_purchase_number
  );

  IF v_paid_amount > 0 THEN
    INSERT INTO public.supplier_payments (
      shop_id, supplier_id, purchase_id, amount, method, reference, notes
    ) VALUES (
      p_shop_id, p_supplier_id, v_pur_id, v_paid_amount,
      COALESCE(NULLIF(trim(COALESCE(p_payment_method, '')), ''), 'bank_transfer'),
      v_purchase_number, 'Paid on ' || v_purchase_number
    );

    INSERT INTO public.supplier_ledger_entries (
      shop_id, supplier_id, entry_date, entry_type, reference_number, debit, credit, description
    ) VALUES (
      p_shop_id, p_supplier_id, now(), 'payment_debit', v_purchase_number, v_paid_amount, 0,
      'Payment on ' || v_purchase_number
    );
  END IF;

  v_result := v_pur_row || jsonb_build_object(
    'supplier_name', v_supplier.name,
    'items', v_pur_items,
    'idempotentReplay', false
  );

  IF v_claimed THEN
    UPDATE public.idempotency_keys SET response = v_result, updated_at = now()
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;
  END IF;

  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Atomic, Idempotent Supplier Payment (P3-003)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_supplier_payment_tx(
  p_shop_id uuid,
  p_supplier_id uuid,
  p_amount numeric,
  p_method text DEFAULT 'bank_transfer',
  p_reference text DEFAULT NULL,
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
  v_supplier record;
  v_amt numeric(12, 2);
  v_method text;
  v_pay_row jsonb;
  v_result jsonb;
BEGIN
  IF p_shop_id IS NULL OR p_supplier_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID and Supplier ID are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be positive.';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required for supplier.payment';
  END IF;

  v_amt := round(p_amount, 2);
  v_method := COALESCE(NULLIF(trim(COALESCE(p_method, '')), ''), 'bank_transfer');

  v_payload_hash := encode(
    sha256(
      convert_to(
        jsonb_build_object(
          'shop_id', p_shop_id,
          'supplier_id', p_supplier_id,
          'amount', v_amt,
          'method', v_method,
          'reference', NULLIF(trim(COALESCE(p_reference, '')), '')
        )::text,
        'UTF8'
      )
    ),
    'hex'
  );

  INSERT INTO public.idempotency_keys (shop_id, key, operation, payload_hash, response)
  VALUES (p_shop_id, p_idempotency_key, 'supplier.payment', v_payload_hash, '{"__pending": true}'::jsonb)
  ON CONFLICT (shop_id, key) DO NOTHING;

  IF FOUND THEN
    v_claimed := true;
  ELSE
    SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;

    IF v_existing_op IS DISTINCT FROM 'supplier.payment' THEN
      RAISE EXCEPTION 'Idempotency key % already used for operation %', p_idempotency_key, v_existing_op;
    END IF;
    IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different supplier payment payload', p_idempotency_key;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate supplier payment request in progress for key %', p_idempotency_key;
  END IF;

  SELECT * INTO v_supplier FROM public.suppliers WHERE id = p_supplier_id AND shop_id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Supplier not found.';
  END IF;

  INSERT INTO public.supplier_payments (
    shop_id, supplier_id, amount, method, reference, notes
  ) VALUES (
    p_shop_id, p_supplier_id, v_amt, v_method,
    NULLIF(trim(COALESCE(p_reference, '')), ''),
    NULLIF(trim(COALESCE(p_notes, '')), '')
  )
  RETURNING to_jsonb(supplier_payments.*) INTO v_pay_row;

  INSERT INTO public.supplier_ledger_entries (
    shop_id, supplier_id, entry_date, entry_type, reference_number, debit, credit, description
  ) VALUES (
    p_shop_id, p_supplier_id, now(), 'payment_debit',
    COALESCE(NULLIF(trim(COALESCE(p_reference, '')), ''), 'SUP-PAY'),
    v_amt, 0, 'Supplier payment (' || v_method || ')'
  );

  v_result := jsonb_build_object(
    'payment', v_pay_row || jsonb_build_object('supplier_name', v_supplier.name),
    'idempotentReplay', false
  );

  IF v_claimed THEN
    UPDATE public.idempotency_keys SET response = v_result, updated_at = now()
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;
  END IF;

  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Atomic Customer Opening Balance Initialization (P3-003)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_opening_balance_tx(
  p_shop_id uuid,
  p_customer_id uuid,
  p_type text,
  p_amount numeric,
  p_user_id uuid DEFAULT NULL,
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
  v_customer record;
  v_amt numeric(12, 2);
  v_entry_row jsonb := NULL;
  v_bal record;
  v_cust_row jsonb;
  v_result jsonb;
BEGIN
  IF p_shop_id IS NULL OR p_customer_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID and Customer ID are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  IF p_amount IS NULL OR p_amount < 0 THEN
    RAISE EXCEPTION 'Opening balance amount cannot be negative. Select Due or Advance.';
  END IF;

  IF p_type NOT IN ('none', 'due', 'advance') THEN
    RAISE EXCEPTION 'Invalid opening balance type';
  END IF;

  IF p_type = 'none' AND p_amount <> 0 THEN
    RAISE EXCEPTION 'Select Due or Advance for a non-zero opening balance.';
  END IF;

  v_amt := round(p_amount, 2);

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    v_payload_hash := encode(
      sha256(
        convert_to(
          jsonb_build_object(
            'shop_id', p_shop_id,
            'customer_id', p_customer_id,
            'type', p_type,
            'amount', v_amt
          )::text,
          'UTF8'
        )
      ),
      'hex'
    );

    INSERT INTO public.idempotency_keys (shop_id, key, operation, payload_hash, response)
    VALUES (p_shop_id, p_idempotency_key, 'customer.opening_balance', v_payload_hash, '{"__pending": true}'::jsonb)
    ON CONFLICT (shop_id, key) DO NOTHING;

    IF FOUND THEN
      v_claimed := true;
    ELSE
      SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
      FROM public.idempotency_keys
      WHERE shop_id = p_shop_id AND key = p_idempotency_key;

      IF v_existing_op IS DISTINCT FROM 'customer.opening_balance' THEN
        RAISE EXCEPTION 'Idempotency key % already used for operation %', p_idempotency_key, v_existing_op;
      END IF;
      IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
        RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different opening balance payload', p_idempotency_key;
      END IF;
      IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
        RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
      END IF;
      RAISE EXCEPTION 'Concurrent duplicate opening balance request in progress for key %', p_idempotency_key;
    END IF;
  END IF;

  SELECT * INTO v_customer FROM public.customers WHERE id = p_customer_id AND shop_id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  IF COALESCE(v_customer.opening_balance_set, false) THEN
    RAISE EXCEPTION 'Opening balance has already been initialized for this customer.';
  END IF;

  UPDATE public.customers
  SET opening_balance_type = p_type,
      opening_balance_amount = v_amt,
      opening_balance_set = true,
      updated_at = now()
  WHERE id = p_customer_id AND shop_id = p_shop_id
  RETURNING to_jsonb(customers.*) INTO v_cust_row;

  IF v_amt > 0 AND p_type IN ('due', 'advance') THEN
    INSERT INTO public.customer_ledger_entries (
      shop_id, customer_id, entry_date, entry_type, reference_type, reference_id,
      reference_number, debit, credit, description, created_by
    ) VALUES (
      p_shop_id, p_customer_id, now(),
      CASE WHEN p_type = 'due' THEN 'opening_due' ELSE 'opening_advance' END,
      'opening_balance', p_customer_id, 'OPENING',
      CASE WHEN p_type = 'due' THEN v_amt ELSE 0 END,
      CASE WHEN p_type = 'advance' THEN v_amt ELSE 0 END,
      CASE WHEN p_type = 'due' THEN 'Opening due balance ₹' || v_amt ELSE 'Opening advance credit ₹' || v_amt END,
      p_user_id
    )
    RETURNING to_jsonb(customer_ledger_entries.*) INTO v_entry_row;
  END IF;

  SELECT * INTO v_bal FROM public.customer_balances_v WHERE shop_id = p_shop_id AND customer_id = p_customer_id;

  v_result := jsonb_build_object(
    'customer', v_cust_row || jsonb_build_object(
      'total_billed', COALESCE(v_bal.total_billed, 0),
      'total_paid', COALESCE(v_bal.total_paid, 0),
      'outstanding_balance', COALESCE(v_bal.outstanding_balance, 0),
      'advance_balance', COALESCE(v_bal.advance_balance, 0)
    ),
    'entry', v_entry_row,
    'idempotentReplay', false
  );

  IF v_claimed THEN
    UPDATE public.idempotency_keys SET response = v_result, updated_at = now()
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;
  END IF;

  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Atomic, Idempotent Inventory Stock Adjustment (P3-003)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.adjust_stock_tx(
  p_shop_id uuid,
  p_product_id uuid,
  p_delta numeric,
  p_reason text,
  p_user_id uuid DEFAULT NULL,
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
  v_product record;
  v_next_stock numeric(12, 3);
  v_prod_row jsonb;
  v_result jsonb;
BEGIN
  IF p_shop_id IS NULL OR p_product_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID and Product ID are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Reason is required for stock adjustment.';
  END IF;

  IF p_delta IS NULL OR p_delta = 0 THEN
    RAISE EXCEPTION 'Adjustment delta cannot be zero.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    v_payload_hash := encode(
      sha256(
        convert_to(
          jsonb_build_object(
            'shop_id', p_shop_id,
            'product_id', p_product_id,
            'delta', round(p_delta, 3),
            'reason', trim(p_reason)
          )::text,
          'UTF8'
        )
      ),
      'hex'
    );

    INSERT INTO public.idempotency_keys (shop_id, key, operation, payload_hash, response)
    VALUES (p_shop_id, p_idempotency_key, 'inventory.adjust', v_payload_hash, '{"__pending": true}'::jsonb)
    ON CONFLICT (shop_id, key) DO NOTHING;

    IF FOUND THEN
      v_claimed := true;
    ELSE
      SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
      FROM public.idempotency_keys
      WHERE shop_id = p_shop_id AND key = p_idempotency_key;

      IF v_existing_op IS DISTINCT FROM 'inventory.adjust' THEN
        RAISE EXCEPTION 'Idempotency key % already used for operation %', p_idempotency_key, v_existing_op;
      END IF;
      IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
        RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different stock adjustment payload', p_idempotency_key;
      END IF;
      IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
        RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
      END IF;
      RAISE EXCEPTION 'Concurrent duplicate stock adjustment request in progress for key %', p_idempotency_key;
    END IF;
  END IF;

  SELECT * INTO v_product FROM public.products WHERE id = p_product_id AND shop_id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found.';
  END IF;

  v_next_stock := round(v_product.stock_qty + p_delta, 3);
  IF v_next_stock < 0 THEN
    RAISE EXCEPTION 'Insufficient stock for %. Current: %', v_product.name, v_product.stock_qty;
  END IF;

  UPDATE public.products
  SET stock_qty = v_next_stock, updated_at = now()
  WHERE id = p_product_id AND shop_id = p_shop_id
  RETURNING to_jsonb(products.*) INTO v_prod_row;

  INSERT INTO public.stock_movements (
    shop_id, product_id, movement_type, quantity_delta, balance_after, reference_type, reference_id, notes
  ) VALUES (
    p_shop_id, p_product_id,
    CASE WHEN p_delta > 0 THEN 'purchase' ELSE 'adjustment' END,
    p_delta, v_next_stock, 'manual_adjustment', p_product_id, trim(p_reason)
  );

  v_result := jsonb_build_object(
    'product', v_prod_row,
    'idempotentReplay', false
  );

  IF v_claimed THEN
    UPDATE public.idempotency_keys SET response = v_result, updated_at = now()
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;
  END IF;

  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. Support Item Removal (newQuantity = 0) in correct_order_item_tx (P3-012)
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
  v_item_count integer;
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
  v_removed boolean := false;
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

  IF p_new_quantity IS NULL OR p_new_quantity < 0 THEN
    RAISE EXCEPTION 'Corrected quantity cannot be negative';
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

  SELECT COUNT(*) INTO v_item_count FROM public.order_items WHERE order_id = p_order_id;
  IF p_new_quantity = 0 THEN
    IF v_item_count <= 1 THEN
      RAISE EXCEPTION 'Cannot remove the only item in an order. Cancel the order/invoice instead.';
    END IF;
    v_removed := true;
  END IF;

  SELECT * INTO v_product FROM public.products WHERE id = p_product_id AND shop_id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found in shop'; END IF;

  v_qty_delta := round(p_new_quantity - v_item.quantity, 3);
  IF v_qty_delta = 0 THEN RAISE EXCEPTION 'New quantity matches existing quantity'; END IF;
  IF v_qty_delta > 0 AND v_product.stock_qty < v_qty_delta THEN
    RAISE EXCEPTION 'Insufficient stock for % (available: %, additional needed: %)', v_product.name, v_product.stock_qty, v_qty_delta;
  END IF;

  v_old_subtotal := COALESCE(v_order.subtotal, 0);
  v_old_order_total := COALESCE(v_order.total_amount, 0);

  IF v_removed THEN
    DELETE FROM public.order_items WHERE id = v_item.id;
  ELSE
    v_new_line_total := round(p_new_quantity * v_item.unit_price, 2);
    UPDATE public.order_items SET quantity = p_new_quantity, line_total = v_new_line_total WHERE id = v_item.id;
  END IF;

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

    IF v_removed THEN
      DELETE FROM public.invoice_items WHERE invoice_id = v_invoice.id AND product_id = p_product_id;
    ELSIF v_has_erp_cols THEN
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
    ELSE
      UPDATE public.invoice_items SET quantity = p_new_quantity, line_total = v_new_line_total
      WHERE invoice_id = v_invoice.id AND product_id = p_product_id;
    END IF;

    IF v_has_erp_cols THEN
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
      SELECT COALESCE(SUM(line_total), 0) INTO v_new_subtotal FROM public.invoice_items WHERE invoice_id = v_invoice.id;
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
  VALUES (
    p_shop_id, p_product_id, 'adjustment', -v_qty_delta, v_new_stock, 'order', p_order_id,
    COALESCE(p_reason, CASE WHEN v_removed THEN 'Removed item from ' || v_order.order_number ELSE 'Order quantity correction: ' || v_order.order_number END)
  );

  IF to_regclass('public.customer_ledger_entries') IS NOT NULL AND v_payable_delta <> 0 THEN
    INSERT INTO public.customer_ledger_entries (
      shop_id, customer_id, entry_date, entry_type, reference_type, reference_id, reference_number, debit, credit, description
    ) VALUES (
      p_shop_id, v_order.customer_id, now(), 'manual_adjustment', 'order', p_order_id, v_order.order_number,
      CASE WHEN v_payable_delta > 0 THEN v_payable_delta ELSE 0 END,
      CASE WHEN v_payable_delta < 0 THEN ABS(v_payable_delta) ELSE 0 END,
      COALESCE(p_reason, CASE WHEN v_removed THEN 'Removed item from order' ELSE 'Order quantity correction' END) || ': ' || v_product.name || ' ' || v_item.quantity || ' -> ' || p_new_quantity
    );
  END IF;

  SELECT COALESCE(outstanding_balance, 0) INTO v_outstanding FROM public.customer_balances_v WHERE shop_id = p_shop_id AND customer_id = v_order.customer_id;

  v_result := jsonb_build_object(
    'orderId', p_order_id, 'orderNumber', v_order.order_number,
    'invoiceId', v_invoice.id, 'invoiceNumber', v_invoice.invoice_number,
    'productId', p_product_id, 'productName', v_product.name,
    'oldQuantity', v_item.quantity, 'newQuantity', round(p_new_quantity, 3),
    'removed', v_removed,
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
-- 8. Conditional Unique Customer Name Index (Safe if Clean) (P3-014)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.customers
    GROUP BY shop_id, lower(trim(name))
    HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_customers_shop_lower_name
      ON public.customers(shop_id, lower(trim(name)));
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 9. Strict Privilege Lock-down (service_role Only)
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.correct_payment_tx(uuid, uuid, uuid, numeric, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.correct_payment_tx(uuid, uuid, uuid, numeric, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.create_standalone_invoice_tx(uuid, uuid, jsonb, numeric, numeric, numeric, boolean, numeric, numeric, text, date, date, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_standalone_invoice_tx(uuid, uuid, jsonb, numeric, numeric, numeric, boolean, numeric, numeric, text, date, date, text, text, text, text, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.create_purchase_tx(uuid, uuid, jsonb, text, date, numeric, numeric, numeric, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_purchase_tx(uuid, uuid, jsonb, text, date, numeric, numeric, numeric, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.record_supplier_payment_tx(uuid, uuid, numeric, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_supplier_payment_tx(uuid, uuid, numeric, text, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.set_opening_balance_tx(uuid, uuid, text, numeric, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_opening_balance_tx(uuid, uuid, text, numeric, uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.correct_order_item_tx(uuid, uuid, uuid, numeric, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.correct_order_item_tx(uuid, uuid, uuid, numeric, text, text) TO service_role;
