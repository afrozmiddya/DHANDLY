-- Use the same local business date as the shop dashboard for order invoices.
ALTER TABLE public.invoices ALTER COLUMN invoice_date SET DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date);

-- Lock in deterministic order and validate the approved quote in the same
-- transaction as stock, payments and invoices. Manual orders keep their RPC.
CREATE OR REPLACE FUNCTION public.create_quoted_order_tx(
  p_shop_id uuid, p_customer_id uuid, p_items jsonb, p_payment_amount numeric,
  p_payment_method text, p_delivery_date date, p_notes text, p_source text,
  p_idempotency_key text, p_new_customer_name text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  item jsonb;
  product public.products%ROWTYPE;
BEGIN
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Missing order quote';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) ORDER BY value->>'product_id'
  LOOP
    SELECT * INTO product FROM public.products
      WHERE shop_id = p_shop_id AND id = (item->>'product_id')::uuid FOR UPDATE;
    IF NOT FOUND OR product.is_active IS NOT TRUE
       OR product.price IS DISTINCT FROM (item->>'expected_price')::numeric
       OR product.unit IS DISTINCT FROM (item->>'expected_unit')
       OR product.name IS DISTINCT FROM (item->>'expected_name') THEN
      RAISE EXCEPTION 'Order details or prices changed. Please request a fresh preview.';
    END IF;
  END LOOP;
  RETURN public.create_order_tx(p_shop_id,p_customer_id,p_items,p_payment_amount,
    p_payment_method,p_delivery_date,p_notes,p_source,p_idempotency_key,p_new_customer_name);
END;
$$;
REVOKE ALL ON FUNCTION public.create_quoted_order_tx(uuid,uuid,jsonb,numeric,text,date,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_quoted_order_tx(uuid,uuid,jsonb,numeric,text,date,text,text,text,text) TO service_role;

-- Preserve all existing checks and include the quoted order RPC.
CREATE OR REPLACE FUNCTION public.check_schema_readiness()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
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
  v_total_name_count integer;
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
      v_missing_tables := pg_catalog.array_append(v_missing_tables, v_tbl);
    END IF;
  END LOOP;

  FOREACH v_view IN ARRAY v_required_views LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.views
      WHERE table_schema = 'public' AND table_name = v_view
    ) THEN
      v_missing_views := pg_catalog.array_append(v_missing_views, v_view);
    END IF;
  END LOOP;

  FOR v_col IN
    SELECT * FROM (VALUES
      ('shops', 'status'),
      ('shops', 'is_active'),
      ('shop_members', 'preferred_language'),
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
      v_missing_columns := pg_catalog.array_append(v_missing_columns, v_col.tbl || '.' || v_col.col);
    END IF;
  END LOOP;

  FOR v_rpc IN
    SELECT * FROM (VALUES
      ('create_order_tx', ARRAY['uuid','uuid','jsonb','numeric','text','date','text','text','text','text']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('create_quoted_order_tx', ARRAY['uuid','uuid','jsonb','numeric','text','date','text','text','text','text']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('record_payment_tx', ARRAY['uuid','uuid','numeric','text','uuid','text','text']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('correct_order_item_tx', ARRAY['uuid','uuid','uuid','numeric','text','text']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('create_product_return_tx', ARRAY['uuid','uuid','jsonb','text','boolean','text','text','text','uuid']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('claim_chat_request_tx', ARRAY['uuid','uuid','uuid','uuid','integer']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('mark_chat_request_mutated_tx', ARRAY['uuid','uuid','uuid']::pg_catalog.regtype[], 'boolean'::pg_catalog.regtype),
      ('complete_chat_request_tx', ARRAY['uuid','uuid','uuid','jsonb','boolean']::pg_catalog.regtype[], 'boolean'::pg_catalog.regtype),
      ('fail_chat_request_tx', ARRAY['uuid','uuid','uuid','text','boolean']::pg_catalog.regtype[], 'boolean'::pg_catalog.regtype),
      ('create_expense_tx', ARRAY['uuid','text','text','numeric','text','date','text','text','text','text']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('cancel_invoice_tx', ARRAY['uuid','uuid','text','uuid','text']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('add_order_item_tx', ARRAY['uuid','uuid','uuid','numeric','text','text','uuid']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('correct_payment_tx', ARRAY['uuid','uuid','uuid','numeric','text','text']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('create_standalone_invoice_tx', ARRAY['uuid','uuid','jsonb','numeric','numeric','numeric','boolean','numeric','numeric','text','date','date','text','text','text','text','uuid']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('create_purchase_tx', ARRAY['uuid','uuid','jsonb','text','date','numeric','numeric','numeric','text','text','text']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('record_supplier_payment_tx', ARRAY['uuid','uuid','numeric','text','text','text','text']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('set_opening_balance_tx', ARRAY['uuid','uuid','text','numeric','uuid','text']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype),
      ('adjust_stock_tx', ARRAY['uuid','uuid','numeric','text','uuid','text']::pg_catalog.regtype[], 'jsonb'::pg_catalog.regtype)
    ) AS req(name, expected_types, expected_ret)
  LOOP
    SELECT
      pg_catalog.count(*),
      pg_catalog.count(*) FILTER (
        WHERE pg_catalog.array_to_string(p.proargtypes::pg_catalog.oid[], ',') = pg_catalog.array_to_string(v_rpc.expected_types::pg_catalog.oid[], ',')
          AND p.prorettype = v_rpc.expected_ret::pg_catalog.oid
          AND p.prosecdef = true
          AND NOT EXISTS (
            SELECT 1
            FROM pg_catalog.aclexplode(COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
            WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
          )
          AND NOT pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
          AND NOT pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
          AND pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE')
      )
    INTO v_total_name_count, v_match_count
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = v_rpc.name;

    IF v_total_name_count <> 1 OR v_match_count <> 1 THEN
      v_missing_rpcs := pg_catalog.array_append(v_missing_rpcs, v_rpc.name);
    END IF;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'ready',
      COALESCE(pg_catalog.array_length(v_missing_tables, 1), 0) = 0
      AND COALESCE(pg_catalog.array_length(v_missing_views, 1), 0) = 0
      AND COALESCE(pg_catalog.array_length(v_missing_columns, 1), 0) = 0
      AND COALESCE(pg_catalog.array_length(v_missing_rpcs, 1), 0) = 0,
    'missingTables', pg_catalog.to_jsonb(v_missing_tables),
    'missingViews', pg_catalog.to_jsonb(v_missing_views),
    'missingColumns', pg_catalog.to_jsonb(v_missing_columns),
    'missingRpcs', pg_catalog.to_jsonb(v_missing_rpcs)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_schema_readiness() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_schema_readiness() TO service_role;
