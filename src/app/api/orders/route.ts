import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError, parseJsonBodyWithLimit } from "@/lib/api-response";
import {
  addOrderItem,
  createOrderTransaction,
  DhandlyError,
  listCustomers,
  listOrders,
  logActivity,
} from "@/lib/db/repository";
import { updateOrderDeliveryStatus } from "@/lib/db/erp-repository";
import { saveCustomerMemory } from "@/lib/geniffy/memory";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const UpdateOrderSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("delivery_status"),
    orderId: z.string().min(1),
    deliveryStatus: z.enum(["pending", "scheduled", "delivered", "pickup"]),
    deliveryDate: z.string().nullable().optional(),
  }),
  z.object({
    action: z.literal("add_item"),
    orderId: z.string().min(1),
    productId: z.string().min(1),
    quantity: z.number().finite().positive(),
    reason: z.string().optional(),
    idempotencyKey: z.string().min(1).optional(),
  }),
]);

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

    const body = CreateOrderSchema.parse(await parseJsonBodyWithLimit(req));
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

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const limited = await enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId);
    if (limited) return limited;

    const body = UpdateOrderSchema.parse(await parseJsonBodyWithLimit(req));
    if (body.action === "delivery_status") {
      requireShopRole(ctx, ["owner", "manager", "staff"]);
      const order = await updateOrderDeliveryStatus(ctx.shop.id, body.orderId, {
        deliveryStatus: body.deliveryStatus,
        deliveryDate: body.deliveryDate,
        userId: ctx.userId,
      });
      return NextResponse.json({ order });
    }

    requireShopRole(ctx, ["owner", "manager"]);
    const idempotencyKey =
      body.idempotencyKey?.trim() || req.headers.get("x-idempotency-key")?.trim() || "";
    if (!idempotencyKey) {
      throw new DhandlyError("idempotencyKey is required for adding order items", "VALIDATION");
    }
    const result = await addOrderItem({
      shopId: ctx.shop.id,
      orderId: body.orderId,
      productId: body.productId,
      quantity: body.quantity,
      reason: body.reason,
      idempotencyKey,
    });
    return NextResponse.json({ result });
  } catch (err) {
    return handleApiError(err);
  }
}
