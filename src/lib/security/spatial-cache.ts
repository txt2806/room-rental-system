import type { Room } from "@/lib/types";

export type CachedNearbyPayload = {
  data: Array<Room & { distanceMeters: number }>;
  count: number;
  source: "postgis" | "haversine-fallback";
};

type MemoryCacheEntry = {
  expiresAt: number;
  epoch: number;
  value: CachedNearbyPayload;
};

export interface SpatialCacheSnapshot {
  localEpoch: number;
  remoteEpoch: string | null;
}

export interface SpatialInvalidationResult {
  localEpoch: number;
  redisOk: boolean | "not-configured";
  redisError?: string;
}

export interface SpatialCacheWriteResult {
  written: boolean;
  reason?: "stale-epoch";
}

const CACHE_TTL_SEC = 30;
const MAX_CACHE_ENTRIES = 500;
const REMOTE_EPOCH_CACHE_MS = 3_000;
const REDIS_EPOCH_KEY = "ht:spatial:epoch";

const globalCache = globalThis as unknown as {
  __htSpatialCache?: Map<string, MemoryCacheEntry>;
  __htSpatialCacheEpoch?: number;
  __htRemoteSpatialEpoch?: { value: string; expiresAt: number };
};

const memoryCache = globalCache.__htSpatialCache ?? new Map<string, MemoryCacheEntry>();
globalCache.__htSpatialCache = memoryCache;
if (typeof globalCache.__htSpatialCacheEpoch !== "number") {
  globalCache.__htSpatialCacheEpoch = 1;
}

export function getSpatialCacheEpoch(): number {
  return globalCache.__htSpatialCacheEpoch ?? 1;
}

function getRedisRestConfig(): { restUrl: string; restToken: string } | null {
  const restUrl = process.env.REDIS_REST_URL?.trim();
  const restToken = process.env.REDIS_REST_TOKEN?.trim();
  if (!restUrl || !restToken) return null;
  return { restUrl: restUrl.replace(/\/$/, ""), restToken };
}

async function getRemoteSpatialEpoch(bypassLocalMemo = false): Promise<string | null> {
  const cfg = getRedisRestConfig();
  if (!cfg) return null;

  const now = Date.now();
  const cached = globalCache.__htRemoteSpatialEpoch;
  if (!bypassLocalMemo && cached && cached.expiresAt > now) {
    return cached.value;
  }

  try {
    const res = await fetch(`${cfg.restUrl}/get/${encodeURIComponent(REDIS_EPOCH_KEY)}`, {
      headers: { Authorization: `Bearer ${cfg.restToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(1000),
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as { result?: string | number | null };
    const value = payload.result ? String(payload.result) : "1";
    globalCache.__htRemoteSpatialEpoch = { value, expiresAt: now + REMOTE_EPOCH_CACHE_MS };
    return value;
  } catch {
    return null;
  }
}

// Chụp mốc epoch TRƯỚC khi chạy truy vấn PostGIS để chặn tuyệt đối việc truy vấn cũ hoàn tất sau khi Admin lưu ghi đè ngược lại cache mới
export async function captureSpatialCacheSnapshot(): Promise<SpatialCacheSnapshot> {
  const localEpoch = getSpatialCacheEpoch();
  const remoteEpoch = await getRemoteSpatialEpoch(false);
  return { localEpoch, remoteEpoch };
}

// Dùng tọa độ chính xác của tâm truy vấn (KHÔNG làm tròn 3 chữ số thập phân ~110m để tránh dùng chung khoảng cách/kết quả giữa 2 tâm khác nhau)
export function buildSpatialCacheKey(
  params: {
    lat: number;
    lng: number;
    radiusMeters: number;
    q?: string;
    minPrice?: number;
    maxPrice?: number;
    minArea?: number;
    status?: string;
  },
  epochOverride?: number,
): string {
  const epoch = epochOverride ?? getSpatialCacheEpoch();
  const latExact = String(params.lat);
  const lngExact = String(params.lng);
  const qNorm = (params.q ?? "").trim().toLocaleLowerCase("vi");
  return `geo:v${epoch}:${latExact}:${lngExact}:${params.radiusMeters}:${params.status ?? "*"}:${params.minPrice ?? "*"}:${params.maxPrice ?? "*"}:${params.minArea ?? "*"}:${qNorm}`;
}

export async function invalidateSpatialCache(): Promise<SpatialInvalidationResult> {
  const nextEpoch = getSpatialCacheEpoch() + 1;
  globalCache.__htSpatialCacheEpoch = nextEpoch;
  globalCache.__htRemoteSpatialEpoch = undefined;
  memoryCache.clear();

  const cfg = getRedisRestConfig();
  if (!cfg) {
    return { localEpoch: nextEpoch, redisOk: "not-configured" };
  }

  let lastError = "Không thể tăng epoch Redis spatial cache.";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(`${cfg.restUrl}/incr/${encodeURIComponent(REDIS_EPOCH_KEY)}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.restToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { result?: string | number | null };
        if (payload.result !== undefined && payload.result !== null) {
          globalCache.__htRemoteSpatialEpoch = {
            value: String(payload.result),
            expiresAt: Date.now() + REMOTE_EPOCH_CACHE_MS,
          };
        }
        return { localEpoch: nextEpoch, redisOk: true };
      }
      lastError = `Redis REST trả về HTTP ${res.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  return { localEpoch: nextEpoch, redisOk: false, redisError: lastError };
}

export async function getCachedSpatialSearch(
  key: string,
  snapshot?: SpatialCacheSnapshot,
): Promise<CachedNearbyPayload | null> {
  const currentEpoch = getSpatialCacheEpoch();
  const expectedEpoch = snapshot?.localEpoch ?? currentEpoch;
  if (expectedEpoch !== currentEpoch) return null;

  const now = Date.now();
  const localHit = memoryCache.get(key);
  if (localHit) {
    if (localHit.expiresAt > now && localHit.epoch === currentEpoch) {
      return localHit.value;
    }
    memoryCache.delete(key);
  }

  const cfg = getRedisRestConfig();
  if (!cfg) return null;

  try {
    const remoteEpoch = snapshot?.remoteEpoch ?? (await getRemoteSpatialEpoch(false)) ?? "1";
    const remoteKey = `r${remoteEpoch}:${key}`;
    const res = await fetch(`${cfg.restUrl}/get/${encodeURIComponent(remoteKey)}`, {
      headers: { Authorization: `Bearer ${cfg.restToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(1200),
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as { result?: string | null };
    if (!payload.result) return null;
    // Kiểm tra lại epoch trước khi nạp ngược về bộ nhớ cục bộ (tránh race khi Admin vừa lưu giữa lúc chờ Redis)
    if (getSpatialCacheEpoch() !== currentEpoch) return null;
    const parsed = JSON.parse(payload.result) as CachedNearbyPayload;
    memoryCache.set(key, { value: parsed, epoch: currentEpoch, expiresAt: now + CACHE_TTL_SEC * 1000 });
    return parsed;
  } catch {
    return null;
  }
}

export async function setCachedSpatialSearch(
  key: string,
  value: CachedNearbyPayload,
  ttlSec = CACHE_TTL_SEC,
  snapshot?: SpatialCacheSnapshot,
): Promise<SpatialCacheWriteResult> {
  const currentEpoch = getSpatialCacheEpoch();
  // Chặn race condition: nếu Admin đã ghi và tăng epoch sau thời điểm truy vấn này bắt đầu -> BỎ QUA không ghi dữ liệu cũ vào cache
  if (snapshot && snapshot.localEpoch !== currentEpoch) {
    return { written: false, reason: "stale-epoch" };
  }

  const cfg = getRedisRestConfig();
  if (cfg && snapshot?.remoteEpoch) {
    const liveRemoteEpoch = await getRemoteSpatialEpoch(true);
    if (liveRemoteEpoch && liveRemoteEpoch !== snapshot.remoteEpoch) {
      return { written: false, reason: "stale-epoch" };
    }
    if (getSpatialCacheEpoch() !== snapshot.localEpoch) {
      return { written: false, reason: "stale-epoch" };
    }
  }

  const now = Date.now();
  if (memoryCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = memoryCache.keys().next().value;
    if (oldest) memoryCache.delete(oldest);
  }
  memoryCache.set(key, { value, epoch: currentEpoch, expiresAt: now + ttlSec * 1000 });

  if (!cfg) return { written: true };

  try {
    const remoteEpoch = snapshot?.remoteEpoch ?? (await getRemoteSpatialEpoch(false)) ?? "1";
    const remoteKey = `r${remoteEpoch}:${key}`;
    await fetch(`${cfg.restUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([["SETEX", remoteKey, String(ttlSec), JSON.stringify(value)]]),
      cache: "no-store",
      signal: AbortSignal.timeout(1200),
    });
  } catch {
    /* Non-blocking cache write */
  }
  return { written: true };
}
