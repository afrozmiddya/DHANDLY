import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createCustomer, listCustomers, logActivity } from "@/lib/db/repository";

const CreateCustomerSchema = z.object({
  name: z.string().min(1),
  phone: z.string().optional(),
  address: z.string().optional(),
  notes: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const q = req.nextUrl.searchParams.get("q") || undefined;
    const customers = await listCustomers(ctx.shop.id, q);
    return NextResponse.json({ customers });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const body = CreateCustomerSchema.parse(await req.json());
    const customer = await createCustomer(ctx.shop.id, body);
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "customer.create",
      entityType: "customer",
      entityId: customer.id,
      summary: `Created customer ${customer.name}`,
    });
    return NextResponse.json({ customer }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
