import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  appendChatMessage,
  createCustomer,
  createOrderTransaction,
  createProduct,
  getOrCreateConversation,
  listCustomers,
  listOrders,
  listPayments,
  recordPayment,
} from "@/lib/db/repository";
import { getOrCreateShopDataset } from "@/lib/db/local-store";
import { setCustomerOpeningBalance } from "@/lib/db/erp-repository";
import {
  execCustomerAdvanceGet,
  execCustomerLedgerGet,
  execCustomerUpdate,
} from "@/lib/ai/tools";
import type { Shop } from "@/lib/types";

const SHOP_A: Shop = {
  id: "aaaa1111-1111-4111-8111-111111111111",
  name: "Phase2 Shop A",
  slug: "phase2-shop-a",
  owner_id: "1111aaaa-1111-4111-8111-111111111111",
  phone: "9000000001",
  address: "Kolkata",
  currency: "INR",
  geniffy_space_id: "space_p2_a",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const SHOP_B: Shop = {
  id: "bbbb2222-2222-4222-8222-222222222222",
  name: "Phase2 Shop B",
  slug: "phase2-shop-b",
  owner_id: "2222bbbb-2222-4222-8222-222222222222",
  phone: "9000000002",
  address: "Howrah",
  currency: "INR",
  geniffy_space_id: "space_p2_b",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

describe("Phase 2 Batch 1: Customer Ledger, Advance & Update", () => {
  beforeEach(() => {
    const dsA = getOrCreateShopDataset(SHOP_A.id);
    dsA.customers = [];
    dsA.products = [];
    dsA.orders = [];
    dsA.orderItems = [];
    dsA.invoices = [];
    dsA.invoiceItems = [];
    dsA.payments = [];
    dsA.customerLedger = [];
    dsA.activityLogs = [];
    dsA.conversations = [];
    dsA.chatMessages = [];

    const dsB = getOrCreateShopDataset(SHOP_B.id);
    dsB.customers = [];
    dsB.products = [];
    dsB.orders = [];
    dsB.invoices = [];
    dsB.payments = [];
    dsB.customerLedger = [];
  });

  it("1-7. Supports UUID & exact-name lookup, rejects ambiguity/unknown/cross-shop, and retrieves ledger & advance", async () => {
    const prod = await createProduct(SHOP_A.id, { name: "Basmati Rice", unit: "kg", price: 100, stockQty: 50 });
    const rahulDas = await createCustomer(SHOP_A.id, { name: "Rahul Das", phone: "9876543210" });
    const rahulSen = await createCustomer(SHOP_A.id, { name: "Rahul Sen", phone: "9876543211" });
    const shopBCust = await createCustomer(SHOP_B.id, { name: "Secret Buyer B", phone: "9111111111" });

    // Seed opening advance on Rahul Das, then an order & partial payment
    await setCustomerOpeningBalance(SHOP_A.id, rahulDas.id, {
      type: "advance",
      amount: 150,
      idempotencyKey: `p2-ob-${randomUUID()}`,
    });
    await createOrderTransaction({
      shopId: SHOP_A.id,
      customerId: rahulDas.id,
      items: [{ productId: prod.id, quantity: 5 }],
      paymentAmount: 0,
      idempotencyKey: `p2-ord-${randomUUID()}`,
    });
    await recordPayment({
      shopId: SHOP_A.id,
      customerId: rahulDas.id,
      amount: 200,
      method: "cash",
      idempotencyKey: `p2-pay-${randomUUID()}`,
    });

    const ctx = { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const, messageId: randomUUID() };

    // 1. Lookup by UUID (ledger & advance)
    const ledgerById = await execCustomerLedgerGet(ctx, { customerNameOrId: rahulDas.id });
    expect(ledgerById.status).toBe("success");
    expect((ledgerById.data?.entries as unknown[]).length).toBeGreaterThanOrEqual(3);

    const advById = await execCustomerAdvanceGet(ctx, { query: rahulDas.id });
    expect(advById.status).toBe("success");
    expect(advById.summary).toContain("Rahul Das");

    // 2. Lookup by exact name
    const ledgerByName = await execCustomerLedgerGet(ctx, { customerNameOrId: "Rahul Das" });
    expect(ledgerByName.status).toBe("success");
    expect(ledgerByName.summary).toContain("Rahul Das");

    // 3. Ambiguous customer name -> needs_clarification (never silently picks first)
    const ambigLedger = await execCustomerLedgerGet(ctx, { customerNameOrId: "Rahul" });
    expect(ambigLedger.status).toBe("needs_clarification");
    expect(ambigLedger.summary).toContain("Rahul Das");
    expect(ambigLedger.summary).toContain("Rahul Sen");

    const ambigAdv = await execCustomerAdvanceGet(ctx, { query: "Rahul" });
    expect(ambigAdv.status).toBe("needs_clarification");

    // 4. Unknown customer -> error
    const unknownLedger = await execCustomerLedgerGet(ctx, { customerNameOrId: "NonExistent Person" });
    expect(unknownLedger.status).toBe("error");

    // 5. Cross-shop customer access rejection
    const crossShopLedger = await execCustomerLedgerGet(ctx, { customerNameOrId: shopBCust.id });
    expect(crossShopLedger.status).toBe("error");
    const crossShopAdv = await execCustomerAdvanceGet(ctx, { query: shopBCust.id });
    expect(crossShopAdv.status).toBe("error");
    expect(rahulSen.id).toBeTruthy();
  });

  it("8-12. Validates customer_update, blocks history-only/ambiguous/invalid updates, and preserves financial records", async () => {
    const prod = await createProduct(SHOP_A.id, { name: "Sugar", unit: "kg", price: 50, stockQty: 20 });
    const rahulDas = await createCustomer(SHOP_A.id, { name: "Rahul Das" });
    const priya = await createCustomer(SHOP_A.id, { name: "Priya Roy", phone: "9000011111" });
    const shopBCust = await createCustomer(SHOP_B.id, { name: "Shop B Customer" });

    await createOrderTransaction({
      shopId: SHOP_A.id,
      customerId: rahulDas.id,
      items: [{ productId: prod.id, quantity: 4 }],
      paymentAmount: 50,
      idempotencyKey: `p2-upd-ord-${randomUUID()}`,
    });

    // 8. Successful customer update (name, phone, address)
    const okUpdate = await execCustomerUpdate(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Actually Rahul Das's name is Rahul Dey, phone 9876500000 and he lives in Makardah.",
      },
      {
        customerNameOrId: rahulDas.id,
        name: "Rahul Dey",
        phone: "9876500000",
        address: "Makardah",
      }
    );
    expect(okUpdate.status).toBe("success");
    const customersAfter = await listCustomers(SHOP_A.id);
    expect(customersAfter).toHaveLength(2); // no duplicate created
    const updated = customersAfter.find((c) => c.id === rahulDas.id)!;
    expect(updated.name).toBe("Rahul Dey");
    expect(updated.phone).toBe("9876500000");
    expect(updated.address).toBe("Makardah");

    // 9. Missing or invalid update fields
    const emptyPatch = await execCustomerUpdate(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Update Rahul Dey",
      },
      { customerNameOrId: "Rahul Dey" }
    );
    expect(emptyPatch.status).toBe("needs_clarification");

    await expect(
      execCustomerUpdate(
        { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
          messageId: randomUUID(),
          userMessage: "Set Priya Roy email to bad-email",
        },
        { customerNameOrId: priya.id, email: "bad-email" }
      )
    ).rejects.toThrow();

    // 10. Unauthorized / speculative / duplicate-name / cross-shop update
    const questionAttempt = await execCustomerUpdate(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Should I change Priya Roy's phone to 9999999999?",
      },
      { customerNameOrId: priya.id, phone: "9999999999" }
    );
    expect(questionAttempt.status).toBe("needs_clarification");

    const dupNameAttempt = await execCustomerUpdate(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Rename Rahul Dey to Priya Roy",
      },
      { customerNameOrId: rahulDas.id, name: "Priya Roy" }
    );
    expect(dupNameAttempt.status).toBe("needs_clarification");

    const crossShopUpdate = await execCustomerUpdate(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Update Shop B Customer phone to 9888888888",
      },
      { customerNameOrId: shopBCust.id, phone: "9888888888" }
    );
    expect(crossShopUpdate.status).toBe("error");

    // 11. Previous conversation history CANNOT authorize an update (pronoun "his")
    const conv = await getOrCreateConversation(SHOP_A.id, SHOP_A.owner_id);
    await appendChatMessage(SHOP_A.id, conv.id, "user", "Show Priya Roy's details");
    await appendChatMessage(SHOP_A.id, conv.id, "assistant", "Priya Roy phone is 9000011111.");
    const historyOnlyAttempt = await execCustomerUpdate(
      { shop: SHOP_A, userId: SHOP_A.owner_id, role: "owner" as const,
        conversationId: conv.id,
        messageId: randomUUID(),
        userMessage: "Change her phone to 9123456789",
      },
      { customerNameOrId: priya.id, phone: "9123456789" }
    );
    expect(historyOnlyAttempt.status).toBe("needs_clarification");
    expect((await listCustomers(SHOP_A.id)).find((c) => c.id === priya.id)?.phone).toBe("9000011111");

    // 12. No unintended financial changes
    expect(await listOrders(SHOP_A.id)).toHaveLength(1);
    expect(await listPayments(SHOP_A.id)).toHaveLength(1);
    expect((await listCustomers(SHOP_A.id)).find((c) => c.id === rahulDas.id)?.outstanding_balance).toBe(150);
  });
});
