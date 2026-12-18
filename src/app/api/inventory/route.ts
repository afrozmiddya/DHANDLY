import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { DhandlyError, listProducts, listStockMovements } from "@/lib/db/repository";
import { adjustProductStock } from "@/lib/db/erp-repository";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const AdjustStockSchema = z.object({
  productId: z.string().min(1),
  delta: z.number().finite().refine((v) => v !== 0, "Adjustment delta cannot be zero"),
  reason: z.string().min(1, "Reason is required for stock adjustment"),
  idempotencyKey: z.string().min(1).optional(),
});

export async function GET() {
  try {
    const ctx = await requireShopContext();
    const [products, movements] = await Promise.all([
      listProducts(ctx.shop.id),
      listStockMovements(ctx.shop.id),
    ]);
    return NextResponse.json({ products, movements });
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

    const body = AdjustStockSchema.parse(await req.json());
    const idempotencyKey = body.idempotencyKey?.trim() || req.headers.get("x-idempotency-key")?.trim() || "";
    if (!idempotencyKey) {
      throw new DhandlyError("idempotencyKey is required for stock adjustment", "VALIDATION");
    }
    const product = await adjustProductStock(ctx.shop.id, body.productId, {
      delta: body.delta,
      reason: body.reason,
      userId: ctx.userId,
      idempotencyKey,
    });
    return NextResponse.json({ product, idempotentReplay: Boolean(product.idempotentReplay) });
  } catch (err) {
    return handleApiError(err);
  }
}
