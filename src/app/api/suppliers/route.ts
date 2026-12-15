import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createSupplier, listSuppliers, recordSupplierPayment } from "@/lib/db/erp-repository";
import { DhandlyError, logActivity } from "@/lib/db/repository";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const CreateSupplierSchema = z.object({
  action: z.enum(["create", "payment"]).default("create"),
  name: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  address: z.string().optional(),
  gstin: z.string().optional(),
  notes: z.string().optional(),
  supplierId: z.string().optional(),
  amount: z.number().finite().positive().optional(),
  method: z.string().optional(),
  reference: z.string().optional(),
  idempotencyKey: z.string().min(1).optional(),
});

export async function GET() {
  try {
    const ctx = await requireShopContext();
    const suppliers = await listSuppliers(ctx.shop.id);
    return NextResponse.json({ suppliers });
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

    const body = CreateSupplierSchema.parse(await req.json());

    if (body.action === "payment") {
      if (!body.supplierId || !body.amount) {
        return NextResponse.json({ error: "supplierId and amount are required" }, { status: 400 });
      }
      const idempotencyKey =
        body.idempotencyKey?.trim() || req.headers.get("x-idempotency-key")?.trim() || "";
      if (!idempotencyKey) {
        throw new DhandlyError("idempotencyKey is required for supplier payment", "VALIDATION");
      }
      const payment = await recordSupplierPayment(ctx.shop.id, {
        supplierId: body.supplierId,
        amount: body.amount,
        method: body.method,
        reference: body.reference,
        notes: body.notes,
        idempotencyKey,
      });
      if (!payment.idempotentReplay) {
        await logActivity(ctx.shop.id, {
          actorUserId: ctx.userId,
          actionType: "supplier.payment",
          entityType: "supplier_payment",
          entityId: payment.id,
          summary: `Paid ₹${payment.amount} to supplier`,
        });
      }
      return NextResponse.json(
        { payment, idempotentReplay: Boolean(payment.idempotentReplay) },
        { status: payment.idempotentReplay ? 200 : 201 }
      );
    }

    if (!body.name?.trim()) {
      return NextResponse.json({ error: "Supplier name is required" }, { status: 400 });
    }
    const supplier = await createSupplier(ctx.shop.id, {
      name: body.name,
      phone: body.phone,
      email: body.email,
      address: body.address,
      gstin: body.gstin,
      notes: body.notes,
    });
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "supplier.create",
      entityType: "supplier",
      entityId: supplier.id,
      summary: `Added supplier ${supplier.name}`,
    });
    return NextResponse.json({ supplier }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
