import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const LanguageSchema = z.object({
  language: z.enum(["en", "bn", "hi"]),
});

export async function GET() {
  try {
    const ctx = await requireShopContext();
    const admin = createSupabaseAdminClient();
    if (!admin) {
      return NextResponse.json({ language: "en", source: "default" });
    }

    const { data, error } = await admin
      .from("shop_members")
      .select("preferred_language")
      .eq("shop_id", ctx.shop.id)
      .eq("user_id", ctx.userId)
      .maybeSingle();

    if (error) {
      // Graceful fallback if migration 0016 is not yet applied
      return NextResponse.json({ language: "en", source: "fallback" });
    }

    const lang = data?.preferred_language;
    return NextResponse.json({
      language: lang === "bn" || lang === "hi" ? lang : "en",
      source: "database",
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    const limited = await enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId);
    if (limited) return limited;
    const body = LanguageSchema.parse(await req.json());
    const admin = createSupabaseAdminClient();
    if (!admin) {
      return NextResponse.json({ language: body.language, source: "local_only" });
    }

    const { error } = await admin
      .from("shop_members")
      .update({ preferred_language: body.language })
      .eq("shop_id", ctx.shop.id)
      .eq("user_id", ctx.userId);

    if (error) {
      return NextResponse.json({ language: body.language, source: "fallback" });
    }

    return NextResponse.json({ language: body.language, source: "database" });
  } catch (err) {
    return handleApiError(err);
  }
}
