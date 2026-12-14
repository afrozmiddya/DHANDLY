import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import {
  confirmWhatsAppDraft,
  listWhatsAppConnections,
  listWhatsAppInbox,
  updateWhatsAppDraft,
} from "@/lib/whatsapp/repository";

const InboxActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update_draft"),
    messageId: z.string().min(1),
    customerId: z.string().nullable().optional(),
    deliveryDate: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
    items: z
      .array(
        z.object({
          extracted_name: z.string(),
          quantity: z.number().finite().positive().nullable(),
          unit: z.string().nullable(),
          matched_product_id: z.string().nullable(),
          matched_product_name: z.string().nullable(),
          match_status: z.enum(["matched", "ambiguous", "unmatched"]),
          uncertain: z.boolean().optional(),
        })
      )
      .optional(),
  }),
  z.object({
    action: z.literal("dismiss"),
    messageId: z.string().min(1),
  }),
  z.object({
    action: z.literal("confirm"),
    messageId: z.string().min(1),
    customerId: z.string().min(1),
    items: z
      .array(
        z.object({
          productId: z.string().min(1),
          quantity: z.number().finite().positive(),
        })
      )
      .min(1),
    deliveryDate: z.string().optional(),
    notes: z.string().optional(),
  }),
]);

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const filterParam = (req.nextUrl.searchParams.get("filter") || "all") as
      | "all"
      | "new"
      | "drafts"
      | "reviewed"
      | "needs_attention";
    const [messages, connections] = await Promise.all([
      listWhatsAppInbox(ctx.shop.id, filterParam),
      listWhatsAppConnections(ctx.shop.id),
    ]);
    return NextResponse.json({ messages, connections });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const body = InboxActionSchema.parse(await req.json());

    if (body.action === "update_draft") {
      const draft = await updateWhatsAppDraft(ctx.shop.id, body.messageId, {
        customerId: body.customerId,
        deliveryDate: body.deliveryDate,
        notes: body.notes,
        items: body.items,
      });
      return NextResponse.json({ draft });
    }

    if (body.action === "dismiss") {
      const draft = await updateWhatsAppDraft(ctx.shop.id, body.messageId, {
        status: "dismissed",
      });
      return NextResponse.json({ draft });
    }

    const orderResult = await confirmWhatsAppDraft(ctx.shop.id, body.messageId, ctx.userId, {
      customerId: body.customerId,
      items: body.items,
      deliveryDate: body.deliveryDate,
      notes: body.notes,
    });
    return NextResponse.json({ orderResult }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
