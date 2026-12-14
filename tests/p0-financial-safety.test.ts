import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createCustomer,
  createOrderTransaction,
  createProduct,
  listInvoices,
  listOrders,
  listPayments,
  listProducts,
  recordPayment,
} from "@/lib/db/repository";
import { listCustomerLedger, listReturns } from "@/lib/db/erp-repository";
import {
  execOrderCorrect,
  execOrderCreate,
  execPaymentRecord,
  execProductUpdate,
  execReturnCreate,
} from "@/lib/ai/tools";
import type { Shop } from "@/lib/types";

let TEST_SHOP: Shop;

describe("Phase 1 P0 Financial Safety Remediation", () => {
  beforeEach(() => {
    const id = randomUUID();
    TEST_SHOP = {
      id,
      name: "Phase1 Safety Test Shop",
      slug: `phase1-safety-${id.slice(0, 8)}`,
      owner_id: "00000000-0000-4000-8000-000000000001",
      phone: null,
      address: null,
      currency: "INR",
      geniffy_space_id: `shop_${id}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  });

  it("1A: concurrent identical recordPayment calls with same idempotencyKey create exactly one payment", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Concurrent Payer", phone: "9876500001" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 120, stockQty: 50 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 5 }],
      paymentAmount: 0,
    });

    const idemKey = "pay-idem-concurrent-001";
    const [r1, r2] = await Promise.all([
      recordPayment({ shopId: TEST_SHOP.id, customerId: cust.id, amount: 200, method: "cash", idempotencyKey: idemKey }),
      recordPayment({ shopId: TEST_SHOP.id, customerId: cust.id, amount: 200, method: "cash", idempotencyKey: idemKey }),
    ]);

    expect(r1.payment.id).toBe(r2.payment.id);
    expect(r1.customerOutstanding).toBe(400);
    expect(r2.customerOutstanding).toBe(400);

    const payments = (await listPayments(TEST_SHOP.id)).filter((p) => p.customer_id === cust.id);
    expect(payments).toHaveLength(1);
    expect(payments[0].amount).toBe(200);
  });

  it("1B: blocks ambiguous, reversed-direction, speculative, and missing-amount payment mutations", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Edge Finance Buyer", phone: "9876500010" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Soap", unit: "unit", price: 40, stockQty: 20 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 11 }], // ₹440
      paymentAmount: 0,
    });

    const blockedPrompts = [
      "He paid me, not the other way around.",
      "He paid me.",
      "I made a mistake.",
      "I think he paid yesterday.",
      "Maybe Edge Finance Buyer gave me 440.",
      "Edge Finance Buyer paid me.",
    ];

    for (const userMessage of blockedPrompts) {
      const res = await execPaymentRecord(
        { shop: TEST_SHOP, userId: TEST_SHOP.owner_id, userMessage },
        { customerNameOrId: "Edge Finance Buyer", amount: 440, method: "cash" }
      );
      expect(res.status).toBe("needs_clarification");
    }

    const payments = (await listPayments(TEST_SHOP.id)).filter((p) => p.customer_id === cust.id);
    expect(payments).toHaveLength(0);
  });

  it("1B: blocks order_create when user intends an order correction or return", async () => {
    await createCustomer(TEST_SHOP.id, { name: "Rahul Das", phone: "9876500002" });
    await createProduct(TEST_SHOP.id, { name: "Mustard Oil", unit: "litre", price: 180, stockQty: 100 });

    const res = await execOrderCreate(
      {
        shop: TEST_SHOP,
        userId: TEST_SHOP.owner_id,
        userMessage: "By mistake, I put an order of 10L mustard oil for Rahul Das, but he only ordered 1L.",
      },
      {
        customerNameOrId: "Rahul Das",
        items: [{ productNameOrId: "Mustard Oil", quantity: 1 }],
        paymentAmount: 0,
      }
    );

    expect(res.status).toBe("needs_clarification");
    expect(await listOrders(TEST_SHOP.id)).toHaveLength(0);
  });

  it("1C: blocks product_update from substituting for order correction or product return", async () => {
    await createProduct(TEST_SHOP.id, { name: "Mustard Oil", unit: "litre", price: 180, stockQty: 90 });

    const res1 = await execProductUpdate(
      {
        shop: TEST_SHOP,
        userId: TEST_SHOP.owner_id,
        userMessage: "By mistake, I put an order of 10L mustard oil, but he only ordered 1L.",
      },
      { productNameOrId: "Mustard Oil", addStock: 9 }
    );
    expect(res1.status).toBe("error");

    const res2 = await execProductUpdate(
      {
        shop: TEST_SHOP,
        userId: TEST_SHOP.owner_id,
        userMessage: "Edge Finance Buyer returned 1 kg Mustard Oil.",
      },
      { productNameOrId: "Mustard Oil", addStock: 1 }
    );
    expect(res2.status).toBe("error");

    const prods = await listProducts(TEST_SHOP.id);
    expect(prods[0].stock_qty).toBe(90);
  });

  it("1C: execOrderCorrect atomically updates order, invoice, stock, and customer ledger", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Rahul Das", phone: "9876500003" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Mustard Oil", unit: "litre", price: 180, stockQty: 100 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 10 }],
      paymentAmount: 0,
    });

    const corr = await execOrderCorrect(
      {
        shop: TEST_SHOP,
        userId: TEST_SHOP.owner_id,
        userMessage: "By mistake, I put an order of 10L mustard oil for Rahul Das, but he only ordered 1L.",
      },
      { customerNameOrId: "Rahul Das", productNameOrId: "Mustard Oil", newQuantity: 1 }
    );

    expect(corr.status).toBe("success");
    const orders = await listOrders(TEST_SHOP.id, cust.id);
    expect(orders[0].total_amount).toBe(180);

    const invoices = await listInvoices(TEST_SHOP.id);
    expect(invoices[0].total_amount).toBe(180);

    const prods = await listProducts(TEST_SHOP.id);
    expect(prods[0].stock_qty).toBe(99);

    const ledger = await listCustomerLedger(TEST_SHOP.id, cust.id);
    expect(ledger.some((e) => e.credit === 1620)).toBe(true);
  });

  it("1C: execReturnCreate atomically creates return record, restores stock, and credits customer", async () => {
    const cust = await createCustomer(TEST_SHOP.id, { name: "Return Buyer", phone: "9876500004" });
    const prod = await createProduct(TEST_SHOP.id, { name: "Basmati Rice", unit: "kg", price: 120, stockQty: 50 });
    await createOrderTransaction({
      shopId: TEST_SHOP.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 5 }],
      paymentAmount: 200,
    });

    const ret = await execReturnCreate(
      {
        shop: TEST_SHOP,
        userId: TEST_SHOP.owner_id,
        userMessage: "Return Buyer returned 1 kg Basmati Rice.",
      },
      { customerNameOrId: "Return Buyer", productNameOrId: "Basmati Rice", quantity: 1 }
    );

    expect(ret.status).toBe("success");
    const returns = await listReturns(TEST_SHOP.id, cust.id);
    expect(returns).toHaveLength(1);
    expect(returns[0].total_amount).toBe(120);

    const prods = await listProducts(TEST_SHOP.id);
    expect(prods[0].stock_qty).toBe(46); // 50 - 5 + 1
  });
});
