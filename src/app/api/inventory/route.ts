import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { listProducts, listStockMovements } from "@/lib/db/repository";
import { adjustProductStock } from "@/lib/db/erp-repository";

const AdjustStockSchema = z.object({
  productId: z.string().min(1),
  delta: z.number().finite().refine((v) => v !== 0, "Adjustment delta cannot be zero"),
  reason: z.string().min(1, "Reason is required for stock adjustment"),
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
    const body = AdjustStockSchema.parse(await req.json());
    const product = await adjustProductStock(ctx.shop.id, body.productId, {
      delta: body.delta,
      reason: body.reason,
      userId: ctx.userId,
    });
    return NextResponse.json({ product });
  } catch (err) {
    return handleApiError(err);
  }
}
