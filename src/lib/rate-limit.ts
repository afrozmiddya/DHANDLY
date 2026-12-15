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
  backend: "upstash_redis" | "memory_dev" | "unavailable";
  unavailable?: boolean;
}

const ATOMIC_INCR_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call("PTTL", KEYS[1])
if ttl < 0 then
  redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`.trim();

function isExplicitDevFallbackAllowed(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return (
    process.env.DHANDLY_ALLOW_MEMORY_RATE_LIMIT === "true" ||
    process.env.NODE_ENV === "test"
  );
}

/**
 * Synchronous in-memory sliding-window limiter (strictly for explicit dev/test fallback).
 */
export function checkRateLimit(
  bucketKey: string,
  opts?: { limit?: number; windowMs?: number; nowMs?: number }
): RateLimitResult {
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
      backend: "memory_dev",
    };
  }

  entry.timestamps.push(now);
  buckets.set(bucketKey, entry);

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
    backend: "memory_dev",
  };
}

/**
 * Distributed atomic rate limiter backed by Upstash Redis REST API.
 * Fails closed in production if Redis is missing or unreachable.
 */
export async function checkDistributedRateLimit(
  bucketKey: string,
  opts?: { limit?: number; windowMs?: number }
): Promise<RateLimitResult> {
  if (process.env.DHANDLY_DISABLE_RATE_LIMIT === "true" && process.env.NODE_ENV !== "production") {
    const limit = opts?.limit ?? 60;
    return { allowed: true, limit, remaining: limit, retryAfterSeconds: 0, backend: "memory_dev" };
  }

  const limit = Math.max(1, opts?.limit ?? 30);
  const windowMs = Math.max(1000, opts?.windowMs ?? 60_000);

  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (redisUrl && redisToken) {
    try {
      const endpoint = `${redisUrl.replace(/\/+$/, "")}/`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${redisToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(["EVAL", ATOMIC_INCR_LUA, 1, bucketKey, String(windowMs)]),
      });
      if (!res.ok) {
        throw new Error(`Upstash Redis HTTP ${res.status}`);
      }
      const json = (await res.json()) as { result?: [number, number]; error?: string };
      if (json.error || !Array.isArray(json.result)) {
        throw new Error(json.error || "Invalid Upstash Redis response");
      }
      const count = Number(json.result[0] ?? 0);
      const ttlMs = Math.max(1000, Number(json.result[1] ?? windowMs));
      if (count > limit) {
        return {
          allowed: false,
          limit,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
          backend: "upstash_redis",
        };
      }
      return {
        allowed: true,
        limit,
        remaining: Math.max(0, limit - count),
        retryAfterSeconds: 0,
        backend: "upstash_redis",
      };
    } catch {
      if (isExplicitDevFallbackAllowed()) {
        return checkRateLimit(bucketKey, { limit, windowMs });
      }
      return {
        allowed: false,
        limit,
        remaining: 0,
        retryAfterSeconds: 30,
        backend: "unavailable",
        unavailable: true,
      };
    }
  }

  if (isExplicitDevFallbackAllowed()) {
    return checkRateLimit(bucketKey, { limit, windowMs });
  }

  return {
    allowed: false,
    limit,
    remaining: 0,
    retryAfterSeconds: 30,
    backend: "unavailable",
    unavailable: true,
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

export async function enforceApiRateLimit(
  scope: "chat" | "mutation",
  shopId: string,
  userId: string
): Promise<NextResponse | null> {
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

  const res = await checkDistributedRateLimit(`rl:${scope}:${shopId}:${userId}`, {
    limit,
    windowMs: 60_000,
  });

  if (res.unavailable) {
    return NextResponse.json(
      {
        error: "Rate limiter backend unavailable. Mutation blocked to protect shop integrity.",
        code: "RATE_LIMITER_UNAVAILABLE",
      },
      {
        status: 503,
        headers: { "Retry-After": String(res.retryAfterSeconds) },
      }
    );
  }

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
