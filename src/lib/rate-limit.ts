import { NextResponse } from "next/server";

interface BucketEntry {
  timestamps: number[];
}

const globalForRateLimit = globalThis as unknown as {
  __dhandlyRateLimits?: Map<string, BucketEntry>;
};

function getBuckets(): Map<string, BucketEntry> {
  if (!globalForRateLimit.__dhandlyRateLimits) {
    globalForRateLimit.__dhandlyRateLimits = new Map();
  }
  return globalForRateLimit.__dhandlyRateLimits;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Per-shop/user sliding-window in-memory rate limiter.
 * Note: In multi-instance serverless deployments (e.g. Vercel), this limits
 * per warm container instance cleanly without external Redis overhead.
 */
export function checkRateLimit(
  bucketKey: string,
  opts?: { limit?: number; windowMs?: number; nowMs?: number }
): RateLimitResult {
  if (process.env.DHANDLY_DISABLE_RATE_LIMIT === "true") {
    const limit = opts?.limit ?? 60;
    return { allowed: true, limit, remaining: limit, retryAfterSeconds: 0 };
  }

  const limit = Math.max(1, opts?.limit ?? 30);
  const windowMs = Math.max(1000, opts?.windowMs ?? 60_000);
  const now = opts?.nowMs ?? Date.now();
  const cutoff = now - windowMs;

  const buckets = getBuckets();
  const entry = buckets.get(bucketKey) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= limit) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(bucketKey, entry);
    return {
      allowed: false,
      limit,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  entry.timestamps.push(now);
  buckets.set(bucketKey, entry);

  // Opportunistic cleanup when map grows large
  if (buckets.size > 2000) {
    for (const [key, val] of buckets.entries()) {
      if (val.timestamps.length === 0 || val.timestamps[val.timestamps.length - 1] <= cutoff) {
        buckets.delete(key);
      }
    }
  }

  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - entry.timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimits(prefix?: string): void {
  const buckets = getBuckets();
  if (!prefix) {
    buckets.clear();
    return;
  }
  for (const key of buckets.keys()) {
    if (key.startsWith(prefix)) {
      buckets.delete(key);
    }
  }
}

export function enforceApiRateLimit(
  scope: "chat" | "mutation",
  shopId: string,
  userId: string
): NextResponse | null {
  const envChat = Number(process.env.DHANDLY_CHAT_RATE_LIMIT || "25");
  const envMut = Number(process.env.DHANDLY_MUTATION_RATE_LIMIT || "60");
  const limit =
    scope === "chat"
      ? Number.isFinite(envChat) && envChat > 0
        ? envChat
        : 25
      : Number.isFinite(envMut) && envMut > 0
        ? envMut
        : 60;

  const res = checkRateLimit(`${scope}:${shopId}:${userId}`, { limit, windowMs: 60_000 });
  if (!res.allowed) {
    return NextResponse.json(
      {
        error: "Rate limit exceeded. Please wait before sending more requests.",
        code: "RATE_LIMITED",
        retryAfterSeconds: res.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(res.retryAfterSeconds),
          "X-RateLimit-Limit": String(res.limit),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }
  return null;
}
