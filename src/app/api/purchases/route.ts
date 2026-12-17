import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError, parseJsonBodyWithLimit } from "@/lib/api-response";
import { createPurchase, listPurchases, returnPurchaseItems } from "@/lib/db/erp-repository";
import { DhandlyError, logActivity } from "@/lib/db/repository";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const ReturnPurchaseSchema = z.object({
  purchaseId: z.string().min(1),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().finite().positive(),
      })
    )
    .min(1),
  reason: z.string().optional(),
  idempotencyKey: z.string().min(1).optional(),
});

const CreatePurchaseSchema = z.object({
  supplierId: z.string().min(1),
  supplierInvoiceRef: z.string().optional(),
  purchaseDate: z.string().optional(),
  taxAmount: z.number().finite().nonnegative().default(0),
  otherCharges: z.number().finite().nonnegative().default(0),
  paidAmount: z.number().finite().nonnegative().default(0),
  paymentMethod: z.string().default("bank_transfer"),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().finite().positive(),
        unitCost: z.number().finite().nonnegative(),
      })
    )
    .min(1),
  idempotencyKey: z.string().min(1).optional(),
});

export async function GET() {
  try {
    const ctx = await requireShopContext();
    const purchases = await listPurchases(ctx.shop.id);
    return NextResponse.json({ purchases });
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

    const body = CreatePurchaseSchema.parse(await req.json());
    const idempotencyKey = body.idempotencyKey?.trim() || req.headers.get("x-idempotency-key")?.trim() || "";
    if (!idempotencyKey) {
      throw new DhandlyError("idempotencyKey is required for purchase creation", "VALIDATION");
    }
    const purchase = await createPurchase(ctx.shop.id, { ...body, idempotencyKey });
    if (!purchase.idempotentReplay) {
      await logActivity(ctx.shop.id, {
        actorUserId: ctx.userId,
        actionType: "purchase.create",
        entityType: "purchase",
        entityId: purchase.id,
        summary: `Purchase ${purchase.purchase_number} recorded (₹${purchase.total_amount})`,
      });
    }
    return NextResponse.json(
      { purchase, idempotentReplay: Boolean(purchase.idempotentReplay) },
      { status: purchase.idempotentReplay ? 200 : 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    requireShopRole(ctx, ["owner", "manager"]);
    const limited = await enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId);
    if (limited) return limited;

    const body = ReturnPurchaseSchema.parse(await parseJsonBodyWithLimit(req));
    const idempotencyKey =
      body.idempotencyKey?.trim() || req.headers.get("x-idempotency-key")?.trim() || "";
    if (!idempotencyKey) {
      throw new DhandlyError("idempotencyKey is required for purchase return", "VALIDATION");
    }
    const result = await returnPurchaseItems(ctx.shop.id, {
      purchaseId: body.purchaseId,
      items: body.items,
      reason: body.reason,
      idempotencyKey,
      userId: ctx.userId,
    });
    return NextResponse.json(
      { result, idempotentReplay: Boolean(result.idempotentReplay) },
      { status: 200 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
