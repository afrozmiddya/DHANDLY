import { NextResponse } from "next/server";
import { requireAdminContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    await requireAdminContext();
    const adminClient = createSupabaseAdminClient();

    if (!adminClient) {
      return NextResponse.json({ users: [], source: "unavailable" });
    }

    const { data, error } = await adminClient.auth.admin.listUsers();
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const users = (data?.users || []).map((u) => ({
      id: u.id,
      email: u.email,
      role: (u.app_metadata?.role as string) || "shop_owner",
      shopName: (u.user_metadata?.shop_name as string) || "—",
      emailConfirmed: Boolean(u.email_confirmed_at),
      lastSignInAt: u.last_sign_in_at || null,
      createdAt: u.created_at,
    }));

    return NextResponse.json({ users, source: "supabase_auth" });
  } catch (err) {
    return handleApiError(err);
  }
}
