import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createSupplier, listSuppliers, recordSupplierPayment } from "@/lib/db/erp-repository";
import { logActivity } from "@/lib/db/repository";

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
    const body = CreateSupplierSchema.parse(await req.json());

    if (body.action === "payment") {
      if (!body.supplierId || !body.amount) {
        return NextResponse.json({ error: "supplierId and amount are required" }, { status: 400 });
      }
      const payment = await recordSupplierPayment(ctx.shop.id, {
        supplierId: body.supplierId,
        amount: body.amount,
        method: body.method,
        reference: body.reference,
        notes: body.notes,
      });
      await logActivity(ctx.shop.id, {
        actorUserId: ctx.userId,
        actionType: "supplier.payment",
        entityType: "supplier_payment",
        entityId: payment.id,
        summary: `Paid ₹${payment.amount} to supplier`,
      });
      return NextResponse.json({ payment }, { status: 201 });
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
