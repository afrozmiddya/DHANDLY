import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createPurchase, listPurchases } from "@/lib/db/erp-repository";
import { logActivity } from "@/lib/db/repository";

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
    const body = CreatePurchaseSchema.parse(await req.json());
    const purchase = await createPurchase(ctx.shop.id, body);
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "purchase.create",
      entityType: "purchase",
      entityId: purchase.id,
      summary: `Purchase ${purchase.purchase_number} recorded (₹${purchase.total_amount})`,
    });
    return NextResponse.json({ purchase }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
