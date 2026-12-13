import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { getBusinessSettings, updateBusinessSettings } from "@/lib/db/repository";

const UpdateSettingsSchema = z.object({
  invoice_prefix: z.string().min(1).max(10).optional(),
  default_tax_rate: z.number().min(0).max(50).optional(),
  delivery_cutoff_hour: z.number().int().min(0).max(23).optional(),
  reminder_tone: z.enum(["polite", "firm", "friendly"]).optional(),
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
    const body = UpdateSettingsSchema.parse(await req.json());
    const settings = await updateBusinessSettings(ctx.shop.id, body);
    return NextResponse.json({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}
