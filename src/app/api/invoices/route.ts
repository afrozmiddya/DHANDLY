import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { DhandlyError, listInvoices, logActivity } from "@/lib/db/repository";
import { createStandaloneInvoice } from "@/lib/db/erp-repository";
import { enforceApiRateLimit } from "@/lib/rate-limit";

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
    const invoices = await listInvoices(ctx.shop.id, true);
    return NextResponse.json({ invoices });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    requireShopRole(ctx, ["owner", "manager"]);
    const limited = await enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId);
    if (limited) return limited;

    const body = CreateInvoiceSchema.parse(await req.json());
    const idempotencyKey = body.idempotencyKey?.trim() || req.headers.get("x-idempotency-key")?.trim() || "";
    if (!idempotencyKey) {
      throw new DhandlyError("idempotencyKey is required for invoice creation", "VALIDATION");
    }
    const result = await createStandaloneInvoice({
      shopId: ctx.shop.id,
      ...body,
      idempotencyKey,
      userId: ctx.userId,
    });
    const invRes = result as {
      invoice: { id: string; invoice_number: string; total_amount: number };
      idempotentReplay?: boolean;
    };
    if (!invRes.idempotentReplay) {
      await logActivity(ctx.shop.id, {
        actorUserId: ctx.userId,
        actionType: "invoice.create",
        entityType: "invoice",
        entityId: invRes.invoice.id,
        summary: `Created invoice ${invRes.invoice.invoice_number} (₹${invRes.invoice.total_amount})`,
      });
    }
    return NextResponse.json(result, { status: invRes.idempotentReplay ? 200 : 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
