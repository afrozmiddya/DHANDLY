import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

let pg: PGlite;
let pgVersion = "";

const SHOP_A = "11111111-1111-4111-8111-111111111111";
const SHOP_B = "22222222-2222-4222-8222-222222222222";
const OWNER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OWNER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

async function execMigrationFile(fileName: string) {
  let sql = fs.readFileSync(path.join(process.cwd(), "supabase/migrations", fileName), "utf8");
  // PGlite natively provides gen_random_uuid() without the pgcrypto contrib extension
  sql = sql.replace(/CREATE EXTENSION IF NOT EXISTS\s+"?pgcrypto"?\s*;/gi, "");
  await pg.exec(sql);
}

describe("Real PostgreSQL Integration Tests (0001 → 0002 → 0003 → 0004)", () => {
  beforeAll(async () => {
    pg = new PGlite();
    const ver = await pg.query<{ version: string }>("SELECT version()");
    pgVersion = ver.rows[0].version;

    // Minimal Supabase auth & role scaffolding required by migrations
    await pg.exec(`
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE TABLE IF NOT EXISTS auth.users (
        id uuid PRIMARY KEY,
        email text,
        raw_app_meta_data jsonb DEFAULT '{}'::jsonb
      );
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

    // Apply migrations in exact order
    await execMigrationFile("0001_dhandly_schema.sql");
    await execMigrationFile("0002_admin_and_roles.sql");
    await execMigrationFile("0003_wholesale_erp_upgrade.sql");
    await execMigrationFile("0004_p0_financial_safety_rpcs.sql");
    await execMigrationFile("0005_strict_replay_protection.sql");
    await execMigrationFile("0006_phase1_final_closure.sql");
    await execMigrationFile("0007_phase2_invoice_cancel_hardening.sql");
    await execMigrationFile("0008_phase2_add_order_item.sql");
    await execMigrationFile("0009_phase3_financial_hardening.sql");
    await execMigrationFile("0010_phase3_mandatory_idempotency.sql");

    // Seed two isolated shops & owners
    await pg.exec(`
      INSERT INTO auth.users (id, email) VALUES
        ('${OWNER_A}', 'owner-a@example.com'),
        ('${OWNER_B}', 'owner-b@example.com');

      INSERT INTO public.shops (id, name, slug, owner_id, geniffy_space_id) VALUES
        ('${SHOP_A}', 'PG Shop A', 'pg-shop-a', '${OWNER_A}', 'space_a'),
        ('${SHOP_B}', 'PG Shop B', 'pg-shop-b', '${OWNER_B}', 'space_b');

      INSERT INTO public.shop_members (shop_id, user_id, role) VALUES
        ('${SHOP_A}', '${OWNER_A}', 'owner'),
        ('${SHOP_B}', '${OWNER_B}', 'owner');
    `);
  });

  it("1. Applies 0001 → 0002 → 0003 → 0004 cleanly on PostgreSQL", async () => {
    expect(pgVersion).toContain("PostgreSQL");
    const tables = await pg.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
    );
    const names = tables.rows.map((r) => r.tablename);
    expect(names).toContain("idempotency_keys");
    expect(names).toContain("customer_ledger_entries");
    expect(names).toContain("returns");
    expect(names).toContain("return_items");
  });

  it("2. Enforces SECURITY DEFINER RPC privileges: rejects anon & authenticated, allows service_role", async () => {
    const privs = await pg.query<{ proname: string; role: string; can_exec: boolean }>(`
      SELECT
        p.proname,
        r.rolname AS role,
        has_function_privilege(r.rolname, p.oid, 'EXECUTE') AS can_exec
      FROM pg_proc p
      CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) AS r(rolname)
      WHERE p.pronamespace = 'public'::regnamespace
        AND p.proname IN (
          'create_order_tx', 'record_payment_tx', 'correct_order_item_tx', 'create_product_return_tx',
          'claim_chat_request_tx', 'mark_chat_request_mutated_tx', 'complete_chat_request_tx', 'fail_chat_request_tx',
          'create_expense_tx', 'cancel_invoice_tx', 'add_order_item_tx',
          'correct_payment_tx', 'create_standalone_invoice_tx', 'create_purchase_tx',
          'record_supplier_payment_tx', 'set_opening_balance_tx', 'adjust_stock_tx'
        )
    `);

    for (const row of privs.rows) {
      if (row.role === "service_role") {
        expect(row.can_exec).toBe(true);
      } else {
        expect(row.can_exec).toBe(false);
      }
    }
  });

  it("3. Payment idempotency under concurrent calls creates exactly 1 payment and 1 ledger entry", async () => {
    const custId = "c1111111-1111-4111-8111-111111111111";
    const prodId = "d1111111-1111-4111-8111-111111111111";
    await pg.exec(`
      INSERT INTO public.customers (id, shop_id, name, phone) VALUES ('${custId}', '${SHOP_A}', 'PG Payer', '9000000001');
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES ('${prodId}', '${SHOP_A}', 'Rice', 'kg', 100, 50);
    `);
    await pg.query(
      `SELECT public.create_order_tx('${SHOP_A}', '${custId}', '[{"product_id":"${prodId}","quantity":5}]'::jsonb, 0, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-pg-1')`
    );

    const callPay = () =>
      pg.query<{ res: { payment: { id: string }; customerOutstanding: number } }>(
        `SELECT public.record_payment_tx($1, $2, $3, 'cash', NULL, 'Concurrent pay', $4) AS res`,
        [SHOP_A, custId, 200, "pg-pay-idem-1"]
      );

    const [r1, r2, r3] = await Promise.all([callPay(), callPay(), callPay()]);
    expect(r1.rows[0].res.payment.id).toBe(r2.rows[0].res.payment.id);
    expect(r2.rows[0].res.payment.id).toBe(r3.rows[0].res.payment.id);
    expect(r1.rows[0].res.customerOutstanding).toBe(300);

    const payCount = await pg.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM public.payments WHERE shop_id = $1 AND customer_id = $2`,
      [SHOP_A, custId]
    );
    expect(payCount.rows[0].cnt).toBe("1");

    const ledgerCount = await pg.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM public.customer_ledger_entries WHERE shop_id = $1 AND customer_id = $2 AND entry_type = 'payment_credit'`,
      [SHOP_A, custId]
    );
    expect(ledgerCount.rows[0].cnt).toBe("1");
  });

  it("4. Return idempotency and returnable quantity limits under concurrency", async () => {
    const custId = "c2222222-2222-4222-8222-222222222222";
    const prodId = "d2222222-2222-4222-8222-222222222222";
    await pg.exec(`
      INSERT INTO public.customers (id, shop_id, name, phone) VALUES ('${custId}', '${SHOP_A}', 'PG Returner', '9000000002');
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES ('${prodId}', '${SHOP_A}', 'Oil', 'litre', 150, 40);
    `);
    const ordRes = await pg.query<{ res: { invoice_id: string } }>(
      `SELECT public.create_order_tx('${SHOP_A}', '${custId}', '[{"product_id":"${prodId}","quantity":3}]'::jsonb, 0, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-pg-2') AS res`
    );
    const invId = ordRes.rows[0].res.invoice_id;

    // Concurrent identical idempotency key -> exactly 1 return
    const callSameRet = () =>
      pg.query<{ res: { returnRecord: { id: string; total_amount: number } } }>(
        `SELECT public.create_product_return_tx($1, $2, $3::jsonb, 'advance', true, 'accepted', 'Damaged', $4, $5) AS res`,
        [SHOP_A, invId, JSON.stringify([{ productId: prodId, quantity: 1 }]), "pg-ret-idem-1", OWNER_A]
      );

    const [ret1, ret2] = await Promise.all([callSameRet(), callSameRet()]);
    expect(ret1.rows[0].res.returnRecord.id).toBe(ret2.rows[0].res.returnRecord.id);

    const retCount = await pg.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM public.returns WHERE invoice_id = $1`,
      [invId]
    );
    expect(retCount.rows[0].cnt).toBe("1");

    // Different idempotency keys concurrently trying to return 2 each (only 2 remaining of 3!) -> 1 succeeds, 1 fails
    const callOverA = pg.query(
      `SELECT public.create_product_return_tx($1, $2, $3::jsonb, 'advance', true, 'accepted', 'Second', $4, $5)`,
      [SHOP_A, invId, JSON.stringify([{ productId: prodId, quantity: 2 }]), "pg-ret-idem-2", OWNER_A]
    );
    const callOverB = pg.query(
      `SELECT public.create_product_return_tx($1, $2, $3::jsonb, 'advance', true, 'accepted', 'Third', $4, $5)`,
      [SHOP_A, invId, JSON.stringify([{ productId: prodId, quantity: 2 }]), "pg-ret-idem-3", OWNER_A]
    );
    const settled = await Promise.allSettled([callOverA, callOverB]);
    const fulfilled = settled.filter((s) => s.status === "fulfilled");
    const rejected = settled.filter((s) => s.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    // Stock should be 40 - 3 + 1 + 2 = 40
    const prodRow = await pg.query<{ stock_qty: string }>(`SELECT stock_qty::text FROM public.products WHERE id = $1`, [prodId]);
    expect(Number(prodRow.rows[0].stock_qty)).toBe(40);
  });

  it("5. Order correction recalculates item-level GST/discount, invoice totals, advance, status, and ledger", async () => {
    const custId = "c3333333-3333-4333-8333-333333333333";
    const prodId = "d3333333-3333-4333-8333-333333333333";
    await pg.exec(`
      INSERT INTO public.customers (id, shop_id, name, phone) VALUES ('${custId}', '${SHOP_A}', 'PG Tax Buyer', '9000000003');
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES ('${prodId}', '${SHOP_A}', 'Ghee', 'kg', 100, 50);
    `);
    const ordRes = await pg.query<{ res: { order_id: string; invoice_id: string } }>(
      `SELECT public.create_order_tx('${SHOP_A}', '${custId}', '[{"product_id":"${prodId}","quantity":10}]'::jsonb, 400, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-pg-3') AS res`
    );
    const { order_id: orderId, invoice_id: invoiceId } = ordRes.rows[0].res;

    // Configure 10% item discount, 18% GST, ₹50 invoice discount, ₹20 additional charges, ₹100 advance_used
    // 10 * 100 = 1000 gross; -10% (100) = 900 taxable; +18% GST (162) = 1062 line_total
    // Invoice: subtotal 900 - inv_disc 50 + tax 162 + charges 20 = 1032 total; paid 400 + adv 100 = 500 settled -> partial
    await pg.exec(`
      UPDATE public.invoice_items
      SET discount_percent = 10, discount_amount = 100, tax_rate = 18, tax_amount = 162, line_total = 1062
      WHERE invoice_id = '${invoiceId}' AND product_id = '${prodId}';

      UPDATE public.invoices
      SET subtotal = 900, discount_amount = 50, tax_amount = 162, additional_charges = 20, advance_used = 100, total_amount = 1032, status = 'partial'
      WHERE id = '${invoiceId}';
    `);

    // Correct 10 kg -> 5 kg:
    // 5 * 100 = 500 gross; -10% (50) = 450 taxable; +18% GST (81) = 531 line_total
    // Invoice: subtotal 450 - inv_disc 50 + tax 81 + charges 20 = 501 total; paid 400 + adv 100 = 500 -> partial (1 due)
    const corr = await pg.query<{ res: { oldTotal: number; newTotal: number; stockDelta: number } }>(
      `SELECT public.correct_order_item_tx($1, $2, $3, $4, 'Fix qty 10->5', 'pg-corr-1') AS res`,
      [SHOP_A, orderId, prodId, 5]
    );
    expect(corr.rows[0].res.oldTotal).toBe(1032);
    expect(corr.rows[0].res.newTotal).toBe(501);
    expect(corr.rows[0].res.stockDelta).toBe(5);

    const invItem = await pg.query<{ discount_amount: string; tax_amount: string; line_total: string }>(
      `SELECT discount_amount::text, tax_amount::text, line_total::text FROM public.invoice_items WHERE invoice_id = $1`,
      [invoiceId]
    );
    expect(Number(invItem.rows[0].discount_amount)).toBe(50);
    expect(Number(invItem.rows[0].tax_amount)).toBe(81);
    expect(Number(invItem.rows[0].line_total)).toBe(531);

    const inv = await pg.query<{ subtotal: string; tax_amount: string; total_amount: string; status: string }>(
      `SELECT subtotal::text, tax_amount::text, total_amount::text, status FROM public.invoices WHERE id = $1`,
      [invoiceId]
    );
    expect(Number(inv.rows[0].subtotal)).toBe(450);
    expect(Number(inv.rows[0].tax_amount)).toBe(81);
    expect(Number(inv.rows[0].total_amount)).toBe(501);
    expect(inv.rows[0].status).toBe("partial");

    // Ledger adjustment should be credit = 1032 - 501 = 531
    const ledger = await pg.query<{ credit: string }>(
      `SELECT credit::text FROM public.customer_ledger_entries WHERE reference_id = $1 AND entry_type = 'manual_adjustment'`,
      [orderId]
    );
    expect(Number(ledger.rows[0].credit)).toBe(531);

    // Now correct 5 kg -> 4 kg: 400 gross - 40 = 360 taxable + 64.80 GST = 424.80 line_total
    // Invoice: 360 - 50 + 64.80 + 20 = 394.80 total <= 500 settled -> status becomes 'paid'!
    await pg.query(`SELECT public.correct_order_item_tx($1, $2, $3, $4, 'Fix qty 5->4', 'pg-corr-2')`, [SHOP_A, orderId, prodId, 4]);
    const invAfter = await pg.query<{ status: string; total_amount: string }>(
      `SELECT status, total_amount::text FROM public.invoices WHERE id = $1`,
      [invoiceId]
    );
    expect(Number(invAfter.rows[0].total_amount)).toBe(394.8);
    expect(invAfter.rows[0].status).toBe("paid");
  });

  it("6. Rollback on failure & cross-shop access rejection", async () => {
    const custB = "c4444444-4444-4444-8444-444444444444";
    const prodB = "d4444444-4444-4444-8444-444444444444";
    await pg.exec(`
      INSERT INTO public.customers (id, shop_id, name, phone) VALUES ('${custB}', '${SHOP_B}', 'Shop B Cust', '9000000004');
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES ('${prodB}', '${SHOP_B}', 'Spice', 'kg', 200, 10);
    `);
    const ordBRes = await pg.query<{ res: { order_id: string; invoice_id: string } }>(
      `SELECT public.create_order_tx('${SHOP_B}', '${custB}', '[{"product_id":"${prodB}","quantity":2}]'::jsonb, 0, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-pg-b1') AS res`
    );
    const { order_id: orderBId, invoice_id: invBId } = ordBRes.rows[0].res;

    // Cross-shop RPC calls from SHOP_A against SHOP_B records must fail
    await expect(
      pg.query(`SELECT public.record_payment_tx($1, $2, 100, 'cash', NULL, 'Cross', 'x-pay')`, [SHOP_A, custB])
    ).rejects.toThrow(/not found/i);

    await expect(
      pg.query(`SELECT public.correct_order_item_tx($1, $2, $3, 1, 'Cross', 'pg-corr-x')`, [SHOP_A, orderBId, prodB])
    ).rejects.toThrow(/not found/i);

    await expect(
      pg.query(
        `SELECT public.create_product_return_tx($1, $2, $3::jsonb, 'advance', true, 'accepted', 'Cross', 'x-ret', $4)`,
        [SHOP_A, invBId, JSON.stringify([{ productId: prodB, quantity: 1 }]), OWNER_A]
      )
    ).rejects.toThrow(/not found/i);

    // Insufficient stock on correct_order_item_tx rolls back cleanly (stock remains 8, order remains 400)
    await expect(
      pg.query(`SELECT public.correct_order_item_tx($1, $2, $3, 25, 'Too much', 'pg-corr-over')`, [SHOP_B, orderBId, prodB])
    ).rejects.toThrow(/Insufficient stock/i);

    const prodRow = await pg.query<{ stock_qty: string }>(`SELECT stock_qty::text FROM public.products WHERE id = $1`, [prodB]);
    expect(Number(prodRow.rows[0].stock_qty)).toBe(8);
  });

  it("7. Phase 3 (0009): correct_payment_tx tracks net amount across repeated corrections and reconciles invoices", async () => {
    const custId = "c5555555-5555-4555-8555-555555555555";
    const prodId = "d5555555-5555-4555-8555-555555555555";
    await pg.exec(`
      INSERT INTO public.customers (id, shop_id, name, phone) VALUES ('${custId}', '${SHOP_A}', 'PG Pay Corrector', '9000000005');
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES ('${prodId}', '${SHOP_A}', 'Atta', 'kg', 100, 30);
    `);
    const ordRes = await pg.query<{ res: { invoice_id: string } }>(
      `SELECT public.create_order_tx('${SHOP_A}', '${custId}', '[{"product_id":"${prodId}","quantity":10}]'::jsonb, 0, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-pg-p3-1') AS res`
    );
    const invId = ordRes.rows[0].res.invoice_id;

    const payRes = await pg.query<{ res: { payment: { id: string } } }>(
      `SELECT public.record_payment_tx($1, $2, 500, 'cash', $3, 'Initial 500', 'pay-pg-p3-1') AS res`,
      [SHOP_A, custId, invId]
    );
    const payId = payRes.rows[0].res.payment.id;

    // 500 -> 300
    const c1 = await pg.query<{ res: { oldAmount: number; newAmount: number; deltaAmount: number; customerOutstanding: number } }>(
      `SELECT public.correct_payment_tx($1, $2, $3, 300, 'Typo 1', 'pcor-pg-1') AS res`,
      [SHOP_A, custId, payId]
    );
    expect(c1.rows[0].res.oldAmount).toBe(500);
    expect(c1.rows[0].res.newAmount).toBe(300);
    expect(c1.rows[0].res.deltaAmount).toBe(-200);
    expect(c1.rows[0].res.customerOutstanding).toBe(700);

    // 300 -> 200 (net paid must be 200, NOT 0!)
    const c2 = await pg.query<{ res: { oldAmount: number; newAmount: number; deltaAmount: number; customerOutstanding: number } }>(
      `SELECT public.correct_payment_tx($1, $2, $3, 200, 'Typo 2', 'pcor-pg-2') AS res`,
      [SHOP_A, custId, payId]
    );
    expect(c2.rows[0].res.oldAmount).toBe(300);
    expect(c2.rows[0].res.newAmount).toBe(200);
    expect(c2.rows[0].res.deltaAmount).toBe(-100);
    expect(c2.rows[0].res.customerOutstanding).toBe(800);

    // Replay same key -> idempotentReplay: true
    const replay = await pg.query<{ res: { idempotentReplay: boolean; customerOutstanding: number } }>(
      `SELECT public.correct_payment_tx($1, $2, $3, 200, 'Typo 2', 'pcor-pg-2') AS res`,
      [SHOP_A, custId, payId]
    );
    expect(replay.rows[0].res.idempotentReplay).toBe(true);

    // Invoice paid_amount must be 200, status 'partial'
    const invRow = await pg.query<{ paid_amount: string; status: string }>(
      `SELECT paid_amount::text, status FROM public.invoices WHERE id = $1`,
      [invId]
    );
    expect(Number(invRow.rows[0].paid_amount)).toBe(200);
    expect(invRow.rows[0].status).toBe("partial");
  });

  it("8. Phase 3 (0009): create_standalone_invoice_tx rolls back on item 2 stock failure & correct_order_item_tx removes item at 0", async () => {
    const custId = "c6666666-6666-4666-8666-666666666666";
    const prod1 = "d6666666-6666-4666-8666-666666666661";
    const prod2 = "d6666666-6666-4666-8666-666666666662";
    await pg.exec(`
      INSERT INTO public.customers (id, shop_id, name, phone) VALUES ('${custId}', '${SHOP_A}', 'PG Multi Buyer', '9000000006');
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES
        ('${prod1}', '${SHOP_A}', 'Dal', 'kg', 120, 20),
        ('${prod2}', '${SHOP_A}', 'Tea', 'kg', 250, 2);
    `);

    // Item 2 exceeds stock -> entire standalone invoice rolls back (prod1 stays at 20)
    await expect(
      pg.query(
        `SELECT public.create_standalone_invoice_tx($1, $2, $3::jsonb, 0, 0, 0, false, NULL, 0, 'cash', CURRENT_DATE, CURRENT_DATE, NULL, NULL, 'issued', 'inv-fail-1', $4)`,
        [
          SHOP_A,
          custId,
          JSON.stringify([
            { productId: prod1, quantity: 5 },
            { productId: prod2, quantity: 10 },
          ]),
          OWNER_A,
        ]
      )
    ).rejects.toThrow(/Insufficient stock/i);

    const p1Stock = await pg.query<{ stock_qty: string }>(`SELECT stock_qty::text FROM public.products WHERE id = $1`, [prod1]);
    expect(Number(p1Stock.rows[0].stock_qty)).toBe(20);

    // Multi-item order -> remove prod2 (newQuantity = 0)
    const ord = await pg.query<{ res: { order_id: string } }>(
      `SELECT public.create_order_tx($1, $2, $3::jsonb, 0, 'cash', CURRENT_DATE, NULL, 'chat', 'ord-pg-p3-multi') AS res`,
      [SHOP_A, custId, JSON.stringify([{ product_id: prod1, quantity: 2 }, { product_id: prod2, quantity: 1 }])]
    );
    const orderId = ord.rows[0].res.order_id;

    const rem = await pg.query<{ res: { removed: boolean; newTotal: number; stockDelta: number } }>(
      `SELECT public.correct_order_item_tx($1, $2, $3, 0, 'Remove tea', 'pg-rem-1') AS res`,
      [SHOP_A, orderId, prod2]
    );
    expect(rem.rows[0].res.removed).toBe(true);
    expect(rem.rows[0].res.newTotal).toBe(240);
    expect(rem.rows[0].res.stockDelta).toBe(1);

    // Removing the sole remaining item must fail
    await expect(
      pg.query(`SELECT public.correct_order_item_tx($1, $2, $3, 0, 'Remove dal', 'pg-rem-2')`, [SHOP_A, orderId, prod1])
    ).rejects.toThrow(/Cannot remove the only item/i);
  });

  it("9. Phase 3 Remediation (0010): set_opening_balance_tx & adjust_stock_tx reject null/empty/whitespace keys and replay safely", async () => {
    const custId = "c7777777-7777-4777-8777-777777777777";
    const prodId = "d7777777-7777-4777-8777-777777777777";
    await pg.exec(`
      INSERT INTO public.customers (id, shop_id, name, phone) VALUES ('${custId}', '${SHOP_A}', 'PG Idem Cust', '9000000007');
      INSERT INTO public.products (id, shop_id, name, unit, price, stock_qty) VALUES ('${prodId}', '${SHOP_A}', 'PG Idem Salt', 'kg', 25, 40);
    `);

    for (const badKey of [null, "", "   "]) {
      await expect(
        pg.query(`SELECT public.set_opening_balance_tx($1, $2, 'due', 100, $3, $4)`, [SHOP_A, custId, OWNER_A, badKey])
      ).rejects.toThrow(/Idempotency key is required/i);

      await expect(
        pg.query(`SELECT public.adjust_stock_tx($1, $2, 5, 'Audit', $3, $4)`, [SHOP_A, prodId, OWNER_A, badKey])
      ).rejects.toThrow(/Idempotency key is required/i);
    }

    // Valid key succeeds and replays without duplicating
    const ob1 = await pg.query<{ res: { idempotentReplay: boolean } }>(
      `SELECT public.set_opening_balance_tx($1, $2, 'due', 250, $3, 'pg-ob-0010-1') AS res`,
      [SHOP_A, custId, OWNER_A]
    );
    expect(ob1.rows[0].res.idempotentReplay).toBe(false);

    const obReplay = await pg.query<{ res: { idempotentReplay: boolean } }>(
      `SELECT public.set_opening_balance_tx($1, $2, 'due', 250, $3, 'pg-ob-0010-1') AS res`,
      [SHOP_A, custId, OWNER_A]
    );
    expect(obReplay.rows[0].res.idempotentReplay).toBe(true);

    // Same key with different payload -> conflict
    await expect(
      pg.query(`SELECT public.set_opening_balance_tx($1, $2, 'due', 999, $3, 'pg-ob-0010-1')`, [SHOP_A, custId, OWNER_A])
    ).rejects.toThrow(/Idempotency conflict/i);

    const stk1 = await pg.query<{ res: { idempotentReplay: boolean } }>(
      `SELECT public.adjust_stock_tx($1, $2, 10, 'Restock', $3, 'pg-stk-0010-1') AS res`,
      [SHOP_A, prodId, OWNER_A]
    );
    expect(stk1.rows[0].res.idempotentReplay).toBe(false);
    const stkReplay = await pg.query<{ res: { idempotentReplay: boolean } }>(
      `SELECT public.adjust_stock_tx($1, $2, 10, 'Restock', $3, 'pg-stk-0010-1') AS res`,
      [SHOP_A, prodId, OWNER_A]
    );
    expect(stkReplay.rows[0].res.idempotentReplay).toBe(true);
    const prodRow = await pg.query<{ stock_qty: string }>(`SELECT stock_qty::text FROM public.products WHERE id = $1`, [prodId]);
    expect(Number(prodRow.rows[0].stock_qty)).toBe(50);
  });

  it("10. 0012-0014: 12 independent negative regression tests for RPC catalog OID, SECURITY DEFINER & ACL checks", async () => {
    const m11 = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/0011_schema_readiness_check.sql"), "utf8");
    const m12 = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/0012_harden_schema_readiness_signatures.sql"), "utf8");
    const m13 = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/0013_harden_schema_readiness_catalog_oids.sql"), "utf8");
    const m14 = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/0014_harden_public_acl_check.sql"), "utf8");
    const m15 = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/0015_enforce_no_rpc_overloads.sql"), "utf8");
    await pg.exec(m11);
    await pg.exec(m12);
    await pg.exec(m13);
    await pg.exec(m14);
    await pg.exec(m15);

    // 1. Valid expected signature passes
    const res = await pg.query<{
      r: { ready: boolean; missingTables: string[]; missingViews: string[]; missingColumns: string[]; missingRpcs: string[] };
    }>(`SELECT public.check_schema_readiness() AS r`);
    expect(res.rows[0].r.missingTables).toEqual([]);
    expect(res.rows[0].r.missingViews).toEqual([]);
    expect(res.rows[0].r.missingColumns).toEqual([]);
    expect(res.rows[0].r.missingRpcs).toEqual([]);
    expect(res.rows[0].r.ready).toBe(true);

    const restoreAdjustStock = async () => {
      await pg.exec(`
        DROP FUNCTION IF EXISTS public.adjust_stock_tx(uuid, uuid, integer, text, uuid, text);
        DROP FUNCTION IF EXISTS public.adjust_stock_tx(uuid, uuid, text, numeric, uuid, text);
        DROP FUNCTION IF EXISTS public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text);
        DROP FUNCTION IF EXISTS public.adjust_stock_tx(uuid, uuid, numeric, text);
        DROP FUNCTION IF EXISTS auth.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text);
        CREATE OR REPLACE FUNCTION public.adjust_stock_tx(
          p_shop_id uuid, p_product_id uuid, p_delta numeric, p_reason text, p_user_id uuid, p_idempotency_key text
        ) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN RETURN '{}'::jsonb; END; $$;
        REVOKE ALL ON FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text) FROM PUBLIC, anon, authenticated;
        GRANT EXECUTE ON FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text) TO service_role;
      `);
    };

    const assertAdjustStockFails = async () => {
      const r = await pg.query<{ r: { ready: boolean; missingRpcs: string[] } }>(`SELECT public.check_schema_readiness() AS r`);
      expect(r.rows[0].r.ready).toBe(false);
      expect(r.rows[0].r.missingRpcs).toContain("adjust_stock_tx");
    };

    // 2. Wrong argument type fails
    await pg.exec(`
      DROP FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text);
      CREATE FUNCTION public.adjust_stock_tx(p_shop_id uuid, p_product_id uuid, p_delta integer, p_reason text, p_user_id uuid, p_idempotency_key text)
      RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN RETURN '{}'::jsonb; END; $$;
      REVOKE ALL ON FUNCTION public.adjust_stock_tx(uuid, uuid, integer, text, uuid, text) FROM PUBLIC, anon, authenticated;
      GRANT EXECUTE ON FUNCTION public.adjust_stock_tx(uuid, uuid, integer, text, uuid, text) TO service_role;
    `);
    await assertAdjustStockFails();
    await restoreAdjustStock();

    // 3. Wrong argument order fails
    await pg.exec(`
      DROP FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text);
      CREATE FUNCTION public.adjust_stock_tx(p_shop_id uuid, p_product_id uuid, p_reason text, p_delta numeric, p_user_id uuid, p_idempotency_key text)
      RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN RETURN '{}'::jsonb; END; $$;
      REVOKE ALL ON FUNCTION public.adjust_stock_tx(uuid, uuid, text, numeric, uuid, text) FROM PUBLIC, anon, authenticated;
      GRANT EXECUTE ON FUNCTION public.adjust_stock_tx(uuid, uuid, text, numeric, uuid, text) TO service_role;
    `);
    await assertAdjustStockFails();
    await restoreAdjustStock();

    // 4. Wrong return type fails
    await pg.exec(`
      DROP FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text);
      CREATE FUNCTION public.adjust_stock_tx(p_shop_id uuid, p_product_id uuid, p_delta numeric, p_reason text, p_user_id uuid, p_idempotency_key text)
      RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN RETURN 'bad'; END; $$;
      REVOKE ALL ON FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text) FROM PUBLIC, anon, authenticated;
      GRANT EXECUTE ON FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text) TO service_role;
    `);
    await assertAdjustStockFails();
    await restoreAdjustStock();

    // 5. Unexpected same-name overload (while valid one is also present -> still 1 match, or if valid one is replaced)
    await pg.exec(`
      DROP FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text);
      CREATE FUNCTION public.adjust_stock_tx(p_shop_id uuid, p_product_id uuid, p_delta numeric, p_reason text)
      RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN RETURN '{}'::jsonb; END; $$;
    `);
    await assertAdjustStockFails();
    await restoreAdjustStock();

    // 6. Missing RPC fails
    await pg.exec(`DROP FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text);`);
    await assertAdjustStockFails();
    await restoreAdjustStock();

    // 7. RPC in wrong schema fails
    await pg.exec(`
      DROP FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text);
      CREATE FUNCTION auth.adjust_stock_tx(p_shop_id uuid, p_product_id uuid, p_delta numeric, p_reason text, p_user_id uuid, p_idempotency_key text)
      RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN RETURN '{}'::jsonb; END; $$;
    `);
    await assertAdjustStockFails();
    await restoreAdjustStock();

    // 8. SECURITY DEFINER disabled fails
    await pg.exec(`
      CREATE OR REPLACE FUNCTION public.adjust_stock_tx(p_shop_id uuid, p_product_id uuid, p_delta numeric, p_reason text, p_user_id uuid, p_idempotency_key text)
      RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$ BEGIN RETURN '{}'::jsonb; END; $$;
    `);
    await assertAdjustStockFails();
    await restoreAdjustStock();

    // 9. PUBLIC EXECUTE grant fails
    await pg.exec(`GRANT EXECUTE ON FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text) TO PUBLIC;`);
    await assertAdjustStockFails();
    await restoreAdjustStock();

    // 10. anon EXECUTE grant fails
    await pg.exec(`GRANT EXECUTE ON FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text) TO anon;`);
    await assertAdjustStockFails();
    await restoreAdjustStock();

    // 11. authenticated EXECUTE grant fails
    await pg.exec(`GRANT EXECUTE ON FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text) TO authenticated;`);
    await assertAdjustStockFails();
    await restoreAdjustStock();

    // 12. service_role EXECUTE missing fails
    await pg.exec(`REVOKE EXECUTE ON FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text, uuid, text) FROM service_role;`);
    await assertAdjustStockFails();
    await restoreAdjustStock();

    // 13. Genuine overload tests (0015):
    // 13a. Correct RPC + 1 additional overload -> readiness fails
    await pg.exec(`
      CREATE FUNCTION public.adjust_stock_tx(p_shop_id uuid, p_product_id uuid, p_delta numeric, p_reason text)
      RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN RETURN '{}'::jsonb; END; $$;
    `);
    await assertAdjustStockFails();

    // 13b. Two unexpected overloads alongside correct RPC -> readiness fails
    await pg.exec(`
      CREATE FUNCTION public.adjust_stock_tx(p_shop_id uuid, p_product_id uuid)
      RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN RETURN '{}'::jsonb; END; $$;
    `);
    await assertAdjustStockFails();

    // 13c. Removing extra overloads restores readiness
    await pg.exec(`
      DROP FUNCTION public.adjust_stock_tx(uuid, uuid, numeric, text);
      DROP FUNCTION public.adjust_stock_tx(uuid, uuid);
    `);
    const restored = await pg.query<{ r: { ready: boolean; missingRpcs: string[] } }>(`SELECT public.check_schema_readiness() AS r`);
    expect(restored.rows[0].r.ready).toBe(true);
    expect(restored.rows[0].r.missingRpcs).toEqual([]);
  });

  it("11. 0016-0017: detects missing shop_members.preferred_language and passes once 0016 is applied", async () => {
    const m17 = fs.readFileSync(
      path.join(process.cwd(), "supabase/migrations/0017_schema_readiness_language_check.sql"),
      "utf8"
    );
    await pg.exec(m17);

    // Before 0016: readiness MUST report shop_members.preferred_language missing
    const before16 = await pg.query<{
      r: { ready: boolean; missingColumns: string[] };
    }>(`SELECT public.check_schema_readiness() AS r`);
    expect(before16.rows[0].r.ready).toBe(false);
    expect(before16.rows[0].r.missingColumns).toContain("shop_members.preferred_language");

    // Apply 0016 (idempotently twice) -> readiness becomes true
    const m16 = fs.readFileSync(
      path.join(process.cwd(), "supabase/migrations/0016_user_language_preference.sql"),
      "utf8"
    );
    await pg.exec(m16);
    await pg.exec(m16);

    const after16 = await pg.query<{
      r: { ready: boolean; missingColumns: string[] };
    }>(`SELECT public.check_schema_readiness() AS r`);
    expect(after16.rows[0].r.ready).toBe(true);
    expect(after16.rows[0].r.missingColumns).toEqual([]);
  });

  it("locks quoted prices and rejects changed or missing prices before any write", async () => {
    await execMigrationFile("0018_confirmed_order_prices.sql");
    const readiness = await pg.query<{ready:boolean}>("select (public.check_schema_readiness()->>'ready')::boolean as ready");
    expect(readiness.rows[0].ready).toBe(true);
    const id = "d1111111-1111-4111-8111-111111111118";
    await pg.query("INSERT INTO public.products(id,shop_id,name,price,stock_qty) VALUES ($1,$2,'QA Rice',75,20)", [id, SHOP_A]);
    const buy = (price?: number) => pg.query(
      "SELECT public.create_quoted_order_tx($1,NULL,$2,0,'cash',CURRENT_DATE,NULL,'chat','qa-quote','QA New')",
      [SHOP_A, JSON.stringify([{product_id:id, quantity:3, expected_price:price, expected_unit:"kg", expected_name:"QA Rice"}])]);
    await expect(buy(60)).rejects.toThrow(/prices changed/);
    await expect(buy()).rejects.toThrow(/prices changed/);
    const stock = async () => (await pg.query<{qty:number}>("select stock_qty::int as qty from products where id=$1",[id])).rows[0].qty;
    expect(await stock()).toBe(20);
    await buy(75);
    expect(await stock()).toBe(17);
  });
});
