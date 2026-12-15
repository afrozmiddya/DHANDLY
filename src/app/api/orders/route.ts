import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createOrderTransaction, DhandlyError, listCustomers, listOrders, logActivity } from "@/lib/db/repository";
import { saveCustomerMemory } from "@/lib/geniffy/memory";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const CreateOrderSchema = z.object({
  customerId: z.string().min(1),
  items: z.array(z.object({ productId: z.string().min(1), quantity: z.number().positive() })).min(1),
  paymentAmount: z.number().nonnegative().default(0),
  paymentMethod: z.enum(["cash", "upi", "bank_transfer", "card", "other"]).default("cash"),
  deliveryDate: z.string().optional(),
  notes: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const customerId = req.nextUrl.searchParams.get("customerId") || undefined;
    const orders = await listOrders(ctx.shop.id, customerId);
    return NextResponse.json({ orders });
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

    const body = CreateOrderSchema.parse(await req.json());
    const idempotencyKey = body.idempotencyKey || req.headers.get("x-idempotency-key") || "";
    if (!idempotencyKey.trim()) {
      throw new DhandlyError("idempotencyKey is required for order creation", "VALIDATION");
    }
    const result = await createOrderTransaction({
      shopId: ctx.shop.id,
      customerId: body.customerId,
      items: body.items,
      paymentAmount: body.paymentAmount,
      paymentMethod: body.paymentMethod,
      deliveryDate: body.deliveryDate,
      notes: body.notes,
      source: "manual",
      idempotencyKey,
    });

    if (!result.idempotentReplay) {
      const customers = await listCustomers(ctx.shop.id);
      const customer = customers.find((c) => c.id === body.customerId);

      await logActivity(ctx.shop.id, {
        actorUserId: ctx.userId,
        actionType: "order.create",
        entityType: "order",
        entityId: result.orderId,
        summary: `Order ${result.orderNumber} created for ${customer?.name || body.customerId} (₹${result.totalAmount})`,
      });

      if (customer) {
        await saveCustomerMemory({
          shopId: ctx.shop.id,
          spaceId: ctx.shop.geniffy_space_id,
          customerId: customer.id,
          customerName: customer.name,
          entityType: "order",
          entityId: result.orderId,
          summary: `Order ${result.orderNumber}: ${result.items.map((i) => `${i.quantity} ${i.unit} ${i.productName}`).join(", ")}. Total ₹${result.totalAmount}, Paid ₹${result.paidAmount}, Outstanding ₹${result.customerOutstanding}.`,
        });
      }
    }

    return NextResponse.json({ result }, { status: result.idempotentReplay ? 200 : 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
