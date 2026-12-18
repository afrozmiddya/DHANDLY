import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createProduct, listProducts, logActivity, updateProduct } from "@/lib/db/repository";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const CreateProductSchema = z.object({
  name: z.string().min(1),
  unit: z.string().default("kg"),
  price: z.number().nonnegative(),
  costPrice: z.number().nonnegative().optional(),
  stockQty: z.number().nonnegative().default(0),
  lowStockThreshold: z.number().nonnegative().default(5),
  sku: z.string().optional(),
});

const UpdateProductSchema = z.object({
  productId: z.string().min(1),
  price: z.number().nonnegative().optional(),
  addStock: z.number().optional(),
  lowStockThreshold: z.number().nonnegative().optional(),
  notes: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const q = req.nextUrl.searchParams.get("q") || undefined;
    const products = await listProducts(ctx.shop.id, q);
    return NextResponse.json({ products });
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

    const body = CreateProductSchema.parse(await req.json());
    const product = await createProduct(ctx.shop.id, body);
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "product.create",
      entityType: "product",
      entityId: product.id,
      summary: `Added product ${product.name} at ₹${product.price}/${product.unit}`,
    });
    return NextResponse.json({ product }, { status: 201 });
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

    const body = UpdateProductSchema.parse(await req.json());
    const product = await updateProduct(ctx.shop.id, body.productId, body);
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "product.update",
      entityType: "product",
      entityId: product.id,
      summary: `Updated ${product.name} (price ₹${product.price}, stock ${product.stock_qty})`,
    });
    return NextResponse.json({ product });
  } catch (err) {
    return handleApiError(err);
  }
}
