import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createExpense, listExpenses, logActivity } from "@/lib/db/repository";
import { updateExpenseDetails } from "@/lib/db/erp-repository";

const CreateExpenseSchema = z.object({
  category: z.string().default("general"),
  description: z.string().min(1),
  vendor: z.string().optional(),
  reference_number: z.string().optional(),
  notes: z.string().optional(),
  amount: z.number().finite().positive(),
  paymentMethod: z.string().default("cash"),
  expenseDate: z.string().optional(),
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
    const body = CreateExpenseSchema.parse(await req.json());
    const expense = await createExpense(ctx.shop.id, body);
    const enriched =
      body.vendor || body.reference_number || body.notes
        ? await updateExpenseDetails(
            ctx.shop.id,
            expense.id,
            {
              vendor: body.vendor || null,
              reference_number: body.reference_number || null,
              notes: body.notes || null,
            },
            ctx.userId
          )
        : expense;
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "expense.create",
      entityType: "expense",
      entityId: expense.id,
      summary: `Expense ₹${expense.amount} (${expense.category}): ${expense.description}`,
    });
    return NextResponse.json({ expense: enriched }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const body = UpdateExpenseSchema.parse(await req.json());
    const { expenseId, ...patch } = body;
    const expense = await updateExpenseDetails(ctx.shop.id, expenseId, patch, ctx.userId);
    return NextResponse.json({ expense });
  } catch (err) {
    return handleApiError(err);
  }
}
