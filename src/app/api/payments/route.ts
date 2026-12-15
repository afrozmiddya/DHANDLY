import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { DhandlyError, listCustomers, listPayments, logActivity, recordPayment } from "@/lib/db/repository";
import { correctCustomerPaymentMemory } from "@/lib/geniffy/memory";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const RecordPaymentSchema = z.object({
  customerId: z.string().min(1),
  amount: z.number().positive(),
  method: z.enum(["cash", "upi", "bank_transfer", "card", "other"]).default("cash"),
  invoiceId: z.string().optional(),
  notes: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export async function GET() {
  try {
    const ctx = await requireShopContext();
    const payments = await listPayments(ctx.shop.id);
    return NextResponse.json({ payments });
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

    const body = RecordPaymentSchema.parse(await req.json());
    const idempotencyKey = body.idempotencyKey || req.headers.get("x-idempotency-key") || "";
    if (!idempotencyKey.trim()) {
      throw new DhandlyError("idempotencyKey is required for payment recording", "VALIDATION");
    }
    const result = await recordPayment({
      shopId: ctx.shop.id,
      ...body,
      idempotencyKey,
    });

    if (!result.idempotentReplay) {
      const customers = await listCustomers(ctx.shop.id);
      const customer = customers.find((c) => c.id === body.customerId);

      await logActivity(ctx.shop.id, {
        actorUserId: ctx.userId,
        actionType: "payment.record",
        entityType: "payment",
        entityId: result.payment.id,
        summary: `Payment ₹${result.payment.amount} (${result.payment.method}) from ${customer?.name || body.customerId}`,
      });

      if (customer) {
        await correctCustomerPaymentMemory({
          shopId: ctx.shop.id,
          spaceId: ctx.shop.geniffy_space_id,
          customerId: customer.id,
          customerName: customer.name,
          updatedStatement: `Payment of ₹${result.payment.amount} (${result.payment.method}) recorded. Remaining outstanding balance: ₹${result.customerOutstanding}.`,
        });
      }
    }

    return NextResponse.json({ result }, { status: result.idempotentReplay ? 200 : 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
