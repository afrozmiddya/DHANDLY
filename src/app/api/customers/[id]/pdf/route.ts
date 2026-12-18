import { NextRequest, NextResponse } from "next/server";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { getCustomerProfile } from "@/lib/db/erp-repository";
import { generateCustomerLedgerPdfBytes } from "@/lib/pdf/report-pdf";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireShopContext();
    const { id } = await context.params;
    const profile = await getCustomerProfile(ctx.shop.id, id);
    const pdfBytes = await generateCustomerLedgerPdfBytes({
      shop: ctx.shop,
      customer: profile.customer,
      entries: profile.ledger,
    });
    const safeName = profile.customer.name.replace(/[^a-zA-Z0-9_-]/g, "_") || "customer";
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="ledger_${safeName}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
