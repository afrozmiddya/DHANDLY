import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockGetIntegrationStatus = vi.fn();
const mockCreateSupabaseAdminClient = vi.fn();

vi.mock("@/lib/env", () => ({
  getIntegrationStatus: () => mockGetIntegrationStatus(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseAdminClient: () => mockCreateSupabaseAdminClient(),
}));

import { GET } from "@/app/api/health/route";

describe("/api/health schema readiness & sanitization", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    process.env.UPSTASH_REDIS_REST_URL = "https://example-redis.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "secret-redis-token";
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true } as Response);
    mockGetIntegrationStatus.mockReturnValue({
      supabaseConfigured: true,
      supabaseAdminConfigured: true,
      geniffyConfigured: true,
      aiConfigured: true,
      aiProvider: "google",
      localDemoEnabled: false,
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    globalThis.fetch = originalFetch;
  });

  it("returns dbConnected: true, schemaReady: true, redisReady: true when all checks pass", async () => {
    const mockRpc = vi.fn().mockResolvedValue({
      data: { ready: true, missingTables: [], missingViews: [], missingColumns: [], missingRpcs: [] },
      error: null,
    });
    const mockSelect = vi.fn().mockReturnValue({ limit: vi.fn().mockResolvedValue({ error: null }) });
    mockCreateSupabaseAdminClient.mockReturnValue({
      from: vi.fn().mockReturnValue({ select: mockSelect }),
      rpc: mockRpc,
    });

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.dbConnected).toBe(true);
    expect(body.schemaReady).toBe(true);
    expect(body.redisReady).toBe(true);
    expect(body.integrations.redisConfigured).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith("check_schema_readiness");
  });

  it("distinguishes missing critical table/column/view/RPC (dbConnected: true, schemaReady: false)", async () => {
    for (const partial of [
      { ready: false, missingTables: ["chat_request_locks"], missingViews: [], missingColumns: [], missingRpcs: [] },
      { ready: false, missingTables: [], missingViews: ["customer_balances_v"], missingColumns: [], missingRpcs: [] },
      { ready: false, missingTables: [], missingViews: [], missingColumns: ["idempotency_keys.payload_hash"], missingRpcs: [] },
      { ready: false, missingTables: [], missingViews: [], missingColumns: [], missingRpcs: ["correct_payment_tx"] },
    ]) {
      mockCreateSupabaseAdminClient.mockReturnValue({
        from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ limit: vi.fn().mockResolvedValue({ error: null }) }) }),
        rpc: vi.fn().mockResolvedValue({ data: partial, error: null }),
      });

      const res = await GET();
      const body = await res.json();
      expect(body.dbConnected).toBe(true);
      expect(body.schemaReady).toBe(false);
    }
  });

  it("distinguishes DB connection failure (dbConnected: false, schemaReady: false) without leaking SQL errors", async () => {
    mockCreateSupabaseAdminClient.mockReturnValue({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue({
            error: { message: "password authentication failed for user postgres at db.secret.internal" },
          }),
        }),
      }),
      rpc: vi.fn(),
    });

    const res = await GET();
    const text = await res.text();
    const body = JSON.parse(text);

    expect(body.dbConnected).toBe(false);
    expect(body.schemaReady).toBe(false);
    expect(text).not.toContain("password authentication failed");
    expect(text).not.toContain("db.secret.internal");
    expect(text).not.toContain("secret-redis-token");
  });

  it("reports redisReady: false when Redis is missing or unreachable, and aiConfigured: false when AI is missing", async () => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    mockGetIntegrationStatus.mockReturnValue({
      supabaseConfigured: true,
      supabaseAdminConfigured: true,
      geniffyConfigured: false,
      aiConfigured: false,
      aiProvider: "none",
      localDemoEnabled: false,
    });
    mockCreateSupabaseAdminClient.mockReturnValue({
      from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ limit: vi.fn().mockResolvedValue({ error: null }) }) }),
      rpc: vi.fn().mockResolvedValue({ data: { ready: true }, error: null }),
    });

    const res = await GET();
    const body = await res.json();
    expect(body.redisReady).toBe(false);
    expect(body.integrations.redisConfigured).toBe(false);
    expect(body.integrations.aiConfigured).toBe(false);
  });

});
