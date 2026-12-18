import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createCustomer, logActivity } from "@/lib/db/repository";
import { listCustomersWithAdvances, updateCustomerDetails } from "@/lib/db/erp-repository";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const CreateCustomerSchema = z.object({
  name: z.string().min(1),
  phone: z.string().optional(),
  email: z.string().optional(),
  address: z.string().optional(),
  shipping_address: z.string().optional(),
  business_name: z.string().optional(),
  gstin: z.string().optional(),
  customer_type: z.string().optional(),
  notes: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const q = req.nextUrl.searchParams.get("q") || undefined;
    const customers = await listCustomersWithAdvances(ctx.shop.id, q);
    return NextResponse.json({ customers });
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

    const body = CreateCustomerSchema.parse(await req.json());
    const base = await createCustomer(ctx.shop.id, {
      name: body.name,
      phone: body.phone,
      address: body.address,
      notes: body.notes,
    });
    const customer =
      body.email || body.business_name || body.gstin || body.shipping_address || body.customer_type
        ? await updateCustomerDetails(ctx.shop.id, base.id, {
            email: body.email || null,
            business_name: body.business_name || null,
            gstin: body.gstin || null,
            shipping_address: body.shipping_address || null,
            customer_type: body.customer_type || "retail",
          })
        : base;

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
