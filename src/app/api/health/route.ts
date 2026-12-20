import { NextResponse } from "next/server";
import { getIntegrationStatus } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

interface SchemaReadinessRpcResult {
  ready?: boolean;
  missingTables?: string[];
  missingViews?: string[];
  missingColumns?: string[];
  missingRpcs?: string[];
}

export async function GET() {
  const status = getIntegrationStatus();
  let dbConnected: boolean | null = null;
  let schemaReady: boolean | null = null;
  let redisReady: boolean | null = null;

  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (redisUrl && redisToken) {
    try {
      const res = await fetch(`${redisUrl.replace(/\/+$/, "")}/ping`, {
        method: "GET",
        headers: { Authorization: `Bearer ${redisToken}` },
      });
      redisReady = res.ok;
    } catch {
      redisReady = false;
    }
  } else {
    redisReady = false;
  }

  if (status.supabaseAdminConfigured) {
    try {
      const admin = createSupabaseAdminClient();
      if (admin) {
        const { error: pingError } = await admin.from("shops").select("id").limit(1);
        if (pingError) {
          dbConnected = false;
          schemaReady = false;
        } else {
          dbConnected = true;
          const { data: rpcData, error: rpcError } = await admin.rpc("check_schema_readiness");
          if (rpcError || !rpcData || typeof rpcData !== "object") {
            schemaReady = false;
          } else {
            const parsed = rpcData as SchemaReadinessRpcResult;
            schemaReady = parsed.ready === true;
          }
        }
      }
    } catch {
      dbConnected = false;
      schemaReady = false;
    }
  }

  return NextResponse.json({
    product: "DHANDLY",
    status: [dbConnected, schemaReady, redisReady].includes(false) ? "degraded" : "ok",
    integrations: {
      ...status,
      redisConfigured: Boolean(redisUrl && redisToken),
    },
    dbConnected,
    schemaReady,
    redisReady,
    timestamp: new Date().toISOString(),
  });
}
