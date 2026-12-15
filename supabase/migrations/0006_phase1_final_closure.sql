-- ============================================================================
-- DHANDLY Phase 1 Final Closure Migration (0006)
-- 1. Lease / fencing ownership on chat_request_locks + atomic claim/mark/complete/fail RPCs
-- 2. Atomic, idempotent create_expense_tx with payload_hash fingerprinting
-- 3. Atomic transactional customer creation inside create_order_tx
-- 4. Lock down all SECURITY DEFINER RPCs to service_role only
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Persistent Request Ownership with Lease & Fencing Version
-- ----------------------------------------------------------------------------
ALTER TABLE public.chat_request_locks
  ADD COLUMN IF NOT EXISTS lease_token uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz NOT NULL DEFAULT (now() + interval '120 seconds'),
  ADD COLUMN IF NOT EXISTS fence_version bigint NOT NULL DEFAULT 1;

CREATE OR REPLACE FUNCTION public.claim_chat_request_tx(
  p_shop_id uuid,
  p_message_id uuid,
  p_conversation_id uuid,
  p_user_id uuid,
  p_lease_seconds integer DEFAULT 120
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lock record;
  v_lease_token uuid := gen_random_uuid();
  v_lease_secs integer := GREATEST(COALESCE(p_lease_seconds, 120), 1);
  v_fence bigint;
BEGIN
  IF p_shop_id IS NULL OR p_message_id IS NULL OR p_conversation_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID, Message ID, Conversation ID, and User ID are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  INSERT INTO public.chat_request_locks (
    shop_id, message_id, conversation_id, user_id, status,
    has_financial_mutation, lease_token, lease_expires_at, fence_version, updated_at
  )
  VALUES (
    p_shop_id, p_message_id, p_conversation_id, p_user_id, 'processing',
    false, v_lease_token, now() + make_interval(secs => v_lease_secs), 1, now()
  )
  ON CONFLICT (shop_id, message_id) DO NOTHING;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'state', 'claimed',
      'leaseToken', v_lease_token,
      'fenceVersion', 1
    );
  END IF;

  SELECT * INTO v_lock
  FROM public.chat_request_locks
  WHERE shop_id = p_shop_id AND message_id = p_message_id
  FOR UPDATE;

  IF v_lock.status = 'completed' AND v_lock.response IS NOT NULL THEN
    RETURN jsonb_build_object(
      'state', 'completed',
      'response', v_lock.response
    );
  END IF;

  IF v_lock.has_financial_mutation THEN
    RAISE EXCEPTION 'A previous attempt for this message already recorded a financial mutation. Please refresh your ledger before retrying.';
  END IF;

  IF v_lock.status = 'processing' AND v_lock.lease_expires_at > now() THEN
    RAISE EXCEPTION 'This message is already being processed. Please wait.';
  END IF;

  -- Recoverable only if failed OR stale lease expired AND has_financial_mutation = false
  v_lease_token := gen_random_uuid();
  UPDATE public.chat_request_locks
  SET status = 'processing',
      lease_token = v_lease_token,
      lease_expires_at = now() + make_interval(secs => v_lease_secs),
      fence_version = fence_version + 1,
      error_message = NULL,
      updated_at = now()
  WHERE shop_id = p_shop_id
    AND message_id = p_message_id
    AND has_financial_mutation = false
  RETURNING fence_version INTO v_fence;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This message is already being processed or completed.';
  END IF;

  RETURN jsonb_build_object(
    'state', 'claimed',
    'leaseToken', v_lease_token,
    'fenceVersion', v_fence
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_chat_request_mutated_tx(
  p_shop_id uuid,
  p_message_id uuid,
  p_lease_token uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_shop_id IS NULL OR p_message_id IS NULL OR p_lease_token IS NULL THEN
    RAISE EXCEPTION 'Shop ID, Message ID, and Lease Token are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  UPDATE public.chat_request_locks
  SET has_financial_mutation = true,
      updated_at = now()
  WHERE shop_id = p_shop_id
    AND message_id = p_message_id
    AND lease_token = p_lease_token
    AND status = 'processing'
    AND lease_expires_at > now();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Chat request lease lost or expired; aborting mutation';
  END IF;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_chat_request_tx(
  p_shop_id uuid,
  p_message_id uuid,
  p_lease_token uuid,
  p_response jsonb,
  p_has_financial_mutation boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_shop_id IS NULL OR p_message_id IS NULL OR p_lease_token IS NULL THEN
    RAISE EXCEPTION 'Shop ID, Message ID, and Lease Token are required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  UPDATE public.chat_request_locks
  SET status = 'completed',
      response = p_response,
      has_financial_mutation = (has_financial_mutation OR COALESCE(p_has_financial_mutation, false)),
      updated_at = now()
  WHERE shop_id = p_shop_id
    AND message_id = p_message_id
    AND lease_token = p_lease_token
    AND status = 'processing'
    AND lease_expires_at > now();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Chat request ownership lost or expired; cannot complete';
  END IF;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_chat_request_tx(
  p_shop_id uuid,
  p_message_id uuid,
  p_lease_token uuid,
  p_error_message text,
  p_has_financial_mutation boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_shop_id IS NULL OR p_message_id IS NULL OR p_lease_token IS NULL THEN
    RETURN false;
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  UPDATE public.chat_request_locks
  SET status = 'failed',
      error_message = p_error_message,
      has_financial_mutation = (has_financial_mutation OR COALESCE(p_has_financial_mutation, false)),
      updated_at = now()
  WHERE shop_id = p_shop_id
    AND message_id = p_message_id
    AND lease_token = p_lease_token
    AND status = 'processing'
    AND lease_expires_at > now();

  RETURN FOUND;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Atomic, Idempotent Expense Creation with Payload Fingerprint
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_expense_tx(
  p_shop_id uuid,
  p_category text,
  p_description text,
  p_amount numeric,
  p_payment_method text DEFAULT 'cash',
  p_expense_date date DEFAULT CURRENT_DATE,
  p_vendor text DEFAULT NULL,
  p_reference_number text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shop_exists boolean;
  v_payload_hash text;
  v_claimed boolean := false;
  v_existing jsonb;
  v_existing_op text;
  v_existing_hash text;
  v_expense record;
  v_result jsonb;
BEGIN
  IF p_shop_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID is required';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Unauthorized shop access';
  END IF;

  SELECT EXISTS(SELECT 1 FROM public.shops WHERE id = p_shop_id) INTO v_shop_exists;
  IF NOT v_shop_exists THEN
    RAISE EXCEPTION 'Shop not found';
  END IF;

  IF p_description IS NULL OR length(trim(p_description)) = 0 THEN
    RAISE EXCEPTION 'Expense description is required';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Expense amount must be positive';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required for expense.create';
  END IF;

  v_payload_hash := encode(
    sha256(
      convert_to(
        jsonb_build_object(
          'shop_id', p_shop_id,
          'category', COALESCE(NULLIF(trim(p_category), ''), 'general'),
          'description', trim(p_description),
          'amount', round(p_amount, 2),
          'payment_method', COALESCE(NULLIF(trim(p_payment_method), ''), 'cash'),
          'expense_date', COALESCE(p_expense_date, CURRENT_DATE)::text,
          'vendor', NULLIF(trim(COALESCE(p_vendor, '')), ''),
          'reference_number', NULLIF(trim(COALESCE(p_reference_number, '')), ''),
          'notes', NULLIF(trim(COALESCE(p_notes, '')), '')
        )::text,
        'UTF8'
      )
    ),
    'hex'
  );

  INSERT INTO public.idempotency_keys (shop_id, key, operation, payload_hash, response)
  VALUES (p_shop_id, p_idempotency_key, 'expense.create', v_payload_hash, '{"__pending": true}'::jsonb)
  ON CONFLICT (shop_id, key) DO NOTHING;

  IF FOUND THEN
    v_claimed := true;
  ELSE
    SELECT operation, payload_hash, response INTO v_existing_op, v_existing_hash, v_existing
    FROM public.idempotency_keys
    WHERE shop_id = p_shop_id AND key = p_idempotency_key;

    IF v_existing_op IS DISTINCT FROM 'expense.create' THEN
      RAISE EXCEPTION 'Idempotency key % already used for operation %', p_idempotency_key, v_existing_op;
    END IF;
    IF v_existing_hash IS NOT NULL AND v_existing_hash IS DISTINCT FROM v_payload_hash THEN
      RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different expense payload', p_idempotency_key;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotentReplay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate expense request in progress for key %', p_idempotency_key;
  END IF;

  INSERT INTO public.expenses (
    shop_id, category, description, amount, payment_method, expense_date,
    vendor, reference_number, notes
  )
  VALUES (
    p_shop_id,
    COALESCE(NULLIF(trim(p_category), ''), 'general'),
    trim(p_description),
    round(p_amount, 2),
    COALESCE(NULLIF(trim(p_payment_method), ''), 'cash'),
    COALESCE(p_expense_date, CURRENT_DATE),
    NULLIF(trim(COALESCE(p_vendor, '')), ''),
    NULLIF(trim(COALESCE(p_reference_number, '')), ''),
    NULLIF(trim(COALESCE(p_notes, '')), '')
  )
  RETURNING * INTO v_expense;

  v_result := jsonb_build_object(
    'expense', row_to_json(v_expense)::jsonb,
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
-- 3. Atomic Customer Creation Inside create_order_tx
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_order_tx(uuid, uuid, jsonb, numeric, text, date, text, text, text);

CREATE OR REPLACE FUNCTION public.create_order_tx(
  p_shop_id uuid,
  p_customer_id uuid,
  p_items jsonb,
  p_payment_amount numeric DEFAULT 0,
  p_payment_method text DEFAULT 'cash',
  p_delivery_date date DEFAULT CURRENT_DATE,
  p_notes text DEFAULT NULL,
  p_source text DEFAULT 'chat',
  p_idempotency_key text DEFAULT NULL,
  p_new_customer_name text DEFAULT NULL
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
  v_alt_hash text;
  v_cust_name text;
  v_claimed boolean := false;
  v_customer_id uuid := p_customer_id;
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
  IF p_shop_id IS NULL THEN
    RAISE EXCEPTION 'Shop ID is required';
  END IF;

  IF p_customer_id IS NULL AND (p_new_customer_name IS NULL OR length(trim(p_new_customer_name)) = 0) THEN
    RAISE EXCEPTION 'Customer ID or new customer name is required';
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
          'new_customer_name', CASE WHEN p_customer_id IS NULL THEN lower(trim(COALESCE(p_new_customer_name, ''))) ELSE NULL END,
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
      IF p_customer_id IS NOT NULL AND (v_existing->>'customer_id') = p_customer_id::text THEN
        SELECT name INTO v_cust_name FROM public.customers WHERE id = p_customer_id AND shop_id = p_shop_id;
        v_alt_hash := encode(
          sha256(
            convert_to(
              jsonb_build_object(
                'shop_id', p_shop_id,
                'customer_id', NULL,
                'new_customer_name', lower(trim(COALESCE(v_cust_name, ''))),
                'items', COALESCE(p_items, '[]'::jsonb),
                'payment_amount', round(COALESCE(p_payment_amount, 0), 2),
                'payment_method', COALESCE(p_payment_method, 'cash')
              )::text,
              'UTF8'
            )
          ),
          'hex'
        );
        IF v_existing_hash IS DISTINCT FROM v_alt_hash THEN
          RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different order payload', p_idempotency_key;
        END IF;
      ELSE
        RAISE EXCEPTION 'Idempotency conflict: key % was already used with a different order payload', p_idempotency_key;
      END IF;
    END IF;
    IF v_existing IS NOT NULL AND COALESCE((v_existing->>'__pending')::boolean, false) = false THEN
      RETURN v_existing || '{"idempotent_replay": true}'::jsonb;
    END IF;
    RAISE EXCEPTION 'Concurrent duplicate order request in progress for key %', p_idempotency_key;
  END IF;

  IF v_customer_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.customers WHERE id = v_customer_id AND shop_id = p_shop_id) THEN
      RAISE EXCEPTION 'Customer not found in shop';
    END IF;
  ELSE
    -- Create customer atomically inside the order transaction so failed orders leave zero orphan customers
    INSERT INTO public.customers (shop_id, name)
    VALUES (p_shop_id, trim(p_new_customer_name))
    RETURNING id INTO v_customer_id;
  END IF;

  v_order_number := 'ORD-' || to_char(now(), 'YYYYMMDD') || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
  v_invoice_number := 'INV-' || to_char(now(), 'YYYYMMDD') || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);

  INSERT INTO public.orders (shop_id, customer_id, order_number, status, delivery_status, delivery_date, notes, source)
  VALUES (p_shop_id, v_customer_id, v_order_number, 'confirmed', 'scheduled', COALESCE(p_delivery_date, CURRENT_DATE), p_notes, p_source)
  RETURNING id INTO v_order_id;

  INSERT INTO public.invoices (shop_id, customer_id, order_id, invoice_number, status, due_date)
  VALUES (p_shop_id, v_customer_id, v_order_id, v_invoice_number, 'unpaid', COALESCE(p_delivery_date, CURRENT_DATE))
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
    VALUES (p_shop_id, v_customer_id, v_invoice_id, v_order_id, p_payment_amount, COALESCE(p_payment_method, 'cash'), 'Payment with order ' || v_order_number)
    RETURNING id INTO v_payment_id;
  END IF;

  v_result := jsonb_build_object(
    'customer_id', v_customer_id,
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
-- 4. Lock Down All New/Updated SECURITY DEFINER RPCs to service_role Only
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.claim_chat_request_tx(uuid, uuid, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_chat_request_tx(uuid, uuid, uuid, uuid, integer) TO service_role;

REVOKE ALL ON FUNCTION public.mark_chat_request_mutated_tx(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_chat_request_mutated_tx(uuid, uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.complete_chat_request_tx(uuid, uuid, uuid, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_chat_request_tx(uuid, uuid, uuid, jsonb, boolean) TO service_role;

REVOKE ALL ON FUNCTION public.fail_chat_request_tx(uuid, uuid, uuid, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_chat_request_tx(uuid, uuid, uuid, text, boolean) TO service_role;

REVOKE ALL ON FUNCTION public.create_expense_tx(uuid, text, text, numeric, text, date, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_expense_tx(uuid, text, text, numeric, text, date, text, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.create_order_tx(uuid, uuid, jsonb, numeric, text, date, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_tx(uuid, uuid, jsonb, numeric, text, date, text, text, text, text) TO service_role;
