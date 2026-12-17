import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError, parseJsonBodyWithLimit } from "@/lib/api-response";
import { createReminder, listCustomers, listReminders } from "@/lib/db/repository";
import { updateReminderStatus } from "@/lib/db/erp-repository";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const CreateReminderSchema = z.object({
  customerId: z.string().min(1),
});

const UpdateReminderSchema = z.object({
  reminderId: z.string().min(1),
  status: z.enum(["draft", "sent", "resolved", "dismissed"]),
});

export async function GET() {
  try {
    const ctx = await requireShopContext();
    const reminders = await listReminders(ctx.shop.id);
    return NextResponse.json({ reminders });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    requireShopRole(ctx, ["owner", "manager", "staff"]);
    const limited = await enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId);
    if (limited) return limited;
    const body = CreateReminderSchema.parse(await req.json());
    const customers = await listCustomers(ctx.shop.id);
    const customer = customers.find((c) => c.id === body.customerId);
    if (!customer) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }
    const due = customer.outstanding_balance;
    const draftMessage =
      due > 0
        ? `Namaste ${customer.name} ji, a gentle reminder from ${ctx.shop.name} regarding your pending khata balance of ₹${due}. Please let us know when we can expect the payment.`
        : `Namaste ${customer.name} ji, thank you for clearing your account with ${ctx.shop.name}.`;

    const reminder = await createReminder(ctx.shop.id, {
      customerId: customer.id,
      amountDue: due,
      draftMessage,
    });
    return NextResponse.json({ reminder }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    requireShopRole(ctx, ["owner", "manager", "staff"]);
    const limited = await enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId);
    if (limited) return limited;

    const body = UpdateReminderSchema.parse(await parseJsonBodyWithLimit(req));
    const reminder = await updateReminderStatus(
      ctx.shop.id,
      body.reminderId,
      body.status,
      ctx.userId
    );
    return NextResponse.json({ reminder });
  } catch (err) {
    return handleApiError(err);
  }
}
