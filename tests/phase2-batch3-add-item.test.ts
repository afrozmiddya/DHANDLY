import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addOrderItem,
  appendChatMessage,
  createCustomer,
  createOrderTransaction,
  createProduct,
  getOrCreateConversation,
  listCustomers,
  listInvoices,
  listProducts,
} from "@/lib/db/repository";
import { getOrCreateShopDataset } from "@/lib/db/local-store";
import { cancelInvoice, createStandaloneInvoice } from "@/lib/db/erp-repository";
import { execOrderAddItem } from "@/lib/ai/tools";
import type { Shop } from "@/lib/types";

const SHOP_A: Shop = {
  id: "aaaa1111-1111-4111-8111-111111111111",
  name: "AddItem Shop A",
  slug: "additem-shop-a",
  owner_id: "1111aaaa-1111-4111-8111-111111111111",
  phone: "9000000001",
  address: "Kolkata",
  currency: "INR",
  geniffy_space_id: "space_additem_a",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const SHOP_B: Shop = {
  id: "bbbb2222-2222-4222-8222-222222222222",
  name: "AddItem Shop B",
  slug: "additem-shop-b",
  owner_id: "2222bbbb-2222-4222-8222-222222222222",
  phone: "9000000002",
  address: "Howrah",
  currency: "INR",
  geniffy_space_id: "space_additem_b",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

describe("Phase 2 Batch 3: Add Items to Existing Orders", () => {
  beforeEach(() => {
    for (const shopId of [SHOP_A.id, SHOP_B.id]) {
      const ds = getOrCreateShopDataset(shopId);
      ds.customers = [];
      ds.products = [];
      ds.orders = [];
      ds.orderItems = [];
      ds.invoices = [];
      ds.invoiceItems = [];
      ds.payments = [];
      ds.stockMovements = [];
      ds.customerLedger = [];
      ds.activityLogs = [];
      ds.conversations = [];
      ds.chatMessages = [];
      ds.idempotencyKeys.clear();
      ds.idempotencyMeta.clear();
    }
  });

  it("adds items atomically, recalculates GST/discount/charges/partial-payment/advance, and supports replay + conflict", async () => {
    const ds = getOrCreateShopDataset(SHOP_A.id);
    const rice = await createProduct(SHOP_A.id, { name: "Basmati Rice", unit: "kg", price: 100, stockQty: 20 });
    const oil = await createProduct(SHOP_A.id, { name: "Mustard Oil", unit: "L", price: 200, stockQty: 15 });
    ds.products.find((p) => p.id === oil.id)!.tax_rate = 5;
    const rahul = await createCustomer(SHOP_A.id, { name: "Rahul Das" });

    // Create ERP invoice with 10% item discount on rice (1000 -> 900), ₹50 additional charges, ₹100 advance, ₹200 paid -> total 950
    const created = (await createStandaloneInvoice({
      shopId: SHOP_A.id,
      customerId: rahul.id,
      items: [{ productId: rice.id, quantity: 10, discountPercent: 10 }],
      additionalCharges: 50,
      useAdvance: false,
      immediatePayment: 200,
    })) as { invoice: { id: string; invoice_number: string; total_amount: number } };
    expect(created.invoice.total_amount).toBe(950);

    const msgId = randomUUID();
    // Add 2 L Mustard Oil (200 * 2 + 5% GST = 420 -> new total = 1370)
    const add1 = await execOrderAddItem(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: msgId,
        userMessage: `Add 2 litres Mustard Oil to invoice ${created.invoice.invoice_number}.`,
      },
      {
        invoiceNumberOrId: created.invoice.invoice_number,
        productNameOrId: "Mustard Oil",
        quantity: 2,
      }
    );
    expect(add1.status).toBe("success");
    expect((add1.data as { newTotal: number }).newTotal).toBe(1370);
    expect((await listProducts(SHOP_A.id)).find((p) => p.id === oil.id)?.stock_qty).toBe(13);

    const invAfter = (await listInvoices(SHOP_A.id))[0];
    expect(invAfter.total_amount).toBe(1370);
    expect(invAfter.paid_amount).toBe(200);
    expect(invAfter.additional_charges).toBe(50);
    expect(invAfter.status).toBe("partial");
    expect((await listCustomers(SHOP_A.id))[0].outstanding_balance).toBe(1170);
    expect(ds.stockMovements.some((m) => m.product_id === oil.id && m.quantity_delta === -2)).toBe(true);
    const logsAfterFirst = ds.activityLogs.length;

    // Same messageId replay -> no double stock deduction or duplicate activity log
    const addReplay = await execOrderAddItem(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: msgId,
        userMessage: `Add 2 litres Mustard Oil to invoice ${created.invoice.invoice_number}.`,
      },
      {
        invoiceNumberOrId: created.invoice.invoice_number,
        productNameOrId: "Mustard Oil",
        quantity: 2,
      }
    );
    expect(addReplay.status).toBe("success");
    expect((await listProducts(SHOP_A.id)).find((p) => p.id === oil.id)?.stock_qty).toBe(13);
    expect(ds.activityLogs.length).toBe(logsAfterFirst);

    // Same messageId conflicting quantity -> error (Idempotency conflict)
    const addConflict = await execOrderAddItem(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: msgId,
        userMessage: `Add 5 litres Mustard Oil to invoice ${created.invoice.invoice_number}.`,
      },
      {
        invoiceNumberOrId: created.invoice.invoice_number,
        productNameOrId: "Mustard Oil",
        quantity: 5,
      }
    );
    expect(addConflict.status).toBe("error");
    expect(addConflict.summary).toMatch(/Idempotency conflict/i);
  });

  it("blocks missing/ambiguous/wrong-customer/cross-shop/insufficient-stock/cancelled/history-only additions", async () => {
    const prod = await createProduct(SHOP_A.id, { name: "Biscuits", unit: "pack", price: 20, stockQty: 5 });
    const prodB = await createProduct(SHOP_B.id, { name: "Shop B Oil", unit: "L", price: 100, stockQty: 10 });
    const rahul = await createCustomer(SHOP_A.id, { name: "Rahul Das" });
    const priya = await createCustomer(SHOP_A.id, { name: "Priya Roy" });

    const ord1 = await createOrderTransaction({
      shopId: SHOP_A.id,
      customerId: priya.id,
      items: [{ productId: prod.id, quantity: 1 }],
      idempotencyKey: `ord-p1-${randomUUID()}`,
    });
    const ord2 = await createOrderTransaction({
      shopId: SHOP_A.id,
      customerId: priya.id,
      items: [{ productId: prod.id, quantity: 1 }],
      idempotencyKey: `ord-p2-${randomUUID()}`,
    });

    // Missing invoice/customer identification
    const missingRef = await execOrderAddItem(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Add 2 packs Biscuits to the order.",
      },
      { productNameOrId: "Biscuits", quantity: 2 }
    );
    expect(missingRef.status).toBe("needs_clarification");

    // Ambiguous customer invoices (Priya has 2 active orders, never picks first)
    const ambigInv = await execOrderAddItem(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Add 2 packs Biscuits to Priya Roy's order.",
      },
      { customerNameOrId: priya.id, productNameOrId: "Biscuits", quantity: 2 }
    );
    expect(ambigInv.status).toBe("needs_clarification");
    expect(ambigInv.summary).toContain(ord1.invoiceNumber);
    expect(ambigInv.summary).toContain(ord2.invoiceNumber);

    // Wrong customer
    const wrongCust = await execOrderAddItem(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: `Add 1 pack Biscuits to Rahul Das's invoice ${ord1.invoiceNumber}`,
      },
      { customerNameOrId: rahul.id, invoiceNumberOrId: ord1.invoiceNumber, productNameOrId: "Biscuits", quantity: 1 }
    );
    expect(wrongCust.status).toBe("error");

    // Cross-shop invoice & product rejection
    const crossInv = await execOrderAddItem(
      { shop: SHOP_B, userId: SHOP_B.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: `Add 1 Shop B Oil to invoice ${ord1.invoiceNumber}`,
      },
      { invoiceNumberOrId: ord1.invoiceNumber, productNameOrId: prodB.id, quantity: 1 }
    );
    expect(crossInv.status).toBe("error");

    await expect(
      addOrderItem({
        shopId: SHOP_A.id,
        orderId: ord1.orderId,
        productId: prodB.id,
        quantity: 1,
        idempotencyKey: `cross-prod-${randomUUID()}`,
      })
    ).rejects.toThrow(/not found/i);

    // Insufficient stock
    const lowStock = await execOrderAddItem(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: `Add 100 packs Biscuits to invoice ${ord1.invoiceNumber}`,
      },
      { invoiceNumberOrId: ord1.invoiceNumber, productNameOrId: "Biscuits", quantity: 100 }
    );
    expect(lowStock.status).toBe("error");
    expect(lowStock.summary).toMatch(/Insufficient stock/i);

    // Cancelled invoice rejection
    await cancelInvoice(SHOP_A.id, ord1.invoiceId, "Cancelled for test", SHOP_A.owner_id, `can-${randomUUID()}`);
    const afterCancel = await execOrderAddItem(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: `Add 1 pack Biscuits to invoice ${ord1.invoiceNumber}`,
      },
      { invoiceNumberOrId: ord1.invoiceNumber, productNameOrId: "Biscuits", quantity: 1 }
    );
    expect(afterCancel.status).toBe("error");
    expect(afterCancel.summary).toMatch(/cancelled/i);

    // History-only authorization rejection ("Add 2 packs Biscuits to the order we just created.")
    const conv = await getOrCreateConversation(SHOP_A.id, SHOP_A.owner_id);
    await appendChatMessage(SHOP_A.id, conv.id, "user", `Created ${ord2.invoiceNumber} for Priya Roy`);
    const historyOnly = await execOrderAddItem(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        conversationId: conv.id,
        messageId: randomUUID(),
        userMessage: "Add 2 packs Biscuits to the order we just created.",
      },
      { invoiceNumberOrId: ord2.invoiceNumber, productNameOrId: "Biscuits", quantity: 2 }
    );
    expect(historyOnly.status).toBe("needs_clarification");
  });
});
