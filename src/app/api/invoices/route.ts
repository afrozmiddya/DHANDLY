import { NextResponse } from "next/server";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { listInvoices } from "@/lib/db/repository";

export async function GET() {
  try {
    const ctx = await requireShopContext();
    const invoices = await listInvoices(ctx.shop.id);
    return NextResponse.json({ invoices });
  } catch (err) {
    return handleApiError(err);
  }
}
