import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createExpense, listExpenses, logActivity } from "@/lib/db/repository";
import { updateExpenseDetails } from "@/lib/db/erp-repository";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const CreateExpenseSchema = z.object({
  category: z.string().default("general"),
  description: z.string().min(1),
  vendor: z.string().optional(),
  reference_number: z.string().optional(),
  notes: z.string().optional(),
  amount: z.number().finite().positive(),
  paymentMethod: z.string().default("cash"),
  expenseDate: z.string().optional(),
  idempotencyKey: z.string().min(1).optional(),
});

const UpdateExpenseSchema = z.object({
  expenseId: z.string().min(1),
  category: z.string().optional(),
  description: z.string().min(1).optional(),
  vendor: z.string().nullable().optional(),
  reference_number: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  amount: z.number().finite().positive().optional(),
  payment_method: z.string().optional(),
  expense_date: z.string().optional(),
});

export async function GET() {
  try {
    const ctx = await requireShopContext();
    const expenses = await listExpenses(ctx.shop.id);
    return NextResponse.json({ expenses });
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

    const body = CreateExpenseSchema.parse(await req.json());
    const idempotencyKey = body.idempotencyKey?.trim() || req.headers.get("x-idempotency-key")?.trim();
    if (!idempotencyKey) {
      return NextResponse.json(
        { error: "idempotencyKey is required for expense creation" },
        { status: 400 }
      );
    }
    const expense = await createExpense(ctx.shop.id, {
      ...body,
      referenceNumber: body.reference_number,
      idempotencyKey,
    });
    if (!expense.idempotentReplay) {
      await logActivity(ctx.shop.id, {
        actorUserId: ctx.userId,
        actionType: "expense.create",
        entityType: "expense",
        entityId: expense.id,
        summary: `Expense ₹${expense.amount} (${expense.category}): ${expense.description}`,
      });
    }
    return NextResponse.json(
      { expense, idempotentReplay: Boolean(expense.idempotentReplay) },
      { status: expense.idempotentReplay ? 200 : 201 }
    );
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

    const body = UpdateExpenseSchema.parse(await req.json());
    const { expenseId, ...patch } = body;
    const expense = await updateExpenseDetails(ctx.shop.id, expenseId, patch, ctx.userId);
    return NextResponse.json({ expense });
  } catch (err) {
    return handleApiError(err);
  }
}
