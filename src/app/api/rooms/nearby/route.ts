import { NextResponse } from "next/server";
import { db } from "@/db";
import { getPublicRooms, hydrateRooms, mapSpatialRowToSelectedRoom } from "@/lib/repository";
import { haversineMeters } from "@/lib/geo";
import {
  RATE_LIMITERS,
  buildRateLimitHeaders,
  buildSpatialCacheKey,
  captureSpatialCacheSnapshot,
  consumeRateLimit,
  executeParameterizedRadiusRooms,
  geoSearchSchema,
  getCachedSpatialSearch,
  rateLimitExceededResponse,
  setCachedSpatialSearch,
} from "@/lib/security";
import type { Room } from "@/lib/types";

function matchesTextQuery(room: Room, q?: string) {
  if (!q) return true;
  const text = `${room.code} ${room.title} ${room.address} ${room.district} ${room.city} ${room.nearby
    .map((p) => p.label)
    .join(" ")} ${room.amenities.join(" ")}`.toLocaleLowerCase("vi");
  return text.includes(q.toLocaleLowerCase("vi"));
}

function matchesAllFilters(
  room: Room,
  filters: { q?: string; minPrice?: number; maxPrice?: number; minArea?: number; status?: Room["status"] },
) {
  if (filters.status && room.status !== filters.status) return false;
  if (filters.minPrice !== undefined && room.basePrice < filters.minPrice) return false;
  if (filters.maxPrice !== undefined && room.basePrice > filters.maxPrice) return false;
  if (filters.minArea !== undefined && room.areaSqm < filters.minArea) return false;
  return matchesTextQuery(room, filters.q);
}

export async function GET(request: Request) {
  // Layer 1: Tách riêng nearbyGeoLimiter (45 req/phút) khỏi Places autocomplete để kéo thanh bán kính không gây 429 chéo
  const rl = await consumeRateLimit(request, RATE_LIMITERS.nearbyGeoLimiter);
  if (!rl.allowed) return rateLimitExceededResponse(rl);
  const rlHeaders = buildRateLimitHeaders(rl);

  const url = new URL(request.url);
  const parsed = geoSearchSchema.safeParse({
    lat: url.searchParams.get("lat") ?? "",
    lng: url.searchParams.get("lng") ?? "",
    radiusKm: url.searchParams.get("radiusKm") ?? undefined,
    radius: url.searchParams.get("radius") ?? undefined,
    q: url.searchParams.get("q") ?? undefined,
    minPrice: url.searchParams.get("minPrice") ?? undefined,
    maxPrice: url.searchParams.get("maxPrice") ?? undefined,
    minArea: url.searchParams.get("minArea") ?? undefined,
    status: url.searchParams.get("status") || undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Tọa độ, bán kính (tối đa 50 km) hoặc bộ lọc không hợp lệ." },
      { status: 400, headers: rlHeaders },
    );
  }

  const { lat, lng, radiusMeters, q, minPrice, maxPrice, minArea, status } = parsed.data;
  // Chụp epoch TRƯỚC khi truy vấn DB để chặn ghi ngược dữ liệu cũ vào cache nếu Admin commit giữa lúc truy vấn đang chạy
  const cacheSnapshot = await captureSpatialCacheSnapshot();
  const cacheKey = buildSpatialCacheKey(
    { lat, lng, radiusMeters, q, minPrice, maxPrice, minArea, status },
    cacheSnapshot.localEpoch,
  );

  // Bypass CDN & browser stale cache cho API bản đồ (nhiều tổ hợp query string không thể purge từng URL trên CDN);
  // vẫn giữ cache ứng dụng (in-memory + Redis epoch) vô hiệu hóa tức thì ngay sau khi Admin commit.
  const baseNoCdnHeaders = {
    "Cache-Control": "private, no-store",
    "Cloudflare-CDN-Cache-Control": "no-store",
    ...rlHeaders,
  };

  const cached = await getCachedSpatialSearch(cacheKey, cacheSnapshot);
  if (cached) {
    return NextResponse.json(cached, {
      headers: {
        ...baseNoCdnHeaders,
        "X-Spatial-Cache": "HIT",
      },
    });
  }

  // Layer 2: PostGIS 1-Roundtrip (đẩy q/status/price/area vào SQL trước LIMIT + KNN <->) rồi hydrate phí & ảnh song song
  if (db) {
    try {
      const spatialRows = await executeParameterizedRadiusRooms({
        lat,
        lng,
        radiusMeters,
        limit: 100,
        q,
        status,
        minPrice,
        maxPrice,
        minArea,
      });

      if (spatialRows) {
        const distanceById = new Map<string, number>();
        const selectedRows = spatialRows.map((row) => {
          distanceById.set(row.id, Math.round(Number(row.distance_meters)));
          return mapSpatialRowToSelectedRoom(row);
        });

        const hydrated = await hydrateRooms(selectedRows);
        const data = hydrated.map((room) => ({ ...room, distanceMeters: distanceById.get(room.id) ?? 0 }));

        const payload = { data, count: data.length, source: "postgis" as const };
        const writeRes = await setCachedSpatialSearch(cacheKey, payload, undefined, cacheSnapshot);
        return NextResponse.json(payload, {
          headers: {
            ...baseNoCdnHeaders,
            "X-Spatial-Cache": writeRes.written ? "MISS" : "STALE-SKIPPED",
          },
        });
      }
    } catch (error) {
      console.error("PostGIS nearby query failed.", error);
      return NextResponse.json(
        { error: "Hệ thống tìm kiếm bản đồ tạm thời không khả dụng.", data: [], count: 0, source: "unavailable" },
        {
          status: 503,
          headers: {
            ...baseNoCdnHeaders,
            "Retry-After": "30",
          },
        },
      );
    }
  }

  const data = (await getPublicRooms())
    .map((room) => ({
      ...room,
      distanceMeters: Math.round(haversineMeters(lat, lng, room.latitude, room.longitude)),
    }))
    .filter(
      (room) =>
        room.distanceMeters <= radiusMeters &&
        matchesAllFilters(room, { q, minPrice, maxPrice, minArea, status }),
    )
    .sort((a, b) => a.distanceMeters - b.distanceMeters);

  const fallbackPayload = { data, count: data.length, source: "haversine-fallback" as const };
  const fallbackWrite = await setCachedSpatialSearch(cacheKey, fallbackPayload, undefined, cacheSnapshot);
  return NextResponse.json(fallbackPayload, {
    headers: {
      ...baseNoCdnHeaders,
      "X-Spatial-Cache": fallbackWrite.written ? "MISS" : "STALE-SKIPPED",
    },
  });
}
