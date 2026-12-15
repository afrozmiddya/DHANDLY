import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  appendChatMessage,
  claimChatRequest,
  completeChatRequest,
  correctOrderItemQuantity,
  createCustomer,
  createOrderTransaction,
  createProduct,
  failChatRequest,
  getOrCreateConversation,
  listChatMessages,
  listCustomers,
  listInvoices,
  listOrders,
  listPayments,
  listProducts,
  markChatRequestMutated,
  recordPayment,
} from "@/lib/db/repository";
import { POST as chatPost } from "@/app/api/chat/route";
import { NextRequest } from "next/server";
import { createStandaloneInvoice, listCustomerLedger, listReturns } from "@/lib/db/erp-repository";
import {
  execExpenseCreate,
  execOrderCorrect,
  execOrderCreate,
  execOrderRepeat,
  execPaymentRecord,
  execProductUpdate,
  execReturnCreate,
} from "@/lib/ai/tools";
import { buildGeminiContents } from "@/lib/ai/engine";
import { getOrCreateShopDataset } from "@/lib/db/local-store";
import type { Shop } from "@/lib/types";

let TEST_SHOP: Shop;
let OTHER_SHOP: Shop;

describe("Phase 1.1 P0 Financial Safety & Authorization Corrections", () => {
  beforeEach(() => {
    const idA = randomUUID();
    const idB = randomUUID();
    TEST_SHOP = {
      id: idA,
      name: "Phase1.1 Safety Shop A",
      slug: `phase11-a-${idA.slice(0, 8)}`,
      owner_id: "00000000-0000-4000-8000-000000000001",
      phone: null,
      address: null,
      currency: "INR",
      geniffy_space_id: `shop_${idA}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    OTHER_SHOP = {
      id: idB,
      name: "Phase1.1 Isolation Shop B",
      slug: `phase11-b-${idB.slice(0, 8)}`,
      owner_id: "00000000-0000-4000-8000-000000000002",
      phone: null,
      address: null,
      currency: "INR",
      geniffy_space_id: `shop_${idB}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  });

  it("1. Missing or empty userMessage cannot authorize payment, order, correction, or return (fail closed)", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "FailClosed Buyer", phone: "9876500001" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 120, stockQty: 50 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 5 }],
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-1",
    });

    for (const msg of [undefined, "", "   "]) {
      const payRes = await execPaymentRecord(
        { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, userMessage: msg },
        { customerNameOrId: cust.id, amount: 200, method: "cash" }
      );
      expect(payRes.status).toBe("needs_clarification");

      const ordRes = await execOrderCreate(
        { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, userMessage: msg },
        { customerNameOrId: cust.id, items: [{ productNameOrId: "Basmati Rice", quantity: 1 }], paymentAmount: 0 }
      );
      expect(ordRes.status).toBe("needs_clarification");

      const corrRes = await execOrderCorrect(
        { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, userMessage: msg },
        { customerNameOrId: cust.id, productNameOrId: "Basmati Rice", newQuantity: 2 }
      );
      expect(corrRes.status).toBe("needs_clarification");

      const retRes = await execReturnCreate(
        { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, userMessage: msg },
        { customerNameOrId: cust.id, productNameOrId: "Basmati Rice", quantity: 1 }
      );
      expect(retRes.status).toBe("needs_clarification");
    }

    expect(await listPayments(TEST_SHOP.id)).toHaveLength(0);
    expect(await listReturns(TEST_SHOP.id)).toHaveLength(0);
  });

  it("2. Wrong customer cannot be authorized through a partial common name token", async () => {
    const rahulDas = await createCustomer(TEST_SHOP.id, { name: "Rahul Das", phone: "9876500011" });
    await createCustomer(TEST_SHOP.id, { name: "Rahul Sen", phone: "9876500012" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Biscuits", unit: "carton", price: 300, stockQty: 20 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: rahulDas.id,
      items: [{ productId: prod.id, quantity: 2 }],
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-2",
    });

    // Even if LLM passes rahulDas.id directly, user only said "Rahul" -> MUST reject
    const res1 = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, userMessage: "Record ₹500 paid by Rahul" },
      { customerNameOrId: rahulDas.id, amount: 500, method: "cash" }
    );
    expect(res1.status).toBe("needs_clarification");

    // Even if LLM passes rahulDas.id when user explicitly said "Rahul Sen" -> MUST reject
    const res2 = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, userMessage: "Rahul Sen paid ₹500" },
      { customerNameOrId: rahulDas.id, amount: 500, method: "cash" }
    );
    expect(res2.status).toBe("needs_clarification");

    expect(await listPayments(TEST_SHOP.id)).toHaveLength(0);
  });

  it("3. Invoice number, date, phone number, and unit quantities cannot be mistaken for payment amounts", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Suresh Mondal", phone: "9876543210" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Mustard Oil", unit: "litre", price: 180, stockQty: 50 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 5 }],
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-3",
    });

    // Prompt has invoice number ending in 500, date 2026-12-14, and 5 litres, but NO payment amount
    const resInv = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const,
        userMessage: "Suresh Mondal paid for INV-20261214-500 on 2026-12-14 for 5 litres",
      },
      { customerNameOrId: cust.id, amount: 500, method: "cash" }
    );
    expect(resInv.status).toBe("needs_clarification");

    // Prompt has phone number 9876543210, not a payment amount
    const resPhone = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const,
        userMessage: "Suresh Mondal 9876543210 paid",
      },
      { customerNameOrId: cust.id, amount: 9876543210, method: "cash" }
    );
    expect(resPhone.status).toBe("needs_clarification");

    expect(await listPayments(TEST_SHOP.id)).toHaveLength(0);
  });

  it("4. Ambiguous, speculative, and reversed-direction payment instructions create zero mutations", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Edge Finance Buyer", phone: "9876500010" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Soap", unit: "unit", price: 40, stockQty: 20 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 11 }],
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-4",
    });

    const badPrompts = [
      "He paid me, not the other way around.",
      "He paid me.",
      "I made a mistake.",
      "I think he paid yesterday.",
      "Maybe Edge Finance Buyer gave me ₹440.",
      "I paid Edge Finance Buyer ₹440.",
      "Edge Finance Buyer hasn't paid ₹440 yet.",
    ];

    for (const userMessage of badPrompts) {
      const res = await execPaymentRecord(
        { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, userMessage },
        { customerNameOrId: "Edge Finance Buyer", amount: 440, method: "cash" }
      );
      expect(res.status).toBe("needs_clarification");
    }

    expect(await listPayments(TEST_SHOP.id)).toHaveLength(0);
  });

  it("5. Order correction without explicit correction intent is rejected", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Amit Roy", phone: "9876500021" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Mustard Oil", unit: "litre", price: 180, stockQty: 100 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 10 }],
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-5",
    });

    const res = await execOrderCorrect(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const,
        userMessage: "Show Amit Roy 1 litre Mustard Oil",
      },
      { customerNameOrId: "Amit Roy", productNameOrId: "Mustard Oil", newQuantity: 1 }
    );
    expect(res.status).toBe("needs_clarification");
    const orders = await listOrders(TEST_SHOP.id, cust.id);
    expect(orders[0].total_amount).toBe(1800);
  });

  it("6. Return without explicit intent is rejected, and multiple candidate invoices require clarification", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Kiran Saha", phone: "9876500022" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 120, stockQty: 100 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 5 }],
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-6",
    });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 3 }],
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-7",
    });

    const noIntent = await execReturnCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const,
        userMessage: "Kiran Saha bought 1 kg Basmati Rice",
      },
      { customerNameOrId: "Kiran Saha", productNameOrId: "Basmati Rice", quantity: 1 }
    );
    expect(noIntent.status).toBe("needs_clarification");

    const multiInv = await execReturnCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const,
        userMessage: "Kiran Saha returned 1 kg Basmati Rice",
      },
      { customerNameOrId: "Kiran Saha", productNameOrId: "Basmati Rice", quantity: 1 }
    );
    expect(multiInv.status).toBe("needs_clarification");
    expect(await listReturns(TEST_SHOP.id, cust.id)).toHaveLength(0);
  });

  it("7. Duplicate return exceeding sold quantity cannot credit a customer twice", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Neha Pal", phone: "9876500023" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 120, stockQty: 50 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 2 }],
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-8",
    });

    const first = await execReturnCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: randomUUID(), userMessage: "Neha Pal returned 2 kg Basmati Rice" },
      { customerNameOrId: "Neha Pal", productNameOrId: "Basmati Rice", quantity: 2 }
    );
    expect(first.status).toBe("success");

    const dup = await execReturnCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: randomUUID(), userMessage: "Neha Pal returned 1 kg Basmati Rice" },
      { customerNameOrId: "Neha Pal", productNameOrId: "Basmati Rice", quantity: 1 }
    );
    expect(dup.status).toBe("error");
    expect(dup.summary).toContain("max returnable remaining is 0");
    expect(await listReturns(TEST_SHOP.id, cust.id)).toHaveLength(1);
  });

  it("8 & 14. Concurrent identical payment requests create exactly one payment and return original result", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Concurrent Payer", phone: "9876500024" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 120, stockQty: 50 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 5 }],
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-9",
    });

    const idemKey = "pay-idem-100";
    const [r1, r2, r3] = await Promise.all([
      recordPayment({ shopId: TEST_SHOP.id, customerId: cust.id, amount: 250, method: "cash", idempotencyKey: idemKey }),
      recordPayment({ shopId: TEST_SHOP.id, customerId: cust.id, amount: 250, method: "cash", idempotencyKey: idemKey }),
      recordPayment({ shopId: TEST_SHOP.id, customerId: cust.id, amount: 250, method: "cash", idempotencyKey: idemKey }),
    ]);

    expect(r1.payment.id).toBe(r2.payment.id);
    expect(r2.payment.id).toBe(r3.payment.id);
    expect(r1.customerOutstanding).toBe(350);
    expect(await listPayments(TEST_SHOP.id)).toHaveLength(1);
  });

  it("9. Failed payment or correction transactions leave zero partial mutations", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Rollback Buyer", phone: "9876500025" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Mustard Oil", unit: "litre", price: 180, stockQty: 12 });
    const order = await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 5 }], // 7 left in stock
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-10",
    });

    await expect(
      recordPayment({ shopId: TEST_SHOP.id, customerId: cust.id, amount: -50, idempotencyKey: "p0-neg-pay" })
    ).rejects.toThrow();
    expect(await listPayments(TEST_SHOP.id)).toHaveLength(0);

    // Attempt to increase order from 5L -> 20L (needs +15L, only 7L available)
    await expect(
      correctOrderItemQuantity({
        shopId: TEST_SHOP.id,
        orderId: order.orderId,
        productId: prod.id,
        newQuantity: 20,
        idempotencyKey: "p0-corr-15",
      })
    ).rejects.toThrow(/Insufficient stock/);

    const prods = await listProducts(TEST_SHOP.id);
    expect(prods[0].stock_qty).toBe(7);
    const orders = await listOrders(TEST_SHOP.id, cust.id);
    expect(orders[0].total_amount).toBe(900);
  });

  it("10. Migration 0004 enforces least-privilege SECURITY DEFINER grants (service_role only)", () => {
    const sql = fs.readFileSync(
      path.join(process.cwd(), "supabase/migrations/0004_p0_financial_safety_rpcs.sql"),
      "utf8"
    );
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.record_payment_tx");
    expect(sql).toContain("FROM PUBLIC, anon, authenticated");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.record_payment_tx");
    expect(sql).toContain("TO service_role");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.correct_order_item_tx");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.correct_order_item_tx");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.create_product_return_tx");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.create_product_return_tx");
    expect(sql).toContain("NOT public.is_shop_member(p_shop_id)");
    expect(sql).toContain("SET search_path = public");
    expect(sql).toContain("advance_used");
    expect(sql).not.toContain("advance_applied");
    expect(sql).not.toContain("outstanding_amount");
    expect(sql).toContain("quantity_delta");
    expect(sql).not.toContain("change_qty");
  });

  it("11. Cross-shop access is rejected for payments, order corrections, and returns", async () => {
    const custB = await createCustomer(OTHER_SHOP.id, { name: "Shop B Victim", phone: "9876500099" });
    const prodB = await createProduct(OTHER_SHOP.id, { name: "Saffron", unit: "kg", price: 5000, stockQty: 10 });
    const ordB = await createOrderTransaction({
      shopId: OTHER_SHOP.id,
      customerId: custB.id,
      items: [{ productId: prodB.id, quantity: 2 }],
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-11",
    });

    await expect(
      recordPayment({ shopId: TEST_SHOP.id, customerId: custB.id, amount: 500, idempotencyKey: "p0-cross-pay" })
    ).rejects.toThrow(/not found/i);

    await expect(
      correctOrderItemQuantity({
        shopId: TEST_SHOP.id,
        orderId: ordB.orderId,
        productId: prodB.id,
        newQuantity: 1,
        idempotencyKey: "p0-corr-16",
      })
    ).rejects.toThrow(/not found/i);

    const retCross = await execReturnCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: randomUUID(), userMessage: "Shop B Victim returned 1 kg Saffron" },
      { customerNameOrId: custB.id, invoiceNumberOrId: ordB.invoiceId, productNameOrId: prodB.id, quantity: 1 }
    );
    expect(retCross.status).toBe("error");
  });

  it("12. Order correction preserves tax, discounts, and charges and computes exact payable ledger delta", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Tax Buyer", phone: "9876500030" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Mustard Oil", unit: "litre", price: 100, stockQty: 50 });
    const order = await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 10 }], // subtotal 1000
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-12",
    });

    // Simulate 10% tax (100), discount (50), additional_charges (20) => total 1070
    const ds = getOrCreateShopDataset(TEST_SHOP.id);
    const ordRow = ds.orders.find((o) => o.id === order.orderId)!;
    const invRow = ds.invoices.find((i) => i.id === order.invoiceId)!;
    ordRow.tax_amount = 100;
    ordRow.discount_amount = 50;
    ordRow.total_amount = 1050;
    invRow.tax_amount = 100;
    invRow.discount_amount = 50;
    invRow.additional_charges = 20;
    invRow.total_amount = 1070;

    // Correct 10L -> 5L: new subtotal 500, proportional tax 50 (10%), discount 50, charges 20 => new invoice total 520
    const res = await correctOrderItemQuantity({
      shopId: TEST_SHOP.id,
      orderId: order.orderId,
      productId: prod.id,
      newQuantity: 5,
      idempotencyKey: "p0-corr-17",
    });

    expect(res.oldTotal).toBe(1070);
    expect(res.newTotal).toBe(520);
    expect(res.stockDelta).toBe(5);

    const ledger = await listCustomerLedger(TEST_SHOP.id, cust.id);
    const adj = ledger.find((e) => e.entry_type === "manual_adjustment");
    expect(adj?.credit).toBe(550); // 1070 - 520 = 550 (NOT subtotal-only 500!)
  });

  it("13. Payment FIFO allocation across multiple invoices and ledger balances reconcile", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "FIFO Buyer", phone: "9876500031" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 100, stockQty: 50 });

    const inv1 = await createStandaloneInvoice({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 4 }], // 400
    });
    await new Promise((r) => setTimeout(r, 5));
    const inv2 = await createStandaloneInvoice({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 6 }], // 600
    });

    const pay = await recordPayment({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      amount: 550,
      method: "upi",
      idempotencyKey: "fifo-pay-1",
    });

    expect(pay.customerOutstanding).toBe(450); // 1000 - 550
    const invoices = await listInvoices(TEST_SHOP.id);
    const i1 = invoices.find((i) => i.id === inv1.invoice.id)!;
    const i2 = invoices.find((i) => i.id === inv2.invoice.id)!;
    expect(i1.paid_amount).toBe(400);
    expect(i1.status).toBe("paid");
    expect(i2.paid_amount).toBe(150);
    expect(i2.status).toBe("partial");

    const ledger = await listCustomerLedger(TEST_SHOP.id, cust.id);
    const debits = ledger.reduce((s, e) => s + e.debit, 0);
    const credits = ledger.reduce((s, e) => s + e.credit, 0);
    expect(Number((debits - credits).toFixed(2))).toBe(450);
  });

  it("Extra: product_update still refuses to substitute for order correction or return", async () => {
    await createProduct(TEST_SHOP.id, { name: "Mustard Oil", unit: "litre", price: 180, stockQty: 90 });
    const res = await execProductUpdate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const,
        userMessage: "By mistake, I put an order of 10L mustard oil, but he only ordered 1L.",
      },
      { productNameOrId: "Mustard Oil", addStock: 9 }
    );
    expect(res.status).toBe("error");
    expect((await listProducts(TEST_SHOP.id))[0].stock_qty).toBe(90);
  });

  it("Phase 1.2 (2): strict order creation rejects questions/speculation/missing details and does NOT create stray customer", async () => {
    await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 120, stockQty: 50 });

    const badOrders = [
      "Should New Ghost Buyer order 5 kg Basmati Rice?",
      "Maybe New Ghost Buyer wants 5 kg Basmati Rice.",
      "New Ghost Buyer Basmati Rice",
      "New Ghost Buyer ordered Basmati Rice.", // missing quantity
      "New Ghost Buyer ordered 5 kg.", // missing product
    ];

    for (const userMessage of badOrders) {
      const res = await execOrderCreate(
        { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, userMessage },
        {
          customerNameOrId: "New Ghost Buyer",
          createCustomerIfMissing: true,
          items: [{ productNameOrId: "Basmati Rice", quantity: 5 }],
          paymentAmount: 0,
        }
      );
      expect(res.status).toBe("needs_clarification");
    }

    // Critical: failed/ambiguous order must NOT have created "New Ghost Buyer"
    const customers = await listCustomers(TEST_SHOP.id);
    expect(customers.some((c) => c.name === "New Ghost Buyer")).toBe(false);
    expect(await listOrders(TEST_SHOP.id)).toHaveLength(0);
  });

  it("Phase 1.2 (3): payment authorization handles multiple monetary amounts, owed amounts, invoices, and refunds", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Rahul Verma", phone: "9876500040" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 100, stockQty: 50 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 10 }],
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-13",
    });

    // Owed amount (200) must be rejected; received amount (500) must succeed
    const owedAttempt = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: randomUUID(), userMessage: "Rahul Verma paid ₹500 but still owes ₹200." },
      { customerNameOrId: cust.id, amount: 200, method: "cash" }
    );
    expect(owedAttempt.status).toBe("needs_clarification");

    const paid500 = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: randomUUID(), userMessage: "Rahul Verma paid ₹500 but still owes ₹200." },
      { customerNameOrId: cust.id, amount: 500, method: "cash" }
    );
    expect(paid500.status).toBe("success");

    // Invoice total (500) must be rejected; received amount (300) must succeed
    const invAttempt = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: randomUUID(), userMessage: "Rahul Verma's invoice is ₹500; he paid ₹300." },
      { customerNameOrId: cust.id, amount: 500, method: "cash" }
    );
    expect(invAttempt.status).toBe("needs_clarification");

    const paid300 = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: randomUUID(), userMessage: "Rahul Verma's invoice is ₹500; he paid ₹300." },
      { customerNameOrId: cust.id, amount: 300, method: "cash" }
    );
    expect(paid300.status).toBe("success");

    // Quantity (10 kg) must be rejected
    const qtyAttempt = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: randomUUID(), userMessage: "Rahul Verma paid ₹100 for 10 kg rice." },
      { customerNameOrId: cust.id, amount: 10, method: "cash" }
    );
    expect(qtyAttempt.status).toBe("needs_clarification");

    // Future/speculative ("may pay ... tomorrow") must be rejected
    const futureAttempt = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: randomUUID(), userMessage: "Rahul Verma may pay ₹500 tomorrow." },
      { customerNameOrId: cust.id, amount: 500, method: "cash" }
    );
    expect(futureAttempt.status).toBe("needs_clarification");

    // Mixed payment + refund must be rejected
    const refundMixed = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: randomUUID(), userMessage: "Rahul Verma paid ₹500, but I refunded ₹200." },
      { customerNameOrId: cust.id, amount: 500, method: "cash" }
    );
    expect(refundMixed.status).toBe("needs_clarification");
  });

  it("Phase 1.4 (1): messageId-based return idempotency covers retries, duplicate tool calls, identical text in new message, and partial returns", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Idem Returner", phone: "9876500041" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 120, stockQty: 50 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 3 }],
      paymentAmount: 0,
      idempotencyKey: "p0-setup-ord-14",
    });

    // Missing both messageId and explicit idempotencyKey -> fails closed
    const missingId = await execReturnCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, userMessage: "Idem Returner returned 1 kg Basmati Rice" },
      { customerNameOrId: cust.id, productNameOrId: "Basmati Rice", quantity: 1 }
    );
    expect(missingId.status).toBe("error");

    // 1 & 2. Same request retried twice / same tool executed twice within one message (same messageId)
    const msg1Id = randomUUID();
    const ctxMsg1 = { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const,
      conversationId: "conv-ret-1",
      messageId: msg1Id,
      userMessage: "Idem Returner returned 1 kg Basmati Rice",
    };
    const [r1, r2] = await Promise.all([
      execReturnCreate({ ...ctxMsg1, operationCounters: {} }, { customerNameOrId: cust.id, productNameOrId: "Basmati Rice", quantity: 1 }),
      execReturnCreate({ ...ctxMsg1, operationCounters: {} }, { customerNameOrId: cust.id, productNameOrId: "Basmati Rice", quantity: 1 }),
    ]);
    expect(r1.status).toBe("success");
    expect(r2.status).toBe("success");
    expect(await listReturns(TEST_SHOP.id, cust.id)).toHaveLength(1);

    // 3 & 4. Identical text submitted as a NEW message in the same conversation -> legitimate 2nd partial return!
    const msg2Id = randomUUID();
    const r3 = await execReturnCreate(
      { ...ctxMsg1, messageId: msg2Id },
      { customerNameOrId: cust.id, productNameOrId: "Basmati Rice", quantity: 1 }
    );
    expect(r3.status).toBe("success");
    expect(await listReturns(TEST_SHOP.id, cust.id)).toHaveLength(2);

    // 5. Attempting to exceed remaining returnable quantity (only 1 kg left of 3 kg) -> rejected
    const msg3Id = randomUUID();
    const rOver = await execReturnCreate(
      { ...ctxMsg1, messageId: msg3Id, userMessage: "Idem Returner returned 2 kg Basmati Rice" },
      { customerNameOrId: cust.id, productNameOrId: "Basmati Rice", quantity: 2 }
    );
    expect(rOver.status).toBe("error");
    expect(rOver.summary).toContain("max returnable remaining is 1");
    expect((await listProducts(TEST_SHOP.id))[0].stock_qty).toBe(49); // 50 - 3 + 1 + 1
  });

  it("Phase 1.4.1: POST /api/chat requires messageId, appendChatMessage deduplicates retries, and missing messageId fails closed", async () => {
    // 1. Missing messageId in POST /api/chat must be rejected with 400 (not silently generated!)
    const reqNoId = new NextRequest("http://localhost:3000/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Rahul ordered 2 kg Basmati Rice" }),
    });
    const resNoId = await chatPost(reqNoId);
    expect(resNoId.status).toBe(400);

    // 2. appendChatMessage with same messageId retried twice creates only 1 chat_messages row
    const conv = await getOrCreateConversation(TEST_SHOP.id, TEST_SHOP.owner_id);
    const stableMsgId = randomUUID();
    const m1 = await appendChatMessage(TEST_SHOP.id, conv.id, "user", "Retry Buyer ordered 2 kg Rice", undefined, stableMsgId);
    const m2 = await appendChatMessage(TEST_SHOP.id, conv.id, "user", "Retry Buyer ordered 2 kg Rice", undefined, stableMsgId);
    expect(m1.id).toBe(stableMsgId);
    expect(m2.id).toBe(stableMsgId);
    const msgs = await listChatMessages(TEST_SHOP.id, conv.id);
    expect(msgs.messages.filter((m) => m.id === stableMsgId)).toHaveLength(1);

    // 3. Missing messageId and idempotencyKey fails closed for order, payment, and correction tools
    const cust = await createCustomer(TEST_SHOP.id, { name: "NoId Buyer", phone: "9876500088" });
    await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 120, stockQty: 20 });

    const ordFail = await execOrderCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, userMessage: "NoId Buyer ordered 2 kg Basmati Rice" },
      { customerNameOrId: cust.id, items: [{ productNameOrId: "Basmati Rice", quantity: 2 }], paymentAmount: 0 }
    );
    expect(ordFail.status).toBe("error");
    expect(ordFail.summary).toContain("messageId");

    const payFail = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, userMessage: "NoId Buyer paid ₹100" },
      { customerNameOrId: cust.id, amount: 100, method: "cash" }
    );
    expect(payFail.status).toBe("error");
    expect(payFail.summary).toContain("messageId");
  });

  it("Phase 1.4.2: message-only key + payload fingerprint blocks changed amount/customer/items, deduplicates activityLogs, and enforces chat_request_locks", async () => {
    const cust1 = await createCustomer(TEST_SHOP.id, { name: "Replay One", phone: "9876500111" });
    const cust2 = await createCustomer(TEST_SHOP.id, { name: "Replay Two", phone: "9876500112" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 100, stockQty: 50 });

    const msgOrdId = randomUUID();
    const ord1 = await execOrderCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: msgOrdId, userMessage: "Replay One ordered 5 kg Basmati Rice" },
      { customerNameOrId: cust1.id, items: [{ productNameOrId: "Basmati Rice", quantity: 5 }], paymentAmount: 0 }
    );
    expect(ord1.status).toBe("success");

    // Same messageId + same payload -> replay returns original, activityLogs NOT duplicated
    const ds = getOrCreateShopDataset(TEST_SHOP.id);
    const logsBefore = ds.activityLogs.length;
    const ordReplay = await execOrderCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: msgOrdId, userMessage: "Replay One ordered 5 kg Basmati Rice" },
      { customerNameOrId: cust1.id, items: [{ productNameOrId: "Basmati Rice", quantity: 5 }], paymentAmount: 0 }
    );
    expect(ordReplay.status).toBe("success");
    expect(ds.activityLogs.length).toBe(logsBefore);

    // Same messageId + changed order items -> CONFLICT, no second order
    const ordChanged = await execOrderCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: msgOrdId, userMessage: "Replay One ordered 2 kg Basmati Rice" },
      { customerNameOrId: cust1.id, items: [{ productNameOrId: "Basmati Rice", quantity: 2 }], paymentAmount: 0 }
    );
    expect(ordChanged.status).toBe("error");
    expect(ordChanged.summary).toMatch(/Idempotency conflict/i);
    expect(await listOrders(TEST_SHOP.id)).toHaveLength(1);

    // Same messageId + changed payment amount or changed customer -> CONFLICT, no second payment
    const msgPayId = randomUUID();
    const pay1 = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: msgPayId, userMessage: "Replay One paid ₹200" },
      { customerNameOrId: cust1.id, amount: 200, method: "cash" }
    );
    expect(pay1.status).toBe("success");

    await expect(
      execPaymentRecord(
        { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: msgPayId, userMessage: "Replay One paid ₹300" },
        { customerNameOrId: cust1.id, amount: 300, method: "cash" }
      )
    ).rejects.toThrow(/Idempotency conflict/i);

    await expect(
      execPaymentRecord(
        { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: msgPayId, userMessage: "Replay Two paid ₹200" },
        { customerNameOrId: cust2.id, amount: 200, method: "cash" }
      )
    ).rejects.toThrow(/Idempotency conflict/i);
    expect(await listPayments(TEST_SHOP.id)).toHaveLength(1);

    // Chat request lock lifecycle: concurrent claim, completed replay, interrupted mutation recovery, cross-shop isolation
    const convA = await getOrCreateConversation(TEST_SHOP.id, TEST_SHOP.owner_id);
    const lockMsgId = randomUUID();
    const c1 = await claimChatRequest({ shopId: TEST_SHOP.id, messageId: lockMsgId, conversationId: convA.id, userId: TEST_SHOP.owner_id });
    expect(c1.state).toBe("claimed");

    // Concurrent duplicate while processing -> CONFLICT
    await expect(
      claimChatRequest({ shopId: TEST_SHOP.id, messageId: lockMsgId, conversationId: convA.id, userId: TEST_SHOP.owner_id })
    ).rejects.toThrow(/already being processed/i);

    // Same messageId in OTHER_SHOP -> isolated, succeeds!
    const convB = await getOrCreateConversation(OTHER_SHOP.id, OTHER_SHOP.owner_id);
    const otherClaim = await claimChatRequest({ shopId: OTHER_SHOP.id, messageId: lockMsgId, conversationId: convB.id, userId: OTHER_SHOP.owner_id });
    expect(otherClaim.state).toBe("claimed");

    // Completed replay returns stored response
    const storedResp = {
      conversationId: convA.id,
      reply: "Stored reply",
      actions: [],
      memoryContext: { used: false, provider: "geniffy" as const, spaceId: TEST_SHOP.geniffy_space_id, savedCount: 0, correctedCount: 0 },
    };
    await completeChatRequest({
      shopId: TEST_SHOP.id,
      messageId: lockMsgId,
      leaseToken: c1.state === "claimed" ? c1.leaseToken : "",
      response: storedResp,
      hasFinancialMutation: true,
    });
    const replayedTurn = await claimChatRequest({ shopId: TEST_SHOP.id, messageId: lockMsgId, conversationId: convA.id, userId: TEST_SHOP.owner_id });
    expect(replayedTurn.state).toBe("completed");
    if (replayedTurn.state === "completed") expect(replayedTurn.response.reply).toBe("Stored reply");

    // Interrupted request with committed financial mutation cannot blindly re-execute
    const failMsgId = randomUUID();
    const cFail = await claimChatRequest({ shopId: TEST_SHOP.id, messageId: failMsgId, conversationId: convA.id, userId: TEST_SHOP.owner_id });
    expect(cFail.state).toBe("claimed");
    if (cFail.state === "claimed") {
      await markChatRequestMutated({ shopId: TEST_SHOP.id, messageId: failMsgId, leaseToken: cFail.leaseToken });
      await failChatRequest({ shopId: TEST_SHOP.id, messageId: failMsgId, leaseToken: cFail.leaseToken, errorMessage: "Timeout", hasFinancialMutation: true });
    }
    await expect(
      claimChatRequest({ shopId: TEST_SHOP.id, messageId: failMsgId, conversationId: convA.id, userId: TEST_SHOP.owner_id })
    ).rejects.toThrow(/already recorded a financial mutation/i);
  });

  it("Phase 1 Final Closure: lease fencing, expense idempotency, atomic customer creation, and repeat-order confirmation", async () => {
    await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 100, stockQty: 10 });

    // 1. Lease fencing: expired claim cannot be mutated or completed by old worker even BEFORE another worker reclaims
    const conv = await getOrCreateConversation(TEST_SHOP.id, TEST_SHOP.owner_id);
    const leaseMsgId = randomUUID();
    const w1 = await claimChatRequest({ shopId: TEST_SHOP.id, messageId: leaseMsgId, conversationId: conv.id, userId: TEST_SHOP.owner_id, leaseSeconds: 1 });
    expect(w1.state).toBe("claimed");
    await new Promise((r) => setTimeout(r, 1100));
    if (w1.state === "claimed") {
      await expect(
        markChatRequestMutated({ shopId: TEST_SHOP.id, messageId: leaseMsgId, leaseToken: w1.leaseToken })
      ).rejects.toThrow(/lost or expired/i);
      await expect(
        completeChatRequest({
          shopId: TEST_SHOP.id,
          messageId: leaseMsgId,
          leaseToken: w1.leaseToken,
          response: {
            conversationId: conv.id,
            reply: "Stale before reclaim",
            actions: [],
            memoryContext: { used: false, provider: "geniffy", spaceId: TEST_SHOP.geniffy_space_id, savedCount: 0, correctedCount: 0 },
          },
          hasFinancialMutation: false,
        })
      ).rejects.toThrow(/lost or expired/i);
    }
    const w2 = await claimChatRequest({ shopId: TEST_SHOP.id, messageId: leaseMsgId, conversationId: conv.id, userId: TEST_SHOP.owner_id, leaseSeconds: 120 });
    expect(w2.state).toBe("claimed");
    if (w1.state === "claimed" && w2.state === "claimed") {
      expect(w2.fenceVersion).toBe(2);
      await expect(
        markChatRequestMutated({ shopId: TEST_SHOP.id, messageId: leaseMsgId, leaseToken: w1.leaseToken })
      ).rejects.toThrow(/lost or expired/i);
      await expect(
        completeChatRequest({
          shopId: TEST_SHOP.id,
          messageId: leaseMsgId,
          leaseToken: w1.leaseToken,
          response: {
            conversationId: conv.id,
            reply: "Stale",
            actions: [],
            memoryContext: { used: false, provider: "geniffy", spaceId: TEST_SHOP.geniffy_space_id, savedCount: 0, correctedCount: 0 },
          },
          hasFinancialMutation: false,
        })
      ).rejects.toThrow(/lost or expired/i);
    }

    // 2. Expense idempotency, conflict, missing key fail-closed, and zero duplicate activity logs
    const expMissing = await execExpenseCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id , role: "owner"},
      { category: "transport", description: "Auto fare", amount: 120, paymentMethod: "cash" }
    );
    expect(expMissing.status).toBe("error");

    const ds = getOrCreateShopDataset(TEST_SHOP.id);
    const msgExpId = randomUUID();
    const e1 = await execExpenseCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: msgExpId, userMessage: "Paid ₹120 auto fare" },
      { category: "transport", description: "Auto fare", amount: 120, paymentMethod: "cash" }
    );
    expect(e1.status).toBe("success");
    const logsAfterE1 = ds.activityLogs.length;

    const e2 = await execExpenseCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: msgExpId, userMessage: "Paid ₹120 auto fare" },
      { category: "transport", description: "Auto fare", amount: 120, paymentMethod: "cash" }
    );
    expect(e2.status).toBe("success");
    expect(ds.expenses).toHaveLength(1);
    expect(ds.activityLogs.length).toBe(logsAfterE1);

    await expect(
      execExpenseCreate(
        { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const, messageId: msgExpId, userMessage: "Paid ₹250 auto fare" },
        { category: "transport", description: "Auto fare", amount: 250, paymentMethod: "cash" }
      )
    ).rejects.toThrow(/Idempotency conflict/i);

    // 3. Atomic customer creation during order creation: failed order (insufficient stock) leaves 0 orphan customers
    const failOrder = await execOrderCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Order 50 kg Basmati Rice for Ghost Buyer",
      },
      {
        customerNameOrId: "Ghost Buyer",
        createCustomerIfMissing: true,
        items: [{ productNameOrId: "Basmati Rice", quantity: 50 }],
        paymentAmount: 0,
      }
    );
    expect(failOrder.status).toBe("error");
    expect((await listCustomers(TEST_SHOP.id)).some((c) => c.name === "Ghost Buyer")).toBe(false);

    // Partial name must not silently merge when creating customer
    await createCustomer(TEST_SHOP.id, { name: "Ramesh" });
    const partialRes = await execOrderCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Order 2 kg Basmati Rice for Ram",
      },
      {
        customerNameOrId: "Ram",
        createCustomerIfMissing: true,
        items: [{ productNameOrId: "Basmati Rice", quantity: 2 }],
        paymentAmount: 0,
      }
    );
    expect(partialRes.status).toBe("needs_clarification");

    // 4. Repeat-order confirmation replay & conflict
    const ramesh = (await listCustomers(TEST_SHOP.id)).find((c) => c.name === "Ramesh")!;
    const baseOrd = await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: ramesh.id,
      items: [{ productId: ds.products[0].id, quantity: 1 }],
      idempotencyKey: `base-ord-${randomUUID()}`,
    });
    expect(baseOrd.orderId).toBeTruthy();

    const confirmKey = `repeat-confirm-${randomUUID()}`;
    const rep1 = await execOrderRepeat(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id , role: "owner"},
      { customerNameOrId: ramesh.id, additionalItems: [], confirmExecute: true, idempotencyKey: confirmKey }
    );
    const rep2 = await execOrderRepeat(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id , role: "owner"},
      { customerNameOrId: ramesh.id, additionalItems: [], confirmExecute: true, idempotencyKey: confirmKey }
    );
    expect(rep1.status).toBe("success");
    expect(rep2.status).toBe("success");
    expect(await listOrders(TEST_SHOP.id)).toHaveLength(2); // 1 base + 1 repeated

    await expect(
      execOrderRepeat(
        { shop: TEST_SHOP, userId: TEST_SHOP.owner_id , role: "owner"},
        {
          customerNameOrId: ramesh.id,
          additionalItems: [{ productNameOrId: "Basmati Rice", quantity: 2 }],
          confirmExecute: true,
          idempotencyKey: confirmKey,
        }
      )
    ).rejects.toThrow(/Idempotency conflict/i);
  });

  it("Multi-turn conversation history context vs current-message-only financial authorization", async () => {
    await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 100, stockQty: 20 });
    const rahulDas = await createCustomer(TEST_SHOP.id, { name: "Rahul Das" });
    const rahulSen = await createCustomer(TEST_SHOP.id, { name: "Rahul Sen" });
    const conv = await getOrCreateConversation(TEST_SHOP.id, TEST_SHOP.owner_id);

    const m1 = await appendChatMessage(TEST_SHOP.id, conv.id, "user", "Rahul Das ordered 5 kg Basmati Rice");
    const m2 = await appendChatMessage(TEST_SHOP.id, conv.id, "assistant", "Created order for Rahul Das (₹500).");
    const currentId = randomUUID();
    await appendChatMessage(TEST_SHOP.id, conv.id, "user", "What is his balance?", undefined, currentId);

    // 1. Follow-up references: buildGeminiContents preserves prior turns cleanly and puts current message last
    const { messages } = await listChatMessages(TEST_SHOP.id, conv.id);
    const contents = buildGeminiContents(messages, "What is his balance?", currentId);
    expect(contents).toHaveLength(3);
    expect(contents[0]).toEqual({ role: "user", parts: [{ text: "Rahul Das ordered 5 kg Basmati Rice" }] });
    expect(contents[1]).toEqual({ role: "model", parts: [{ text: "Created order for Rahul Das (₹500)." }] });
    expect(contents[2]).toEqual({ role: "user", parts: [{ text: "What is his balance?" }] });
    expect(m1.id).toBeTruthy();
    expect(m2.id).toBeTruthy();

    // 2. Old messages CANNOT authorize a new payment, order, correction, or return
    const payReplayAttempt = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const,
        conversationId: conv.id,
        messageId: randomUUID(),
        userMessage: "Do it again",
      },
      { customerNameOrId: rahulDas.id, amount: 500, method: "cash" }
    );
    expect(payReplayAttempt.status).toBe("needs_clarification");
    expect(await listPayments(TEST_SHOP.id)).toHaveLength(0);

    const orderReplayAttempt = await execOrderCreate(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const,
        conversationId: conv.id,
        messageId: randomUUID(),
        userMessage: "Same thing",
      },
      { customerNameOrId: rahulDas.id, items: [{ productNameOrId: "Basmati Rice", quantity: 5 }], paymentAmount: 0 }
    );
    expect(orderReplayAttempt.status).toBe("needs_clarification");
    expect(await listOrders(TEST_SHOP.id)).toHaveLength(0);

    // 3. Ambiguous customer reference ("Rahul") still triggers clarification even with prior Rahul Das history
    const ambigPay = await execPaymentRecord(
      { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, role: "owner" as const,
        conversationId: conv.id,
        messageId: randomUUID(),
        userMessage: "Record ₹200 from Rahul",
      },
      { customerNameOrId: "Rahul", amount: 200, method: "cash" }
    );
    expect(ambigPay.status).toBe("needs_clarification");
    expect(ambigPay.summary).toContain(rahulDas.name);
    expect(ambigPay.summary).toContain(rahulSen.name);
  });
});
