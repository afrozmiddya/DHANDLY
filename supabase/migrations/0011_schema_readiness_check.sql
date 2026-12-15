-- ============================================================================
-- 0011_schema_readiness_check.sql
-- Read-only, non-mutating schema readiness verification RPC for /api/health.
-- Verifies critical tables, views, columns, and SECURITY DEFINER RPCs
-- introduced across migrations 0001-0010 in a single round trip.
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
  v_rpc text;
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
  v_required_rpcs text[] := ARRAY[
    'create_order_tx',
    'record_payment_tx',
    'correct_order_item_tx',
    'create_product_return_tx',
    'claim_chat_request_tx',
    'mark_chat_request_mutated_tx',
    'complete_chat_request_tx',
    'fail_chat_request_tx',
    'create_expense_tx',
    'cancel_invoice_tx',
    'add_order_item_tx',
    'correct_payment_tx',
    'create_standalone_invoice_tx',
    'create_purchase_tx',
    'record_supplier_payment_tx',
    'set_opening_balance_tx',
    'adjust_stock_tx'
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

  FOREACH v_rpc IN ARRAY v_required_rpcs LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = v_rpc
    ) THEN
      v_missing_rpcs := array_append(v_missing_rpcs, v_rpc);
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
