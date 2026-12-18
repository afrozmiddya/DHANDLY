import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  appendChatMessage,
  createCustomer,
  createOrderTransaction,
  createProduct,
  getOrCreateConversation,
  listCustomers,
  listInvoices,
  listOrders,
  listProducts,
} from "@/lib/db/repository";
import { getOrCreateShopDataset } from "@/lib/db/local-store";
import { execInvoiceCancel } from "@/lib/ai/tools";
import type { Shop } from "@/lib/types";

const SHOP_A: Shop = {
  id: "aaaa1111-1111-4111-8111-111111111111",
  name: "Cancel Shop A",
  slug: "cancel-shop-a",
  owner_id: "1111aaaa-1111-4111-8111-111111111111",
  phone: "9000000001",
  address: "Kolkata",
  currency: "INR",
  geniffy_space_id: "space_cancel_a",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const SHOP_B: Shop = {
  id: "bbbb2222-2222-4222-8222-222222222222",
  name: "Cancel Shop B",
  slug: "cancel-shop-b",
  owner_id: "2222bbbb-2222-4222-8222-222222222222",
  phone: "9000000002",
  address: "Howrah",
  currency: "INR",
  geniffy_space_id: "space_cancel_b",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

describe("Phase 2 Batch 2: Safe Order / Invoice Cancellation", () => {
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

  it("cancels explicitly identified invoice, restores stock & ledger, preserves audit, and supports idempotent replay + conflict", async () => {
    const prod = await createProduct(SHOP_A.id, { name: "Basmati Rice", unit: "kg", price: 100, stockQty: 20 });
    const cust = await createCustomer(SHOP_A.id, { name: "Rahul Das" });
    const ord = await createOrderTransaction({
      shopId: SHOP_A.id,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 4 }],
      paymentAmount: 0,
      idempotencyKey: `base-ord-${randomUUID()}`,
    });

    expect((await listProducts(SHOP_A.id))[0].stock_qty).toBe(16);
    expect((await listCustomers(SHOP_A.id))[0].outstanding_balance).toBe(400);

    const ds = getOrCreateShopDataset(SHOP_A.id);
    const msgId = randomUUID();

    // Valid explicit cancellation by invoice number
    const res1 = await execInvoiceCancel(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: msgId,
        userMessage: `Cancel invoice ${ord.invoiceNumber}.`,
      },
      { invoiceNumberOrId: ord.invoiceNumber, reason: "Entered by mistake" }
    );
    expect(res1.status).toBe("success");
    expect((await listProducts(SHOP_A.id))[0].stock_qty).toBe(20);
    expect((await listCustomers(SHOP_A.id))[0].outstanding_balance).toBe(0);
    expect((await listInvoices(SHOP_A.id))[0].status).toBe("cancelled");
    expect((await listOrders(SHOP_A.id))[0].status).toBe("cancelled");

    // Audit history preserved: invoice still exists, stock movement & ledger cancellation entry recorded
    expect(ds.invoices).toHaveLength(1);
    expect(ds.stockMovements.some((m) => m.reference_type === "invoice_cancellation")).toBe(true);
    expect(ds.customerLedger.some((l) => l.entry_type === "invoice_cancellation" && l.credit === 400)).toBe(true);
    const logsAfterFirst = ds.activityLogs.length;

    // Replay with same messageId -> idempotentReplay, no double stock or duplicate activity log
    const resReplay = await execInvoiceCancel(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: msgId,
        userMessage: `Cancel invoice ${ord.invoiceNumber}.`,
      },
      { invoiceNumberOrId: ord.invoiceNumber, reason: "Entered by mistake" }
    );
    expect(resReplay.status).toBe("success");
    expect((await listProducts(SHOP_A.id))[0].stock_qty).toBe(20);
    expect(ds.activityLogs.length).toBe(logsAfterFirst);

    // Conflicting payload with same messageId -> error (CONFLICT)
    const resConflict = await execInvoiceCancel(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: msgId,
        userMessage: `Cancel invoice ${ord.invoiceNumber}.`,
      },
      { invoiceNumberOrId: ord.invoiceNumber, reason: "Different reason" }
    );
    expect(resConflict.status).toBe("error");
    expect(resConflict.summary).toMatch(/Idempotency conflict/i);

    // Already-cancelled invoice with a NEW messageId -> rejected
    const resAlready = await execInvoiceCancel(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: `Cancel invoice ${ord.invoiceNumber}.`,
      },
      { invoiceNumberOrId: ord.invoiceNumber, reason: "Cancel again" }
    );
    expect(resAlready.status).toBe("error");
    expect(resAlready.summary).toMatch(/already cancelled/i);
  });

  it("blocks missing/ambiguous/wrong-customer/cross-shop/question/history-only cancellations", async () => {
    const prod = await createProduct(SHOP_A.id, { name: "Sugar", unit: "kg", price: 50, stockQty: 50 });
    const rahulDas = await createCustomer(SHOP_A.id, { name: "Rahul Das" });
    const rahulSen = await createCustomer(SHOP_A.id, { name: "Rahul Sen" });
    const priya = await createCustomer(SHOP_A.id, { name: "Priya Roy" });

    const inv1 = await createOrderTransaction({
      shopId: SHOP_A.id,
      customerId: priya.id,
      items: [{ productId: prod.id, quantity: 2 }],
      idempotencyKey: `ord-p1-${randomUUID()}`,
    });
    const inv2 = await createOrderTransaction({
      shopId: SHOP_A.id,
      customerId: priya.id,
      items: [{ productId: prod.id, quantity: 3 }],
      idempotencyKey: `ord-p2-${randomUUID()}`,
    });

    // Missing identification ("I created this invoice by mistake. Cancel it.")
    const missingRef = await execInvoiceCancel(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "I created this invoice by mistake. Cancel it.",
      },
      {}
    );
    expect(missingRef.status).toBe("needs_clarification");

    // Ambiguous customer ("Rahul")
    const ambigCust = await execInvoiceCancel(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Cancel Rahul's latest invoice.",
      },
      { customerNameOrId: "Rahul" }
    );
    expect(ambigCust.status).toBe("needs_clarification");
    expect(rahulSen.id).toBeTruthy();

    // Ambiguous invoice (Priya has 2 active invoices, never picks first!)
    const ambigInv = await execInvoiceCancel(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Cancel Priya Roy's latest invoice.",
      },
      { customerNameOrId: priya.id }
    );
    expect(ambigInv.status).toBe("needs_clarification");
    expect(ambigInv.summary).toContain(inv1.invoiceNumber);
    expect(ambigInv.summary).toContain(inv2.invoiceNumber);

    // Wrong customer (Priya's invoice requested under Rahul Das)
    const wrongCust = await execInvoiceCancel(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: `Cancel Rahul Das's invoice ${inv1.invoiceNumber}`,
      },
      { customerNameOrId: rahulDas.id, invoiceNumberOrId: inv1.invoiceNumber }
    );
    expect(wrongCust.status).toBe("error");

    // Cross-shop rejection (Shop B trying to cancel Shop A's invoice)
    const crossShop = await execInvoiceCancel(
      { shop: SHOP_B, userId: SHOP_B.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: `Cancel invoice ${inv1.invoiceNumber}`,
      },
      { invoiceNumberOrId: inv1.invoiceNumber }
    );
    expect(crossShop.status).toBe("error");

    // Question / hypothetical must not cancel
    const questionRes = await execInvoiceCancel(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: `Should I cancel invoice ${inv1.invoiceNumber}?`,
      },
      { invoiceNumberOrId: inv1.invoiceNumber }
    );
    expect(questionRes.status).toBe("needs_clarification");

    const hypotheticalRes = await execInvoiceCancel(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: `What if we cancel invoice ${inv1.invoiceNumber}`,
      },
      { invoiceNumberOrId: inv1.invoiceNumber }
    );
    expect(hypotheticalRes.status).toBe("needs_clarification");

    // Historical conversation messages alone cannot authorize cancellation
    const conv = await getOrCreateConversation(SHOP_A.id, SHOP_A.owner_id);
    await appendChatMessage(SHOP_A.id, conv.id, "user", `Show ${inv1.invoiceNumber} for Priya Roy`);
    await appendChatMessage(SHOP_A.id, conv.id, "assistant", `Invoice ${inv1.invoiceNumber} is ₹100.`);
    const historyOnly = await execInvoiceCancel(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        conversationId: conv.id,
        messageId: randomUUID(),
        userMessage: "Cancel it.",
      },
      { invoiceNumberOrId: inv1.invoiceNumber }
    );
    expect(historyOnly.status).toBe("needs_clarification");
    expect((await listInvoices(SHOP_A.id)).every((i) => i.status !== "cancelled")).toBe(true);
  });
});
