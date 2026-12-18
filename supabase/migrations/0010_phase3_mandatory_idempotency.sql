-- ============================================================================
-- DHANDLY Phase 3 Remediation Migration (0010): Mandatory DB-Level Idempotency
-- 1. Enforces non-null, non-empty, non-whitespace p_idempotency_key on
--    set_opening_balance_tx and adjust_stock_tx
-- 2. Preserves SECURITY DEFINER, search_path = public, FOR UPDATE locking,
--    SHA-256 payload_hash conflict detection, and service_role-only grants
-- ============================================================================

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
  v_key text;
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

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required for customer.opening_balance';
  END IF;

  v_key := trim(p_idempotency_key);
  v_amt := round(p_amount, 2);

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
  VALUES (p_shop_id, v_key, 'customer.opening_balance', v_payload_hash, '{"__pending": true}'::jsonb)
  ON CONFLICT (shop_id, key) DO NOTHING;

  IF FOUND THEN
    v_claimed := true;
  ELSE
    SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = v_key;

    IF v_existing_op IS DISTINCT FROM 'customer.opening_balance' THEN
      RAISE EXCEPTION 'Idempotency key % already used for operation %', v_key, v_existing_op;
    END IF;
    IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different opening balance payload', v_key;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate opening balance request in progress for key %', v_key;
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
    WHERE shop_id = p_shop_id AND key = v_key;
  END IF;

  RETURN v_result;
END;
$$;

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
  v_key text;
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

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required for inventory.adjust';
  END IF;

  v_key := trim(p_idempotency_key);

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
  VALUES (p_shop_id, v_key, 'inventory.adjust', v_payload_hash, '{"__pending": true}'::jsonb)
  ON CONFLICT (shop_id, key) DO NOTHING;

  IF FOUND THEN
    v_claimed := true;
  ELSE
    SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = v_key;

    IF v_existing_op IS DISTINCT FROM 'inventory.adjust' THEN
      RAISE EXCEPTION 'Idempotency key % already used for operation %', v_key, v_existing_op;
    END IF;
    IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different stock adjustment payload', v_key;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate stock adjustment request in progress for key %', v_key;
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
    WHERE shop_id = p_shop_id AND key = v_key;
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.set_opening_balance_tx(uuid, uuid, text, numeric, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_opening_balance_tx(uuid, uuid, text, numeric, uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text) TO service_role;
