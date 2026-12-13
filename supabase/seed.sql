-- ==============================================================================
-- DHANDLY — Synthetic Demo Seed Data (Buildathon 2026 PS-02)
-- Uses synthetic test data only — never real customer financial data.
-- ==============================================================================

-- Note: Replace owner_id with your Supabase Auth user UUID when running manually,
-- or use the in-app /api/onboarding/seed endpoint after signing in.

DO $$
DECLARE
  v_shop_id uuid := '11111111-1111-4111-8111-111111111111';
  v_owner_id uuid := '00000000-0000-0000-0000-000000000001';
  v_cat_grains uuid := '22222222-2222-4222-8222-222222222201';
  v_cat_essentials uuid := '22222222-2222-4222-8222-222222222202';
  v_prod_rice uuid := '33333333-3333-4333-8333-333333333301';
  v_prod_sugar uuid := '33333333-3333-4333-8333-333333333302';
  v_prod_atta uuid := '33333333-3333-4333-8333-333333333303';
  v_prod_oil uuid := '33333333-3333-4333-8333-333333333304';
  v_prod_dal uuid := '33333333-3333-4333-8333-333333333305';
  v_prod_tea uuid := '33333333-3333-4333-8333-333333333306';
  v_cust_priya uuid := '44444444-4444-4444-8444-444444444401';
  v_cust_amit uuid := '44444444-4444-4444-8444-444444444402';
  v_order_priya uuid := '55555555-5555-4555-8555-555555555501';
  v_inv_priya uuid := '66666666-6666-4666-8666-666666666601';
BEGIN
  INSERT INTO public.shops (id, name, slug, owner_id, phone, address, currency, geniffy_space_id)
  VALUES (v_shop_id, 'Maa Tara Store', 'maa-tara-store', v_owner_id, '+91 98300 00001', '14B Rashbehari Avenue, Kolkata', 'INR', 'shop_' || v_shop_id::text)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.business_settings (shop_id, invoice_prefix, default_tax_rate, delivery_cutoff_hour, reminder_tone)
  VALUES (v_shop_id, 'DHN', 0.00, 19, 'polite')
  ON CONFLICT (shop_id) DO NOTHING;

  INSERT INTO public.categories (id, shop_id, name) VALUES
    (v_cat_grains, v_shop_id, 'Grains & Staples'),
    (v_cat_essentials, v_shop_id, 'Kitchen Essentials')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.products (id, shop_id, category_id, name, sku, unit, price, cost_price, stock_qty, low_stock_threshold) VALUES
    (v_prod_rice, v_shop_id, v_cat_grains, 'Basmati Rice', 'RICE-KG', 'kg', 80.00, 68.00, 120.000, 15.000),
    (v_prod_sugar, v_shop_id, v_cat_essentials, 'Sugar', 'SUGAR-KG', 'kg', 50.00, 42.00, 80.000, 10.000),
    (v_prod_atta, v_shop_id, v_cat_grains, 'Whole Wheat Atta', 'ATTA-KG', 'kg', 45.00, 38.00, 100.000, 15.000),
    (v_prod_oil, v_shop_id, v_cat_essentials, 'Mustard Oil', 'OIL-LTR', 'litre', 160.00, 140.00, 40.000, 8.000),
    (v_prod_dal, v_shop_id, v_cat_grains, 'Masoor Dal', 'DAL-KG', 'kg', 110.00, 92.00, 60.000, 10.000),
    (v_prod_tea, v_shop_id, v_cat_essentials, 'Assam Tea Pack', 'TEA-PKT', 'pack', 120.00, 95.00, 6.000, 10.000)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.customers (id, shop_id, name, phone, address, notes) VALUES
    (v_cust_priya, v_shop_id, 'Priya Sen', '+91 98300 11223', '22 Lake Gardens, Kolkata', 'Prefers morning delivery before 11 AM'),
    (v_cust_amit, v_shop_id, 'Amit Roy', '+91 98300 44556', '8 Gariahat Road, Kolkata', 'Regular wholesale buyer')
  ON CONFLICT (id) DO NOTHING;

  -- Synthetic transaction for Priya Sen producing exact ₹450 outstanding (₹540 billed - ₹90 paid = ₹450)
  INSERT INTO public.orders (id, shop_id, customer_id, order_number, status, delivery_status, delivery_date, subtotal, total_amount, source)
  VALUES (v_order_priya, v_shop_id, v_cust_priya, 'ORD-SEED-001', 'confirmed', 'scheduled', CURRENT_DATE, 540.00, 540.00, 'manual')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.order_items (shop_id, order_id, product_id, product_name, unit, quantity, unit_price, line_total) VALUES
    (v_shop_id, v_order_priya, v_prod_rice, 'Basmati Rice', 'kg', 5, 80.00, 400.00),
    (v_shop_id, v_order_priya, v_prod_sugar, 'Sugar', 'kg', 1, 50.00, 50.00),
    (v_shop_id, v_order_priya, v_prod_atta, 'Whole Wheat Atta', 'kg', 2, 45.00, 90.00)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.invoices (id, shop_id, customer_id, order_id, invoice_number, status, subtotal, total_amount, paid_amount, due_date)
  VALUES (v_inv_priya, v_shop_id, v_cust_priya, v_order_priya, 'INV-SEED-001', 'partial', 540.00, 540.00, 90.00, CURRENT_DATE)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.invoice_items (shop_id, invoice_id, product_id, description, unit, quantity, unit_price, line_total) VALUES
    (v_shop_id, v_inv_priya, v_prod_rice, 'Basmati Rice', 'kg', 5, 80.00, 400.00),
    (v_shop_id, v_inv_priya, v_prod_sugar, 'Sugar', 'kg', 1, 50.00, 50.00),
    (v_shop_id, v_inv_priya, v_prod_atta, 'Whole Wheat Atta', 'kg', 2, 45.00, 90.00)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.payments (shop_id, customer_id, invoice_id, order_id, amount, method, notes)
  VALUES (v_shop_id, v_cust_priya, v_inv_priya, v_order_priya, 90.00, 'upi', 'Initial partial payment')
  ON CONFLICT DO NOTHING;
END $$;
