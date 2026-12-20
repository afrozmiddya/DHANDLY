import { NextResponse } from "next/server";
import { requireAdminContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    await requireAdminContext();
    const adminClient = createSupabaseAdminClient();

    if (!adminClient) {
      return NextResponse.json({ error:"Auth configuration unavailable." }, {status:503});
    }

    const {data: admins, error: roleError} = await adminClient.from("platform_admins").select("user_id");
    if (roleError) return NextResponse.json({error:"Unable to verify platform roles."}, {status:503});
    const adminIds = new Set(admins.map(a => a.user_id));
    const accounts = [];
    for (let page = 1; ; page++) {
      const { data, error } = await adminClient.auth.admin.listUsers({page, perPage:100});
      if (error) return NextResponse.json({error:"Account list unavailable."}, {status:503});
      accounts.push(...data.users);
      if (data.users.length < 100 || (data.total && accounts.length >= data.total)) break;
    }
    const users = accounts.map((u) => ({
      id: u.id,
      email: u.email,
      role: adminIds.has(u.id) ? "admin" : (u.app_metadata?.role as string) || "No platform role",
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
