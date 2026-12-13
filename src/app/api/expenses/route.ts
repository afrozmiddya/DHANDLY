import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createExpense, listExpenses, logActivity } from "@/lib/db/repository";

const CreateExpenseSchema = z.object({
  category: z.string().default("general"),
  description: z.string().min(1),
  amount: z.number().positive(),
  paymentMethod: z.string().default("cash"),
  expenseDate: z.string().optional(),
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
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "expense.create",
      entityType: "expense",
      entityId: expense.id,
      summary: `Expense ₹${expense.amount} (${expense.category}): ${expense.description}`,
    });
    return NextResponse.json({ expense }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
