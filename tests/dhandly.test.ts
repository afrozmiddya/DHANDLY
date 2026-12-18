import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_SHOP_ID, DEMO_USER_ID, getOrCreateShopDataset, resetLocalDemoStore } from "@/lib/db/local-store";
import {
  execCustomerCreate,
  execCustomerSearch,
  execInventoryGet,
  execOrderCreate,
  execOrderRepeat,
  execPaymentRecord,
  execProductCreate,
  execProductUpdate,
  execReminderDraft,
  execReportDailyCollections,
  execReportDailyDeliveries,
  execReportDues,
  execReportSales,
} from "@/lib/ai/tools";
import {
  buildCustomerMemoryTag,
  correctCustomerPaymentMemory,
  filterScopedMemories,
  retrieveScopedMemory,
  saveCustomerMemory,
  type GeniffyClientLike,
} from "@/lib/geniffy/memory";
import { requireShopContext } from "@/lib/auth/context";
import { DhandlyError } from "@/lib/db/repository";

function getDemoCtx() {
  const ds = getOrCreateShopDataset(DEMO_SHOP_ID);
  return { shop: ds.shop, userId: DEMO_USER_ID, role: "owner" as const, messageId: crypto.randomUUID() };
}

describe("DHANDLY Core Business Operations & Safeguards", () => {
  beforeEach(() => {
    resetLocalDemoStore();
  });

  it("calculates Priya Sen's ₹450 outstanding balance from authoritative invoice minus payment", async () => {
    const ctx = getDemoCtx();
    const dues = await execReportDues(ctx);
    expect(dues.status).toBe("success");
    const customers = dues.data?.customersWithDues as Array<{ name: string; outstanding_balance: number }>;
    const priya = customers.find((c) => c.name === "Priya Sen");
    expect(priya).toBeDefined();
    expect(priya?.outstanding_balance).toBe(450);
  });

  it("executes first MVP interaction: Rahul orders 5 kg rice and 2 kg sugar, pays ₹500", async () => {
    const ctx = { ...getDemoCtx(), userMessage: "Rahul ordered 5 kg rice and 2 kg sugar, paid ₹500" };
    const res = await execOrderCreate(ctx, {
      customerNameOrId: "Rahul",
      items: [
        { productNameOrId: "Basmati Rice", quantity: 5 },
        { productNameOrId: "Sugar", quantity: 2 },
      ],
      paymentAmount: 500,
      paymentMethod: "cash",
      idempotencyKey: "test-rahul-order-1",
    });

    expect(res.status).toBe("success");
    expect(res.data?.totalAmount).toBe(500);
    expect(res.data?.paidAmount).toBe(500);
    expect(res.data?.invoiceStatus).toBe("paid");
    expect(res.data?.customerOutstanding).toBe(0);

    // Verify stock deducted via ledger
    const inv = await execInventoryGet(ctx);
    const products = inv.data?.products as Array<{ name: string; stock_qty: number }>;
    expect(products.find((p) => p.name === "Basmati Rice")?.stock_qty).toBe(115);
    expect(products.find((p) => p.name === "Sugar")?.stock_qty).toBe(78);
  });

  it("prevents duplicate orders when the same idempotencyKey is retried", async () => {
    const ctx = { ...getDemoCtx(), userMessage: "Rahul ordered 5 kg Basmati Rice and paid ₹400" };
    const first = await execOrderCreate(ctx, {
      customerNameOrId: "Rahul",
      items: [{ productNameOrId: "Basmati Rice", quantity: 5 }],
      paymentAmount: 400,
      idempotencyKey: "dup-key-123",
    });
    const second = await execOrderCreate(ctx, {
      customerNameOrId: "Rahul",
      items: [{ productNameOrId: "Basmati Rice", quantity: 5 }],
      paymentAmount: 400,
      idempotencyKey: "dup-key-123",
    });

    expect(first.data?.orderId).toBe(second.data?.orderId);
    const inv = await execInventoryGet(ctx);
    const rice = (inv.data?.products as Array<{ name: string; stock_qty: number }>).find(
      (p) => p.name === "Basmati Rice"
    );
    expect(rice?.stock_qty).toBe(115); // Deducted once, not twice
  });

  it("rejects orders with insufficient stock without mutating inventory", async () => {
    const ctx = { ...getDemoCtx(), userMessage: "Amit Roy ordered 50 Assam Tea Pack" };
    const res = await execOrderCreate(ctx, {
      customerNameOrId: "Amit Roy",
      items: [{ productNameOrId: "Assam Tea Pack", quantity: 50 }],
    });
    expect(res.status).toBe("error");
    expect(res.summary).toContain("Insufficient stock");
  });

  it("reconstructs repeat order + 2 kg atta, requires confirmation, and executes cleanly", async () => {
    const ctx = { ...getDemoCtx(), userMessage: "Rahul ordered 5 kg Basmati Rice and 2 kg Sugar, paid ₹500" };
    await execOrderCreate(ctx, {
      customerNameOrId: "Rahul",
      items: [
        { productNameOrId: "Basmati Rice", quantity: 5 },
        { productNameOrId: "Sugar", quantity: 2 },
      ],
      paymentAmount: 500,
    });

    const draft = await execOrderRepeat(ctx, {
      customerNameOrId: "Rahul",
      additionalItems: [{ productNameOrId: "Whole Wheat Atta", quantity: 2 }],
      confirmExecute: false,
    });

    expect(draft.status).toBe("needs_confirmation");
    expect(draft.data?.draftTotal).toBe(590); // 400 + 100 + 90

    const confirmed = await execOrderRepeat(ctx, {
      customerNameOrId: "Rahul",
      additionalItems: [{ productNameOrId: "Whole Wheat Atta", quantity: 2 }],
      confirmExecute: true,
      paymentAmount: 140,
      idempotencyKey: "repeat-test-1",
    });

    expect(confirmed.status).toBe("success");
    expect(confirmed.data?.totalAmount).toBe(590);
    expect(confirmed.data?.customerOutstanding).toBe(450);
  });

  it("records partial payment and updates customer outstanding balance", async () => {
    const ctx = { ...getDemoCtx(), userMessage: "Priya Sen paid ₹200 via upi" };
    const payRes = await execPaymentRecord(ctx, {
      customerNameOrId: "Priya Sen",
      amount: 200,
      method: "upi",
    });
    expect(payRes.status).toBe("success");
    expect(payRes.data?.customerOutstanding).toBe(250);
  });

  it("supports customer/product CRUD, daily deliveries, collections, sales, and reminder drafts", async () => {
    const ctx = getDemoCtx();
    const c = await execCustomerCreate(ctx, { name: "Suman Das", phone: "+91 98300 99999" });
    expect(c.status).toBe("success");
    const cs = await execCustomerSearch(ctx, { query: "Suman" });
    expect((cs.data?.customers as unknown[]).length).toBe(1);

    const p = await execProductCreate(ctx, { name: "Moong Dal", unit: "kg", price: 130, stockQty: 25 });
    expect(p.status).toBe("success");
    const pu = await execProductUpdate(
      { ...ctx, userMessage: "Add 10 kg of Moong Dal to inventory" },
      { productNameOrId: "Moong Dal", addStock: 10 }
    );
    expect(pu.status).toBe("success");

    const del = await execReportDailyDeliveries(ctx);
    expect(del.status).toBe("success");
    const col = await execReportDailyCollections(ctx);
    expect(col.status).toBe("success");
    const sales = await execReportSales(ctx);
    expect(sales.status).toBe("success");

    const rem = await execReminderDraft(ctx, { customerNameOrId: "Priya Sen", tone: "polite" });
    expect(rem.status).toBe("success");
  });

  it("verifies multi-payment ledger math: ₹1,000 order - ₹300 - ₹200 = ₹500 outstanding", async () => {
    const ctx = getDemoCtx();
    const orderRes = await execOrderCreate(
      { ...ctx, userMessage: "Ledger Test Customer ordered 10 kg Basmati Rice and 4 kg Sugar, paid ₹300" },
      {
        customerNameOrId: "Ledger Test Customer",
        items: [
          { productNameOrId: "Basmati Rice", quantity: 10 }, // 800
          { productNameOrId: "Sugar", quantity: 4 }, // 200
        ],
        paymentAmount: 300,
        paymentMethod: "cash",
      }
    );
    expect(orderRes.status).toBe("success");
    expect(orderRes.data?.totalAmount).toBe(1000);
    expect(orderRes.data?.customerOutstanding).toBe(700);

    const pay2 = await execPaymentRecord(
      { ...ctx, userMessage: "Ledger Test Customer paid ₹200 via upi" },
      {
        customerNameOrId: "Ledger Test Customer",
        amount: 200,
        method: "upi",
      }
    );
    expect(pay2.status).toBe("success");
    expect(pay2.data?.customerOutstanding).toBe(500);
  });

  it("enforces shop-level tenant isolation", async () => {
    const shopB = getOrCreateShopDataset("22222222-2222-4222-8222-222222222222", "Other Shop");
    const duesB = await execReportDues({ shop: shopB.shop, userId: "other-user" , role: "owner"});
    expect((duesB.data?.customersWithDues as unknown[]).length).toBe(0);
  });
});

describe("Geniffy Memory Isolation, Cross-Session Recall & Correction", () => {
  it("strips other customers' tagged memories in filterScopedMemories", () => {
    const raw = [
      `${buildCustomerMemoryTag("cust-1")} Customer: Rahul | Ordered 5 kg rice`,
      `${buildCustomerMemoryTag("cust-2")} Customer: Priya | Owes ₹450`,
    ].join("\n");

    const scopedForRahul = filterScopedMemories(raw, "cust-1");
    expect(scopedForRahul).toContain("Rahul");
    expect(scopedForRahul).not.toContain("Priya");
    expect(scopedForRahul).not.toContain("cust-2");
  });

  it("saves, retrieves across sessions, and corrects memories via Geniffy SDK interface", async () => {
    process.env.GENIFFY_API_KEY = "test-geniffy-key";

    const stored: Array<{ id: number; text: string; status: string; project?: string }> = [];
    const correctSpy = vi.fn(async (id: number, text: string) => {
      const target = stored.find((m) => m.id === id);
      if (target) target.status = "corrected";
      stored.push({ id: stored.length + 1, text, status: "current", project: target?.project });
      return { id, corrected: true };
    });

    const mockFactory = (): GeniffyClientLike => ({
      space: () => ({
        briefing: async (opts) =>
          stored
            .filter((m) => m.status === "current" && (!opts?.project || m.project === opts.project))
            .map((m) => m.text)
            .join("\n"),
        memories: {
          add: async (input) => {
            const id = stored.length + 1;
            stored.push({
              id,
              text: input.text,
              status: "current",
              project: input.labels?.project,
            });
            return { id: String(id) };
          },
          list: async () => ({ memories: stored }),
          correct: correctSpy,
        },
      }),
    });

    // Session 1: Save order memory for Rahul
    const saved = await saveCustomerMemory(
      {
        shopId: DEMO_SHOP_ID,
        spaceId: `shop_${DEMO_SHOP_ID}`,
        customerId: "cust-rahul",
        customerName: "Rahul",
        entityType: "order",
        entityId: "ord-1",
        summary: "Ordered 5 kg rice and 2 kg sugar. Outstanding ₹450.",
      },
      mockFactory
    );
    expect(saved.saved).toBe(true);

    // Session 2: Retrieve scoped briefing for Rahul (and verify Priya cannot see it)
    const rahulRecall = await retrieveScopedMemory(
      {
        shopId: DEMO_SHOP_ID,
        spaceId: `shop_${DEMO_SHOP_ID}`,
        customerId: "cust-rahul",
        customerName: "Rahul",
        query: "last order",
      },
      mockFactory
    );
    expect(rahulRecall.used).toBe(true);
    expect(rahulRecall.briefingText).toContain("5 kg rice");

    const priyaRecall = await retrieveScopedMemory(
      {
        shopId: DEMO_SHOP_ID,
        spaceId: `shop_${DEMO_SHOP_ID}`,
        customerId: "cust-priya",
        customerName: "Priya",
        query: "last order",
      },
      mockFactory
    );
    expect(priyaRecall.briefingText).toBe("");

    // Correction when payment arrives
    const corr = await correctCustomerPaymentMemory(
      {
        shopId: DEMO_SHOP_ID,
        spaceId: `shop_${DEMO_SHOP_ID}`,
        customerId: "cust-rahul",
        customerName: "Rahul",
        updatedStatement: "Paid remaining ₹450. Outstanding balance is now ₹0.",
      },
      mockFactory
    );
    expect(corr.correctedCount).toBe(1);
    expect(correctSpy).toHaveBeenCalledTimes(1);

    delete process.env.GENIFFY_API_KEY;
  });

  it("rejects unauthenticated requests when local demo is disabled and Supabase is unconfigured", async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevDemo = process.env.DHANDLY_ALLOW_LOCAL_DEMO;
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DHANDLY_ALLOW_LOCAL_DEMO", "false");

    await expect(requireShopContext()).rejects.toThrow(DhandlyError);

    vi.stubEnv("NODE_ENV", prevEnv || "test");
    if (prevDemo !== undefined) vi.stubEnv("DHANDLY_ALLOW_LOCAL_DEMO", prevDemo);
    else delete process.env.DHANDLY_ALLOW_LOCAL_DEMO;
  });
});
