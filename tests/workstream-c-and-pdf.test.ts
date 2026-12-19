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
  createReminder,
  listOrders,
  listProducts,
  listReminders,
} from "@/lib/db/repository";
import { createPurchase, createSupplier, listSuppliers } from "@/lib/db/erp-repository";

const mockAuthState = vi.hoisted(() => ({
  role: "owner" as "owner" | "manager" | "staff",
  shopId: "11111111-1111-4111-8111-111111111111",
  userId: "22222222-2222-4222-8222-222222222222",
}));

vi.mock("@/lib/auth/context", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth/context")>("@/lib/auth/context");
  return {
    ...actual,
    requireShopContext: vi.fn(async () => {
      const ds = getOrCreateShopDataset(mockAuthState.shopId);
      return {
        userId: mockAuthState.userId,
        userEmail: "owner@dhandly.local",
        shop: ds.shop,
        role: mockAuthState.role,
        mode: "local_demo" as const,
      };
    }),
  };
});

import { PATCH as ordersPatch } from "@/app/api/orders/route";
import { PATCH as remindersPatch } from "@/app/api/reminders/route";
import { PATCH as suppliersPatch } from "@/app/api/suppliers/route";
import { PATCH as purchasesPatch } from "@/app/api/purchases/route";
import { GET as membersGet, POST as membersPost } from "@/app/api/members/route";
import { GET as dashboardGet } from "@/app/api/dashboard/route";
import { GET as customerPdfGet } from "@/app/api/customers/[id]/pdf/route";
import { GET as reportPdfGet } from "@/app/api/reports/pdf/route";
import { generateInvoicePdfBytes } from "@/lib/pdf/invoice-pdf";
import { renderHtmlToPdfBytes } from "@/lib/pdf/chromium-pdf";
import { listStockMovements } from "@/lib/db/repository";
import { execInvoicePdfLink } from "@/lib/ai/tools";

describe("Workstream C & D: Operational Workflows, Report PDFs, and Body Limits", () => {
  beforeEach(() => {
    resetLocalDemoStore();
    mockAuthState.role = "owner";
    mockAuthState.shopId = DEMO_SHOP_ID;
    mockAuthState.userId = DEMO_USER_ID;
    process.env.DHANDLY_DISABLE_RATE_LIMIT = "true";
  });

  it("updates order delivery status and adds order item via PATCH /api/orders", async () => {
    const cust = await createCustomer(DEMO_SHOP_ID, { name: "Rohan" });
    const rice = await createProduct(DEMO_SHOP_ID, { name: "Rice", unit: "kg", price: 60, stockQty: 20 });
    const sugar = await createProduct(DEMO_SHOP_ID, { name: "Sugar", unit: "kg", price: 45, stockQty: 20 });
    const tx = await createOrderTransaction({
      shopId: DEMO_SHOP_ID,
      customerId: cust.id,
      items: [{ productId: rice.id, quantity: 2 }],
      idempotencyKey: randomUUID(),
    });

    const delivRes = await ordersPatch(
      new NextRequest("http://localhost:3000/api/orders", {
        method: "PATCH",
        body: JSON.stringify({
          action: "delivery_status",
          orderId: tx.orderId,
          deliveryStatus: "delivered",
        }),
      })
    );
    expect(delivRes.status).toBe(200);
    const updatedOrder = (await listOrders(DEMO_SHOP_ID)).find((o) => o.id === tx.orderId);
    expect(updatedOrder?.delivery_status).toBe("delivered");
    expect(updatedOrder?.status).toBe("delivered");

    const addRes = await ordersPatch(
      new NextRequest("http://localhost:3000/api/orders", {
        method: "PATCH",
        body: JSON.stringify({
          action: "add_item",
          orderId: tx.orderId,
          productId: sugar.id,
          quantity: 1,
          idempotencyKey: randomUUID(),
        }),
      })
    );
    expect(addRes.status).toBe(200);
    expect((await listProducts(DEMO_SHOP_ID)).find((p) => p.id === sugar.id)?.stock_qty).toBe(19);
  });

  it("updates reminder status, supplier details, and processes idempotent purchase returns", async () => {
    const cust = await createCustomer(DEMO_SHOP_ID, { name: "Meena" });
    const rem = await createReminder(DEMO_SHOP_ID, {
      customerId: cust.id,
      amountDue: 300,
      draftMessage: "Please pay ₹300",
    });

    const remRes = await remindersPatch(
      new NextRequest("http://localhost:3000/api/reminders", {
        method: "PATCH",
        body: JSON.stringify({ reminderId: rem.id, status: "resolved" }),
      })
    );
    expect(remRes.status).toBe(200);
    expect((await listReminders(DEMO_SHOP_ID))[0].status).toBe("resolved");

    const sup = await createSupplier(DEMO_SHOP_ID, { name: "Old Supplier" });
    const supRes = await suppliersPatch(
      new NextRequest("http://localhost:3000/api/suppliers", {
        method: "PATCH",
        body: JSON.stringify({ supplierId: sup.id, name: "New Wholesale Mart", phone: "9876500000" }),
      })
    );
    expect(supRes.status).toBe(200);
    expect((await listSuppliers(DEMO_SHOP_ID))[0].name).toBe("New Wholesale Mart");

    const oil = await createProduct(DEMO_SHOP_ID, { name: "Mustard Oil", unit: "L", price: 160, stockQty: 0 });
    const pur = await createPurchase(DEMO_SHOP_ID, {
      supplierId: sup.id,
      items: [{ productId: oil.id, quantity: 10, unitCost: 130 }],
      idempotencyKey: randomUUID(),
    });
    expect((await listProducts(DEMO_SHOP_ID)).find((p) => p.id === oil.id)?.stock_qty).toBe(10);

    const retKey = randomUUID();
    const retRes = await purchasesPatch(
      new NextRequest("http://localhost:3000/api/purchases", {
        method: "PATCH",
        body: JSON.stringify({
          purchaseId: pur.id,
          items: [{ productId: oil.id, quantity: 2 }],
          reason: "Damaged bottles",
          idempotencyKey: retKey,
        }),
      })
    );
    expect(retRes.status).toBe(200);
    expect((await listProducts(DEMO_SHOP_ID)).find((p) => p.id === oil.id)?.stock_qty).toBe(8);
    const movements = await listStockMovements(DEMO_SHOP_ID);
    expect(movements.some((m) => m.reference_id === pur.id && m.movement_type === "return" && m.quantity_delta === -2)).toBe(true);
    const dsAfter = getOrCreateShopDataset(DEMO_SHOP_ID);
    expect(dsAfter.supplierLedger.some((l) => l.supplier_id === sup.id && l.debit === 260 && l.entry_type === "manual_adjustment")).toBe(true);

    // Replay with same idempotencyKey does not deduct twice
    const replayRes = await purchasesPatch(
      new NextRequest("http://localhost:3000/api/purchases", {
        method: "PATCH",
        body: JSON.stringify({
          purchaseId: pur.id,
          items: [{ productId: oil.id, quantity: 2 }],
          reason: "Damaged bottles",
          idempotencyKey: retKey,
        }),
      })
    );
    expect(replayRes.status).toBe(200);
    expect((await listProducts(DEMO_SHOP_ID)).find((p) => p.id === oil.id)?.stock_qty).toBe(8);
  });

  it("enforces member permissions and supports date-range dashboards", async () => {
    mockAuthState.role = "staff";
    const staffMembersRes = await membersGet();
    expect(staffMembersRes.status).toBe(403);

    mockAuthState.role = "manager";
    const mgrPostRes = await membersPost(
      new NextRequest("http://localhost:3000/api/members", {
        method: "POST",
        body: JSON.stringify({ email: "staff@example.com", role: "staff" }),
      })
    );
    expect(mgrPostRes.status).toBe(403);

    mockAuthState.role = "owner";
    const ownerMembersRes = await membersGet();
    expect(ownerMembersRes.status).toBe(200);

    // Date-range dashboard
    const dashRes = await dashboardGet(
      new NextRequest("http://localhost:3000/api/dashboard?from=2026-01-01&to=2026-12-31")
    );
    expect(dashRes.status).toBe(200);
    const dashJson = (await dashRes.json()) as { summary: { dateRange: { fromDate: string } } };
    expect(dashJson.summary.dateRange.fromDate).toBe("2026-01-01");

  });

  it("renders the multilingual customer ledger PDF", async () => {
    const cust = await createCustomer(DEMO_SHOP_ID, { name: "রাহুল (राहुल)" });
    const custPdfRes = await customerPdfGet(
      new NextRequest(`http://localhost:3000/api/customers/${cust.id}/pdf`),
      { params: Promise.resolve({ id: cust.id }) }
    );
    expect(custPdfRes.status).toBe(200);
    expect(custPdfRes.headers.get("content-type")).toBe("application/pdf");

  }, 20000);

  it("renders the sales report PDF", async () => {
    const salesPdfRes = await reportPdfGet(
      new NextRequest("http://localhost:3000/api/reports/pdf?type=sales")
    );
    expect(salesPdfRes.status).toBe(200);
  }, 20000);

  it("renders the dues report PDF", async () => {
    const duesPdfRes = await reportPdfGet(
      new NextRequest("http://localhost:3000/api/reports/pdf?type=dues")
    );
    expect(duesPdfRes.status).toBe(200);

  }, 20000);

  it("embeds fonts in invoices with Bengali, Hindi and mixed scripts", async () => {
    const ds = getOrCreateShopDataset(DEMO_SHOP_ID);
    ds.shop.name = "মা তারা স্টোর / माँ तारा स्टोर";
    ds.shop.address = "কলকাতা / कोलकाता";
    const indicCust = await createCustomer(DEMO_SHOP_ID, {
      name: "রাহুল শর্মা / राहुल शर्मा / Rahul शर्मा",
      address: "কলকাতা / कोलकाता",
    });

    const pdfBytes = await generateInvoicePdfBytes({
      shop: ds.shop,
      settings: { ...ds.settings, business_name: ds.shop.name, address: ds.shop.address },
      customer: {
        ...indicCust,
        business_name: "রহুল ট্রেডার্স / राहुल ट्रेडर्स",
        total_billed: 590,
        total_paid: 200,
        outstanding_balance: 390,
      },
      invoice: {
        id: randomUUID(),
        shop_id: DEMO_SHOP_ID,
        customer_id: indicCust.id,
        order_id: null,
        invoice_number: "INV-BN-HI-1",
        status: "partial",
        subtotal: 590,
        tax_amount: 0,
        discount_amount: 0,
        total_amount: 590,
        paid_amount: 200,
        due_date: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      items: [
        {
          id: randomUUID(),
          shop_id: DEMO_SHOP_ID,
          invoice_id: "inv-1",
          product_id: null,
          description: "Order ₹590 — 5 kg বাসমতী চাল / बासमती चावल",
          unit: "kg",
          quantity: 5,
          unit_price: 80,
          line_total: 400,
          created_at: new Date().toISOString(),
        },
        {
          id: randomUUID(),
          shop_id: DEMO_SHOP_ID,
          invoice_id: "inv-1",
          product_id: null,
          description: "রহুল প্যাক / राहुल आटा",
          unit: "kg",
          quantity: 2,
          unit_price: 95,
          line_total: 190,
          created_at: new Date().toISOString(),
        },
      ],
    });
    const pdfHeader = Buffer.from(pdfBytes.slice(0, 5)).toString("utf8");
    expect(pdfHeader).toBe("%PDF-");
    expect(pdfBytes.byteLength).toBeGreaterThan(10000);
    // Embedded TrueType font streams (FontFile2) are present from Chromium/HarfBuzz
    expect(Buffer.from(pdfBytes).includes("FontFile2")).toBe(true);

  }, 20000);

  it("rejects oversized bodies, missing Chromium and cross-shop PDF requests", async () => {
    const hugeBody = JSON.stringify({ supplierId: "s1", notes: "x".repeat(1_100_000) });
    const tooLargeRes = await suppliersPatch(
      new NextRequest("http://localhost:3000/api/suppliers", {
        method: "PATCH",
        body: hugeBody,
      })
    );
    expect(tooLargeRes.status).toBe(413);

    // Missing Chromium throws SERVICE_UNAVAILABLE (503) rather than silent broken Unicode output
    await expect(
      renderHtmlToPdfBytes("<html><body>রাহুল</body></html>", {
        executableFinder: () => null,
        sparticuzFinder: async () => null,
      })
    ).rejects.toThrow(/Chromium executable was found/);

    // Cross-shop isolation on new endpoints
    const shopBCust = await createCustomer("99999999-9999-4999-8999-999999999999", { name: "Shop B Cust" });
    const crossPdfRes = await customerPdfGet(
      new NextRequest(`http://localhost:3000/api/customers/${shopBCust.id}/pdf`),
      { params: Promise.resolve({ id: shopBCust.id }) }
    );
    expect(crossPdfRes.status).toBe(404);
  }, 20000);

  it("resolves invoice.pdf from 'this order' context and by order number", async () => {
    const ds = getOrCreateShopDataset(DEMO_SHOP_ID);
    const cust = await createCustomer(DEMO_SHOP_ID, { name: "Afroz" });
    const rice = await createProduct(DEMO_SHOP_ID, { name: "Rice", unit: "kg", price: 60, stockQty: 20 });
    const tx = await createOrderTransaction({
      shopId: DEMO_SHOP_ID,
      customerId: cust.id,
      items: [{ productId: rice.id, quantity: 3 }],
      idempotencyKey: randomUUID(),
    });
    const orderNumber = (await listOrders(DEMO_SHOP_ID)).find((o) => o.id === tx.orderId)!.order_number;

    const ctx = {
      shop: ds.shop,
      userId: DEMO_USER_ID,
      role: "owner" as const,
      conversationId: randomUUID(),
      messageId: randomUUID(),
      leaseToken: randomUUID(),
      userMessage: "give the invoice of this order",
      priorMessages: [
        {
          id: randomUUID(),
          shop_id: DEMO_SHOP_ID,
          conversation_id: "conv-1",
          role: "assistant" as const,
          content: `Repeated order for Afroz (${orderNumber}): ₹180`,
          action_results: [
            {
              tool: "order.repeat",
              status: "success" as const,
              summary: `Repeated order ${orderNumber}`,
              data: { orderId: tx.orderId, orderNumber, invoiceId: tx.invoiceId, customerName: "Afroz" },
            },
          ],
          created_at: new Date().toISOString(),
        },
      ],
      operationCounters: {},
      requireConfirmation: true,
    };

    const byContext = await execInvoicePdfLink(ctx, { invoiceNumberOrCustomer: "this order" });
    expect(byContext.status).toBe("success");
    expect((byContext.data as { pdfUrl?: string }).pdfUrl).toBe(`/api/invoices/${tx.invoiceId}/pdf`);

    const byOrderNumber = await execInvoicePdfLink(ctx, { invoiceNumberOrCustomer: orderNumber });
    expect(byOrderNumber.status).toBe("success");
    expect((byOrderNumber.data as { invoiceId?: string }).invoiceId).toBe(tx.invoiceId);
  });
});
