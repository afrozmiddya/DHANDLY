import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getEnv, getIntegrationStatus } from "@/lib/env";

export async function createSupabaseServerClient() {
  const status = getIntegrationStatus();
  if (!status.supabaseConfigured) return null;

  const { supabaseUrl, supabaseAnonKey } = getEnv();
  const cookieStore = await cookies();

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(
        cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>
      ) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where cookies are read-only
        }
      },
    },
  });
}

export function createSupabaseAdminClient() {
  const status = getIntegrationStatus();
  if (!status.supabaseAdminConfigured) return null;
  const { supabaseUrl, supabaseServiceRoleKey } = getEnv();
  return createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
