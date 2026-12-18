import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { calculateInvoice } from "@/lib/finance/calculator";

const TEST_DB_URL = process.env.TEST_DATABASE_URL;
const describePg = TEST_DB_URL ? describe : describe.skip;

const SHOP_A = "11111111-1111-4111-8111-111111111111";
const SHOP_B = "22222222-2222-4222-8222-222222222222";
const OWNER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OWNER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describePg("Independent-Connection PostgreSQL Concurrency & Financial Reconciliation", () => {
  let c1: Client;
  let c2: Client;
  let c3: Client;
  let pgVersion = "";

  beforeAll(async () => {
    c1 = new Client({ connectionString: TEST_DB_URL });
    c2 = new Client({ connectionString: TEST_DB_URL });
    c3 = new Client({ connectionString: TEST_DB_URL });
    await Promise.all([c1.connect(), c2.connect(), c3.connect()]);

    const ver = await c1.query<{ version: string }>("SELECT version()");
    pgVersion = ver.rows[0].version;

    // Clean disposable schema & bootstrap Supabase auth/roles stub
    await c1.query(`
      DROP SCHEMA IF EXISTS public CASCADE;
      CREATE SCHEMA public;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE TABLE IF NOT EXISTS auth.users (
        id uuid PRIMARY KEY,
        email text,
        raw_app_meta_data jsonb DEFAULT '{}'::jsonb
      );
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email text;
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS raw_app_meta_data jsonb DEFAULT '{}'::jsonb;
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
      END $$;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    `);

    for (const file of [
      "0001_dhandly_schema.sql",
      "0002_admin_and_roles.sql",
      "0003_wholesale_erp_upgrade.sql",
      "0004_p0_financial_safety_rpcs.sql",
      "0005_strict_replay_protection.sql",
      "0006_phase1_final_closure.sql",
      "0007_phase2_invoice_cancel_hardening.sql",
      "0008_phase2_add_order_item.sql",
      "0009_phase3_financial_hardening.sql",
      "0010_phase3_mandatory_idempotency.sql",
    ]) {
      const sql = fs.readFileSync(path.join(process.cwd(), "supabase/migrations", file), "utf8");
      await c1.query(sql);
    }

    await c1.query(`
      INSERT INTO auth.users (id, email) VALUES
        ('${OWNER_A}', 'owner-a@example.com'),
        ('${OWNER_B}', 'owner-b@example.com')
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.shops (id, name, slug, owner_id, geniffy_space_id) VALUES
        ('${SHOP_A}', 'PG Conc Shop A', 'pg-conc-a', '${OWNER_A}', 'space_a'),
        ('${SHOP_B}', 'PG Conc Shop B', 'pg-conc-b', '${OWNER_B}', 'space_b');

      INSERT INTO public.shop_members (shop_id, user_id, role) VALUES
        ('${SHOP_A}', '${OWNER_A}', 'owner'),
        ('${SHOP_B}', '${OWNER_B}', 'owner');
    `);
  }, 30000);

  afterAll(async () => {
    await Promise.allSettled([c1?.end(), c2?.end(), c3?.end()]);
  });

  it("1. 3 independent connections sending identical payment idempotencyKey create exactly 1 payment and 1 ledger entry", async () => {
    expect(pgVersion).toContain("PostgreSQL");
    const custId = "c5555555-5555-4555-8555-555555555551";
    const prodId = "d5555555-5555-4555-8555-555555555551";
    await c1.query(`
      INSERT INTO public.customers (id, shop_id, name, phone) VALUES ('${custId}', '${SHOP_A}', 'Conc Payer', '9000000101');
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES ('${prodId}', '${SHOP_A}', 'Rice', 'kg', 100, 50);
    `);
    await c1.query(
      `SELECT public.create_order_tx('${SHOP_A}', '${custId}', '[{"product_id":"${prodId}","quantity":6}]'::jsonb, 0, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-conc-1')`
    );

    const sql = `SELECT public.record_payment_tx($1, $2, 250, 'upi', NULL, '3-conn test', $3) AS res`;
    const [r1, r2, r3] = await Promise.all([
      c1.query<{ res: { payment: { id: string }; customerOutstanding: number } }>(sql, [SHOP_A, custId, "conc-pay-key-1"]),
      c2.query<{ res: { payment: { id: string }; customerOutstanding: number } }>(sql, [SHOP_A, custId, "conc-pay-key-1"]),
      c3.query<{ res: { payment: { id: string }; customerOutstanding: number } }>(sql, [SHOP_A, custId, "conc-pay-key-1"]),
    ]);

    expect(r1.rows[0].res.payment.id).toBe(r2.rows[0].res.payment.id);
    expect(r2.rows[0].res.payment.id).toBe(r3.rows[0].res.payment.id);
    expect(r1.rows[0].res.customerOutstanding).toBe(350);

    const payCount = await c1.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM public.payments WHERE customer_id = $1`, [custId]);
    const ledgerCount = await c1.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM public.customer_ledger_entries WHERE customer_id = $1 AND entry_type = 'payment_credit'`,
      [custId]
    );
    const inv = await c1.query<{ paid_amount: string; status: string }>(
      `SELECT paid_amount::text, status FROM public.invoices WHERE customer_id = $1`,
      [custId]
    );
    expect(payCount.rows[0].cnt).toBe("1");
    expect(ledgerCount.rows[0].cnt).toBe("1");
    expect(Number(inv.rows[0].paid_amount)).toBe(250);
    expect(inv.rows[0].status).toBe("partial");
  });

  it("2. 3 independent connections testing return idempotency & competing returnable quantity limits", async () => {
    const custId = "c5555555-5555-4555-8555-555555555552";
    const prodId = "d5555555-5555-4555-8555-555555555552";
    await c1.query(`
      INSERT INTO public.customers (id, shop_id, name, phone) VALUES ('${custId}', '${SHOP_A}', 'Conc Returner', '9000000102');
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES ('${prodId}', '${SHOP_A}', 'Oil', 'litre', 200, 30);
    `);
    const ordRes = await c1.query<{ res: { invoice_id: string } }>(
      `SELECT public.create_order_tx('${SHOP_A}', '${custId}', '[{"product_id":"${prodId}","quantity":3}]'::jsonb, 0, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-conc-2') AS res`
    );
    const invId = ordRes.rows[0].res.invoice_id;

    // 3a. 3 independent connections with identical idempotency key -> 1 return
    const sameSql = `SELECT public.create_product_return_tx($1, $2, $3::jsonb, 'advance', true, 'accepted', 'Same key', $4, $5) AS res`;
    const itemsJson = JSON.stringify([{ productId: prodId, quantity: 1 }]);
    const [ret1, ret2, ret3] = await Promise.all([
      c1.query<{ res: { returnRecord: { id: string } } }>(sameSql, [SHOP_A, invId, itemsJson, "conc-ret-same", OWNER_A]),
      c2.query<{ res: { returnRecord: { id: string } } }>(sameSql, [SHOP_A, invId, itemsJson, "conc-ret-same", OWNER_A]),
      c3.query<{ res: { returnRecord: { id: string } } }>(sameSql, [SHOP_A, invId, itemsJson, "conc-ret-same", OWNER_A]),
    ]);
    expect(ret1.rows[0].res.returnRecord.id).toBe(ret2.rows[0].res.returnRecord.id);
    expect(ret2.rows[0].res.returnRecord.id).toBe(ret3.rows[0].res.returnRecord.id);

    // 3b. 3 independent connections with different keys each trying to return 2 (only 2 remain!) -> 1 succeeds, 2 fail
    const raceItems = JSON.stringify([{ productId: prodId, quantity: 2 }]);
    const settled = await Promise.allSettled([
      c1.query(sameSql, [SHOP_A, invId, raceItems, "conc-ret-race-1", OWNER_A]),
      c2.query(sameSql, [SHOP_A, invId, raceItems, "conc-ret-race-2", OWNER_A]),
      c3.query(sameSql, [SHOP_A, invId, raceItems, "conc-ret-race-3", OWNER_A]),
    ]);
    expect(settled.filter((s) => s.status === "fulfilled")).toHaveLength(1);
    expect(settled.filter((s) => s.status === "rejected")).toHaveLength(2);

    const retQtySum = await c1.query<{ qty: string }>(
      `SELECT COALESCE(SUM(ri.quantity), 0)::text AS qty FROM public.return_items ri JOIN public.returns r ON r.id = ri.return_id WHERE r.invoice_id = $1`,
      [invId]
    );
    expect(Number(retQtySum.rows[0].qty)).toBe(3); // Never exceeds invoiced qty (3)

    const prodStock = await c1.query<{ stock_qty: string }>(`SELECT stock_qty::text FROM public.products WHERE id = $1`, [prodId]);
    expect(Number(prodStock.rows[0].stock_qty)).toBe(30); // 30 - 3 + 1 + 2 = 30
  });

  it("3. Multi-item invoice with different tax rates, item/invoice discounts, charges, advance, multiple corrections & calculator parity", async () => {
    const custId = "c5555555-5555-4555-8555-555555555553";
    const prodA = "d5555555-5555-4555-8555-555555555553"; // 5% GST, 10% item disc
    const prodB = "d5555555-5555-4555-8555-555555555554"; // 18% GST, 5% item disc
    await c1.query(`
      INSERT INTO public.customers (id, shop_id, name, phone) VALUES ('${custId}', '${SHOP_A}', 'MultiItem Buyer', '9000000103');
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES
        ('${prodA}', '${SHOP_A}', 'Sugar', 'kg', 100, 100),
        ('${prodB}', '${SHOP_A}', 'Almonds', 'kg', 500, 100);
    `);

    const ordRes = await c1.query<{ res: { order_id: string; invoice_id: string } }>(
      `SELECT public.create_order_tx('${SHOP_A}', '${custId}', '[{"product_id":"${prodA}","quantity":10},{"product_id":"${prodB}","quantity":4}]'::jsonb, 1000, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-multi-1') AS res`
    );
    const { order_id: orderId, invoice_id: invoiceId } = ordRes.rows[0].res;

    // Initial expected via calculator.ts:
    // Item A: 10*100 = 1000, -10% (100) = 900 taxable, +5% GST (45) = 945
    // Item B: 4*500 = 2000, -5% (100) = 1900 taxable, +18% GST (342) = 2242
    // Subtotal = 2800, invDisc = 50, tax = 387, charges = 25 => grandTotal = 3162; advance_used = 100, paid = 1000
    const calc0 = calculateInvoice({
      items: [
        { productId: prodA, productName: "Sugar", unit: "kg", quantity: 10, unitPrice: 100, discountPercent: 10, taxRate: 5 },
        { productId: prodB, productName: "Almonds", unit: "kg", quantity: 4, unitPrice: 500, discountPercent: 5, taxRate: 18 },
      ],
      invoiceDiscountAmount: 50,
      additionalCharges: 25,
      availableAdvance: 100,
      useAdvance: true,
      immediatePayment: 1000,
    });

    await c1.query(`
      UPDATE public.invoice_items
      SET discount_percent = 10, discount_amount = ${calc0.items[0].discountAmount}, tax_rate = 5, tax_amount = ${calc0.items[0].taxAmount}, line_total = ${calc0.items[0].lineTotal}
      WHERE invoice_id = '${invoiceId}' AND product_id = '${prodA}';

      UPDATE public.invoice_items
      SET discount_percent = 5, discount_amount = ${calc0.items[1].discountAmount}, tax_rate = 18, tax_amount = ${calc0.items[1].taxAmount}, line_total = ${calc0.items[1].lineTotal}
      WHERE invoice_id = '${invoiceId}' AND product_id = '${prodB}';

      UPDATE public.invoices
      SET subtotal = ${calc0.subtotal}, discount_amount = ${calc0.discountAmount}, tax_amount = ${calc0.taxAmount}, additional_charges = ${calc0.additionalCharges}, advance_used = ${calc0.advanceUsed}, total_amount = ${calc0.grandTotal}, status = '${calc0.status}'
      WHERE id = '${invoiceId}';
    `);

    // Correction 1: decrease prodA 10 -> 6
    await c1.query(`SELECT public.correct_order_item_tx($1, $2, $3, 6, 'Decrease Sugar 10->6', 'conc-corr-1')`, [SHOP_A, orderId, prodA]);
    // Correction 2: increase prodB 4 -> 5
    await c1.query(`SELECT public.correct_order_item_tx($1, $2, $3, 5, 'Increase Almonds 4->5', 'conc-corr-2')`, [SHOP_A, orderId, prodB]);

    const expectedAfter2 = calculateInvoice({
      items: [
        { productId: prodA, productName: "Sugar", unit: "kg", quantity: 6, unitPrice: 100, discountPercent: 10, taxRate: 5 },
        { productId: prodB, productName: "Almonds", unit: "kg", quantity: 5, unitPrice: 500, discountPercent: 5, taxRate: 18 },
      ],
      invoiceDiscountAmount: 50,
      additionalCharges: 25,
      availableAdvance: 100,
      useAdvance: true,
      immediatePayment: 1000,
    });

    const invRow = await c1.query<{ subtotal: string; discount_amount: string; tax_amount: string; additional_charges: string; advance_used: string; total_amount: string; paid_amount: string; status: string }>(
      `SELECT subtotal::text, discount_amount::text, tax_amount::text, additional_charges::text, advance_used::text, total_amount::text, paid_amount::text, status FROM public.invoices WHERE id = $1`,
      [invoiceId]
    );
    expect(Number(invRow.rows[0].subtotal)).toBe(expectedAfter2.subtotal);
    expect(Number(invRow.rows[0].discount_amount)).toBe(expectedAfter2.discountAmount);
    expect(Number(invRow.rows[0].tax_amount)).toBe(expectedAfter2.taxAmount);
    expect(Number(invRow.rows[0].additional_charges)).toBe(expectedAfter2.additionalCharges);
    expect(Number(invRow.rows[0].advance_used)).toBe(expectedAfter2.advanceUsed);
    expect(Number(invRow.rows[0].total_amount)).toBe(expectedAfter2.grandTotal);
    expect(invRow.rows[0].status).toBe("partial");

    // Stock: Sugar = 100 - 6 = 94, Almonds = 100 - 5 = 95
    const stockA = await c1.query<{ stock_qty: string }>(`SELECT stock_qty::text FROM public.products WHERE id = $1`, [prodA]);
    const stockB = await c1.query<{ stock_qty: string }>(`SELECT stock_qty::text FROM public.products WHERE id = $1`, [prodB]);
    expect(Number(stockA.rows[0].stock_qty)).toBe(94);
    expect(Number(stockB.rows[0].stock_qty)).toBe(95);

    // Ledger adjustments net to (expectedAfter2.grandTotal - calc0.grandTotal)
    const adjNet = await c1.query<{ net: string }>(
      `SELECT COALESCE(SUM(debit - credit), 0)::text AS net FROM public.customer_ledger_entries WHERE reference_id = $1 AND entry_type = 'manual_adjustment'`,
      [orderId]
    );
    expect(Number(adjNet.rows[0].net)).toBe(Number((expectedAfter2.grandTotal - calc0.grandTotal).toFixed(2)));

    // Pay remaining balance -> invoice becomes 'paid'
    const remaining = Number((expectedAfter2.grandTotal - expectedAfter2.paidAmount - expectedAfter2.advanceUsed).toFixed(2));
    await c1.query(`SELECT public.record_payment_tx($1, $2, $3, 'cash', $4, 'Settle remaining', 'multi-final-pay')`, [
      SHOP_A,
      custId,
      remaining,
      invoiceId,
    ]);
    const paidInv = await c1.query<{ status: string }>(`SELECT status FROM public.invoices WHERE id = $1`, [invoiceId]);
    expect(paidInv.rows[0].status).toBe("paid");
  });

  it("4. Failure mid-transaction rolls back all financial records, stock, and pending idempotency keys", async () => {
    const custId = "c5555555-5555-4555-8555-555555555554";
    const prodId = "d5555555-5555-4555-8555-555555555555";
    await c1.query(`
      INSERT INTO public.customers (id, shop_id, name, phone) VALUES ('${custId}', '${SHOP_B}', 'Rollback PG', '9000000104');
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES ('${prodId}', '${SHOP_B}', 'Tea', 'kg', 300, 10);
    `);
    const ord = await c1.query<{ res: { order_id: string; invoice_id: string } }>(
      `SELECT public.create_order_tx('${SHOP_B}', '${custId}', '[{"product_id":"${prodId}","quantity":4}]'::jsonb, 0, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-rb-1') AS res`
    );
    const { order_id: orderId, invoice_id: invoiceId } = ord.rows[0].res;

    // Force failure on return with idempotency key (exceeds invoiced 4 -> asks for 10)
    await expect(
      c2.query(
        `SELECT public.create_product_return_tx($1, $2, $3::jsonb, 'advance', true, 'accepted', 'Fail test', $4, $5)`,
        [SHOP_B, invoiceId, JSON.stringify([{ productId: prodId, quantity: 10 }]), "rb-ret-key-1", OWNER_B]
      )
    ).rejects.toThrow(/max returnable remaining is 4/i);

    // No return, no stock change, and no dangling idempotency key!
    const retCnt = await c1.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM public.returns WHERE invoice_id = $1`, [invoiceId]);
    const idemCnt = await c1.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM public.idempotency_keys WHERE key = 'rb-ret-key-1'`);
    const stock = await c1.query<{ stock_qty: string }>(`SELECT stock_qty::text FROM public.products WHERE id = $1`, [prodId]);
    expect(retCnt.rows[0].cnt).toBe("0");
    expect(idemCnt.rows[0].cnt).toBe("0");
    expect(Number(stock.rows[0].stock_qty)).toBe(6);

    // Force failure on order correction (insufficient stock: 4 -> 20 when only 6 remain)
    await expect(
      c3.query(`SELECT public.correct_order_item_tx($1, $2, $3, 20, 'Over stock', 'conc-corr-rb')`, [SHOP_B, orderId, prodId])
    ).rejects.toThrow(/Insufficient stock/i);
    const ordTotal = await c1.query<{ total_amount: string }>(`SELECT total_amount::text FROM public.orders WHERE id = $1`, [orderId]);
    expect(Number(ordTotal.rows[0].total_amount)).toBe(1200);
  });

  it("5. Concurrent create_order_tx retries across 3 independent connections create 1 order, 1 invoice, 1 stock deduction", async () => {
    const custId = "c5555555-5555-4555-8555-555555555555";
    const prodId = "d5555555-5555-4555-8555-555555555556";
    await c1.query(`
      INSERT INTO public.customers (id, shop_id, name, phone) VALUES ('${custId}', '${SHOP_A}', 'Order Retry Buyer', '9000000105');
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES ('${prodId}', '${SHOP_A}', 'Dal', 'kg', 150, 20);
    `);

    const sql = `SELECT public.create_order_tx($1, $2, $3::jsonb, 100, 'cash', CURRENT_DATE, NULL, 'chat', $4) AS res`;
    const items = JSON.stringify([{ product_id: prodId, quantity: 4 }]);
    const [o1, o2, o3] = await Promise.all([
      c1.query<{ res: { order_id: string; invoice_id: string } }>(sql, [SHOP_A, custId, items, "ord-3conn-retry-1"]),
      c2.query<{ res: { order_id: string; invoice_id: string } }>(sql, [SHOP_A, custId, items, "ord-3conn-retry-1"]),
      c3.query<{ res: { order_id: string; invoice_id: string } }>(sql, [SHOP_A, custId, items, "ord-3conn-retry-1"]),
    ]);

    expect(o1.rows[0].res.order_id).toBe(o2.rows[0].res.order_id);
    expect(o2.rows[0].res.order_id).toBe(o3.rows[0].res.order_id);

    const ordCnt = await c1.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM public.orders WHERE customer_id = $1`, [custId]);
    const invCnt = await c1.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM public.invoices WHERE customer_id = $1`, [custId]);
    const stock = await c1.query<{ stock_qty: string }>(`SELECT stock_qty::text FROM public.products WHERE id = $1`, [prodId]);
    expect(ordCnt.rows[0].cnt).toBe("1");
    expect(invCnt.rows[0].cnt).toBe("1");
    expect(Number(stock.rows[0].stock_qty)).toBe(16); // Deducted once (20 - 4)
  });

  it("6. Missing/empty RPC idempotency keys and cross-operation key reuse are rejected in PostgreSQL", async () => {
    const custId = "c5555555-5555-4555-8555-555555555555";
    const prodId = "d5555555-5555-4555-8555-555555555556";
    const ordRow = await c1.query<{ id: string }>(`SELECT id FROM public.orders WHERE customer_id = $1 LIMIT 1`, [custId]);
    const invRow = await c1.query<{ id: string }>(`SELECT id FROM public.invoices WHERE customer_id = $1 LIMIT 1`, [custId]);
    const orderId = ordRow.rows[0].id;
    const invId = invRow.rows[0].id;

    // Missing / empty idempotency key rejected on all 4 RPCs
    await expect(
      c1.query(`SELECT public.create_order_tx($1, $2, $3::jsonb, 0, 'cash', CURRENT_DATE, NULL, 'chat', NULL)`, [
        SHOP_A,
        custId,
        JSON.stringify([{ product_id: prodId, quantity: 1 }]),
      ])
    ).rejects.toThrow(/Idempotency key is required/i);

    await expect(
      c1.query(`SELECT public.record_payment_tx($1, $2, 50, 'cash', NULL, 'No key', '')`, [SHOP_A, custId])
    ).rejects.toThrow(/Idempotency key is required/i);

    await expect(
      c1.query(`SELECT public.correct_order_item_tx($1, $2, $3, 3, 'No key', NULL)`, [SHOP_A, orderId, prodId])
    ).rejects.toThrow(/Idempotency key is required/i);

    await expect(
      c1.query(
        `SELECT public.create_product_return_tx($1, $2, $3::jsonb, 'advance', true, 'accepted', 'No key', '', $4)`,
        [SHOP_A, invId, JSON.stringify([{ productId: prodId, quantity: 1 }]), OWNER_A]
      )
    ).rejects.toThrow(/Idempotency key is required/i);

    // Cross-operation key reuse rejected (using order key 'ord-3conn-retry-1' for payment)
    await expect(
      c2.query(`SELECT public.record_payment_tx($1, $2, 50, 'cash', NULL, 'Reuse key', 'ord-3conn-retry-1')`, [
        SHOP_A,
        custId,
      ])
    ).rejects.toThrow(/already used for operation/i);
  });

  it("7. Payload fingerprint protection: same key with changed amount, customer, or order items is rejected in PostgreSQL", async () => {
    const custId = "c5555555-5555-4555-8555-555555555555";
    const custOther = "c5555555-5555-4555-8555-555555555556";
    const prodId = "d5555555-5555-4555-8555-555555555556";
    await c1.query(`
      INSERT INTO public.customers (id, shop_id, name, phone)
      VALUES ('${custOther}', '${SHOP_A}', 'Other Buyer', '9000000106')
      ON CONFLICT (id) DO NOTHING;
    `);

    // 7a. Same order key 'ord-3conn-retry-1' with changed items -> Idempotency conflict!
    await expect(
      c2.query(
        `SELECT public.create_order_tx($1, $2, $3::jsonb, 100, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-3conn-retry-1')`,
        [SHOP_A, custId, JSON.stringify([{ product_id: prodId, quantity: 2 }])]
      )
    ).rejects.toThrow(/Idempotency conflict/i);

    // 7b. Record payment with 'fp-pay-1', then retry same key with changed amount or changed customer -> conflict!
    await c1.query(
      `SELECT public.record_payment_tx($1, $2, 100, 'cash', NULL, 'FP pay', 'fp-pay-1')`,
      [SHOP_A, custId]
    );
    await expect(
      c2.query(
        `SELECT public.record_payment_tx($1, $2, 150, 'cash', NULL, 'Changed amt', 'fp-pay-1')`,
        [SHOP_A, custId]
      )
    ).rejects.toThrow(/Idempotency conflict/i);
    await expect(
      c3.query(
        `SELECT public.record_payment_tx($1, $2, 100, 'cash', NULL, 'Changed cust', 'fp-pay-1')`,
        [SHOP_A, custOther]
      )
    ).rejects.toThrow(/Idempotency conflict/i);
  });

  it("8. Concurrent chat_request_locks claims & cross-shop message_id isolation in PostgreSQL", async () => {
    const convA = "e5555555-5555-4555-8555-555555555551";
    const convB = "e5555555-5555-4555-8555-555555555552";
    const sharedMsgId = "f5555555-5555-4555-8555-555555555551";

    await c1.query(`
      INSERT INTO public.conversations (id, shop_id, user_id, title) VALUES
        ('${convA}', '${SHOP_A}', '${OWNER_A}', 'Conv A'),
        ('${convB}', '${SHOP_B}', '${OWNER_B}', 'Conv B')
      ON CONFLICT (id) DO NOTHING;
    `);

    // 3 concurrent claims for the same (SHOP_A, sharedMsgId) -> exactly 1 wins!
    const claimSql = `INSERT INTO public.chat_request_locks (shop_id, message_id, conversation_id, user_id, status) VALUES ($1, $2, $3, $4, 'processing')`;
    const settled = await Promise.allSettled([
      c1.query(claimSql, [SHOP_A, sharedMsgId, convA, OWNER_A]),
      c2.query(claimSql, [SHOP_A, sharedMsgId, convA, OWNER_A]),
      c3.query(claimSql, [SHOP_A, sharedMsgId, convA, OWNER_A]),
    ]);
    expect(settled.filter((s) => s.status === "fulfilled")).toHaveLength(1);
    expect(settled.filter((s) => s.status === "rejected")).toHaveLength(2);

    // Same message_id in SHOP_B is isolated and succeeds independently!
    await expect(
      c2.query(claimSql, [SHOP_B, sharedMsgId, convB, OWNER_B])
    ).resolves.toBeDefined();
  });

  it("9. Lease & fencing ownership: stale recovery, old-worker fence rejection, and fail-closed mutation recovery", async () => {
    const convA = "e5555555-5555-4555-8555-555555555551";
    const msgLease = "f6666666-6666-4666-8666-666666666661";

    // Worker 1 claims with 1-second lease
    const claim1 = await c1.query<{ res: { state: string; leaseToken: string; fenceVersion: number } }>(
      `SELECT public.claim_chat_request_tx($1, $2, $3, $4, 1) AS res`,
      [SHOP_A, msgLease, convA, OWNER_A]
    );
    expect(claim1.rows[0].res.state).toBe("claimed");
    expect(claim1.rows[0].res.fenceVersion).toBe(1);
    const oldLease = claim1.rows[0].res.leaseToken;

    // Worker 2 competing immediately -> rejected
    await expect(
      c2.query(`SELECT public.claim_chat_request_tx($1, $2, $3, $4, 120) AS res`, [
        SHOP_A,
        msgLease,
        convA,
        OWNER_A,
      ])
    ).rejects.toThrow(/already being processed/i);

    // Wait for 1-second lease to expire -> BEFORE any other worker claims, expired Worker 1 MUST already be rejected!
    await new Promise((r) => setTimeout(r, 1200));
    await expect(
      c1.query(`SELECT public.mark_chat_request_mutated_tx($1, $2, $3)`, [SHOP_A, msgLease, oldLease])
    ).rejects.toThrow(/lost or expired/i);
    await expect(
      c1.query(`SELECT public.complete_chat_request_tx($1, $2, $3, '{}'::jsonb, false)`, [
        SHOP_A,
        msgLease,
        oldLease,
      ])
    ).rejects.toThrow(/lost or expired/i);

    // Then Worker 2 recovers stale lock (fenceVersion = 2)
    const claim2 = await c2.query<{ res: { state: string; leaseToken: string; fenceVersion: number } }>(
      `SELECT public.claim_chat_request_tx($1, $2, $3, $4, 120) AS res`,
      [SHOP_A, msgLease, convA, OWNER_A]
    );
    expect(claim2.rows[0].res.state).toBe("claimed");
    expect(claim2.rows[0].res.fenceVersion).toBe(2);
    const newLease = claim2.rows[0].res.leaseToken;

    // Old Worker 1 attempts to mutate or complete using oldLease AFTER Worker 2 claimed -> FENCED / REJECTED!
    await expect(
      c1.query(`SELECT public.mark_chat_request_mutated_tx($1, $2, $3)`, [SHOP_A, msgLease, oldLease])
    ).rejects.toThrow(/lost or expired/i);
    await expect(
      c1.query(`SELECT public.complete_chat_request_tx($1, $2, $3, '{}'::jsonb, false)`, [
        SHOP_A,
        msgLease,
        oldLease,
      ])
    ).rejects.toThrow(/lost or expired/i);

    // Worker 2 marks financial mutation, then simulates crash (fail_chat_request_tx) -> subsequent reclaim MUST fail closed!
    await c2.query(`SELECT public.mark_chat_request_mutated_tx($1, $2, $3)`, [SHOP_A, msgLease, newLease]);
    await c2.query(`SELECT public.fail_chat_request_tx($1, $2, $3, 'Simulated crash', true)`, [
      SHOP_A,
      msgLease,
      newLease,
    ]);
    await expect(
      c3.query(`SELECT public.claim_chat_request_tx($1, $2, $3, $4, 120)`, [SHOP_A, msgLease, convA, OWNER_A])
    ).rejects.toThrow(/already recorded a financial mutation/i);
  });

  it("10. Concurrent expense idempotency & payload conflict on independent connections", async () => {
    const expKey = "exp-3conn-1";
    const callExp = (client: Client) =>
      client.query<{ res: { expense: { id: string; amount: number }; idempotentReplay: boolean } }>(
        `SELECT public.create_expense_tx($1, 'utilities', 'Electricity bill', 450, 'upi', CURRENT_DATE, 'CESC', 'REF-1', NULL, $2) AS res`,
        [SHOP_A, expKey]
      );

    const [r1, r2, r3] = await Promise.allSettled([callExp(c1), callExp(c2), callExp(c3)]);
    const fulfilled = [r1, r2, r3].filter((r) => r.status === "fulfilled");
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);

    const replay = await c2.query<{ res: { expense: { id: string }; idempotentReplay: boolean } }>(
      `SELECT public.create_expense_tx($1, 'utilities', 'Electricity bill', 450, 'upi', CURRENT_DATE, 'CESC', 'REF-1', NULL, $2) AS res`,
      [SHOP_A, expKey]
    );
    expect(replay.rows[0].res.idempotentReplay).toBe(true);

    const expCount = await c1.query<{ cnt: string }>(
      `SELECT count(*) AS cnt FROM public.expenses WHERE shop_id = $1 AND description = 'Electricity bill'`,
      [SHOP_A]
    );
    expect(Number(expCount.rows[0].cnt)).toBe(1);

    // Changed payload with same key -> Idempotency conflict!
    await expect(
      c3.query(
        `SELECT public.create_expense_tx($1, 'utilities', 'Electricity bill', 500, 'upi', CURRENT_DATE, 'CESC', 'REF-1', NULL, $2)`,
        [SHOP_A, expKey]
      )
    ).rejects.toThrow(/Idempotency conflict/i);

    // Missing key -> fail closed
    await expect(
      c1.query(`SELECT public.create_expense_tx($1, 'general', 'Misc', 50, 'cash', CURRENT_DATE, NULL, NULL, NULL, NULL)`, [
        SHOP_A,
      ])
    ).rejects.toThrow(/Idempotency key is required/i);
  });

  it("11. Atomic customer creation inside create_order_tx: failed order leaves 0 orphan customers, retry creates 1", async () => {
    const prodId = "d5555555-5555-4555-8555-555555555556";

    // Failed order (excessive qty -> insufficient stock) with p_new_customer_name -> rolls back customer creation too!
    await expect(
      c1.query(
        `SELECT public.create_order_tx($1, NULL, $2::jsonb, 0, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-newcust-fail', 'Ghost Customer')`,
        [SHOP_A, JSON.stringify([{ product_id: prodId, quantity: 99999 }])]
      )
    ).rejects.toThrow(/Insufficient stock/i);

    const ghostCheck = await c1.query<{ cnt: string }>(
      `SELECT count(*) AS cnt FROM public.customers WHERE shop_id = $1 AND name = 'Ghost Customer'`,
      [SHOP_A]
    );
    expect(Number(ghostCheck.rows[0].cnt)).toBe(0);

    // Successful order + retry with same key -> exactly 1 customer & 1 order
    const ok1 = await c1.query<{ res: { customer_id: string; order_id: string } }>(
      `SELECT public.create_order_tx($1, NULL, $2::jsonb, 0, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-newcust-ok', 'Atomic Buyer') AS res`,
      [SHOP_A, JSON.stringify([{ product_id: prodId, quantity: 1 }])]
    );
    const ok2 = await c2.query<{ res: { customer_id: string; order_id: string; idempotent_replay?: boolean } }>(
      `SELECT public.create_order_tx($1, NULL, $2::jsonb, 0, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-newcust-ok', 'Atomic Buyer') AS res`,
      [SHOP_A, JSON.stringify([{ product_id: prodId, quantity: 1 }])]
    );
    expect(ok2.rows[0].res.customer_id).toBe(ok1.rows[0].res.customer_id);
    expect(ok2.rows[0].res.order_id).toBe(ok1.rows[0].res.order_id);
    expect(ok2.rows[0].res.idempotent_replay).toBe(true);

    const atomicCustCount = await c1.query<{ cnt: string }>(
      `SELECT count(*) AS cnt FROM public.customers WHERE shop_id = $1 AND name = 'Atomic Buyer'`,
      [SHOP_A]
    );
    expect(Number(atomicCustCount.rows[0].cnt)).toBe(1);
  });

  it("12. Repeat-order confirmation replay & conflict under concurrent/post-reload requests", async () => {
    const custId = "c5555555-5555-4555-8555-555555555555";
    const prodId = "d5555555-5555-4555-8555-555555555556";
    const confirmKey = "repeat-confirm-77777777-7777-4777-8777-777777777777";

    const r1 = await c1.query<{ res: { order_id: string } }>(
      `SELECT public.create_order_tx($1, $2, $3::jsonb, 0, 'cash', CURRENT_DATE, 'Repeat test', 'repeat', $4) AS res`,
      [SHOP_A, custId, JSON.stringify([{ product_id: prodId, quantity: 1 }]), confirmKey]
    );
    // Simulated post-reload duplicate confirmation on c2 with same confirmation token key -> replay
    const r2 = await c2.query<{ res: { order_id: string; idempotent_replay?: boolean } }>(
      `SELECT public.create_order_tx($1, $2, $3::jsonb, 0, 'cash', CURRENT_DATE, 'Repeat test', 'repeat', $4) AS res`,
      [SHOP_A, custId, JSON.stringify([{ product_id: prodId, quantity: 1 }]), confirmKey]
    );
    expect(r2.rows[0].res.order_id).toBe(r1.rows[0].res.order_id);
    expect(r2.rows[0].res.idempotent_replay).toBe(true);

    // Changed payload with same confirmation key -> Idempotency conflict!
    await expect(
      c3.query(
        `SELECT public.create_order_tx($1, $2, $3::jsonb, 0, 'cash', CURRENT_DATE, 'Repeat test', 'repeat', $4)`,
        [SHOP_A, custId, JSON.stringify([{ product_id: prodId, quantity: 3 }]), confirmKey]
      )
    ).rejects.toThrow(/Idempotency conflict/i);
  });

  it("13. Concurrent claim-vs-mutation race after lease expiry on independent connections", async () => {
    const convA = "e5555555-5555-4555-8555-555555555551";
    const msgRace = "f7777777-7777-4777-8777-777777777771";

    const claim1 = await c1.query<{ res: { state: string; leaseToken: string } }>(
      `SELECT public.claim_chat_request_tx($1, $2, $3, $4, 1) AS res`,
      [SHOP_A, msgRace, convA, OWNER_A]
    );
    const oldLease = claim1.rows[0].res.leaseToken;

    // Wait for lease expiry, then race c1's mark_chat_request_mutated_tx against c2's reclaim
    await new Promise((r) => setTimeout(r, 1200));
    const [mutRes, reclaimRes] = await Promise.allSettled([
      c1.query(`SELECT public.mark_chat_request_mutated_tx($1, $2, $3)`, [SHOP_A, msgRace, oldLease]),
      c2.query<{ res: { state: string; fenceVersion: number } }>(
        `SELECT public.claim_chat_request_tx($1, $2, $3, $4, 120) AS res`,
        [SHOP_A, msgRace, convA, OWNER_A]
      ),
    ]);

    expect(mutRes.status).toBe("rejected");
    expect(reclaimRes.status).toBe("fulfilled");
    if (reclaimRes.status === "fulfilled") {
      expect(reclaimRes.value.rows[0].res.state).toBe("claimed");
      expect(reclaimRes.value.rows[0].res.fenceVersion).toBe(2);
    }
  });

  it("14. Concurrent invoice cancellation, stock/ledger reversal, replay, conflict, and cross-shop rejection", async () => {
    const custId = "c8888888-8888-4888-8888-888888888881";
    const prodId = "d8888888-8888-4888-8888-888888888881";

    await c1.query(`
      INSERT INTO public.customers (id, shop_id, name, phone)
      VALUES ('${custId}', '${SHOP_A}', 'Cancel Buyer', '9000000881')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty)
      VALUES ('${prodId}', '${SHOP_A}', 'Cancel Rice', 'kg', 100, 30)
      ON CONFLICT (id) DO NOTHING;
    `);

    const ord = await c1.query<{ res: { order_id: string; invoice_id: string } }>(
      `SELECT public.create_order_tx($1, $2, $3::jsonb, 0, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-cancel-base-1') AS res`,
      [SHOP_A, custId, JSON.stringify([{ product_id: prodId, quantity: 5 }])]
    );
    const { order_id: orderId, invoice_id: invoiceId } = ord.rows[0].res;

    // 3 concurrent cancel_invoice_tx calls with identical key across c1, c2, c3 -> 1 cancellation!
    const cancelKey = "cancel-3conn-1";
    const callCancel = (client: Client) =>
      client.query<{ res: { invoice: { status: string }; idempotentReplay: boolean } }>(
        `SELECT public.cancel_invoice_tx($1, $2, 'Mistaken order', $3, $4) AS res`,
        [SHOP_A, invoiceId, OWNER_A, cancelKey]
      );

    const results = await Promise.allSettled([callCancel(c1), callCancel(c2), callCancel(c3)]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBeGreaterThanOrEqual(1);

    // Replay with same key returns idempotentReplay: true
    const replay = await c2.query<{ res: { invoice: { status: string }; idempotentReplay: boolean } }>(
      `SELECT public.cancel_invoice_tx($1, $2, 'Mistaken order', $3, $4) AS res`,
      [SHOP_A, invoiceId, OWNER_A, cancelKey]
    );
    expect(replay.rows[0].res.invoice.status).toBe("cancelled");
    expect(replay.rows[0].res.idempotentReplay).toBe(true);

    // Stock restored once (30 - 5 + 5 = 30), linked order cancelled, 1 cancellation ledger credit
    const prodRow = await c1.query<{ stock_qty: string }>(`SELECT stock_qty FROM public.products WHERE id = $1`, [prodId]);
    expect(Number(prodRow.rows[0].stock_qty)).toBe(30);

    const ordRow = await c1.query<{ status: string }>(`SELECT status FROM public.orders WHERE id = $1`, [orderId]);
    expect(ordRow.rows[0].status).toBe("cancelled");

    const ledgerRows = await c1.query<{ entry_type: string; credit: string }>(
      `SELECT entry_type, credit FROM public.customer_ledger_entries WHERE reference_id = $1 AND entry_type = 'invoice_cancellation'`,
      [invoiceId]
    );
    expect(ledgerRows.rows).toHaveLength(1);
    expect(Number(ledgerRows.rows[0].credit)).toBe(500);

    // Conflicting payload with same key -> Idempotency conflict!
    await expect(
      c3.query(`SELECT public.cancel_invoice_tx($1, $2, 'Different reason', $3, $4)`, [
        SHOP_A,
        invoiceId,
        OWNER_A,
        cancelKey,
      ])
    ).rejects.toThrow(/Idempotency conflict/i);

    // Already-cancelled invoice with a NEW key -> rejected!
    await expect(
      c1.query(`SELECT public.cancel_invoice_tx($1, $2, 'Second cancel', $3, 'cancel-3conn-newkey')`, [
        SHOP_A,
        invoiceId,
        OWNER_A,
      ])
    ).rejects.toThrow(/already cancelled/i);

    // Cross-shop rejection -> Invoice not found in shop (and rolls back cleanly)
    await expect(
      c2.query(`SELECT public.cancel_invoice_tx($1, $2, 'Cross shop', $3, 'cancel-cross-shop')`, [
        SHOP_B,
        invoiceId,
        OWNER_B,
      ])
    ).rejects.toThrow(/not found in shop/i);
  });

  it("15. Concurrent add_order_item_tx: tax/charges/advance preservation, stock/ledger reconciliation, replay, conflict & rollback", async () => {
    const custId = "c9999999-9999-4999-8999-999999999991";
    const prod1 = "d9999999-9999-4999-8999-999999999991";
    const prod2 = "d9999999-9999-4999-8999-999999999992";
    const prodShopB = "d9999999-9999-4999-8999-999999999999";
    const orderId = "e9999999-9999-4999-8999-999999999991";
    const invId = "e9999999-9999-4999-8999-999999999992";

    await c1.query(`
      INSERT INTO public.customers (id, shop_id, name, phone)
      VALUES ('${custId}', '${SHOP_A}', 'AddItem Buyer', '9000000991')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty, tax_rate) VALUES
        ('${prod1}', '${SHOP_A}', 'Atta', 'kg', 50, 20, 0),
        ('${prod2}', '${SHOP_A}', 'Mustard Oil', 'L', 200, 10, 5),
        ('${prodShopB}', '${SHOP_B}', 'ShopB Item', 'kg', 100, 10, 0)
      ON CONFLICT (id) DO NOTHING;
    `);

    // Seed order + ERP invoice with 10% item discount, ₹20 charges, ₹50 advance_used, ₹100 paid (total 500 -> 450 + 20 = 470)
    await c1.query(`
      INSERT INTO public.orders (id, shop_id, customer_id, order_number, status, subtotal, total_amount)
      VALUES ('${orderId}', '${SHOP_A}', '${custId}', 'ORD-ADD-1', 'confirmed', 500, 500);
      INSERT INTO public.order_items (shop_id, order_id, product_id, product_name, unit, quantity, unit_price, line_total)
      VALUES ('${SHOP_A}', '${orderId}', '${prod1}', 'Atta', 'kg', 10, 50, 500);
      INSERT INTO public.invoices (id, shop_id, customer_id, order_id, invoice_number, status, subtotal, discount_amount, tax_amount, additional_charges, advance_used, paid_amount, total_amount)
      VALUES ('${invId}', '${SHOP_A}', '${custId}', '${orderId}', 'INV-ADD-1', 'partial', 450, 0, 0, 20, 50, 100, 470);
      INSERT INTO public.invoice_items (shop_id, invoice_id, product_id, description, unit, quantity, unit_price, discount_percent, discount_amount, tax_rate, tax_amount, line_total)
      VALUES ('${SHOP_A}', '${invId}', '${prod1}', 'Atta', 'kg', 10, 50, 10, 50, 0, 0, 450);
    `);

    // 3 concurrent add_order_item_tx calls for 2 L Mustard Oil (₹200 * 2 + 5% tax = ₹420 -> new total = 470 + 420 = 890)
    const addKey = "add-item-3conn-1";
    const callAdd = (client: Client) =>
      client.query<{ res: { newTotal: number; oldTotal: number; idempotentReplay: boolean } }>(
        `SELECT public.add_order_item_tx($1, $2, $3, 2, 'Add mustard oil', $4, $5) AS res`,
        [SHOP_A, orderId, prod2, addKey, invId]
      );

    const results = await Promise.allSettled([callAdd(c1), callAdd(c2), callAdd(c3)]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBeGreaterThanOrEqual(1);

    const replay = await c2.query<{ res: { newTotal: number; idempotentReplay: boolean } }>(
      `SELECT public.add_order_item_tx($1, $2, $3, 2, 'Add mustard oil', $4, $5) AS res`,
      [SHOP_A, orderId, prod2, addKey, invId]
    );
    expect(replay.rows[0].res.idempotentReplay).toBe(true);
    expect(replay.rows[0].res.newTotal).toBe(890);

    // Stock deducted once (10 - 2 = 8), 1 stock movement, 1 ledger debit (420)
    const prod2Row = await c1.query<{ stock_qty: string }>(`SELECT stock_qty FROM public.products WHERE id = $1`, [prod2]);
    expect(Number(prod2Row.rows[0].stock_qty)).toBe(8);

    const invRow = await c1.query<{ total_amount: string; paid_amount: string; advance_used: string; additional_charges: string; status: string }>(
      `SELECT total_amount, paid_amount, advance_used, additional_charges, status FROM public.invoices WHERE id = $1`,
      [invId]
    );
    expect(Number(invRow.rows[0].total_amount)).toBe(890);
    expect(Number(invRow.rows[0].paid_amount)).toBe(100);
    expect(Number(invRow.rows[0].advance_used)).toBe(50);
    expect(Number(invRow.rows[0].additional_charges)).toBe(20);
    expect(invRow.rows[0].status).toBe("partial");

    // Same key conflicting payload -> Idempotency conflict!
    await expect(
      c3.query(`SELECT public.add_order_item_tx($1, $2, $3, 5, 'Changed qty', $4, $5)`, [
        SHOP_A,
        orderId,
        prod2,
        addKey,
        invId,
      ])
    ).rejects.toThrow(/Idempotency conflict/i);

    // Insufficient stock -> rolls back cleanly (no dangling idempotency key!)
    await expect(
      c1.query(`SELECT public.add_order_item_tx($1, $2, $3, 999, 'Over stock', 'add-item-roll-1', $4)`, [
        SHOP_A,
        orderId,
        prod2,
        invId,
      ])
    ).rejects.toThrow(/Insufficient stock/i);
    const rollKey = await c1.query<{ cnt: string }>(
      `SELECT count(*) AS cnt FROM public.idempotency_keys WHERE shop_id = $1 AND key = 'add-item-roll-1'`,
      [SHOP_A]
    );
    expect(Number(rollKey.rows[0].cnt)).toBe(0);

    // Cross-shop product rejection
    await expect(
      c2.query(`SELECT public.add_order_item_tx($1, $2, $3, 1, 'Cross product', 'add-item-cross-1', $4)`, [
        SHOP_A,
        orderId,
        prodShopB,
        invId,
      ])
    ).rejects.toThrow(/Product not found in shop/i);

    // Cancelled invoice rejection
    await c1.query(`SELECT public.cancel_invoice_tx($1, $2, 'Cancel before add', $3, 'cancel-before-add-1')`, [
      SHOP_A,
      invId,
      OWNER_A,
    ]);
    await expect(
      c1.query(`SELECT public.add_order_item_tx($1, $2, $3, 1, 'After cancel', 'add-item-after-cancel', $4)`, [
        SHOP_A,
        orderId,
        prod1,
        invId,
      ])
    ).rejects.toThrow(/cancelled/i);
  });

  it("16. Phase 3 (0009): 3-connection concurrent correct_payment_tx idempotency & opening balance single-init lock", async () => {
    const custId = randomUUID();
    const prodId = randomUUID();
    await c1.query(
      `INSERT INTO public.customers (id, shop_id, name, phone) VALUES ($1, $2, $3, $4)`,
      [custId, SHOP_A, `Conc Phase3 Cust ${custId.slice(0, 8)}`, `9000${custId.slice(0, 6)}`]
    );
    await c1.query(
      `INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES ($1, $2, $3, 'kg', 100, 50)`,
      [prodId, SHOP_A, `Phase3 Rice ${prodId.slice(0, 8)}`]
    );

    try {
      // 3 concurrent opening balance calls with distinct keys -> only 1 succeeds
      const obResults = await Promise.allSettled([
        c1.query(`SELECT public.set_opening_balance_tx($1, $2, 'due', 500, $3, $4)`, [SHOP_A, custId, OWNER_A, `ob-conc-1-${custId}`]),
        c2.query(`SELECT public.set_opening_balance_tx($1, $2, 'due', 500, $3, $4)`, [SHOP_A, custId, OWNER_A, `ob-conc-2-${custId}`]),
        c3.query(`SELECT public.set_opening_balance_tx($1, $2, 'due', 500, $3, $4)`, [SHOP_A, custId, OWNER_A, `ob-conc-3-${custId}`]),
      ]);
      expect(obResults.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(obResults.filter((r) => r.status === "rejected")).toHaveLength(2);

      const payRes = await c1.query<{ res: { payment: { id: string } } }>(
        `SELECT public.record_payment_tx($1, $2, 400, 'cash', NULL, 'Base 400', $3) AS res`,
        [SHOP_A, custId, `conc-p3-pay-${custId}`]
      );
      const payId = payRes.rows[0].res.payment.id;

      // 3 concurrent correct_payment_tx with same key -> exactly 1 adjustment row
      const corrKey = `conc-p3-pcor-${custId}`;
      const corrSql = `SELECT public.correct_payment_tx($1, $2, $3, 250, 'Conc fix', $4) AS res`;
      const [r1, r2, r3] = await Promise.all([
        c1.query<{ res: { adjustmentPayment: { id: string } } }>(corrSql, [SHOP_A, custId, payId, corrKey]),
        c2.query<{ res: { adjustmentPayment: { id: string } } }>(corrSql, [SHOP_A, custId, payId, corrKey]),
        c3.query<{ res: { adjustmentPayment: { id: string } } }>(corrSql, [SHOP_A, custId, payId, corrKey]),
      ]);
      expect(r1.rows[0].res.adjustmentPayment.id).toBe(r2.rows[0].res.adjustmentPayment.id);
      expect(r2.rows[0].res.adjustmentPayment.id).toBe(r3.rows[0].res.adjustmentPayment.id);
    } finally {
      await c1.query(`DELETE FROM public.customer_ledger_entries WHERE customer_id = $1`, [custId]);
      await c1.query(`DELETE FROM public.payments WHERE customer_id = $1 AND reversed_payment_id IS NOT NULL`, [custId]);
      await c1.query(`DELETE FROM public.payments WHERE customer_id = $1`, [custId]);
      await c1.query(`DELETE FROM public.customers WHERE id = $1`, [custId]);
      await c1.query(`DELETE FROM public.products WHERE id = $1`, [prodId]);
    }
  });

  it("17. Phase 3 (0009): 3-connection concurrent adjust_stock_tx serializes without lost updates", async () => {
    const prodId = randomUUID();
    await c1.query(
      `INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES ($1, $2, $3, 'kg', 50, 100)`,
      [prodId, SHOP_A, `Conc Stock Item ${prodId.slice(0, 8)}`]
    );
    try {
      await Promise.all([
        c1.query(`SELECT public.adjust_stock_tx($1, $2, 10, 'Restock 1', $3, $4)`, [SHOP_A, prodId, OWNER_A, `stk-conc-1-${prodId}`]),
        c2.query(`SELECT public.adjust_stock_tx($1, $2, -5, 'Shrinkage', $3, $4)`, [SHOP_A, prodId, OWNER_A, `stk-conc-2-${prodId}`]),
        c3.query(`SELECT public.adjust_stock_tx($1, $2, 20, 'Restock 2', $3, $4)`, [SHOP_A, prodId, OWNER_A, `stk-conc-3-${prodId}`]),
      ]);
      const prodRow = await c1.query<{ stock_qty: string }>(`SELECT stock_qty::text FROM public.products WHERE id = $1`, [prodId]);
      expect(Number(prodRow.rows[0].stock_qty)).toBe(125);
    } finally {
      await c1.query(`DELETE FROM public.stock_movements WHERE product_id = $1`, [prodId]);
      await c1.query(`DELETE FROM public.products WHERE id = $1`, [prodId]);
    }
  });
});
