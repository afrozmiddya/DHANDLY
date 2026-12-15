import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { appendChatMessage, listChatMessages } from "@/lib/db/repository";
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
        confirmationToken: z.string().min(1).optional(),
        idempotencyKey: z.string().min(1).optional(),
      })
      .refine((v) => Boolean(v.confirmationToken?.trim() || v.idempotencyKey?.trim()), {
        message: "confirmationToken or idempotencyKey is required for repeat-order confirmation",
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
      const effectiveKey = body.confirmRepeatOrder.confirmationToken?.trim()
        ? `repeat-confirm-${body.confirmRepeatOrder.confirmationToken.trim()}`
        : body.confirmRepeatOrder.idempotencyKey!.trim();
      const action = await execOrderRepeat(
        {
          shop: ctx.shop,
          userId: ctx.userId,
          conversationId: body.conversationId,
          onMemorySaved: () => {
            savedCount += 1;
          },
        },
        { ...body.confirmRepeatOrder, idempotencyKey: effectiveKey, confirmExecute: true }
      );
      if (body.conversationId && action.status === "success" && !action.data?.idempotentReplay) {
        await appendChatMessage(ctx.shop.id, body.conversationId, "assistant", action.summary, [action]);
      }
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
