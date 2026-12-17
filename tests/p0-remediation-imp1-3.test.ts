import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEMO_SHOP_ID,
  DEMO_USER_ID,
  getOrCreateShopDataset,
  resetLocalDemoStore,
} from "@/lib/db/local-store";
import {
  createCustomer,
  createOrderTransaction,
  createProduct,
  DhandlyError,
  getOrCreateConversation,
  listInvoices,
  listOrders,
  listPayments,
  listProducts,
  logActivity,
  recordPayment,
} from "@/lib/db/repository";
import {
  execInvoiceCancel,
  execOrderCorrect,
  execOrderCreate,
  execPaymentCorrect,
  execPaymentRecord,
  execReturnCreate,
} from "@/lib/ai/tools";
import { createPendingConfirmation } from "@/lib/ai/confirmations";

const mockAuthState = vi.hoisted(() => ({
  authenticated: true,
  role: "owner" as "owner" | "manager" | "staff",
  shopId: "11111111-1111-4111-8111-111111111111",
  userId: "22222222-2222-4222-8222-222222222222",
  adminAuthenticated: true,
}));

vi.mock("@/lib/auth/context", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth/context")>("@/lib/auth/context");
  return {
    ...actual,
    requireShopContext: vi.fn(async () => {
      if (!mockAuthState.authenticated) {
        throw new DhandlyError("Please sign in to access your shop.", "UNAUTHORIZED");
      }
      const ds = getOrCreateShopDataset(mockAuthState.shopId);
      return {
        userId: mockAuthState.userId,
        userEmail: "tester@dhandly.local",
        shop: ds.shop,
        role: mockAuthState.role,
        mode: "local_demo" as const,
      };
    }),
    requireAdminContext: vi.fn(async () => {
      if (!mockAuthState.adminAuthenticated) {
        throw new DhandlyError("Forbidden: Admin privileges required.", "FORBIDDEN");
      }
      return {
        userId: mockAuthState.userId,
        userEmail: "admin@dhandly.local",
        role: "admin" as const,
        mode: "local_demo" as const,
      };
    }),
  };
});

import { POST as expensesPost } from "@/app/api/expenses/route";
import { POST as remindersPost } from "@/app/api/reminders/route";
import { PATCH as languagePatch } from "@/app/api/user/language/route";
import { GET as adminOverviewGet } from "@/app/api/admin/overview/route";
import { POST as chatPost } from "@/app/api/chat/route";

function clearRateLimits() {
  const g = globalThis as unknown as { __dhandlyRateLimits?: Map<string, unknown> };
  g.__dhandlyRateLimits?.clear();
}

describe("Critical P0 Remediation: IMP-001, IMP-002, IMP-003", () => {
  beforeEach(() => {
    resetLocalDemoStore();
    clearRateLimits();
    mockAuthState.authenticated = true;
    mockAuthState.role = "owner";
    mockAuthState.shopId = DEMO_SHOP_ID;
    mockAuthState.userId = DEMO_USER_ID;
    mockAuthState.adminAuthenticated = true;
    delete process.env.DHANDLY_DISABLE_RATE_LIMIT;
    delete process.env.DHANDLY_MUTATION_RATE_LIMIT;
    delete process.env.DHANDLY_CHAT_RATE_LIMIT;
  });

  describe("IMP-001: Route-level RBAC & rate limiting", () => {
    it("blocks staff on POST /api/expenses, allows manager/owner, and enforces rate limit", async () => {
      mockAuthState.authenticated = false;
      const unauthRes = await expensesPost(
        new NextRequest("http://localhost:3000/api/expenses", {
          method: "POST",
          body: JSON.stringify({
            description: "Electricity",
            amount: 500,
            idempotencyKey: randomUUID(),
          }),
        })
      );
      expect(unauthRes.status).toBe(401);

      mockAuthState.authenticated = true;
      mockAuthState.role = "staff";
      const staffRes = await expensesPost(
        new NextRequest("http://localhost:3000/api/expenses", {
          method: "POST",
          body: JSON.stringify({
            description: "Electricity",
            amount: 500,
            idempotencyKey: randomUUID(),
          }),
        })
      );
      expect(staffRes.status).toBe(403);

      mockAuthState.role = "manager";
      const mgrRes = await expensesPost(
        new NextRequest("http://localhost:3000/api/expenses", {
          method: "POST",
          body: JSON.stringify({
            description: "Electricity",
            amount: 500,
            idempotencyKey: randomUUID(),
          }),
        })
      );
      expect(mgrRes.status).toBe(201);

      process.env.DHANDLY_MUTATION_RATE_LIMIT = "1";
      clearRateLimits();
      await expensesPost(
        new NextRequest("http://localhost:3000/api/expenses", {
          method: "POST",
          body: JSON.stringify({
            description: "Water",
            amount: 100,
            idempotencyKey: randomUUID(),
          }),
        })
      );
      const limitedRes = await expensesPost(
        new NextRequest("http://localhost:3000/api/expenses", {
          method: "POST",
          body: JSON.stringify({
            description: "Water 2",
            amount: 100,
            idempotencyKey: randomUUID(),
          }),
        })
      );
      expect(limitedRes.status).toBe(429);
    });

    it("enforces auth, cross-shop isolation, and rate limiting on POST /api/reminders", async () => {
      const cust = await createCustomer(DEMO_SHOP_ID, { name: "Ramesh", phone: "9876543210" });
      const otherShopCust = await createCustomer("99999999-9999-4999-8999-999999999999", {
        name: "Other Shop Cust",
      });

      mockAuthState.authenticated = false;
      const unauth = await remindersPost(
        new NextRequest("http://localhost:3000/api/reminders", {
          method: "POST",
          body: JSON.stringify({ customerId: cust.id }),
        })
      );
      expect(unauth.status).toBe(401);

      mockAuthState.authenticated = true;
      mockAuthState.role = "staff";
      const crossShop = await remindersPost(
        new NextRequest("http://localhost:3000/api/reminders", {
          method: "POST",
          body: JSON.stringify({ customerId: otherShopCust.id }),
        })
      );
      expect(crossShop.status).toBe(404);

      process.env.DHANDLY_MUTATION_RATE_LIMIT = "1";
      clearRateLimits();
      const ok = await remindersPost(
        new NextRequest("http://localhost:3000/api/reminders", {
          method: "POST",
          body: JSON.stringify({ customerId: cust.id }),
        })
      );
      expect(ok.status).toBe(201);

      const limited = await remindersPost(
        new NextRequest("http://localhost:3000/api/reminders", {
          method: "POST",
          body: JSON.stringify({ customerId: cust.id }),
        })
      );
      expect(limited.status).toBe(429);
    });

    it("enforces auth and rate limiting on PATCH /api/user/language", async () => {
      mockAuthState.authenticated = false;
      const unauth = await languagePatch(
        new NextRequest("http://localhost:3000/api/user/language", {
          method: "PATCH",
          body: JSON.stringify({ language: "bn" }),
        })
      );
      expect(unauth.status).toBe(401);

      mockAuthState.authenticated = true;
      process.env.DHANDLY_MUTATION_RATE_LIMIT = "1";
      clearRateLimits();
      const ok = await languagePatch(
        new NextRequest("http://localhost:3000/api/user/language", {
          method: "PATCH",
          body: JSON.stringify({ language: "hi" }),
        })
      );
      expect(ok.status).toBe(200);

      const limited = await languagePatch(
        new NextRequest("http://localhost:3000/api/user/language", {
          method: "PATCH",
          body: JSON.stringify({ language: "en" }),
        })
      );
      expect(limited.status).toBe(429);
    });
  });

  describe("IMP-002: Platform admin privacy redaction", () => {
    it("redacts customer PII and financial amounts from GET /api/admin/overview", async () => {
      const cust = await createCustomer(DEMO_SHOP_ID, {
        name: "Suresh Private Name",
        phone: "9988776655",
      });
      await logActivity(DEMO_SHOP_ID, {
        actorUserId: DEMO_USER_ID,
        actionType: "payment.record",
        entityType: "payment",
        entityId: randomUUID(),
        summary: `Recorded ₹4321 (upi) from ${cust.name} (${cust.phone}). Remaining due: ₹1234`,
      });

      const res = await adminOverviewGet();
      expect(res.status).toBe(200);
      const bodyText = await res.text();
      expect(bodyText).not.toContain("Suresh Private Name");
      expect(bodyText).not.toContain("9988776655");
      expect(bodyText).not.toContain("4321");
      expect(bodyText).not.toContain("1234");
      const json = JSON.parse(bodyText) as {
        stats: { totalShops: number };
        activityLogs: Array<{ action_type: string; summary: string }>;
      };
      expect(json.stats.totalShops).toBeGreaterThanOrEqual(1);
      expect(json.activityLogs[0].summary).toContain("Operational event: payment.record (payment)");
    });
  });

  describe("IMP-003: Server-enforced confirmation gates for sensitive AI mutations", () => {
    it("prepares pending action without mutating DB when requireConfirmation is true", async () => {
      const ds = getOrCreateShopDataset(DEMO_SHOP_ID);
      const cust = await createCustomer(DEMO_SHOP_ID, { name: "Vikram" });
      const dal = await createProduct(DEMO_SHOP_ID, { name: "Toor Dal", unit: "kg", price: 120, stockQty: 20 });
      const initialOrderCount = (await listOrders(DEMO_SHOP_ID)).length;
      const initialPayCount = (await listPayments(DEMO_SHOP_ID)).length;

      const ctx = {
        shop: ds.shop,
        userId: DEMO_USER_ID,
        role: "owner" as const,
        userMessage: "Vikram ordered 2 kg Toor Dal, paid ₹100",
        requireConfirmation: true,
      };

      const draft = await execOrderCreate(ctx, {
        customerNameOrId: cust.id,
        items: [{ productNameOrId: "Toor Dal", quantity: 2 }],
        paymentAmount: 100,
        paymentMethod: "cash",
      });
      expect(draft.status).toBe("needs_confirmation");
      expect(draft.summary).toContain("Vikram");
      expect(draft.summary).toContain("Toor Dal");
      expect(draft.summary).toContain("240");
      expect((await listOrders(DEMO_SHOP_ID)).length).toBe(initialOrderCount);
      expect((await listProducts(DEMO_SHOP_ID)).find((p) => p.id === dal.id)?.stock_qty).toBe(20);

      // Now actually create an order & payment in DB (direct execution), then test gates on payment/correct/return/cancel
      const tx = await createOrderTransaction({
        shopId: DEMO_SHOP_ID,
        customerId: cust.id,
        items: [{ productId: dal.id, quantity: 2 }],
        paymentAmount: 50,
        paymentMethod: "cash",
        idempotencyKey: randomUUID(),
      });
      const pay = await recordPayment({
        shopId: DEMO_SHOP_ID,
        customerId: cust.id,
        amount: 50,
        method: "upi",
        idempotencyKey: randomUUID(),
      });

      const payDraft = await execPaymentRecord(
        { ...ctx, userMessage: "Vikram paid ₹30 cash" },
        { customerNameOrId: cust.id, amount: 30, method: "cash" }
      );
      expect(payDraft.status).toBe("needs_confirmation");
      expect((await listPayments(DEMO_SHOP_ID)).length).toBe(initialPayCount + 2);

      const payCorrDraft = await execPaymentCorrect(
        { ...ctx, userMessage: "Correct Vikram payment to ₹40" },
        { customerNameOrId: cust.id, paymentId: pay.payment.id, newAmount: 40, reason: "Typo" }
      );
      expect(payCorrDraft.status).toBe("needs_confirmation");

      const ordCorrDraft = await execOrderCorrect(
        { ...ctx, userMessage: "Change Vikram Toor Dal to 3" },
        { customerNameOrId: cust.id, productNameOrId: dal.id, newQuantity: 3, reason: "Update" }
      );
      expect(ordCorrDraft.status).toBe("needs_confirmation");

      const retDraft = await execReturnCreate(
        { ...ctx, userMessage: "Vikram returned 1 kg Toor Dal" },
        { customerNameOrId: cust.id, invoiceNumberOrId: tx.invoiceId, productNameOrId: dal.id, quantity: 1 }
      );
      expect(retDraft.status).toBe("needs_confirmation");

      const cancelDraft = await execInvoiceCancel(
        { ...ctx, userMessage: `Cancel invoice ${tx.invoiceNumber} for Vikram` },
        { customerNameOrId: cust.id, invoiceNumberOrId: tx.invoiceId, reason: "Mistake" }
      );
      expect(cancelDraft.status).toBe("needs_confirmation");
      expect((await listInvoices(DEMO_SHOP_ID)).find((i) => i.id === tx.invoiceId)?.status).not.toBe("cancelled");
    });

    it("enforces single-use, user/shop binding, expiry, cancellation, and concurrency on POST /api/chat confirmAction", async () => {
      const ds = getOrCreateShopDataset(DEMO_SHOP_ID);
      const cust = await createCustomer(DEMO_SHOP_ID, { name: "Karan" });
      const moong = await createProduct(DEMO_SHOP_ID, { name: "Moong Dal", unit: "kg", price: 110, stockQty: 30 });
      const conv = await getOrCreateConversation(DEMO_SHOP_ID, DEMO_USER_ID);
      const initialOrderCount = (await listOrders(DEMO_SHOP_ID)).length;

      const draft = await execOrderCreate(
        {
          shop: ds.shop,
          userId: DEMO_USER_ID,
          role: "owner",
          userMessage: "Karan ordered 2 kg Moong Dal",
          requireConfirmation: true,
        },
        { customerNameOrId: cust.id, items: [{ productNameOrId: "Moong Dal", quantity: 2 }] }
      );
      expect(draft.status).toBe("needs_confirmation");
      const validatedArgs = (draft.data?.validatedArgs as Record<string, unknown>) || {};

      // 1. Wrong user cannot claim token -> 403
      const pending = await createPendingConfirmation({
        shopId: DEMO_SHOP_ID,
        userId: DEMO_USER_ID,
        conversationId: conv.id,
        actionName: "order.create",
        description: draft.summary,
        validatedArgs,
        originalUserMessage: "Karan ordered 2 kg Moong Dal",
      });

      mockAuthState.userId = "33333333-3333-4333-8333-333333333333";
      const wrongUserRes = await chatPost(
        new NextRequest("http://localhost:3000/api/chat", {
          method: "POST",
          body: JSON.stringify({
            message: "Confirm",
            conversationId: conv.id,
            confirmAction: { confirmationToken: pending.token, decision: "confirm" },
          }),
        })
      );
      expect(wrongUserRes.status).toBe(403);
      mockAuthState.userId = DEMO_USER_ID;

      // 2. Cancellation leaves DB unchanged & prevents reuse
      const cancelRes = await chatPost(
        new NextRequest("http://localhost:3000/api/chat", {
          method: "POST",
          body: JSON.stringify({
            message: "Cancel",
            conversationId: conv.id,
            confirmAction: { confirmationToken: pending.token, decision: "cancel" },
          }),
        })
      );
      expect(cancelRes.status).toBe(200);
      expect((await listOrders(DEMO_SHOP_ID)).length).toBe(initialOrderCount);

      const reuseCancelled = await chatPost(
        new NextRequest("http://localhost:3000/api/chat", {
          method: "POST",
          body: JSON.stringify({
            message: "Confirm",
            conversationId: conv.id,
            confirmAction: { confirmationToken: pending.token, decision: "confirm" },
          }),
        })
      );
      expect(reuseCancelled.status).toBe(409);

      // 3. Expired token -> 400 and no mutation
      const expired2 = await createPendingConfirmation({
        shopId: DEMO_SHOP_ID,
        userId: DEMO_USER_ID,
        conversationId: conv.id,
        actionName: "order.create",
        description: draft.summary,
        validatedArgs,
        originalUserMessage: "Karan ordered 2 kg Moong Dal",
        ttlMs: 1000,
      });
      // Force expiry in local store
      const recordObj = ds.idempotencyKeys.get(`ai-confirm:${expired2.token}`) as { expiresAt: string };
      recordObj.expiresAt = new Date(Date.now() - 5000).toISOString();
      const expiredRes = await chatPost(
        new NextRequest("http://localhost:3000/api/chat", {
          method: "POST",
          body: JSON.stringify({
            message: "Confirm",
            conversationId: conv.id,
            confirmAction: { confirmationToken: expired2.token, decision: "confirm" },
          }),
        })
      );
      expect(expiredRes.status).toBe(400);
      expect((await listOrders(DEMO_SHOP_ID)).length).toBe(initialOrderCount);

      // 4. Concurrent confirmations -> at most ONE executes
      const livePending = await createPendingConfirmation({
        shopId: DEMO_SHOP_ID,
        userId: DEMO_USER_ID,
        conversationId: conv.id,
        actionName: "order.create",
        description: draft.summary,
        validatedArgs,
        originalUserMessage: "Karan ordered 2 kg Moong Dal",
      });

      const [r1, r2] = await Promise.all([
        chatPost(
          new NextRequest("http://localhost:3000/api/chat", {
            method: "POST",
            body: JSON.stringify({
              message: "Confirm",
              conversationId: conv.id,
              confirmAction: { confirmationToken: livePending.token, decision: "confirm" },
            }),
          })
        ),
        chatPost(
          new NextRequest("http://localhost:3000/api/chat", {
            method: "POST",
            body: JSON.stringify({
              message: "Confirm",
              conversationId: conv.id,
              confirmAction: { confirmationToken: livePending.token, decision: "confirm" },
            }),
          })
        ),
      ]);

      const statuses = [r1.status, r2.status].sort();
      expect(statuses).toEqual([200, 409]);
      expect((await listOrders(DEMO_SHOP_ID)).length).toBe(initialOrderCount + 1);
      expect((await listProducts(DEMO_SHOP_ID)).find((p) => p.id === moong.id)?.stock_qty).toBe(28);
    });
  });
});
