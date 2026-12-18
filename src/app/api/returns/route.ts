import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createProductReturn, listReturns } from "@/lib/db/erp-repository";
import { DhandlyError, logActivity } from "@/lib/db/repository";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const CreateReturnSchema = z.object({
  invoiceId: z.string().min(1),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().finite().positive(),
      })
    )
    .min(1),
  settlementType: z.enum(["advance", "cash", "upi", "bank_transfer", "card"]).default("advance"),
  restoreStock: z.boolean().default(true),
  status: z.enum(["accepted", "rejected"]).default("accepted"),
  reason: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const customerId = req.nextUrl.searchParams.get("customerId") || undefined;
    const returns = await listReturns(ctx.shop.id, customerId);
    return NextResponse.json({ returns });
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

    const body = CreateReturnSchema.parse(await req.json());
    const idempotencyKey = body.idempotencyKey || req.headers.get("x-idempotency-key") || "";
    if (!idempotencyKey.trim()) {
      throw new DhandlyError("idempotencyKey is required for product returns", "VALIDATION");
    }
    const result = await createProductReturn({
      shopId: ctx.shop.id,
      ...body,
      idempotencyKey,
      userId: ctx.userId,
    });
    if (!result.idempotentReplay) {
      await logActivity(ctx.shop.id, {
        actorUserId: ctx.userId,
        actionType: "return.create",
        entityType: "return",
        entityId: result.returnRecord.id,
        summary: `Return ${result.returnRecord.return_number} (${result.returnRecord.status}): ₹${result.returnRecord.total_amount}`,
      });
    }
    return NextResponse.json(result, { status: result.idempotentReplay ? 200 : 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
