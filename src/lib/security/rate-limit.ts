import { NextResponse } from "next/server";

export interface RateLimitConfig {
  id: string;
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSec: number;
  backend: "redis-rest" | "memory";
}

// Layer 1 Presets (tuân thủ chuẩn DevSecOps + tách limiter bản đồ khỏi autocomplete + chống Distributed Brute-Force)
export const RATE_LIMITERS = {
  globalLimiter: {
    id: "global",
    limit: 100,
    windowMs: 15 * 60 * 1000,
  },
  // Tách riêng nearby search (kéo bán kính + lọc) khỏi places autocomplete để không khóa chéo 429
  nearbyGeoLimiter: {
    id: "nearby-geo",
    limit: 45,
    windowMs: 60 * 1000,
  },
  placesAutocompleteLimiter: {
    id: "places-autocomplete",
    limit: 30,
    windowMs: 60 * 1000,
  },
  heavyGeoLimiter: {
    id: "heavy-geo",
    limit: 30,
    windowMs: 60 * 1000,
  },
  contactEventLimiter: {
    id: "contact-event",
    limit: 30,
    windowMs: 5 * 60 * 1000,
  },
  adminLoginLimiter: {
    id: "admin-login",
    limit: 8,
    windowMs: 15 * 60 * 1000,
  },
  // Chỉ cộng khi sai mật khẩu (sau Turnstile) để chặn Distributed Brute-Force mà không bị bot khóa Admin DoS
  adminGlobalLoginLimiter: {
    id: "admin-login-global-fail",
    limit: 25,
    windowMs: 15 * 60 * 1000,
  },
  // Giới hạn tốc độ ghi/xóa/upload trên /admin & /api/admin/*
  adminMutationLimiter: {
    id: "admin-mutation",
    limit: 60,
    windowMs: 60 * 1000,
  },
  // Circuit breaker chống Wallet DoS trên Google Maps Places API trả phí (60 req/phút toàn hệ thống)
  googlePlacesGlobalBudget: {
    id: "google-places-global",
    limit: 60,
    windowMs: 60 * 1000,
  },
} as const satisfies Record<string, RateLimitConfig>;

type MemoryEntry = {
  count: number;
  resetAtMs: number;
};

const MAX_MEMORY_KEYS = 10_000;
const globalMemoryStore = globalThis as unknown as {
  __htRateLimitStore?: Map<string, MemoryEntry>;
};
const memoryStore = globalMemoryStore.__htRateLimitStore ?? new Map<string, MemoryEntry>();
globalMemoryStore.__htRateLimitStore = memoryStore;

const IP_TOKEN_REGEX = /^[0-9a-fA-F:.]{3,45}$/;

function normalizeIpCandidate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const candidate = raw.trim();
  return IP_TOKEN_REGEX.test(candidate) ? candidate : null;
}

export function getClientIpFromHeaders(headers: Pick<Headers, "get">): string {
  // Khi bật Origin-Lock ở production (traffic bắt buộc đi qua Cloudflare),
  // CHỈ tin cậy `cf-connecting-ip` do Cloudflare Edge ghi đè — chặn hoàn toàn giả mạo X-Forwarded-For (CWE-348).
  const strictCloudflare =
    process.env.NODE_ENV === "production" && Boolean(process.env.CF_ORIGIN_VERIFY_SECRET?.trim());

  const cfIp = normalizeIpCandidate(headers.get("cf-connecting-ip"));
  if (cfIp) return cfIp;
  if (strictCloudflare) return "cf-unknown";

  // Ưu tiên X-Real-IP (do Nginx nội bộ gán trực tiếp từ $remote_addr) trước X-Forwarded-For có thể bị client chèn
  const realIp = normalizeIpCandidate(headers.get("x-real-ip"));
  if (realIp) return realIp;

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = normalizeIpCandidate(forwarded.split(",")[0]);
    if (first) return first;
  }

  return "127.0.0.1";
}

export function getClientIp(request: Request): string {
  return getClientIpFromHeaders(request.headers);
}

async function checkRedisRest(key: string, config: RateLimitConfig): Promise<RateLimitResult | null> {
  const restUrl = process.env.REDIS_REST_URL?.trim();
  const restToken = process.env.REDIS_REST_TOKEN?.trim();
  if (!restUrl || !restToken) return null;

  try {
    const windowSec = Math.ceil(config.windowMs / 1000);
    const pipelineUrl = `${restUrl.replace(/\/$/, "")}/pipeline`;
    const response = await fetch(pipelineUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", key],
        ["EXPIRE", key, String(windowSec), "NX"],
        ["PTTL", key],
      ]),
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });

    if (!response.ok) return null;
    const payload = (await response.json()) as Array<{ result?: number }>;
    const count = Number(payload?.[0]?.result ?? 1);
    const ttlMs = Math.max(1000, Number(payload?.[2]?.result ?? config.windowMs));
    const resetAtMs = Date.now() + ttlMs;
    const allowed = count <= config.limit;

    return {
      allowed,
      limit: config.limit,
      remaining: Math.max(0, config.limit - count),
      resetAtMs,
      retryAfterSec: Math.max(1, Math.ceil(ttlMs / 1000)),
      backend: "redis-rest",
    };
  } catch {
    return null;
  }
}

async function peekRedisRest(key: string, config: RateLimitConfig): Promise<RateLimitResult | null> {
  const restUrl = process.env.REDIS_REST_URL?.trim();
  const restToken = process.env.REDIS_REST_TOKEN?.trim();
  if (!restUrl || !restToken) return null;

  try {
    const pipelineUrl = `${restUrl.replace(/\/$/, "")}/pipeline`;
    const response = await fetch(pipelineUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["GET", key],
        ["PTTL", key],
      ]),
      cache: "no-store",
      signal: AbortSignal.timeout(1200),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as Array<{ result?: string | number | null }>;
    const count = Number(payload?.[0]?.result ?? 0);
    const ttlRaw = Number(payload?.[1]?.result ?? 0);
    const ttlMs = ttlRaw > 0 ? ttlRaw : config.windowMs;
    return {
      allowed: count < config.limit,
      limit: config.limit,
      remaining: Math.max(0, config.limit - count),
      resetAtMs: Date.now() + ttlMs,
      retryAfterSec: Math.max(1, Math.ceil(ttlMs / 1000)),
      backend: "redis-rest",
    };
  } catch {
    return null;
  }
}

function checkMemory(key: string, config: RateLimitConfig): RateLimitResult {
  const now = Date.now();
  const existing = memoryStore.get(key);

  if (!existing || existing.resetAtMs <= now) {
    if (memoryStore.size >= MAX_MEMORY_KEYS) {
      for (const [k, entry] of memoryStore) {
        if (entry.resetAtMs <= now) memoryStore.delete(k);
        if (memoryStore.size < MAX_MEMORY_KEYS * 0.85) break;
      }
      if (memoryStore.size >= MAX_MEMORY_KEYS) {
        const oldestKey = memoryStore.keys().next().value;
        if (oldestKey) memoryStore.delete(oldestKey);
      }
    }

    const resetAtMs = now + config.windowMs;
    memoryStore.set(key, { count: 1, resetAtMs });
    return {
      allowed: true,
      limit: config.limit,
      remaining: Math.max(0, config.limit - 1),
      resetAtMs,
      retryAfterSec: Math.ceil(config.windowMs / 1000),
      backend: "memory",
    };
  }

  existing.count += 1;
  const remaining = Math.max(0, config.limit - existing.count);
  const retryAfterSec = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));

  return {
    allowed: existing.count <= config.limit,
    limit: config.limit,
    remaining,
    resetAtMs: existing.resetAtMs,
    retryAfterSec,
    backend: "memory",
  };
}

function peekMemory(key: string, config: RateLimitConfig): RateLimitResult {
  const now = Date.now();
  const existing = memoryStore.get(key);
  if (!existing || existing.resetAtMs <= now) {
    return {
      allowed: true,
      limit: config.limit,
      remaining: config.limit,
      resetAtMs: now + config.windowMs,
      retryAfterSec: Math.ceil(config.windowMs / 1000),
      backend: "memory",
    };
  }
  return {
    allowed: existing.count < config.limit,
    limit: config.limit,
    remaining: Math.max(0, config.limit - existing.count),
    resetAtMs: existing.resetAtMs,
    retryAfterSec: Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000)),
    backend: "memory",
  };
}

export async function consumeRateLimit(
  request: Request,
  config: RateLimitConfig,
  customIdentifier?: string,
): Promise<RateLimitResult> {
  const ip = customIdentifier || getClientIp(request);
  const key = `rl:${config.id}:${ip}`;
  const redisResult = await checkRedisRest(key, config);
  if (redisResult) return redisResult;
  return checkMemory(key, config);
}

export async function peekRateLimit(
  config: RateLimitConfig,
  identifier: string,
): Promise<RateLimitResult> {
  const key = `rl:${config.id}:${identifier}`;
  const redisResult = await peekRedisRest(key, config);
  if (redisResult) return redisResult;
  return peekMemory(key, config);
}

export function buildRateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetAtMs / 1000)),
    ...(result.allowed ? {} : { "Retry-After": String(result.retryAfterSec) }),
  };
}

export function rateLimitExceededResponse(result: RateLimitResult) {
  return NextResponse.json(
    {
      error: "Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau ít giây.",
      retryAfterSeconds: result.retryAfterSec,
    },
    {
      status: 429,
      headers: buildRateLimitHeaders(result),
    },
  );
}
