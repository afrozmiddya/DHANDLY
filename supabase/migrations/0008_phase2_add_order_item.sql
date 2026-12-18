-- ============================================================================
-- DHANDLY Phase 2 Batch 3 Migration (0008): Atomic Add Item to Existing Order/Invoice
-- 1. Adds add_order_item_tx with idempotency_keys + SHA-256 payload_hash
-- 2. Locks order/invoice and product rows (FOR UPDATE), validates stock & status,
--    recalculates item/invoice tax, discount, charges, status, stock & ledger
-- 3. Restricts execution to service_role only
-- ============================================================================

CREATE OR REPLACE FUNCTION public.add_order_item_tx(
  p_shop_id uuid,
  p_order_id uuid,
  p_product_id uuid,
  p_quantity numeric,
  p_reason text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_invoice_id uuid DEFAULT NULL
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
  v_has_order boolean := false;
  v_invoice record;
  v_has_invoice boolean := false;
  v_product record;
  v_order_item record;
  v_inv_item record;
  v_customer_id uuid;
  v_ref_number text;
  v_ref_id uuid;
  v_ref_type text;
  v_old_subtotal numeric := 0;
  v_old_order_total numeric := 0;
  v_new_order_subtotal numeric := 0;
  v_new_order_tax numeric := 0;
  v_new_order_discount numeric := 0;
  v_new_order_total numeric := 0;
  v_old_inv_total numeric := 0;
  v_new_inv_subtotal numeric := 0;
  v_new_inv_tax numeric := 0;
  v_new_inv_discount numeric := 0;
  v_inv_charges numeric := 0;
  v_inv_adv_used numeric := 0;
  v_new_inv_total numeric := 0;
  v_inv_settled numeric := 0;
  v_new_inv_status text;
  v_payable_delta numeric := 0;
  v_new_stock numeric;
  v_new_item_qty numeric;
  v_prod_tax_rate numeric := 0;
  v_has_erp_cols boolean := false;
  v_has_prod_tax boolean := false;
  v_outstanding numeric := 0;
  v_result jsonb;
BEGIN
  IF p_shop_id IS NULL OR p_product_id IS NULL OR (p_order_id IS NULL AND p_invoice_id IS NULL) THEN
    RAISE EXCEPTION 'Shop ID, Product ID, and Order or Invoice ID are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  SELECT EXISTS(SELECT 1 FROM public.shops WHERE id = p_shop_id) INTO v_shop_exists;
  IF NOT v_shop_exists THEN
    RAISE EXCEPTION 'Shop not found';
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Added quantity must be greater than zero';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required for order.add_item';
  END IF;

  v_payload_hash := encode(
    sha256(
      convert_to(
        jsonb_build_object(
          'shop_id', p_shop_id,
          'order_id', p_order_id,
          'invoice_id', p_invoice_id,
          'product_id', p_product_id,
          'quantity', round(p_quantity, 3)
        )::text,
        'UTF8'
      )
    ),
    'hex'
  );

  INSERT INTO public.idempotency_keys (shop_id, key, operation, payload_hash, response)
  VALUES (p_shop_id, p_idempotency_key, 'order.add_item', v_payload_hash, '{"__pending": true}'::jsonb)
  ON CONFLICT (shop_id, key) DO NOTHING;

  IF FOUND THEN
    v_claimed := true;
  ELSE
    SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;

    IF v_existing_op IS DISTINCT FROM 'order.add_item' THEN
      RAISE EXCEPTION 'Idempotency key % already used for operation %', p_idempotency_key, v_existing_op;
    END IF;
    IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different add-item payload', p_idempotency_key;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate add-item request in progress for key %', p_idempotency_key;
  END IF;

  IF p_order_id IS NOT NULL THEN
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id AND shop_id = p_shop_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Order not found in shop'; END IF;
    IF v_order.status IN ('cancelled', 'void') THEN
      RAISE EXCEPTION 'Cannot add items to a cancelled order';
    END IF;
    v_has_order := true;
  END IF;

  IF p_invoice_id IS NOT NULL THEN
    SELECT * INTO v_invoice FROM public.invoices WHERE id = p_invoice_id AND shop_id = p_shop_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found in shop'; END IF;
    v_has_invoice := true;
  ELSIF v_has_order THEN
    SELECT * INTO v_invoice FROM public.invoices WHERE order_id = p_order_id AND shop_id = p_shop_id FOR UPDATE;
    IF FOUND THEN v_has_invoice := true; END IF;
  END IF;

  IF v_has_invoice AND v_invoice.status IN ('cancelled', 'void') THEN
    RAISE EXCEPTION 'Cannot add items to a cancelled or void invoice';
  END IF;

  IF NOT v_has_order AND v_has_invoice AND v_invoice.order_id IS NOT NULL THEN
    SELECT * INTO v_order FROM public.orders WHERE id = v_invoice.order_id AND shop_id = p_shop_id FOR UPDATE;
    IF FOUND THEN
      IF v_order.status IN ('cancelled', 'void') THEN
        RAISE EXCEPTION 'Cannot add items to a cancelled order';
      END IF;
      v_has_order := true;
    END IF;
  END IF;

  SELECT * INTO v_product FROM public.products WHERE id = p_product_id AND shop_id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found in shop'; END IF;

  IF v_product.stock_qty < p_quantity THEN
    RAISE EXCEPTION 'Insufficient stock for % (available: %, requested: %)', v_product.name, v_product.stock_qty, p_quantity;
  END IF;

  IF v_has_order THEN
    v_customer_id := v_order.customer_id;
    v_ref_number := v_order.order_number;
    v_ref_id := v_order.id;
    v_ref_type := 'order';
    v_old_subtotal := COALESCE(v_order.subtotal, 0);
    v_old_order_total := COALESCE(v_order.total_amount, 0);

    SELECT * INTO v_order_item FROM public.order_items
    WHERE order_id = v_order.id AND product_id = p_product_id FOR UPDATE;

    IF FOUND THEN
      v_new_item_qty := round(v_order_item.quantity + p_quantity, 3);
      UPDATE public.order_items
      SET quantity = v_new_item_qty,
          line_total = round(v_new_item_qty * v_order_item.unit_price, 2)
      WHERE id = v_order_item.id;
    ELSE
      v_new_item_qty := round(p_quantity, 3);
      INSERT INTO public.order_items (shop_id, order_id, product_id, product_name, unit, quantity, unit_price, line_total)
      VALUES (p_shop_id, v_order.id, v_product.id, v_product.name, v_product.unit, v_new_item_qty, v_product.price, round(v_new_item_qty * v_product.price, 2));
    END IF;

    SELECT COALESCE(SUM(line_total), 0) INTO v_new_order_subtotal FROM public.order_items WHERE order_id = v_order.id;
    v_new_order_tax := CASE
      WHEN v_old_subtotal > 0 AND COALESCE(v_order.tax_amount, 0) > 0
        THEN round(v_new_order_subtotal * (v_order.tax_amount / v_old_subtotal), 2)
      ELSE COALESCE(v_order.tax_amount, 0)
    END;
    v_new_order_discount := LEAST(COALESCE(v_order.discount_amount, 0), v_new_order_subtotal);
    v_new_order_total := GREATEST(round(v_new_order_subtotal + v_new_order_tax - v_new_order_discount, 2), 0);

    UPDATE public.orders
    SET subtotal = v_new_order_subtotal,
        tax_amount = v_new_order_tax,
        discount_amount = v_new_order_discount,
        total_amount = v_new_order_total,
        updated_at = now()
    WHERE id = v_order.id;
  ELSE
    v_customer_id := v_invoice.customer_id;
    v_ref_number := v_invoice.invoice_number;
    v_ref_id := v_invoice.id;
    v_ref_type := 'invoice';
  END IF;

  IF v_has_invoice THEN
    v_old_inv_total := COALESCE(v_invoice.total_amount, 0);
    SELECT EXISTS(
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'invoices' AND column_name = 'additional_charges'
    ) INTO v_has_erp_cols;
    SELECT EXISTS(
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'tax_rate'
    ) INTO v_has_prod_tax;

    IF v_has_prod_tax THEN
      EXECUTE 'SELECT COALESCE(tax_rate, 0) FROM public.products WHERE id = $1'
        INTO v_prod_tax_rate USING p_product_id;
    END IF;

    SELECT * INTO v_inv_item FROM public.invoice_items
    WHERE invoice_id = v_invoice.id AND product_id = p_product_id FOR UPDATE;

    IF FOUND THEN
      v_new_item_qty := round(v_inv_item.quantity + p_quantity, 3);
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
          WHERE id = $2
        $sql$ USING v_new_item_qty, v_inv_item.id;
      ELSE
        UPDATE public.invoice_items
        SET quantity = v_new_item_qty,
            line_total = round(v_new_item_qty * v_inv_item.unit_price, 2)
        WHERE id = v_inv_item.id;
      END IF;
    ELSE
      v_new_item_qty := round(p_quantity, 3);
      IF v_has_erp_cols THEN
        EXECUTE $sql$
          INSERT INTO public.invoice_items (
            shop_id, invoice_id, product_id, description, unit, quantity, unit_price,
            discount_percent, discount_amount, tax_rate, tax_amount, line_total
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7,
            0, 0, $8,
            round(round($6 * $7, 2) * $8 / 100.0, 2),
            round(round($6 * $7, 2) + round(round($6 * $7, 2) * $8 / 100.0, 2), 2)
          )
        $sql$ USING p_shop_id, v_invoice.id, v_product.id, v_product.name, v_product.unit, v_new_item_qty, v_product.price, v_prod_tax_rate;
      ELSE
        INSERT INTO public.invoice_items (shop_id, invoice_id, product_id, description, unit, quantity, unit_price, line_total)
        VALUES (p_shop_id, v_invoice.id, v_product.id, v_product.name, v_product.unit, v_new_item_qty, v_product.price, round(v_new_item_qty * v_product.price, 2));
      END IF;
    END IF;

    IF v_has_erp_cols THEN
      EXECUTE $sql$
        SELECT COALESCE(SUM(GREATEST(round(quantity * unit_price, 2) - COALESCE(discount_amount, 0), 0)), 0),
               COALESCE(SUM(COALESCE(tax_amount, 0)), 0)
        FROM public.invoice_items WHERE invoice_id = $1
      $sql$ INTO v_new_inv_subtotal, v_new_inv_tax USING v_invoice.id;

      IF v_new_inv_tax = 0 AND COALESCE(v_invoice.subtotal, 0) > 0 AND COALESCE(v_invoice.tax_amount, 0) > 0 THEN
        v_new_inv_tax := round(v_new_inv_subtotal * (v_invoice.tax_amount / v_invoice.subtotal), 2);
      END IF;

      EXECUTE 'SELECT COALESCE(additional_charges, 0), COALESCE(advance_used, 0) FROM public.invoices WHERE id = $1'
        INTO v_inv_charges, v_inv_adv_used USING v_invoice.id;
    ELSE
      SELECT COALESCE(SUM(line_total), 0) INTO v_new_inv_subtotal FROM public.invoice_items WHERE invoice_id = v_invoice.id;
      v_new_inv_tax := CASE
        WHEN COALESCE(v_invoice.subtotal, 0) > 0 AND COALESCE(v_invoice.tax_amount, 0) > 0
          THEN round(v_new_inv_subtotal * (v_invoice.tax_amount / v_invoice.subtotal), 2)
        ELSE COALESCE(v_invoice.tax_amount, 0)
      END;
    END IF;

    v_new_inv_discount := LEAST(COALESCE(v_invoice.discount_amount, 0), v_new_inv_subtotal);
    v_new_inv_total := GREATEST(round(v_new_inv_subtotal + v_new_inv_tax - v_new_inv_discount + v_inv_charges, 2), 0);
    v_inv_settled := COALESCE(v_invoice.paid_amount, 0) + v_inv_adv_used;
    v_new_inv_status := CASE WHEN v_inv_settled >= v_new_inv_total THEN 'paid' WHEN v_inv_settled > 0 THEN 'partial' ELSE 'unpaid' END;

    UPDATE public.invoices
    SET subtotal = v_new_inv_subtotal,
        tax_amount = v_new_inv_tax,
        discount_amount = v_new_inv_discount,
        total_amount = v_new_inv_total,
        status = v_new_inv_status,
        updated_at = now()
    WHERE id = v_invoice.id;

    v_payable_delta := round(v_new_inv_total - v_old_inv_total, 2);
  ELSE
    v_payable_delta := round(v_new_order_total - v_old_order_total, 2);
  END IF;

  v_new_stock := round(v_product.stock_qty - p_quantity, 3);
  UPDATE public.products SET stock_qty = v_new_stock, updated_at = now() WHERE id = p_product_id;

  INSERT INTO public.stock_movements (shop_id, product_id, movement_type, quantity_delta, balance_after, reference_type, reference_id, notes)
  VALUES (p_shop_id, p_product_id, 'sale', -p_quantity, v_new_stock, v_ref_type, v_ref_id, COALESCE(p_reason, 'Added item to ' || v_ref_number));

  IF to_regclass('public.customer_ledger_entries') IS NOT NULL AND v_payable_delta <> 0 THEN
    INSERT INTO public.customer_ledger_entries (
      shop_id, customer_id, entry_date, entry_type, reference_type, reference_id, reference_number, debit, credit, description
    ) VALUES (
      p_shop_id, v_customer_id, now(), 'manual_adjustment', v_ref_type, v_ref_id, v_ref_number,
      CASE WHEN v_payable_delta > 0 THEN v_payable_delta ELSE 0 END,
      CASE WHEN v_payable_delta < 0 THEN ABS(v_payable_delta) ELSE 0 END,
      COALESCE(p_reason, 'Added item') || ': +' || p_quantity || ' ' || v_product.unit || ' ' || v_product.name
    );
  END IF;

  SELECT COALESCE(outstanding_balance, 0) INTO v_outstanding
  FROM public.customer_balances_v
  WHERE shop_id = p_shop_id AND customer_id = v_customer_id;

  v_result := jsonb_build_object(
    'orderId', CASE WHEN v_has_order THEN v_order.id ELSE NULL END,
    'orderNumber', CASE WHEN v_has_order THEN v_order.order_number ELSE NULL END,
    'invoiceId', CASE WHEN v_has_invoice THEN v_invoice.id ELSE NULL END,
    'invoiceNumber', CASE WHEN v_has_invoice THEN v_invoice.invoice_number ELSE NULL END,
    'productId', p_product_id,
    'productName', v_product.name,
    'addedQuantity', round(p_quantity, 3),
    'newItemQuantity', v_new_item_qty,
    'oldTotal', CASE WHEN v_has_invoice THEN v_old_inv_total ELSE v_old_order_total END,
    'newTotal', CASE WHEN v_has_invoice THEN v_new_inv_total ELSE v_new_order_total END,
    'stockDelta', -round(p_quantity, 3),
    'customerOutstanding', COALESCE(v_outstanding, 0),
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

REVOKE ALL ON FUNCTION public.add_order_item_tx(uuid, uuid, uuid, numeric, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_order_item_tx(uuid, uuid, uuid, numeric, text, text, uuid) TO service_role;
