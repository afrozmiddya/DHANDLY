import { NextRequest, NextResponse } from "next/server";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { getIntegrationStatus } from "@/lib/env";
import { getDashboardSummary } from "@/lib/reports/service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const fromDate = req.nextUrl.searchParams.get("from") || undefined;
    const toDate = req.nextUrl.searchParams.get("to") || undefined;
    const summary = await getDashboardSummary(ctx.shop.id, { fromDate, toDate });
    return NextResponse.json({
      shop: ctx.shop,
      user: { id: ctx.userId, email: ctx.userEmail, role: ctx.role },
      mode: ctx.mode,
      integrations: getIntegrationStatus(),
      summary,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
