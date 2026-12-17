import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DEMO_SHOP_ID, DEMO_USER_ID, getOrCreateShopDataset, resetLocalDemoStore } from "@/lib/db/local-store";
import { runBusinessAssistantTurn } from "@/lib/ai/engine";
import { claimPendingConfirmation, finalizePendingConfirmation } from "@/lib/ai/confirmations";
import { execOrderCreate } from "@/lib/ai/tools";
import {
  correctCustomerPaymentMemory,
  retrieveScopedMemory,
  saveCustomerMemory,
} from "@/lib/geniffy/memory";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env");
  } catch { }
}

const shouldRun = process.env.LIVE_VERIFY === "true";

describe.skipIf(!shouldRun)("Live Gemini + Geniffy End-to-End Verification", () => {
  it("executes Rahul order via live Gemini tool calling and recalls in a separate session via live Geniffy", async () => {
    (globalThis as { __dhandlySupabaseSchemaMissing?: boolean }).__dhandlySupabaseSchemaMissing = true;
    resetLocalDemoStore();
    const ds = getOrCreateShopDataset(DEMO_SHOP_ID);
    ds.shop.geniffy_space_id = `dhandly_e2e_${Date.now()}`;

    // Turn 1: Live Gemini + tool execution + live Geniffy save
    const turn1 = await runBusinessAssistantTurn({
      shop: ds.shop,
      userId: DEMO_USER_ID,
      role: "owner" as const,
      messageId: randomUUID(),
      message: "Rahul ordered 5 kg rice and 2 kg sugar. He paid ₹500.",
    });

    expect(turn1.actions.some((a) => a.tool === "order.create" && a.status === "needs_confirmation")).toBe(true);
    expect(turn1.pendingConfirmation?.token).toBeTruthy();

    // Confirm pending order just like POST /api/chat confirmAction
    const claimed = await claimPendingConfirmation({
      shopId: ds.shop.id,
      userId: DEMO_USER_ID,
      conversationId: turn1.conversationId,
      token: turn1.pendingConfirmation!.token,
    });
    let savedCount = 0;
    const confirmed = await execOrderCreate(
      {
        shop: ds.shop,
        userId: DEMO_USER_ID,
        role: "owner",
        conversationId: turn1.conversationId,
        userMessage: "Rahul ordered 5 kg rice and 2 kg sugar. He paid ₹500.",
        requireConfirmation: false,
        onMemorySaved: () => {
          savedCount += 1;
        },
      },
      { ...claimed.validatedArgs, idempotencyKey: `live-confirm-${claimed.token}` }
    );
    await finalizePendingConfirmation({
      shopId: ds.shop.id,
      token: claimed.token,
      status: confirmed.status === "success" ? "confirmed" : "failed",
    });
    expect(confirmed.status).toBe("success");
    expect(savedCount).toBeGreaterThanOrEqual(1);

    // Wait briefly for Geniffy indexing
    await new Promise((r) => setTimeout(r, 2500));

    // Turn 2: Completely separate conversation session
    const turn2 = await runBusinessAssistantTurn({
      shop: ds.shop,
      userId: DEMO_USER_ID,
      role: "owner" as const,
      messageId: randomUUID(),
      message: "Rahul wants the same order as last time, plus 2 kg atta.",
    });

    expect(turn2.conversationId).not.toBe(turn1.conversationId);
    expect(turn2.memoryContext.used).toBe(true);
    expect(turn2.memoryContext.provider).toBe("geniffy");
    expect(turn2.actions.some((a) => a.tool === "order.repeat")).toBe(true);
    const repeatAction = turn2.actions.find((a) => a.tool === "order.repeat");
    expect(repeatAction?.data?.draftTotal).toBe(590);
  }, 45000);

  it("isolates memories across two customers and two shops in live Geniffy", async () => {
    const shopA = `dhandly_iso_a_${Date.now()}`;
    const shopB = `dhandly_iso_b_${Date.now()}`;

    await saveCustomerMemory({
      shopId: "shop-a",
      spaceId: shopA,
      customerId: "cust-rahul",
      customerName: "Rahul",
      entityType: "order",
      entityId: "o1",
      summary: "Ordered 5 kg Basmati Rice. Secret-A-Rahul.",
    });
    await saveCustomerMemory({
      shopId: "shop-a",
      spaceId: shopA,
      customerId: "cust-priya",
      customerName: "Priya",
      entityType: "order",
      entityId: "o2",
      summary: "Ordered 2 kg Sugar. Secret-A-Priya.",
    });

    await new Promise((r) => setTimeout(r, 2500));

    const rahulRecall = await retrieveScopedMemory({
      shopId: "shop-a",
      spaceId: shopA,
      customerId: "cust-rahul",
      customerName: "Rahul",
      query: "order",
    });
    expect(rahulRecall.briefingText).toContain("Basmati Rice");
    expect(rahulRecall.briefingText).not.toContain("Sugar");
    expect(rahulRecall.briefingText).not.toContain("Priya");

    const shopBRecall = await retrieveScopedMemory({
      shopId: "shop-b",
      spaceId: shopB,
      customerId: "cust-rahul",
      customerName: "Rahul",
      query: "Secret",
    });
    expect(shopBRecall.briefingText).toBe("");
  }, 30000);

  it("corrects outdated payment memory via live Geniffy and retrieves updated balance context", async () => {
    const spaceId = `dhandly_corr_${Date.now()}`;
    await saveCustomerMemory({
      shopId: "shop-corr",
      spaceId,
      customerId: "cust-vikram",
      customerName: "Vikram",
      entityType: "payment",
      entityId: "pay-1",
      summary: "Paid ₹200. Remaining outstanding balance is ₹500.",
    });

    await new Promise((r) => setTimeout(r, 4000));

    const corr = await correctCustomerPaymentMemory({
      shopId: "shop-corr",
      spaceId,
      customerId: "cust-vikram",
      customerName: "Vikram",
      updatedStatement: "Payment corrected to ₹350. Remaining outstanding balance is now ₹350.",
    });
    expect(corr.savedNew).toBe(true);

    let recalledText = "";
    for (let i = 0; i < 4; i += 1) {
      await new Promise((r) => setTimeout(r, 3000));
      const recalled = await retrieveScopedMemory({
        shopId: "shop-corr",
        spaceId,
        customerId: "cust-vikram",
        customerName: "Vikram",
        query: "corrected payment 350 outstanding balance",
      });
      if (recalled.briefingText.includes("350")) {
        recalledText = recalled.briefingText;
        break;
      }
      recalledText = recalled.briefingText;
    }
    expect(recalledText).toContain("350");
  }, 45000);
});
