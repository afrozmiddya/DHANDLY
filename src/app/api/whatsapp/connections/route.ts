import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { logActivity } from "@/lib/db/repository";
import { listWhatsAppConnections, upsertWhatsAppConnection } from "@/lib/whatsapp/repository";

const ConnectSchema = z.object({
  phoneNumberId: z.string().min(4).max(64),
  displayPhoneNumber: z.string().max(32).optional(),
  isActive: z.boolean().default(true),
});

export async function GET() {
  try {
    const ctx = await requireShopContext();
    const connections = await listWhatsAppConnections(ctx.shop.id);
    return NextResponse.json({ connections });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const body = ConnectSchema.parse(await req.json());
    const connection = await upsertWhatsAppConnection(ctx.shop.id, body);
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "whatsapp.connection_updated",
      entityType: "whatsapp_connection",
      entityId: connection.id,
      summary: `Connected WhatsApp Phone Number ID ${connection.phone_number_id} (inbound-only)`,
    });
    return NextResponse.json({ connection }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
