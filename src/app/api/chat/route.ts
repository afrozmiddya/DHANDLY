import { actionSummary } from "@/lib/i18n/chat-actions";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { appendChatMessage, DhandlyError, listChatMessages } from "@/lib/db/repository";
import { runBusinessAssistantTurn } from "@/lib/ai/engine";
import {
  claimPendingConfirmation,
  finalizePendingConfirmation,
  getPendingConfirmation,
} from "@/lib/ai/confirmations";
import {
  execInvoiceCancel,
  execOrderAddItem,
  execOrderCorrect,
  execOrderCreate,
  execOrderRepeat,
  execPaymentCorrect,
  execPaymentRecord,
  execReturnCreate,
  type ToolExecutionContext,
} from "@/lib/ai/tools";
import { enforceApiRateLimit } from "@/lib/rate-limit";
import type { ExecutedAction } from "@/lib/types";

const ChatPostSchema = z
  .object({
    message: z.string().min(1).max(2000),
    language: z.enum(["en", "hi", "bn"]).optional(),
    conversationId: z.string().optional(),
    messageId: z.string().uuid().optional(),
    confirmAction: z
      .object({
        confirmationToken: z.string().min(1),
        decision: z.enum(["confirm", "cancel"]).default("confirm"),
      })
      .optional(),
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
    if (!data.confirmRepeatOrder && !data.confirmAction && !data.messageId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["messageId"],
        message: "messageId (UUID) is required for chat submissions",
      });
    }
  });

async function executeConfirmedPendingAction(
  toolCtx: ToolExecutionContext,
  actionName: string,
  validatedArgs: Record<string, unknown>,
  token: string
): Promise<ExecutedAction> {
  const idempotencyKey = `confirm-exec-${token}`;
  switch (actionName) {
    case "order.create":
      return execOrderCreate(toolCtx, { ...validatedArgs, idempotencyKey });
    case "order.repeat":
      return execOrderRepeat({
        ...toolCtx,
        repeatSnapshot: validatedArgs.repeatSnapshot as ToolExecutionContext["repeatSnapshot"],
      }, {
        ...(validatedArgs as { customerNameOrId: string }),
        idempotencyKey,
        confirmExecute: true,
      });
    case "order.correct":
      return execOrderCorrect(toolCtx, { ...validatedArgs, idempotencyKey });
    case "order.add_item":
      return execOrderAddItem(toolCtx, { ...validatedArgs, idempotencyKey });
    case "payment.record":
      return execPaymentRecord(toolCtx, { ...validatedArgs, idempotencyKey });
    case "payment.correct":
      return execPaymentCorrect(toolCtx, { ...validatedArgs, idempotencyKey });
    case "invoice.cancel":
      return execInvoiceCancel(toolCtx, { ...validatedArgs, idempotencyKey });
    case "return.create":
      return execReturnCreate(toolCtx, { ...validatedArgs, idempotencyKey });
    default:
      throw new DhandlyError(`Unsupported confirmed action: ${actionName}`, "VALIDATION");
  }
}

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
    const limited = await enforceApiRateLimit("chat", ctx.shop.id, ctx.userId);
    if (limited) return limited;

    const body = ChatPostSchema.parse(await req.json());

    const langCookie = req.cookies.get("dhandly_lang")?.value;
    const rawLang = body.language || langCookie;
    const language = rawLang === "bn" || rawLang === "hi" ? rawLang : "en";

    if (body.confirmAction) {
      const token = body.confirmAction.confirmationToken.trim();
      const claimed = await claimPendingConfirmation({
        shopId: ctx.shop.id,
        userId: ctx.userId,
        conversationId: body.conversationId,
        token,
      });

      if (body.confirmAction.decision === "cancel") {
        await finalizePendingConfirmation({ shopId: ctx.shop.id, token, status: "cancelled" });
        const cancelMsg = language === "bn" ? "খসড়া বাতিল হয়েছে। কোনো হিসাব বদলায়নি।"
          : language === "hi" ? "मसौदा रद्द हुआ। खाते में कोई बदलाव नहीं हुआ।"
          : `Cancelled pending action (${claimed.actionName}). No business records were changed.`;
        await appendChatMessage(ctx.shop.id, claimed.conversationId, "assistant", cancelMsg);
        return NextResponse.json({
          conversationId: claimed.conversationId,
          reply: cancelMsg,
          actions: [],
          cancelled: true,
          memoryContext: {
            used: false,
            provider: "geniffy",
            spaceId: ctx.shop.geniffy_space_id,
            savedCount: 0,
            correctedCount: 0,
          },
        });
      }

      let savedCount = 0;
      let correctedCount = 0;
      const toolCtx: ToolExecutionContext = {
        shop: ctx.shop,
        userId: ctx.userId,
        role: ctx.role,
        conversationId: claimed.conversationId,
        userMessage: claimed.originalUserMessage,
        requireConfirmation: false,
        onMemorySaved: () => {
          savedCount += 1;
        },
        onMemoryCorrected: () => {
          correctedCount += 1;
        },
      };

      let action: ExecutedAction;
      try {
        action = await executeConfirmedPendingAction(
          toolCtx,
          claimed.actionName,
          claimed.validatedArgs,
          token
        );
      } catch (err) {
        await finalizePendingConfirmation({ shopId: ctx.shop.id, token, status: "failed" });
        throw err;
      }

      await finalizePendingConfirmation({
        shopId: ctx.shop.id,
        token,
        status: action.status === "success" ? "confirmed" : "failed",
      });

      if (action.status === "error" && action.summary.startsWith("Permission denied")) {
        throw new DhandlyError(action.summary, "FORBIDDEN");
      }

      action.summary = actionSummary(action, language);
      if (!action.data?.idempotentReplay) {
        await appendChatMessage(
          ctx.shop.id,
          claimed.conversationId,
          "assistant",
          action.summary,
          [action]
        );
      }

      return NextResponse.json({
        conversationId: claimed.conversationId,
        reply: action.summary,
        actions: [action],
        memoryContext: {
          used: true,
          provider: "geniffy",
          spaceId: ctx.shop.geniffy_space_id,
          savedCount,
          correctedCount,
        },
      });
    }

    if (body.confirmRepeatOrder) {
      const token = body.confirmRepeatOrder.confirmationToken?.trim();
      if (!body.conversationId || !token) {
        throw new DhandlyError(
          "conversationId and confirmationToken are required for repeat-order confirmation",
          "VALIDATION"
        );
      }

      const storedPending = await getPendingConfirmation(ctx.shop.id, token);
      if (storedPending) {
        const claimed = await claimPendingConfirmation({
          shopId: ctx.shop.id,
          userId: ctx.userId,
          conversationId: body.conversationId,
          token,
          expectedActionName: "order.repeat",
        });

        let savedCount = 0;
        let action: ExecutedAction;
        try {
          action = await executeConfirmedPendingAction(
            {
              shop: ctx.shop,
              userId: ctx.userId,
              role: ctx.role,
              conversationId: claimed.conversationId,
              userMessage: claimed.originalUserMessage,
              requireConfirmation: false,
              onMemorySaved: () => {
                savedCount += 1;
              },
            },
            "order.repeat",
            claimed.validatedArgs,
            token
          );
        } catch (err) {
          await finalizePendingConfirmation({ shopId: ctx.shop.id, token, status: "failed" });
          throw err;
        }

        await finalizePendingConfirmation({
          shopId: ctx.shop.id,
          token,
          status: action.status === "success" ? "confirmed" : "failed",
        });

        action.summary = actionSummary(action, language);
        if (!action.data?.idempotentReplay) {
          await appendChatMessage(
            ctx.shop.id,
            claimed.conversationId,
            "assistant",
            action.summary,
            [action]
          );
        }

        return NextResponse.json({
          conversationId: claimed.conversationId,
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

      const history = await listChatMessages(ctx.shop.id, body.conversationId);
      let matchedPending: {
        customerId?: string;
        customerName?: string;
        additionalItems?: Array<{ productNameOrId: string; quantity: number }>;
        paymentAmount?: number;
        paymentMethod?: "cash" | "upi" | "bank_transfer" | "card" | "other";
      } | null = null;

      for (const msg of history.messages) {
        if (!Array.isArray(msg.action_results)) continue;
        for (const rawAct of msg.action_results) {
          const act = rawAct as {
            tool?: string;
            status?: string;
            data?: {
              confirmationToken?: string;
              customerId?: string;
              customerName?: string;
              additionalItems?: Array<{ productNameOrId: string; quantity: number }>;
              paymentAmount?: number;
              paymentMethod?: "cash" | "upi" | "bank_transfer" | "card" | "other";
            };
          };
          if (
            act?.tool === "order.repeat" &&
            act?.status === "needs_confirmation" &&
            act?.data?.confirmationToken === token
          ) {
            matchedPending = act.data;
            break;
          }
        }
        if (matchedPending) break;
      }

      if (!matchedPending) {
        throw new DhandlyError("Invalid or expired repeat-order confirmation token.", "FORBIDDEN");
      }

      const reqCust = body.confirmRepeatOrder.customerNameOrId.trim().toLowerCase();
      const expectedId = (matchedPending.customerId || "").trim().toLowerCase();
      const expectedName = (matchedPending.customerName || "").trim().toLowerCase();
      if (reqCust !== expectedId && reqCust !== expectedName) {
        throw new DhandlyError(
          "Repeat-order confirmation token does not match the specified customer.",
          "FORBIDDEN"
        );
      }

      const effectiveAdditionalItems =
        body.confirmRepeatOrder.additionalItems.length > 0
          ? body.confirmRepeatOrder.additionalItems
          : Array.isArray(matchedPending.additionalItems)
            ? matchedPending.additionalItems
            : [];

      let savedCount = 0;
      const effectiveKey = `repeat-confirm-${token}`;
      const action = await execOrderRepeat(
        {
          shop: ctx.shop,
          userId: ctx.userId,
          role: ctx.role,
          conversationId: body.conversationId,
          onMemorySaved: () => {
            savedCount += 1;
          },
        },
        {
          ...body.confirmRepeatOrder,
          additionalItems: effectiveAdditionalItems,
          paymentAmount:
            body.confirmRepeatOrder.paymentAmount > 0
              ? body.confirmRepeatOrder.paymentAmount
              : matchedPending.paymentAmount ?? 0,
          paymentMethod: matchedPending.paymentMethod ?? body.confirmRepeatOrder.paymentMethod,
          idempotencyKey: effectiveKey,
          confirmExecute: true,
        }
      );

      action.summary = actionSummary(action, language);
      if (!action.data?.idempotentReplay) {
        await appendChatMessage(ctx.shop.id, body.conversationId, "assistant", action.summary, [action]);
      }

      return NextResponse.json({
        conversationId: body.conversationId,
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
      role: ctx.role,
      message: body.message,
      conversationId: body.conversationId,
      messageId: body.messageId,
      language,
    });

    return NextResponse.json(response);
  } catch (err) {
    return handleApiError(err);
  }
}
