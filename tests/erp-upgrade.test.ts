import { beforeEach, describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { DEMO_SHOP_ID, DEMO_USER_ID, getOrCreateShopDataset, resetLocalDemoStore } from "@/lib/db/local-store";
import { createCustomer, createProduct, recordPayment } from "@/lib/db/repository";
import {
  adjustProductStock,
  cancelInvoice,
  createProductReturn,
  createPurchase,
  createStandaloneInvoice,
  createSupplier,
  getCustomerProfile,
  getInvoiceDetail,
  listCustomerLedger,
  listCustomersWithAdvances,
  listSuppliers,
  setCustomerOpeningBalance,
} from "@/lib/db/erp-repository";
import { generateInvoicePdfBytes } from "@/lib/pdf/invoice-pdf";

describe("DHANDLY Wholesale ERP Upgrade — Financial & Isolation Suite", () => {
  beforeEach(() => {
    resetLocalDemoStore();
  });

  it("Case 1 — Opening Advance: ₹1,000 advance + ₹3,000 invoice + ₹1,000 payment = ₹1,000 outstanding", async () => {
    const cust = await createCustomer(DEMO_SHOP_ID, { name: "Advance Buyer" });
    const ob = await setCustomerOpeningBalance(DEMO_SHOP_ID, cust.id, {
      type: "advance",
      amount: 1000,
      userId: DEMO_USER_ID,
      idempotencyKey: "erp-ob-1",
    });
    expect(ob.customer.advance_balance).toBe(1000);
    expect(ob.customer.outstanding_balance).toBe(0);

    // Prevent duplicate opening balance
    await expect(
      setCustomerOpeningBalance(DEMO_SHOP_ID, cust.id, { type: "due", amount: 500, idempotencyKey: "erp-ob-2" })
    ).rejects.toThrow("already been initialized");

    const prod = await createProduct(DEMO_SHOP_ID, { name: "Bulk Sugar", price: 100, stockQty: 50 });

    const inv = (await createStandaloneInvoice({
      shopId: DEMO_SHOP_ID,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 30 }], // 3000
      useAdvance: true,
      immediatePayment: 1000,
      userId: DEMO_USER_ID,
    })) as { invoice: { total_amount: number; advance_used: number; paid_amount: number }; customerOutstanding: number; customerAdvance: number };

    expect(inv.invoice.total_amount).toBe(3000);
    expect(inv.invoice.advance_used).toBe(1000);
    expect(inv.invoice.paid_amount).toBe(1000);
    expect(inv.customerOutstanding).toBe(1000);
    expect(inv.customerAdvance).toBe(0);

    const ledger = await listCustomerLedger(DEMO_SHOP_ID, cust.id);
    expect(ledger.length).toBe(3); // opening_advance, invoice_debit, payment_credit
    expect(ledger[ledger.length - 1].running_balance).toBe(1000);
    expect(ledger[ledger.length - 1].balance_type).toBe("due");
  });

  it("Case 2 — Partial Payment: ₹5,000 invoice - ₹2,000 - ₹1,000 = ₹2,000 outstanding", async () => {
    const cust = await createCustomer(DEMO_SHOP_ID, { name: "Partial Buyer" });
    const prod = await createProduct(DEMO_SHOP_ID, { name: "Wholesale Oil", price: 500, stockQty: 30 });

    await createStandaloneInvoice({
      shopId: DEMO_SHOP_ID,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 10 }], // 5000
      immediatePayment: 2000,
    });

    const pay2 = await recordPayment({
      shopId: DEMO_SHOP_ID,
      customerId: cust.id,
      amount: 1000,
      method: "upi",
      idempotencyKey: "erp-test-pay-2",
    });
    expect(pay2.customerOutstanding).toBe(2000);
  });

  it("Case 3 & 4 — Product Return & Inventory: 100 - 10 + 3 = 93 stock & ₹1,000 return credit", async () => {
    const cust = await createCustomer(DEMO_SHOP_ID, { name: "Return Buyer" });
    const prod = await createProduct(DEMO_SHOP_ID, { name: "Ghee Tin", price: 500, stockQty: 100 });

    const inv = (await createStandaloneInvoice({
      shopId: DEMO_SHOP_ID,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 10 }], // 5000
      immediatePayment: 0,
    })) as { invoice: { id: string } };

    const ds = getOrCreateShopDataset(DEMO_SHOP_ID);
    expect(ds.products.find((p) => p.id === prod.id)?.stock_qty).toBe(90);

    const ret = await createProductReturn({
      shopId: DEMO_SHOP_ID,
      invoiceId: inv.invoice.id,
      items: [{ productId: prod.id, quantity: 3 }], // 1500
      restoreStock: true,
      settlementType: "advance",
      reason: "Damaged outer seal",
      idempotencyKey: "erp-test-ret-1",
    });

    expect(ret.returnRecord.total_amount).toBe(1500);
    expect(ret.customerOutstanding).toBe(3500);
    expect(ds.products.find((p) => p.id === prod.id)?.stock_qty).toBe(93);

    // Cannot return more than remaining invoice quantity (10 - 3 = 7)
    await expect(
      createProductReturn({
        shopId: DEMO_SHOP_ID,
        invoiceId: inv.invoice.id,
        items: [{ productId: prod.id, quantity: 8 }],
        idempotencyKey: "erp-test-ret-over",
      })
    ).rejects.toThrow("max returnable remaining is 7");
  });

  it("Case 5 — Duplicate Invoice/Payment Prevention via Idempotency Key", async () => {
    const cust = await createCustomer(DEMO_SHOP_ID, { name: "Idempotent Buyer" });
    const prod = await createProduct(DEMO_SHOP_ID, { name: "Tea Box", price: 100, stockQty: 20 });

    const first = (await createStandaloneInvoice({
      shopId: DEMO_SHOP_ID,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 5 }],
      idempotencyKey: "inv-idem-001",
    })) as { invoice: { id: string } };

    const second = (await createStandaloneInvoice({
      shopId: DEMO_SHOP_ID,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 5 }],
      idempotencyKey: "inv-idem-001",
    })) as { invoice: { id: string } };

    expect(first.invoice.id).toBe(second.invoice.id);
    const ds = getOrCreateShopDataset(DEMO_SHOP_ID);
    expect(ds.products.find((p) => p.id === prod.id)?.stock_qty).toBe(15);
  });

  it("Case 6 — Tenant Isolation across Shop A and Shop B", async () => {
    const shopBId = "99999999-9999-4999-8999-999999999999";
    getOrCreateShopDataset(shopBId, "Shop B");
    const shopACustomers = await listCustomersWithAdvances(DEMO_SHOP_ID);
    const shopBCustomers = await listCustomersWithAdvances(shopBId);
    expect(shopACustomers.length).toBeGreaterThan(0);
    expect(shopBCustomers.length).toBe(0);
  });

  it("Case 7 — Genuine A4 PDF Generation returns valid %PDF binary", async () => {
    const ds = getOrCreateShopDataset(DEMO_SHOP_ID);
    const invId = ds.invoices[0].id;
    const detail = await getInvoiceDetail(DEMO_SHOP_ID, invId);
    const pdfBytes = await generateInvoicePdfBytes(detail);
    const header = Buffer.from(pdfBytes.slice(0, 5)).toString("ascii");
    expect(header).toBe("%PDF-");
    expect(pdfBytes.length).toBeGreaterThan(1000);
  });

  it("Case 8 — Invoice Cancellation, Stock Adjustment & Supplier Purchase", async () => {
    const cust = await createCustomer(DEMO_SHOP_ID, { name: "Cancel Test" });
    const prod = await createProduct(DEMO_SHOP_ID, { name: "Flour Bag", price: 200, stockQty: 20 });

    const inv = (await createStandaloneInvoice({
      shopId: DEMO_SHOP_ID,
      customerId: cust.id,
      items: [{ productId: prod.id, quantity: 5 }],
    })) as { invoice: { id: string } };

    const ds = getOrCreateShopDataset(DEMO_SHOP_ID);
    expect(ds.products.find((p) => p.id === prod.id)?.stock_qty).toBe(15);

    await cancelInvoice(DEMO_SHOP_ID, inv.invoice.id, "Customer cancelled order", undefined, "erp-test-cancel-1");
    expect(ds.products.find((p) => p.id === prod.id)?.stock_qty).toBe(20);

    await adjustProductStock(DEMO_SHOP_ID, prod.id, {
      delta: 5,
      reason: "Physical audit count",
      idempotencyKey: "erp-stk-1",
    });
    expect(ds.products.find((p) => p.id === prod.id)?.stock_qty).toBe(25);

    const sup = await createSupplier(DEMO_SHOP_ID, { name: "Bengal Mills" });
    const pur = await createPurchase(DEMO_SHOP_ID, {
      supplierId: sup.id,
      paidAmount: 400,
      items: [{ productId: prod.id, quantity: 10, unitCost: 150 }],
    });
    expect(pur.total_amount).toBe(1500);
    expect(ds.products.find((p) => p.id === prod.id)?.stock_qty).toBe(35);

    const sups = await listSuppliers(DEMO_SHOP_ID);
    expect(sups[0].outstanding_balance).toBe(1100);
  });

  it("Case 9 — Cross-Shop IDOR Security: Shop B cannot read or mutate Shop A records", async () => {
    const shopBId = "99999999-9999-4999-8999-999999999999";
    getOrCreateShopDataset(shopBId, "Shop B");
    const dsA = getOrCreateShopDataset(DEMO_SHOP_ID);
    const shopACustId = dsA.customers[0].id;
    const shopAInvId = dsA.invoices[0].id;
    const supA = await createSupplier(DEMO_SHOP_ID, { name: "Shop A Supplier" });

    await expect(getCustomerProfile(shopBId, shopACustId)).rejects.toThrow("Customer not found");
    await expect(getInvoiceDetail(shopBId, shopAInvId)).rejects.toThrow("Invoice not found");
    await expect(
      cancelInvoice(shopBId, shopAInvId, "Malicious cancel", undefined, "erp-test-cancel-cross")
    ).rejects.toThrow("Invoice not found");
    await expect(
      createProductReturn({
        shopId: shopBId,
        invoiceId: shopAInvId,
        items: [{ productId: dsA.products[0].id, quantity: 1 }],
        idempotencyKey: "erp-test-ret-cross",
      })
    ).rejects.toThrow("Invoice not found");
    await expect(
      createPurchase(shopBId, {
        supplierId: supA.id,
        items: [{ productId: dsA.products[0].id, quantity: 1, unitCost: 50 }],
      })
    ).rejects.toThrow("Supplier not found");
  });

  it("Case 10 — Multi-Page PDF: 35 line items paginate cleanly across 2+ pages", async () => {
    const ds = getOrCreateShopDataset(DEMO_SHOP_ID);
    const detail = await getInvoiceDetail(DEMO_SHOP_ID, ds.invoices[0].id);
    const longItems = Array.from({ length: 35 }, (_, idx) => ({
      ...detail.items[0],
      id: `long-${idx}`,
      description: `Wholesale Item #${idx + 1}`,
    }));
    const pdfBytes = await generateInvoicePdfBytes({ ...detail, items: longItems });
    expect(Buffer.from(pdfBytes.slice(0, 5)).toString("ascii")).toBe("%PDF-");
    const loaded = await PDFDocument.load(pdfBytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(2);
  });

  it("Case 11 — Rollback on Insufficient Stock: Item 1 stock remains untouched when Item 2 fails", async () => {
    const cust = await createCustomer(DEMO_SHOP_ID, { name: "Rollback Test" });
    const p1 = await createProduct(DEMO_SHOP_ID, { name: "Item One", price: 100, stockQty: 20 });
    const p2 = await createProduct(DEMO_SHOP_ID, { name: "Item Two", price: 100, stockQty: 2 });

    await expect(
      createStandaloneInvoice({
        shopId: DEMO_SHOP_ID,
        customerId: cust.id,
        items: [
          { productId: p1.id, quantity: 5 },
          { productId: p2.id, quantity: 10 },
        ],
      })
    ).rejects.toThrow("Insufficient stock");

    const ds = getOrCreateShopDataset(DEMO_SHOP_ID);
    expect(ds.products.find((p) => p.id === p1.id)?.stock_qty).toBe(20);
  });
});
