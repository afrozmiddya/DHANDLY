import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { getBusinessSettings, updateBusinessSettings } from "@/lib/db/repository";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const UpdateSettingsSchema = z.object({
  business_name: z.string().nullable().optional(),
  logo_url: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  website: z.string().nullable().optional(),
  gstin: z.string().nullable().optional(),
  currency: z.string().optional(),
  timezone: z.string().optional(),
  invoice_prefix: z.string().min(1).max(10).optional(),
  invoice_next_number: z.number().int().positive().optional(),
  default_tax_rate: z.number().min(0).max(50).optional(),
  delivery_cutoff_hour: z.number().int().min(0).max(23).optional(),
  reminder_tone: z.enum(["polite", "firm", "friendly"]).optional(),
  default_payment_terms: z.string().nullable().optional(),
  invoice_footer: z.string().nullable().optional(),
  return_policy: z.string().nullable().optional(),
  default_low_stock_threshold: z.number().nonnegative().optional(),
  auto_generate_invoice: z.boolean().optional(),
});

export async function GET() {
  try {
    const ctx = await requireShopContext();
    const settings = await getBusinessSettings(ctx.shop.id);
    return NextResponse.json({ shop: ctx.shop, settings });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    requireShopRole(ctx, ["owner", "manager"]);
    const limited = await enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId);
    if (limited) return limited;

    const body = UpdateSettingsSchema.parse(await req.json());
    const settings = await updateBusinessSettings(ctx.shop.id, body);
    return NextResponse.json({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}
