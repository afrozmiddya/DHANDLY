import { NextResponse } from "next/server";
import { getIntegrationStatus } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function GET() {
  const status = getIntegrationStatus();
  let schemaReady: boolean | null = null;

  if (status.supabaseAdminConfigured) {
    try {
      const admin = createSupabaseAdminClient();
      if (admin) {
        const { error } = await admin.from("shops").select("id").limit(1);
        schemaReady = !error;
      }
    } catch {
      schemaReady = false;
    }
  }

  return NextResponse.json({
    product: "DHANDLY",
    status: "ok",
    integrations: status,
    schemaReady,
    timestamp: new Date().toISOString(),
  });
}
