import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { listInvoices, logActivity } from "@/lib/db/repository";
import { createStandaloneInvoice } from "@/lib/db/erp-repository";

const CreateInvoiceSchema = z.object({
  customerId: z.string().min(1),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().finite().positive(),
        discountPercent: z.number().finite().min(0).max(100).optional(),
        taxRate: z.number().finite().min(0).max(100).optional(),
      })
    )
    .min(1),
  invoiceDiscountAmount: z.number().finite().nonnegative().optional(),
  invoiceDiscountPercent: z.number().finite().min(0).max(100).optional(),
  additionalCharges: z.number().finite().nonnegative().optional(),
  useAdvance: z.boolean().optional(),
  requestedAdvanceAmount: z.number().finite().nonnegative().optional(),
  immediatePayment: z.number().finite().nonnegative().optional(),
  paymentMethod: z.enum(["cash", "upi", "bank_transfer", "card", "other"]).default("cash"),
  invoiceDate: z.string().optional(),
  dueDate: z.string().optional(),
  paymentTerms: z.string().optional(),
  notes: z.string().optional(),
  status: z.enum(["draft", "issued"]).default("issued"),
  idempotencyKey: z.string().optional(),
});

export async function GET() {
  try {
    const ctx = await requireShopContext();
    const invoices = await listInvoices(ctx.shop.id);
    return NextResponse.json({ invoices });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const body = CreateInvoiceSchema.parse(await req.json());
    const result = await createStandaloneInvoice({
      shopId: ctx.shop.id,
      ...body,
      userId: ctx.userId,
    });
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "invoice.create",
      entityType: "invoice",
      entityId: (result as { invoice: { id: string; invoice_number: string; total_amount: number } }).invoice.id,
      summary: `Created invoice ${(result as { invoice: { invoice_number: string; total_amount: number } }).invoice.invoice_number} (₹${(result as { invoice: { total_amount: number } }).invoice.total_amount})`,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
