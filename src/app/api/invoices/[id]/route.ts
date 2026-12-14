import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { cancelInvoice, getInvoiceDetail } from "@/lib/db/erp-repository";
import { logActivity } from "@/lib/db/repository";

const CancelInvoiceSchema = z.object({
  reason: z.string().min(1).max(300),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireShopContext();
    const { id } = await context.params;
    const detail = await getInvoiceDetail(ctx.shop.id, id);
    return NextResponse.json(detail);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireShopContext();
    const { id } = await context.params;
    const body = CancelInvoiceSchema.parse(await req.json());
    const invoice = await cancelInvoice(ctx.shop.id, id, body.reason, ctx.userId);
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "invoice.cancel",
      entityType: "invoice",
      entityId: id,
      summary: `Cancelled invoice ${invoice.invoice_number}: ${body.reason}`,
    });
    return NextResponse.json({ invoice });
  } catch (err) {
    return handleApiError(err);
  }
}
