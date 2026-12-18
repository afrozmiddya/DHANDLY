-- ============================================================================
-- 0012_harden_schema_readiness_signatures.sql
-- Hardens public.check_schema_readiness() to verify exact RPC signatures
-- (identity argument types/order, return type, SECURITY DEFINER, and
-- service_role-only execute grants) via pg_proc/pg_namespace, rather than
-- function name alone.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.check_schema_readiness()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_missing_tables text[] := ARRAY[]::text[];
  v_missing_views text[] := ARRAY[]::text[];
  v_missing_columns text[] := ARRAY[]::text[];
  v_missing_rpcs text[] := ARRAY[]::text[];
  v_tbl text;
  v_view text;
  v_col record;
  v_rpc record;
  v_match_count integer;
  v_required_tables text[] := ARRAY[
    'shops',
    'shop_members',
    'customers',
    'products',
    'orders',
    'order_items',
    'invoices',
    'payments',
    'expenses',
    'platform_admins',
    'customer_ledger_entries',
    'returns',
    'return_items',
    'purchases',
    'purchase_items',
    'supplier_payments',
    'supplier_ledger_entries',
    'idempotency_keys',
    'chat_request_locks'
  ];
  v_required_views text[] := ARRAY[
    'customer_balances_v'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_required_tables LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = v_tbl AND table_type = 'BASE TABLE'
    ) THEN
      v_missing_tables := array_append(v_missing_tables, v_tbl);
    END IF;
  END LOOP;

  FOREACH v_view IN ARRAY v_required_views LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.views
      WHERE table_schema = 'public' AND table_name = v_view
    ) THEN
      v_missing_views := array_append(v_missing_views, v_view);
    END IF;
  END LOOP;

  FOR v_col IN
    SELECT * FROM (VALUES
      ('shops', 'status'),
      ('shops', 'is_active'),
      ('idempotency_keys', 'operation'),
      ('idempotency_keys', 'payload_hash'),
      ('chat_request_locks', 'lease_token'),
      ('chat_request_locks', 'fence_version')
    ) AS req(tbl, col)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = v_col.tbl AND column_name = v_col.col
    ) THEN
      v_missing_columns := array_append(v_missing_columns, v_col.tbl || '.' || v_col.col);
    END IF;
  END LOOP;

  FOR v_rpc IN
    SELECT * FROM (VALUES
      ('create_order_tx', 'p_shop_id uuid, p_customer_id uuid, p_items jsonb, p_payment_amount numeric, p_payment_method text, p_delivery_date date, p_notes text, p_source text, p_idempotency_key text, p_new_customer_name text', 'jsonb'),
      ('record_payment_tx', 'p_shop_id uuid, p_customer_id uuid, p_amount numeric, p_method text, p_invoice_id uuid, p_notes text, p_idempotency_key text', 'jsonb'),
      ('correct_order_item_tx', 'p_shop_id uuid, p_order_id uuid, p_product_id uuid, p_new_quantity numeric, p_reason text, p_idempotency_key text', 'jsonb'),
      ('create_product_return_tx', 'p_shop_id uuid, p_invoice_id uuid, p_items jsonb, p_settlement_type text, p_restore_stock boolean, p_status text, p_reason text, p_idempotency_key text, p_user_id uuid', 'jsonb'),
      ('claim_chat_request_tx', 'p_shop_id uuid, p_message_id uuid, p_conversation_id uuid, p_user_id uuid, p_lease_seconds integer', 'jsonb'),
      ('mark_chat_request_mutated_tx', 'p_shop_id uuid, p_message_id uuid, p_lease_token uuid', 'boolean'),
      ('complete_chat_request_tx', 'p_shop_id uuid, p_message_id uuid, p_lease_token uuid, p_response jsonb, p_has_financial_mutation boolean', 'boolean'),
      ('fail_chat_request_tx', 'p_shop_id uuid, p_message_id uuid, p_lease_token uuid, p_error_message text, p_has_financial_mutation boolean', 'boolean'),
      ('create_expense_tx', 'p_shop_id uuid, p_category text, p_description text, p_amount numeric, p_payment_method text, p_expense_date date, p_vendor text, p_reference_number text, p_notes text, p_idempotency_key text', 'jsonb'),
      ('cancel_invoice_tx', 'p_shop_id uuid, p_invoice_id uuid, p_reason text, p_user_id uuid, p_idempotency_key text', 'jsonb'),
      ('add_order_item_tx', 'p_shop_id uuid, p_order_id uuid, p_product_id uuid, p_quantity numeric, p_reason text, p_idempotency_key text, p_invoice_id uuid', 'jsonb'),
      ('correct_payment_tx', 'p_shop_id uuid, p_customer_id uuid, p_payment_id uuid, p_new_amount numeric, p_reason text, p_idempotency_key text', 'jsonb'),
      ('create_standalone_invoice_tx', 'p_shop_id uuid, p_customer_id uuid, p_items jsonb, p_invoice_discount_amount numeric, p_invoice_discount_percent numeric, p_additional_charges numeric, p_use_advance boolean, p_requested_advance_amount numeric, p_immediate_payment numeric, p_payment_method text, p_invoice_date date, p_due_date date, p_payment_terms text, p_notes text, p_status text, p_idempotency_key text, p_user_id uuid', 'jsonb'),
      ('create_purchase_tx', 'p_shop_id uuid, p_supplier_id uuid, p_items jsonb, p_supplier_invoice_ref text, p_purchase_date date, p_tax_amount numeric, p_other_charges numeric, p_paid_amount numeric, p_payment_method text, p_notes text, p_idempotency_key text', 'jsonb'),
      ('record_supplier_payment_tx', 'p_shop_id uuid, p_supplier_id uuid, p_amount numeric, p_method text, p_reference text, p_notes text, p_idempotency_key text', 'jsonb'),
      ('set_opening_balance_tx', 'p_shop_id uuid, p_customer_id uuid, p_type text, p_amount numeric, p_user_id uuid, p_idempotency_key text', 'jsonb'),
      ('adjust_stock_tx', 'p_shop_id uuid, p_product_id uuid, p_delta numeric, p_reason text, p_user_id uuid, p_idempotency_key text', 'jsonb')
    ) AS req(name, expected_args, expected_return)
  LOOP
    SELECT count(*)
    INTO v_match_count
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = v_rpc.name
      AND pg_get_function_identity_arguments(p.oid) = v_rpc.expected_args
      AND pg_get_function_result(p.oid) = v_rpc.expected_return
      AND p.prosecdef = true
      AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
      AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
      AND has_function_privilege('service_role', p.oid, 'EXECUTE');

    IF v_match_count <> 1 THEN
      v_missing_rpcs := array_append(v_missing_rpcs, v_rpc.name);
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'ready',
      coalesce(array_length(v_missing_tables, 1), 0) = 0
      AND coalesce(array_length(v_missing_views, 1), 0) = 0
      AND coalesce(array_length(v_missing_columns, 1), 0) = 0
      AND coalesce(array_length(v_missing_rpcs, 1), 0) = 0,
    'missingTables', to_jsonb(v_missing_tables),
    'missingViews', to_jsonb(v_missing_views),
    'missingColumns', to_jsonb(v_missing_columns),
    'missingRpcs', to_jsonb(v_missing_rpcs)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_schema_readiness() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_schema_readiness() TO service_role;
