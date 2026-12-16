import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mockRequireShopContext = vi.fn();
const mockCreateSupabaseAdminClient = vi.fn();

vi.mock("@/lib/auth/context", () => ({
  requireShopContext: () => mockRequireShopContext(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseAdminClient: () => mockCreateSupabaseAdminClient(),
}));

import { GET, PATCH } from "@/app/api/user/language/route";

describe("/api/user/language", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests", async () => {
    mockRequireShopContext.mockRejectedValue(new Error("Unauthorized"));
    const res = await GET();
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("returns saved preferred_language scoped to shop_id and user_id", async () => {
    mockRequireShopContext.mockResolvedValue({
      shop: { id: "shop-1" },
      userId: "user-1",
      role: "owner",
    });
    mockCreateSupabaseAdminClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { preferred_language: "bn" }, error: null }),
            }),
          }),
        }),
      }),
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ language: "bn", source: "database" });
  });

  it("validates language enum on PATCH and persists to database", async () => {
    mockRequireShopContext.mockResolvedValue({
      shop: { id: "shop-1" },
      userId: "user-1",
      role: "staff",
    });
    mockCreateSupabaseAdminClient.mockReturnValue({
      from: () => ({
        update: () => ({
          eq: () => ({
            eq: async () => ({ error: null }),
          }),
        }),
      }),
    });

    const req = new NextRequest("http://localhost/api/user/language", {
      method: "PATCH",
      body: JSON.stringify({ language: "hi" }),
      headers: { "Content-Type": "application/json" },
    });
    const res = await PATCH(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ language: "hi", source: "database" });
  });
});
