import { describe, expect, it } from "vitest";
import { getTranslation, TRANSLATIONS, type SupportedLanguage } from "@/lib/i18n/translations";
import { formatCurrency, formatDate, formatNumber } from "@/lib/i18n/format";
import { filterScopedMemories, retrieveScopedMemory } from "@/lib/geniffy/memory";
import { validateOrderAuthorization, validatePaymentAuthorization } from "@/lib/ai/authorization";

describe("Phase 2: Local Language Support (en, bn, hi)", () => {
  const langs: SupportedLanguage[] = ["en", "bn", "hi"];

  it("provides complete non-empty translations for en, bn, and hi", () => {
    const collectLeafPaths = (obj: Record<string, unknown>, prefix = ""): string[] => {
      const paths: string[] = [];
      for (const [k, v] of Object.entries(obj)) {
        const next = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === "object") {
          paths.push(...collectLeafPaths(v as Record<string, unknown>, next));
        } else {
          expect(typeof v).toBe("string");
          expect(String(v).trim().length).toBeGreaterThan(0);
          paths.push(next);
        }
      }
      return paths.sort();
    };

    const enPaths = collectLeafPaths(TRANSLATIONS.en as unknown as Record<string, unknown>);
    for (const lang of langs) {
      const t = getTranslation(lang);
      const langPaths = collectLeafPaths(t as unknown as Record<string, unknown>);
      expect(langPaths).toEqual(enPaths);
    }
    expect(TRANSLATIONS.bn.nav.customers).toBe("গ্রাহক");
    expect(TRANSLATIONS.hi.nav.customers).toBe("ग्राहक");
    expect(TRANSLATIONS.bn.modules.addCustomer).toBe("গ্রাহক যোগ করুন");
    expect(TRANSLATIONS.hi.modules.addCustomer).toBe("ग्राहक जोड़ें");
  });

  it("formats currency, numbers, and dates per locale without altering numeric values", () => {
    expect(formatCurrency(450, "en")).toContain("450");
    expect(formatCurrency(450, "bn")).toBeTruthy();
    expect(formatCurrency(450, "hi")).toBeTruthy();
    expect(formatNumber(1234.5, "en")).toBe("1,234.5");
    expect(formatDate("2026-12-16T00:00:00Z", "en")).toContain("2026");
  });
});

describe("Phase 3: Customer Memory Isolation & Edge Cases (Mocked)", () => {
  it("strips other customer tags and strips all customer tags when targetCustomerId is unset", () => {
    const raw = [
      "[customer:c1] Customer: Priya Sen | Prefers morning delivery",
      "[customer:c2] Customer: Priya Das | Owes ₹200",
      "General shop note: Closed on Sunday",
    ].join("\n");

    const forC1 = filterScopedMemories(raw, "c1");
    expect(forC1).toContain("Priya Sen");
    expect(forC1).not.toContain("Priya Das");
    expect(forC1).toContain("Closed on Sunday");

    const noTarget = filterScopedMemories(raw, undefined);
    expect(noTarget).not.toContain("Priya Sen");
    expect(noTarget).not.toContain("Priya Das");
    expect(noTarget).toContain("Closed on Sunday");
  });

  it("handles Geniffy API failures gracefully without throwing", async () => {
    process.env.GENIFFY_API_KEY = "test-key";
    const failingFactory = () => ({
      space: () => ({
        briefing: async () => {
          throw new Error("Geniffy timeout");
        },
        memories: {
          add: async () => ({ id: "1" }),
          correct: async () => ({ id: 1, corrected: true }),
        },
      }),
    });

    const res = await retrieveScopedMemory(
      { shopId: "s1", spaceId: "space_s1", customerId: "c1", customerName: "Priya Sen", query: "rice" },
      failingFactory
    );
    expect(res.used).toBe(true);
    expect(res.briefingText).toBe("");
  });
});

describe("Phase 3: Customer Memory Hardening (Mocked)", () => {
  it("isolates Shop A and Shop B spaces and Customer A vs Customer B within Shop A", async () => {
    process.env.GENIFFY_API_KEY = "test-key";
    const store = new Map<string, string[]>();

    const mockFactory = () => ({
      space: (spaceId: string) => ({
        briefing: async (opts?: { project?: string }) => {
          const lines = store.get(spaceId) || [];
          return lines.filter((l) => !opts?.project || l.includes(opts.project.replace("customer_", ""))).join("\n");
        },
        memories: {
          add: async (input: { text: string }) => {
            const existing = store.get(spaceId) || [];
            existing.push(input.text);
            store.set(spaceId, existing);
            return { id: String(existing.length) };
          },
          correct: async () => ({ id: 1, corrected: true }),
        },
      }),
    });

    const shopASpace = mockFactory().space("shop_A");
    await shopASpace.memories.add({ text: "[customer:custA] Customer: Priya Sen | Prefers morning" });
    await shopASpace.memories.add({ text: "[customer:custB] Customer: Priya Das | Owes ₹200" });

    const recallA = await retrieveScopedMemory(
      { shopId: "shopA", spaceId: "shop_A", customerId: "custA", customerName: "Priya Sen", query: "delivery" },
      mockFactory
    );
    expect(recallA.briefingText).toContain("Priya Sen");
    expect(recallA.briefingText).not.toContain("Priya Das");

    const recallShopB = await retrieveScopedMemory(
      { shopId: "shopB", spaceId: "shop_B", customerId: "custA", customerName: "Priya Sen", query: "delivery" },
      mockFactory
    );
    expect(recallShopB.briefingText).toBe("");
  });

  it("authorizes Bengali and Hindi orders and payments with Indic digits and transliterated names", () => {
    const customers = [
      { id: "c-afroz", name: "Afroz", phone: "9876543210" },
      { id: "c-rahul", name: "Rahul", phone: "9000000001" },
    ];

    const bnOrder = validateOrderAuthorization({
      userMessage: "আফরোজ: আমাকে ১ কেজি আটা দিন, আর এটি গত সপ্তাহের দ্বিতীয় অর্ডার।",
      customer: customers[0],
      allCustomers: customers,
      items: [{ productName: "Whole Wheat Atta", quantity: 1 }],
    });
    expect(bnOrder).toEqual({ ok: true });

    const hiOrder = validateOrderAuthorization({
      userMessage: "राहुल को २ किलो चावल दो",
      customer: customers[1],
      allCustomers: customers,
      items: [{ productName: "Basmati Rice", quantity: 2 }],
    });
    expect(hiOrder).toEqual({ ok: true });

    const bnPay = validatePaymentAuthorization({
      userMessage: "আফরোজ ৫০০ টাকা নগদ দিয়েছে",
      customer: customers[0],
      allCustomers: customers,
      amount: 500,
    });
    expect(bnPay).toEqual({ ok: true });
  });

  it("keeps confirmation payload hash invariant across PostgreSQL jsonb key reordering while rejecting tampering", async () => {
    const { computePayloadHash } = await import("@/lib/db/repository");
    const { createPendingConfirmation, claimPendingConfirmation } = await import("@/lib/ai/confirmations");
    const { getOrCreateShopDataset } = await import("@/lib/db/local-store");

    const original = {
      actionName: "order.create",
      validatedArgs: {
        customerId: "cust-1",
        items: [{ productId: "prod-1", quantity: 1, unitPrice: 45 }],
        paidAmount: 0,
        notes: undefined,
      },
    };
    const jsonbReordered = {
      validatedArgs: {
        items: [{ quantity: 1, productId: "prod-1", unitPrice: 45 }],
        paidAmount: 0,
        customerId: "cust-1",
      },
      actionName: "order.create",
    };

    expect(computePayloadHash(original)).toBe(computePayloadHash(jsonbReordered));

    const shopId = "shop-jsonb-test";
    const userId = "user-jsonb-test";
    const conversationId = "conv-jsonb-test";

    const pending = await createPendingConfirmation({
      shopId,
      userId,
      conversationId,
      actionName: "order.create",
      description: "Create order for Afroz",
      validatedArgs: original.validatedArgs,
      originalUserMessage: "আফরোজ: আমাকে ১ কেজি আটা দিন",
    });

    // Simulate PostgreSQL jsonb reordering stored record keys before claimPendingConfirmation reads it back
    const ds = getOrCreateShopDataset(shopId);
    const key = `ai-confirm:${pending.token}`;
    const stored = ds.idempotencyKeys.get(key) as Record<string, unknown>;
    ds.idempotencyKeys.set(key, {
      ...stored,
      validatedArgs: jsonbReordered.validatedArgs,
    });

    const claimed = await claimPendingConfirmation({
      shopId,
      userId,
      conversationId,
      token: pending.token,
    });
    expect(claimed.actionName).toBe("order.create");

    // Genuine tampering must still fail integrity check
    const pendingTamper = await createPendingConfirmation({
      shopId,
      userId,
      conversationId,
      actionName: "order.create",
      description: "Create order for Afroz",
      validatedArgs: original.validatedArgs,
      originalUserMessage: "আফরোজ: আমাকে ১ কেজি আটা দিন",
    });
    const tamperKey = `ai-confirm:${pendingTamper.token}`;
    const tamperStored = ds.idempotencyKeys.get(tamperKey) as Record<string, unknown>;
    ds.idempotencyKeys.set(tamperKey, {
      ...tamperStored,
      validatedArgs: {
        ...jsonbReordered.validatedArgs,
        paidAmount: 999,
      },
    });

    await expect(
      claimPendingConfirmation({
        shopId,
        userId,
        conversationId,
        token: pendingTamper.token,
      })
    ).rejects.toThrow("Confirmation payload integrity check failed.");
  });
});
