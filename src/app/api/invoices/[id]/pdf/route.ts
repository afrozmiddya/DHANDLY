import { NextRequest, NextResponse } from "next/server";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { getInvoiceDetail } from "@/lib/db/erp-repository";
import { generateInvoicePdfBytes } from "@/lib/pdf/invoice-pdf";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireShopContext();
    const { id } = await context.params;
    const detail = await getInvoiceDetail(ctx.shop.id, id);
    const pdfBytes = await generateInvoicePdfBytes(detail);
    const safeFilename = detail.invoice.invoice_number.replace(/[^a-zA-Z0-9_-]/g, "_");
    const isInline = req.nextUrl.searchParams.get("inline") === "1";

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${isInline ? "inline" : "attachment"}; filename="${safeFilename}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
