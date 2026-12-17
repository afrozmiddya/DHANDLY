import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DEMO_SHOP_ID, DEMO_USER_ID, getOrCreateShopDataset, resetLocalDemoStore } from "@/lib/db/local-store";
import { runBusinessAssistantTurn } from "@/lib/ai/engine";
import { retrieveScopedMemory, saveCustomerMemory } from "@/lib/geniffy/memory";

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
});
