import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { listChatMessages } from "@/lib/db/repository";
import { runBusinessAssistantTurn } from "@/lib/ai/engine";
import { execOrderRepeat } from "@/lib/ai/tools";

const ChatPostSchema = z
  .object({
    message: z.string().min(1).max(2000),
    conversationId: z.string().optional(),
    messageId: z.string().uuid().optional(),
    confirmRepeatOrder: z
      .object({
        customerNameOrId: z.string().min(1),
        additionalItems: z
          .array(z.object({ productNameOrId: z.string().min(1), quantity: z.number().positive() }))
          .default([]),
        paymentAmount: z.number().nonnegative().default(0),
        paymentMethod: z.enum(["cash", "upi", "bank_transfer", "card", "other"]).default("cash"),
        idempotencyKey: z.string().min(1),
      })
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.confirmRepeatOrder && !data.messageId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["messageId"],
        message: "messageId (UUID) is required for chat submissions",
      });
    }
  });

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const conversationId = req.nextUrl.searchParams.get("conversationId") || undefined;
    const data = await listChatMessages(ctx.shop.id, conversationId);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const body = ChatPostSchema.parse(await req.json());

    if (body.confirmRepeatOrder) {
      let savedCount = 0;
      const action = await execOrderRepeat(
        {
          shop: ctx.shop,
          userId: ctx.userId,
          onMemorySaved: () => {
            savedCount += 1;
          },
        },
        { ...body.confirmRepeatOrder, confirmExecute: true }
      );
      return NextResponse.json({
        conversationId: body.conversationId || "",
        reply: action.summary,
        actions: [action],
        memoryContext: {
          used: true,
          provider: "geniffy",
          spaceId: ctx.shop.geniffy_space_id,
          savedCount,
          correctedCount: 0,
        },
      });
    }

    const response = await runBusinessAssistantTurn({
      shop: ctx.shop,
      userId: ctx.userId,
      message: body.message,
      conversationId: body.conversationId,
      messageId: body.messageId,
    });

    return NextResponse.json(response);
  } catch (err) {
    return handleApiError(err);
  }
}
