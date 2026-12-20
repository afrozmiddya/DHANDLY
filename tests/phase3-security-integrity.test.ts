import { beforeEach, describe, expect, it } from "vitest";
import { createPendingConfirmation } from "@/lib/ai/confirmations";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getOrCreateShopDataset, resetLocalDemoStore } from "@/lib/db/local-store";
import {
  appendChatMessage,
  correctOrderItemQuantity,
  correctPaymentAmount,
  createCustomer,
  createOrderTransaction,
  createProduct,
  getOrCreateConversation,
  recordPayment,
} from "@/lib/db/repository";
import { adjustProductStock, createStandaloneInvoice, setCustomerOpeningBalance, updateCustomerDetails } from "@/lib/db/erp-repository";
import { filterScopedMemories } from "@/lib/geniffy/memory";
import {
  findSingleCustomerInPriorContext,
  validateOrderCorrectionAuthorization,
  validatePaymentAuthorization,
} from "@/lib/ai/authorization";
import {
  execCustomerCreate,
  execInvoiceCancel,
  execOrderAddItem,
  execOrderCorrect,
  execOrderCreate,
  execOrderRepeat,
  execPaymentCorrect,
  execProductCreate,
  execReturnCreate,
  execReportDailyCollections,
} from "@/lib/ai/tools";
import { runBusinessAssistantTurn, runOpenAiToolLoop } from "@/lib/ai/engine";
import { requireShopRole } from "@/lib/auth/context";
import { checkDistributedRateLimit, checkRateLimit, resetRateLimits } from "@/lib/rate-limit";
import { POST as chatPost, GET as chatGet } from "@/app/api/chat/route";
import { POST as ordersPost } from "@/app/api/orders/route";
import { POST as paymentsPost } from "@/app/api/payments/route";
import { PATCH as customerPatch } from "@/app/api/customers/[id]/route";

describe("Phase 3 Security, Integrity & Adversarial Reliability Suite", () => {
  const shopId = "11111111-1111-4111-8111-111111111111";
  const userId = "00000000-0000-0000-0000-000000000001";

  beforeEach(() => {
    (globalThis as { __dhandlySupabaseSchemaMissing?: boolean }).__dhandlySupabaseSchemaMissing = true;
    resetLocalDemoStore();
    resetRateLimits();
  });

  it("P3-002: repeated payment corrections track net effective amount without over-reversing", async () => {
    const ds = getOrCreateShopDataset(shopId);
    const cust = await createCustomer(shopId, { name: "Net Pay Customer" });
    const prod = await createProduct(shopId, { name: "Wheat", unit: "kg", price: 100, stockQty: 50 });

    await createOrderTransaction({
      shopId,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 10 }],
      paymentAmount: 0,
      idempotencyKey: "p3-ord-1",
    });

    const payRes = await recordPayment({
      shopId,
      customerId: cust.id,
      amount: 500,
      method: "cash",
      idempotencyKey: "p3-pay-1",
    });

    // 500 -> 300
    const c1 = await correctPaymentAmount({
      shopId,
      customerId: cust.id,
      paymentId: payRes.payment.id,
      newAmount: 300,
      idempotencyKey: "p3-cor-1",
    });
    expect(c1.oldAmount).toBe(500);
    expect(c1.deltaAmount).toBe(-200);
    expect(c1.customerOutstanding).toBe(700);

    // 300 -> 200 (net paid = 200, outstanding = 800)
    const c2 = await correctPaymentAmount({
      shopId,
      customerId: cust.id,
      paymentId: payRes.payment.id,
      newAmount: 200,
      idempotencyKey: "p3-cor-2",
    });
    expect(c2.oldAmount).toBe(300);
    expect(c2.deltaAmount).toBe(-100);
    expect(c2.customerOutstanding).toBe(800);

    // Correct to 0 -> 0 again must reject
    await correctPaymentAmount({
      shopId,
      customerId: cust.id,
      paymentId: payRes.payment.id,
      newAmount: 0,
      idempotencyKey: "p3-cor-3",
    });
    await expect(
      correctPaymentAmount({
        shopId,
        customerId: cust.id,
        paymentId: payRes.payment.id,
        newAmount: 0,
        idempotencyKey: "p3-cor-4",
      })
    ).rejects.toThrow(/fully reversed/i);

    // Cannot target an adjustment row
    await expect(
      correctPaymentAmount({
        shopId,
        customerId: cust.id,
        paymentId: c1.adjustmentPayment.id,
        newAmount: 100,
        idempotencyKey: "p3-cor-5",
      })
    ).rejects.toThrow(/not found/i);
    expect(ds.invoices[0].paid_amount).toBe(0);
  });

  it("P3-004: filterScopedMemories strips all [customer:...] lines when targetCustomerId is unset", () => {
    const raw = [
      "[customer:cust-1] Customer: Rahim | Paid ₹500",
      "General shop rule: GST is 5%",
      "[customer:cust-2] Customer: Priya | Owes ₹1200",
    ].join("\n");

    const untargeted = filterScopedMemories(raw, undefined);
    expect(untargeted).toBe("General shop rule: GST is 5%");
    expect(untargeted).not.toContain("Rahim");
    expect(untargeted).not.toContain("Priya");
    expect(untargeted).not.toContain("[customer:");
  });

  it("P3-006: blocks cross-customer fallback on switched-customer and unknown-customer turns", async () => {
    const rahim = await createCustomer(shopId, { name: "Rahim Enterprise" });
    const priya = await createCustomer(shopId, { name: "Priya Traders" });
    const all = [rahim, priya];

    const switchedPrior = [
      { id: "1", role: "user", content: "Rahim Enterprise ordered 5 kg rice." },
      { id: "2", role: "assistant", content: "Done", action_results: [{ data: { customerId: rahim.id } }] },
      { id: "3", role: "user", content: "Priya Traders ordered 2 kg sugar." },
      { id: "4", role: "assistant", content: "Done", action_results: [{ data: { customerId: priya.id } }] },
    ];

    expect(findSingleCustomerInPriorContext(switchedPrior, all, "Record ₹500.")).toBeNull();
    expect(findSingleCustomerInPriorContext(switchedPrior, all, "Record ₹500 from him.")).toBeNull();

    const singlePrior = [
      { id: "1", role: "user", content: "Rahim Enterprise ordered 5 kg rice." },
      { id: "2", role: "assistant", content: "Done", action_results: [{ data: { customerId: rahim.id } }] },
    ];
    // Unknown customer name in current message must never fall back to Rahim
    expect(findSingleCustomerInPriorContext(singlePrior, all, "Record ₹500 from Suresh.")).toBeNull();
    // Single-customer pronoun follow-up still works
    expect(findSingleCustomerInPriorContext(singlePrior, all, "Record ₹500 from him.")?.id).toBe(rahim.id);
  });

  it("P3-007: authorizes compound 'and' payment clauses and rejects interrogative questions", () => {
    const cust = { id: "c1", name: "Rahim Enterprise", phone: null };
    const okCompound = validatePaymentAuthorization({
      userMessage: "Rahim Enterprise paid ₹500 and owes ₹1300",
      customer: cust,
      allCustomers: [cust],
      amount: 500,
    });
    expect(okCompound.ok).toBe(true);

    const rejectOwed = validatePaymentAuthorization({
      userMessage: "Rahim Enterprise paid ₹500 and owes ₹1300",
      customer: cust,
      allCustomers: [cust],
      amount: 1300,
    });
    expect(rejectOwed.ok).toBe(false);

    const rejectQuestion = validatePaymentAuthorization({
      userMessage: "Did Rahim Enterprise pay ₹500?",
      customer: cust,
      allCustomers: [cust],
      amount: 500,
    });
    expect(rejectQuestion.ok).toBe(false);
  });

  it("P3-008: OpenAI tool loop halts immediately on needs_clarification without executing follow-up tools", async () => {
    const ds = getOrCreateShopDataset(shopId);
    await createCustomer(shopId, { name: "Amit Sharma" });
    await createCustomer(shopId, { name: "Amit Verma" });

    let step = 0;
    const mockModel = {
      specificationVersion: "v1",
      provider: "mock",
      modelId: "mock-gpt",
      defaultObjectGenerationMode: "tool",
      doGenerate: async () => {
        step += 1;
        if (step === 1) {
          return {
            finishReason: "tool-calls",
            usage: { promptTokens: 10, completionTokens: 10 },
            rawCall: { rawPrompt: null, rawSettings: {} },
            toolCalls: [
              {
                toolCallType: "function",
                toolCallId: "tc-1",
                toolName: "payment_record",
                args: JSON.stringify({ customerNameOrId: "Amit", amount: 500 }),
              },
            ],
          };
        }
        return {
          text: "Should not override clarification",
          finishReason: "stop",
          usage: { promptTokens: 10, completionTokens: 10 },
          rawCall: { rawPrompt: null, rawSettings: {} },
        };
      },
    } as unknown as Parameters<typeof runOpenAiToolLoop>[0]["model"];

    const actions: Array<{ tool: string; status: "success" | "needs_confirmation" | "needs_clarification" | "error"; summary: string }> = [];
    const reply = await runOpenAiToolLoop({
      model: mockModel,
      systemPrompt: "test",
      userMessage: "Amit paid ₹500",
      toolCtx: { shop: ds.shop, userId, role: "owner" as const, userMessage: "Amit paid ₹500" },
      actions,
    });
    expect(actions).toHaveLength(1);
    expect(actions[0].status).toBe("needs_clarification");
    expect(reply).toContain("Multiple customers match");
  });

  it("P3-009: POST /api/chat validates confirmationToken and preserves additionalItems", async () => {
    const ds = getOrCreateShopDataset(shopId);
    const cust = await createCustomer(shopId, { name: "Rahul" });
    const rice = await createProduct(shopId, { name: "Rice", unit: "kg", price: 80, stockQty: 50 });
    const atta = await createProduct(shopId, { name: "Atta", unit: "kg", price: 45, stockQty: 50 });

    await createOrderTransaction({
      shopId,
      customerId: cust.id,
      items: [{ productId: rice.id, quantity: 5 }],
      idempotencyKey: "p3-rep-base",
    });

    const conv = await getOrCreateConversation(shopId, userId);
    const draft = await execOrderRepeat(
      { shop: ds.shop, userId, role: "owner" as const, conversationId: conv.id },
      { customerNameOrId: cust.id, additionalItems: [{ productNameOrId: "Atta", quantity: 2 }], confirmExecute: false }
    );
    expect(draft.status).toBe("needs_confirmation");
    const {token} = await createPendingConfirmation({
      shopId, userId, conversationId:conv.id, actionName:"order.repeat", description:draft.summary,
      validatedArgs: { customerNameOrId:cust.id, additionalItems:draft.data!.additionalItems,
        repeatSnapshot:draft.data!.repeatSnapshot }
    });
    draft.data = { ...(draft.data || {}), confirmationToken: token };
    await appendChatMessage(shopId, conv.id, "assistant", draft.summary, [draft]);

    // Forged token -> 403
    const badReq = new NextRequest("http://localhost:3000/api/chat", {
      method: "POST",
      body: JSON.stringify({
        message: "Confirm",
        conversationId: conv.id,
        confirmRepeatOrder: {
          customerNameOrId: cust.id,
          additionalItems: [],
          confirmationToken: "forged-token-123",
        },
      }),
    });
    const badRes = await chatPost(badReq);
    expect(badRes.status).toBe(403);

    // Valid token with empty client additionalItems still preserves draft's 2 kg Atta!
    const okReq = new NextRequest("http://localhost:3000/api/chat", {
      method: "POST",
      body: JSON.stringify({
        message: "Confirm",
        conversationId: conv.id,
        confirmRepeatOrder: {
          customerNameOrId: cust.id,
          additionalItems: [],
          confirmationToken: token,
        },
      }),
    });
    const okRes = await chatPost(okReq);
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.actions[0].status).toBe("success");
    expect(okJson.actions[0].data.items).toHaveLength(2);
    expect(atta.stock_qty).toBe(48);
    const replay = await chatPost(new NextRequest("http://localhost/api/chat", {
      method:"POST", body:JSON.stringify({conversationId:conv.id,message:"Confirm",
        confirmRepeatOrder:{customerNameOrId:cust.id, confirmationToken:token}})
    }));
    expect(replay.status).toBe(409);
  });

  it("P3-010 & P3-011: enforces RBAC on sensitive operations and sliding-window rate limits", async () => {
    const ds = getOrCreateShopDataset(shopId);
    expect(() => requireShopRole({ role: "staff" }, ["owner", "manager"])).toThrow(/Forbidden/i);
    expect(() => requireShopRole({ role: "manager" }, ["owner", "manager"])).not.toThrow();

    const staffCtx = { shop: ds.shop, userId, role: "staff" as const, userMessage: "Cancel" };
    const prodDeny = await execProductCreate(staffCtx, { name: "Test", price: 10 });
    expect(prodDeny.status).toBe("error");
    expect(prodDeny.summary).toContain("Permission denied");

    const cancelDeny = await execInvoiceCancel(staffCtx, { invoiceNumberOrId: "INV-1", reason: "Test" });
    expect(cancelDeny.status).toBe("error");
    expect(cancelDeny.summary).toContain("Permission denied");

    const payCorDeny = await execPaymentCorrect(staffCtx, { customerNameOrId: "Test", newAmount: 100 });
    expect(payCorDeny.status).toBe("error");
    expect(payCorDeny.summary).toContain("Permission denied");

    // Rate limit
    for (let i = 0; i < 3; i += 1) {
      expect(checkRateLimit("test-bucket", { limit: 3, windowMs: 60_000 }).allowed).toBe(true);
    }
    const blocked = checkRateLimit("test-bucket", { limit: 3, windowMs: 60_000 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it("P3-012: removes an item from a multi-item order at newQuantity = 0 and blocks removing sole item", async () => {
    const ds = getOrCreateShopDataset(shopId);
    const cust = await createCustomer(shopId, { name: "Multi Item Buyer" });
    const oil = await createProduct(shopId, { name: "Mustard Oil", unit: "litre", price: 180, stockQty: 20 });
    const sugar = await createProduct(shopId, { name: "Sugar", unit: "kg", price: 50, stockQty: 20 });

    const ord = await createOrderTransaction({
      shopId,
      customerId: cust.id,
      items: [
        { productId: oil.id, quantity: 2 },
        { productId: sugar.id, quantity: 3 },
      ],
      idempotencyKey: "p3-multi-1",
    });
    expect(ord.totalAmount).toBe(510);

    const authOk = validateOrderCorrectionAuthorization({
      userMessage: "Remove sugar from Multi Item Buyer's order",
      customer: cust,
      allCustomers: [cust],
      productName: "Sugar",
      newQuantity: 0,
    });
    expect(authOk.ok).toBe(true);

    const rem = await correctOrderItemQuantity({
      shopId,
      orderId: ord.orderId,
      productId: sugar.id,
      newQuantity: 0,
      idempotencyKey: "p3-rem-1",
    });
    expect(rem.removed).toBe(true);
    expect(rem.newTotal).toBe(360);
    expect(ds.products.find((p) => p.id === sugar.id)?.stock_qty).toBe(20);

    await expect(
      correctOrderItemQuantity({
        shopId,
        orderId: ord.orderId,
        productId: oil.id,
        newQuantity: 0,
        idempotencyKey: "p3-rem-2",
      })
    ).rejects.toThrow(/Cannot remove the only item/i);
  });

  it("P3-013, P3-014 & P3-015: API replay returns 200 without duplicate logs, duplicate rename returns 409, and foreign conversationId returns 404/400", async () => {
    const ds = getOrCreateShopDataset(shopId);
    const cust1 = await createCustomer(shopId, { name: "Alpha Store" });
    await createCustomer(shopId, { name: "Beta Store" });
    const prod = await createProduct(shopId, { name: "Salt", unit: "kg", price: 20, stockQty: 100 });

    // Order replay -> 201 then 200, 1 activity log
    const ordPayload = {
      customerId: cust1.id,
      items: [{ productId: prod.id, quantity: 2 }],
      idempotencyKey: "api-ord-replay-1",
    };
    const r1 = await ordersPost(new NextRequest("http://localhost:3000/api/orders", { method: "POST", body: JSON.stringify(ordPayload) }));
    const r2 = await ordersPost(new NextRequest("http://localhost:3000/api/orders", { method: "POST", body: JSON.stringify(ordPayload) }));
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(200);
    expect(ds.activityLogs.filter((l) => l.action_type === "order.create")).toHaveLength(1);

    // Payment replay -> 201 then 200, 1 activity log
    const payPayload = { customerId: cust1.id, amount: 20, idempotencyKey: "api-pay-replay-1" };
    const p1 = await paymentsPost(new NextRequest("http://localhost:3000/api/payments", { method: "POST", body: JSON.stringify(payPayload) }));
    const p2 = await paymentsPost(new NextRequest("http://localhost:3000/api/payments", { method: "POST", body: JSON.stringify(payPayload) }));
    expect(p1.status).toBe(201);
    expect(p2.status).toBe(200);
    expect(ds.activityLogs.filter((l) => l.action_type === "payment.record")).toHaveLength(1);

    // report.daily_collections uses collection sum (demo shop has 450 seeded + 20 from this order = 470)
    const col = await execReportDailyCollections({ shop: ds.shop, userId });
    expect(col.data?.totalCollectable).toBe(470);

    // Duplicate customer rename -> 409, invalid email -> 400
    const dupRes = await customerPatch(
      new NextRequest(`http://localhost:3000/api/customers/${cust1.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: "Beta Store" }),
      }),
      { params: Promise.resolve({ id: cust1.id }) }
    );
    expect(dupRes.status).toBe(409);

    const emailRes = await customerPatch(
      new NextRequest(`http://localhost:3000/api/customers/${cust1.id}`, {
        method: "PATCH",
        body: JSON.stringify({ email: "not-an-email" }),
      }),
      { params: Promise.resolve({ id: cust1.id }) }
    );
    expect(emailRes.status).toBe(400);

    // Malformed & foreign conversationId -> 400 and 404
    const badConv = await chatGet(new NextRequest("http://localhost:3000/api/chat?conversationId=not-a-uuid"));
    expect(badConv.status).toBe(400);

    const foreignConv = await chatGet(
      new NextRequest(`http://localhost:3000/api/chat?conversationId=${randomUUID()}`)
    );
    expect(foreignConv.status).toBe(404);

    // Local-store ERP idempotency parity
    await adjustProductStock(shopId, prod.id, { delta: 5, reason: "Audit", idempotencyKey: "stk-1" });
    await adjustProductStock(shopId, prod.id, { delta: 5, reason: "Audit", idempotencyKey: "stk-1" });
    expect(ds.products.find((p) => p.id === prod.id)?.stock_qty).toBe(103);

    await createStandaloneInvoice({
      shopId,
      customerId: cust1.id,
      items: [{ productId: prod.id, quantity: 1 }],
      idempotencyKey: "inv-local-1",
    });
    await expect(
      updateCustomerDetails(shopId, cust1.id, { name: "Beta Store" })
    ).rejects.toThrow(/already exists/i);
  });

  it("P3R-002, P3R-003 & P3R-004: mandatory idempotency, distributed Upstash rate limit fail-closed, and fail-closed RBAC", async () => {
    const ds = getOrCreateShopDataset(shopId);
    const cust = await createCustomer(shopId, { name: "RBAC Buyer" });
    const prod = await createProduct(shopId, { name: "Sugar", unit: "kg", price: 50, stockQty: 20 });

    // 1. Mandatory idempotency in application layer
    await expect(
      setCustomerOpeningBalance(shopId, cust.id, { type: "due", amount: 100, idempotencyKey: "   " })
    ).rejects.toThrow(/Idempotency key is required/i);
    await expect(
      adjustProductStock(shopId, prod.id, { delta: 5, reason: "Audit", idempotencyKey: "" })
    ).rejects.toThrow(/Idempotency key is required/i);

    // 2. Fail-closed RBAC when role is missing or invalid
    const noRoleCtx = { shop: ds.shop, userId, userMessage: "Create customer Test" };
    const noRoleCust = await execCustomerCreate(noRoleCtx, { name: "Test" });
    expect(noRoleCust.status).toBe("error");
    expect(noRoleCust.summary).toContain("valid authenticated shop role is required");

    const invalidRoleCtx = { shop: ds.shop, userId, role: "superadmin" as unknown as "owner", userMessage: "Order" };
    const invRoleOrd = await execOrderCreate(invalidRoleCtx, {
      customerNameOrId: cust.id,
      items: [{ productNameOrId: prod.id, quantity: 1 }],
    });
    expect(invRoleOrd.status).toBe("error");
    expect(invRoleOrd.summary).toContain("valid authenticated shop role is required");

    await expect(
      runBusinessAssistantTurn({
        shop: ds.shop,
        userId,
        role: undefined as unknown as "owner",
        message: "Hello",
        messageId: randomUUID(),
      })
    ).rejects.toThrow(/Valid authenticated shop role is required/i);

    // 3. Staff denied on restricted tools; manager permitted
    const staffCtx = { shop: ds.shop, userId, role: "staff" as const, userMessage: "Correct" };
    expect((await execOrderCorrect(staffCtx, { customerNameOrId: cust.id, productNameOrId: prod.id, newQuantity: 1 })).summary).toContain("Permission denied");
    expect((await execOrderAddItem(staffCtx, { customerNameOrId: cust.id, productNameOrId: prod.id, quantity: 1 })).summary).toContain("Permission denied");
    expect((await execReturnCreate(staffCtx, { customerNameOrId: cust.id, productNameOrId: prod.id, quantity: 1 })).summary).toContain("Permission denied");

    // 4. Distributed Upstash Redis rate limiter + production fail-closed
    const origEnv = { ...process.env };
    const origFetch = globalThis.fetch;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;

      const prodMissing = await checkDistributedRateLimit("rl:chat:s1:u1", { limit: 2, windowMs: 60_000 });
      expect(prodMissing.allowed).toBe(false);
      expect(prodMissing.unavailable).toBe(true);

      // Shared Upstash Redis counter across simulated instances
      process.env.UPSTASH_REDIS_REST_URL = "https://mock-upstash.upstash.io";
      process.env.UPSTASH_REDIS_REST_TOKEN = "mock-token";
      let sharedCount = 0;
      globalThis.fetch = (async () => {
        sharedCount += 1;
        return new Response(JSON.stringify({ result: [sharedCount, 60000] }), { status: 200 });
      }) as typeof fetch;

      const rA = await checkDistributedRateLimit("rl:chat:s1:u1", { limit: 2, windowMs: 60_000 });
      const rB = await checkDistributedRateLimit("rl:chat:s1:u1", { limit: 2, windowMs: 60_000 });
      const rC = await checkDistributedRateLimit("rl:chat:s1:u1", { limit: 2, windowMs: 60_000 });
      expect(rA.allowed).toBe(true);
      expect(rA.backend).toBe("upstash_redis");
      expect(rB.allowed).toBe(true);
      expect(rC.allowed).toBe(false);

      // Redis outage in production fails closed
      globalThis.fetch = (async () => {
        throw new Error("ECONNREFUSED");
      }) as typeof fetch;
      const outage = await checkDistributedRateLimit("rl:chat:s1:u1", { limit: 2, windowMs: 60_000 });
      expect(outage.allowed).toBe(false);
      expect(outage.unavailable).toBe(true);
    } finally {
      process.env = origEnv;
      globalThis.fetch = origFetch;
    }
  });
});
