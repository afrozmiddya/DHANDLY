import { NextRequest, NextResponse } from "next/server";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { getDashboardSummary } from "@/lib/reports/service";
import { generateSummaryReportPdfBytes } from "@/lib/pdf/report-pdf";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const rawType = req.nextUrl.searchParams.get("type");
    const reportType = rawType === "dues" ? "dues" : "sales";
    const fromDate = req.nextUrl.searchParams.get("from") || undefined;
    const toDate = req.nextUrl.searchParams.get("to") || undefined;

    const summary = await getDashboardSummary(ctx.shop.id, { fromDate, toDate });
    const pdfBytes = await generateSummaryReportPdfBytes({
      shop: ctx.shop,
      reportType,
      kpis: summary.kpis,
      customersWithDues: summary.customersWithDues,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="dhandly_${reportType}_report.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
