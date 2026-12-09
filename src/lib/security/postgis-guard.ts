import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";

export interface SpatialSearchParams {
  lat: number;
  lng: number;
  radiusMeters: number;
  limit?: number;
  q?: string;
  status?: "AVAILABLE" | "SOON" | "RENTED";
  minPrice?: number;
  maxPrice?: number;
  minArea?: number;
}

export interface SpatialHit {
  id: string;
  distanceMeters: number;
}

export type SpatialRoomRow = {
  id: string;
  code: string;
  slug: string;
  title: string;
  short_description: string;
  description: string;
  status: string;
  publish_status: string;
  area_sqm: number;
  max_occupants: number;
  base_price: number;
  deposit_months: number;
  address: string;
  district: string;
  city: string;
  latitude: number;
  longitude: number;
  amenities: string[];
  nearby: { label: string; distance: string }[];
  video_url: string | null;
  updated_at: Date | string;
  distance_meters: number;
};

const MAX_RADIUS_METERS = 50_000;
const MAX_RESULTS = 100;

function assertSpatialBounds(lat: number, lng: number, radiusMeters: number) {
  if (
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180 ||
    !Number.isFinite(radiusMeters) ||
    radiusMeters < 100 ||
    radiusMeters > MAX_RADIUS_METERS
  ) {
    throw new RangeError("Invalid spatial query bounds");
  }
}

// Layer 2: PostGIS 1-Roundtrip Query với KNN (<->) + Parameterized SQL Filter Pushdown (q, status, price, area trước LIMIT)
export async function executeParameterizedRadiusRooms(
  params: SpatialSearchParams,
): Promise<SpatialRoomRow[] | null> {
  if (!db) return null;

  const { lat, lng, radiusMeters, q, status, minPrice, maxPrice, minArea } = params;
  const safeLimit = Math.min(MAX_RESULTS, Math.max(1, Math.trunc(params.limit ?? MAX_RESULTS)));
  assertSpatialBounds(lat, lng, radiusMeters);

  const conditions: SQL[] = [
    sql`r.publish_status = 'PUBLISHED'`,
    sql`ST_DWithin(r.location::geography, ref.pt, ${radiusMeters})`,
  ];
  if (status) conditions.push(sql`r.status = ${status}`);
  if (minPrice !== undefined) conditions.push(sql`r.base_price >= ${minPrice}`);
  if (maxPrice !== undefined) conditions.push(sql`r.base_price <= ${maxPrice}`);
  if (minArea !== undefined) conditions.push(sql`r.area_sqm >= ${minArea}`);

  const cleanQ = q?.trim();
  if (cleanQ) {
    const escaped = cleanQ.replace(/[\\%_]/g, "\\$&");
    const pattern = `%${escaped}%`;
    conditions.push(sql`(
      r.code ILIKE ${pattern} ESCAPE '\\'
      OR r.title ILIKE ${pattern} ESCAPE '\\'
      OR r.address ILIKE ${pattern} ESCAPE '\\'
      OR r.district ILIKE ${pattern} ESCAPE '\\'
      OR r.city ILIKE ${pattern} ESCAPE '\\'
      OR r.amenities::text ILIKE ${pattern} ESCAPE '\\'
      OR r.nearby::text ILIKE ${pattern} ESCAPE '\\'
    )`);
  }

  const whereClause = sql.join(conditions, sql` AND `);

  const rows = await db.execute<SpatialRoomRow>(sql`
    SELECT
      r.id,
      r.code,
      r.slug,
      r.title,
      r.short_description,
      r.description,
      r.status,
      r.publish_status,
      r.area_sqm,
      r.max_occupants,
      r.base_price,
      r.deposit_months,
      r.address,
      r.district,
      r.city,
      r.latitude,
      r.longitude,
      r.amenities,
      r.nearby,
      r.video_url,
      r.updated_at,
      ST_Distance(r.location::geography, ref.pt) AS distance_meters
    FROM rooms r
    CROSS JOIN (SELECT ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography AS pt) AS ref
    WHERE ${whereClause}
    ORDER BY (r.location::geography) <-> ref.pt ASC
    LIMIT ${safeLimit}
  `);

  return Array.from(rows);
}

// Tương thích ngược: trả về danh sách ID + khoảng cách (cũng dùng CROSS JOIN + KNN)
export async function executeParameterizedRadiusSearch(
  params: SpatialSearchParams,
): Promise<SpatialHit[] | null> {
  const rows = await executeParameterizedRadiusRooms(params);
  if (!rows) return null;
  return rows.map((row) => ({
    id: row.id,
    distanceMeters: Math.round(Number(row.distance_meters)),
  }));
}
