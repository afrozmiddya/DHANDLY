import { NextResponse } from "next/server";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { listProducts, listStockMovements } from "@/lib/db/repository";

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
