-- ============================================================================
-- DHANDLY Phase 2 Batch 2 Migration (0007): Safe Idempotent Invoice/Order Cancellation
-- 1. Hardens cancel_invoice_tx with required idempotency_key, SHA-256 payload_hash,
--    and atomic linked-order cancellation (orders.status = 'cancelled')
-- 2. Restricts cancel_invoice_tx execution to service_role only
-- ============================================================================

DROP FUNCTION IF EXISTS public.cancel_invoice_tx(uuid, uuid, text, uuid);

CREATE OR REPLACE FUNCTION public.cancel_invoice_tx(
  p_shop_id uuid,
  p_invoice_id uuid,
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
  v_inv public.invoices%ROWTYPE;
  v_was_draft boolean;
  v_item record;
  v_prod record;
  v_next_stock numeric(12, 3);
  v_payload_hash text;
  v_claimed boolean := false;
  v_existing jsonb;
  v_existing_op text;
  v_existing_hash text;
  v_result jsonb;
BEGIN
  IF p_shop_id IS NULL OR p_invoice_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID and Invoice ID are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Cancellation reason is required';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required for invoice.cancel';
  END IF;

  v_payload_hash := encode(
    sha256(
      convert_to(
        jsonb_build_object(
          'shop_id', p_shop_id,
          'invoice_id', p_invoice_id,
          'reason', trim(p_reason)
        )::text,
        'UTF8'
      )
    ),
    'hex'
  );

  INSERT INTO public.idempotency_keys (shop_id, key, operation, payload_hash, response)
  VALUES (p_shop_id, p_idempotency_key, 'invoice.cancel', v_payload_hash, '{"__pending": true}'::jsonb)
  ON CONFLICT (shop_id, key) DO NOTHING;

  IF FOUND THEN
    v_claimed := true;
  ELSE
    SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;

    IF v_existing_op IS DISTINCT FROM 'invoice.cancel' THEN
      RAISE EXCEPTION 'Idempotency key % already used for operation %', p_idempotency_key, v_existing_op;
    END IF;
    IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different cancellation payload', p_idempotency_key;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate cancellation request in progress for key %', p_idempotency_key;
  END IF;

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
  SET status = 'cancelled',
      cancelled_at = now(),
      cancel_reason = trim(p_reason),
      updated_at = now()
  WHERE id = p_invoice_id AND shop_id = p_shop_id
  RETURNING * INTO v_inv;

  IF v_inv.order_id IS NOT NULL THEN
    UPDATE public.orders
    SET status = 'cancelled',
        updated_at = now()
    WHERE id = v_inv.order_id AND shop_id = p_shop_id;
  END IF;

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
          VALUES (p_shop_id, v_prod.id, 'return', v_item.quantity, v_next_stock, 'invoice_cancellation', p_invoice_id, 'Cancelled ' || v_inv.invoice_number || ': ' || trim(p_reason));
        END IF;
      END IF;
    END LOOP;

    INSERT INTO public.customer_ledger_entries (shop_id, customer_id, entry_type, reference_type, reference_id, reference_number, debit, credit, description, created_by)
    VALUES (p_shop_id, v_inv.customer_id, 'invoice_cancellation', 'invoice', p_invoice_id, v_inv.invoice_number, 0, v_inv.total_amount, 'Cancelled ' || v_inv.invoice_number || ': ' || trim(p_reason), p_user_id);
  END IF;

  v_result := jsonb_build_object(
    'invoice', row_to_json(v_inv)::jsonb,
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

REVOKE ALL ON FUNCTION public.cancel_invoice_tx(uuid, uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_invoice_tx(uuid, uuid, text, uuid, text) TO service_role;
