import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { logActivity } from "@/lib/db/repository";
import {
  getCustomerProfile,
  setCustomerOpeningBalance,
  updateCustomerDetails,
} from "@/lib/db/erp-repository";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const UpdateCustomerSchema = z.object({
  name: z.string().trim().min(1).optional(),
  phone: z.string().nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
  address: z.string().nullable().optional(),
  shipping_address: z.string().nullable().optional(),
  business_name: z.string().nullable().optional(),
  gstin: z.string().nullable().optional(),
  customer_type: z.string().optional(),
  notes: z.string().nullable().optional(),
  credit_limit: z.number().finite().nonnegative().optional(),
  is_active: z.boolean().optional(),
});

const OpeningBalanceSchema = z.object({
  type: z.enum(["none", "due", "advance"]),
  amount: z.number().finite().nonnegative(),
  idempotencyKey: z.string().min(1).optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireShopContext();
    const { id } = await context.params;
    const profile = await getCustomerProfile(ctx.shop.id, id);
    return NextResponse.json(profile);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireShopContext();
    requireShopRole(ctx, ["owner", "manager", "staff"]);
    const limited = await enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId);
    if (limited) return limited;

    const { id } = await context.params;
    const body = UpdateCustomerSchema.parse(await req.json());
    const customer = await updateCustomerDetails(ctx.shop.id, id, body);
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "customer.update",
      entityType: "customer",
      entityId: id,
      summary: `Updated customer ${customer.name}`,
    });
    return NextResponse.json({ customer });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireShopContext();
    requireShopRole(ctx, ["owner", "manager"]);
    const limited = await enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId);
    if (limited) return limited;

    const { id } = await context.params;
    const body = OpeningBalanceSchema.parse(await req.json());
    const idempotencyKey =
      body.idempotencyKey?.trim() || req.headers.get("x-idempotency-key")?.trim() || undefined;
    const result = await setCustomerOpeningBalance(ctx.shop.id, id, {
      type: body.type,
      amount: body.amount,
      userId: ctx.userId,
      idempotencyKey,
    });
    if (!result.idempotentReplay) {
      await logActivity(ctx.shop.id, {
        actorUserId: ctx.userId,
        actionType: "customer.opening_balance",
        entityType: "customer",
        entityId: id,
        summary: `Initialized opening balance (${body.type}: ₹${body.amount}) for ${result.customer.name}`,
      });
    }
    return NextResponse.json(result, { status: result.idempotentReplay ? 200 : 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
