import { NextResponse } from "next/server";
import { Geniffy } from "geniffy";
import { requireAdminContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { getEnv, getIntegrationStatus } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { listAllLocalActivityLogs, listAllLocalShops } from "@/lib/db/local-store";

interface SanitizedAdminLog {
  id: string;
  shop_id: string;
  action_type: string;
  entity_type: string;
  summary: string;
  created_at: string;
}

function sanitizeAdminActivityLog(log: {
  id: string;
  shop_id: string;
  action_type: string;
  entity_type: string;
  created_at: string;
}): SanitizedAdminLog {
  return {
    id: log.id,
    shop_id: log.shop_id,
    action_type: log.action_type,
    entity_type: log.entity_type,
    summary: `Operational event: ${log.action_type} (${log.entity_type})`,
    created_at: log.created_at,
  };
}

export async function GET() {
  try {
    const adminCtx = await requireAdminContext();
    const status = getIntegrationStatus();
    const env = getEnv();
    const adminClient = createSupabaseAdminClient();

    // 1. Live Database Health & Platform Stats
    let dbConnected = false;
    let dbError: string | null = null;
    let dataSource: "supabase" | "local_demo" = "local_demo";

    let totalShops = 0;
    let activeShops = 0;
    let totalShopOwners = 0;
    let totalCustomers = 0;
    let totalOrders = 0;
    let totalInvoices = 0;
    let activityLogs: SanitizedAdminLog[] = [];

    if (adminClient) {
      try {
        const { count: shopsCount, error: shopsErr } = await adminClient
          .from("shops")
          .select("id", { count: "exact" })
          .limit(1);

        if (!shopsErr) {
          dbConnected = true;
          dataSource = "supabase";
          totalShops = shopsCount ?? 0;

          const [activeRes, ownersRes, custRes, ordRes, invRes, logsRes] = await Promise.all([
            adminClient.from("shops").select("*", { count: "exact", head: true }).eq("is_active", true),
            adminClient.from("shop_members").select("user_id", { count: "exact", head: true }).eq("role", "owner"),
            adminClient.from("customers").select("*", { count: "exact", head: true }),
            adminClient.from("orders").select("*", { count: "exact", head: true }),
            adminClient.from("invoices").select("*", { count: "exact", head: true }),
            adminClient
              .from("activity_logs")
              .select("id, shop_id, action_type, entity_type, created_at")
              .order("created_at", { ascending: false })
              .limit(30),
          ]);

          if ([activeRes,ownersRes,custRes,ordRes,invRes,logsRes].some(r => r.error)) {
            throw new Error("Incomplete platform statistics");
          }
          activeShops = activeRes.count ?? totalShops;
          totalShopOwners = ownersRes.count ?? 0;
          totalCustomers = custRes.count ?? 0;
          totalOrders = ordRes.count ?? 0;
          totalInvoices = invRes.count ?? 0;
          activityLogs = (logsRes.data || []).map(sanitizeAdminActivityLog);
        } else {
          dbError = shopsErr.message;
        }
      } catch (e) {
        dbError = e instanceof Error ? e.message : "Database connection failed";
      }
    }

    if (adminCtx.mode !== "local_demo" && (dataSource === "local_demo" || dbError)) {
      return NextResponse.json({error: "Platform statistics temporarily unavailable."}, {status: 503});
    }
    if (dataSource === "local_demo") {
      const localShops = listAllLocalShops();
      totalShops = localShops.length;
      activeShops = localShops.filter((s) => s.shop.is_active !== false).length;
      totalShopOwners = new Set(localShops.map((s) => s.shop.owner_id)).size;
      totalCustomers = localShops.reduce((acc, s) => acc + s.customerCount, 0);
      totalOrders = localShops.reduce((acc, s) => acc + s.orderCount, 0);
      totalInvoices = localShops.reduce((acc, s) => acc + s.invoiceCount, 0);
      activityLogs = listAllLocalActivityLogs(30).map(sanitizeAdminActivityLog);
    }

    // 2. Live Geniffy Health Check
    let geniffyHealthy = false;
    let geniffyPlan: string | null = null;
    let geniffyError: string | null = null;
    if (status.geniffyConfigured) {
      try {
        const g = new Geniffy({ apiKey: env.geniffyApiKey });
        const usage = await g.usage();
        geniffyHealthy = true;
        geniffyPlan = `${usage.plan} (${usage.state})`;
      } catch (e) {
        geniffyError = e instanceof Error ? e.message : "Geniffy check failed";
      }
    } else {
      geniffyError = "GENIFFY_API_KEY not configured";
    }

    // 3. Live Auth Users Count
    let totalAuthUsers = 0;
    if (adminClient) {
      const { data: uData, error: authError } = await adminClient.auth.admin.listUsers({ page: 1, perPage: 100 });
      if (authError) return NextResponse.json({error:"Auth statistics unavailable."}, {status:503});
      totalAuthUsers = uData.total || uData.users.length;
      if (dataSource === "local_demo") {
        totalShopOwners =
          uData?.users?.filter((u) => u.app_metadata?.role !== "admin").length ?? totalShopOwners;
      }
    }

    return NextResponse.json({
      admin: { id: adminCtx.userId, email: adminCtx.userEmail },
      dataSource,
      stats: {
        totalShops,
        activeShops,
        totalShopOwners,
        totalAuthUsers,
        totalCustomers,
        totalOrders,
        totalInvoices,
      },
      health: {
        database: {
          connected: dbConnected,
          status: dbConnected ? "Connected" : dbError || "Not migrated / Unavailable",
        },
        supabaseAuth: {
          connected: status.supabaseConfigured,
          status: status.supabaseConfigured ? "Connected" : "Unconfigured",
        },
        geniffy: {
          connected: geniffyHealthy,
          plan: geniffyPlan,
          status: geniffyHealthy ? `Connected (${geniffyPlan})` : geniffyError || "Unavailable",
        },
        aiProvider: {
          configured: status.aiConfigured,
          provider: status.aiProvider,
          model: env.aiModel || (status.aiProvider === "google" ? "gemini-3.5-flash-lite" : "gpt-4o-mini"),
        },
      },
      activityLogs,
      appConfig: {
        appName: env.appName,
        appUrl: env.appUrl,
        localDemoEnabled: status.localDemoEnabled,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
