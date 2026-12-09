import { cache } from "react";
import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, gt, gte, inArray, lt, lte, ne, sql, type SQL } from "drizzle-orm";
import { db, sql as pgSqlClient } from "@/db";
import { contactDailyStats, roomFees, roomMedia, rooms, siteSettings } from "@/db/schema";
import { executeParameterizedRadiusRooms, type SpatialRoomRow } from "@/lib/security";
import { computeMarketStats, type MarketStats, type MarketStatsRoomInput } from "./seo/stats";
import type { Room, RoomFee, SiteSettings } from "./types";

export const PUBLIC_ROOMS_CACHE_TAG = "public-rooms";
export const SITE_SETTINGS_CACHE_TAG = "site-settings";

export const isDatabaseConfigured = Boolean(process.env.DATABASE_URL);

export class DatabaseUnavailableError extends Error {
  readonly code = "DB_UNAVAILABLE";
  readonly status = 503;

  constructor(message = "Cơ sở dữ liệu phòng trọ tạm thời không khả dụng.", options?: { cause?: unknown }) {
    super(message, options);
    this.name = "DatabaseUnavailableError";
  }
}

export function isDatabaseUnavailableError(error: unknown): error is DatabaseUnavailableError {
  if (error instanceof DatabaseUnavailableError) return true;
  if (!error || typeof error !== "object") return false;
  return (error as { code?: unknown }).code === "DB_UNAVAILABLE";
}

function assertDbAvailable(): NonNullable<typeof db> {
  if (!db) {
    throw new DatabaseUnavailableError("DATABASE_URL chưa được cấu hình hoặc kết nối chưa sẵn sàng.");
  }
  return db;
}

function asDatabaseUnavailableError(context: string, error: unknown): DatabaseUnavailableError {
  if (error instanceof DatabaseUnavailableError) return error;
  console.error(`[DB_UNAVAILABLE] ${context}:`, error);
  return new DatabaseUnavailableError(`Không thể truy vấn dữ liệu (${context}).`, { cause: error });
}

export async function checkDatabaseReadiness(timeoutMs = 1500): Promise<{
  ok: boolean;
  latencyMs: number;
  reason?: string;
}> {
  const startedAt = Date.now();
  if (!pgSqlClient) {
    return { ok: false, latencyMs: 0, reason: "DATABASE_URL_MISSING" };
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const queryPromise = pgSqlClient`SELECT 1 AS ok`;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("DB_READINESS_TIMEOUT")), timeoutMs);
    });
    await Promise.race([queryPromise, timeoutPromise]);
    return { ok: true, latencyMs: Date.now() - startedAt };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      reason: error instanceof Error ? error.message : "DB_READINESS_ERROR",
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function parseEnvNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

const unconfiguredSettings: SiteSettings = {
  brandName: process.env.NEXT_PUBLIC_BRAND_NAME?.trim() || "HT Apartment",
  brokerName: process.env.NEXT_PUBLIC_BRAND_NAME?.trim() || "HT Apartment",
  phone: "",
  zalo: "",
  messenger: "",
  serviceArea: "",
  defaultLatitude: parseEnvNumber(process.env.DEFAULT_MAP_LAT),
  defaultLongitude: parseEnvNumber(process.env.DEFAULT_MAP_LNG),
};

// Selective projection: bỏ qua cột hình học nhị phân `location` WKB để giảm tải I/O DB
const roomSelectColumns = {
  id: rooms.id,
  code: rooms.code,
  slug: rooms.slug,
  title: rooms.title,
  shortDescription: rooms.shortDescription,
  description: rooms.description,
  status: rooms.status,
  publishStatus: rooms.publishStatus,
  areaSqm: rooms.areaSqm,
  maxOccupants: rooms.maxOccupants,
  basePrice: rooms.basePrice,
  depositMonths: rooms.depositMonths,
  address: rooms.address,
  district: rooms.district,
  city: rooms.city,
  latitude: rooms.latitude,
  longitude: rooms.longitude,
  amenities: rooms.amenities,
  nearby: rooms.nearby,
  videoUrl: rooms.videoUrl,
  updatedAt: rooms.updatedAt,
};

// Lightweight card projection cho trang danh sách & phân trang: bỏ `location` WKB và bỏ cột text dài `description`
const roomCardSelectColumns = {
  id: rooms.id,
  code: rooms.code,
  slug: rooms.slug,
  title: rooms.title,
  shortDescription: rooms.shortDescription,
  status: rooms.status,
  publishStatus: rooms.publishStatus,
  areaSqm: rooms.areaSqm,
  maxOccupants: rooms.maxOccupants,
  basePrice: rooms.basePrice,
  depositMonths: rooms.depositMonths,
  address: rooms.address,
  district: rooms.district,
  city: rooms.city,
  latitude: rooms.latitude,
  longitude: rooms.longitude,
  amenities: rooms.amenities,
  nearby: rooms.nearby,
  videoUrl: rooms.videoUrl,
  updatedAt: rooms.updatedAt,
};

export type SelectedRoomCardRow = Omit<SelectedRoomRow, "description">;

export type PublicRoomSort = "new" | "low" | "high" | "area";

export interface PublicRoomFilterParams {
  q?: string;
  district?: string;
  price?: string;
  minPrice?: number;
  maxPrice?: number;
  status?: string;
  sort?: string;
}

export interface PaginatedRoomsResult {
  items: Room[];
  total: number;
  page: number;
  requestedPage: number;
  pageSize: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface PublicMarketSummary {
  stats: MarketStats;
  districts: string[];
  cities: string[];
  coverImage: string | null;
}

export interface PublishedSitemapRoom {
  slug: string;
  status: Room["status"];
  updatedAt: string;
}

export interface AdminRoomCounts {
  total: number;
  availablePublished: number;
  soonPublished: number;
  published: number;
}

export interface PaginatedAdminRoomsResult extends PaginatedRoomsResult {
  counts: AdminRoomCounts;
}

export function parsePageParam(raw?: string | number | null): number {
  if (raw === undefined || raw === null || raw === "") return 1;
  const parsed = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isInteger(parsed) || parsed < 1) return 1;
  return Math.min(parsed, 10_000);
}

function normalizeFilterQuery(raw?: string): string {
  return (raw ?? "").trim().slice(0, 120);
}

function normalizeFilterDistrict(raw?: string): string {
  const clean = (raw ?? "").trim().slice(0, 100);
  return !clean || clean === "all" ? "" : clean;
}

function normalizeFilterPrice(raw?: string): string {
  const clean = (raw ?? "").trim().toLowerCase();
  if (clean === "under3" || clean === "3to5" || clean === "over5") return clean;
  return "all";
}

function normalizeFilterStatus(raw?: string): "" | "AVAILABLE" | "SOON" | "RENTED" {
  const clean = (raw ?? "").trim().toUpperCase();
  if (clean === "AVAILABLE" || clean === "SOON" || clean === "RENTED") return clean;
  return "";
}

function normalizeFilterSort(raw?: string): PublicRoomSort {
  const clean = (raw ?? "").trim().toLowerCase();
  if (clean === "low" || clean === "high" || clean === "area") return clean;
  return "new";
}

function normalizePositiveInt(raw?: number): number {
  if (raw === undefined || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(500_000_000, Math.trunc(raw));
}

function buildSearchCondition(cleanQ: string): SQL {
  const escaped = cleanQ.replace(/[\\%_]/g, "\\$&");
  const pattern = `%${escaped}%`;
  return sql`(
    ${rooms.code} ILIKE ${pattern} ESCAPE '\\'
    OR ${rooms.title} ILIKE ${pattern} ESCAPE '\\'
    OR ${rooms.address} ILIKE ${pattern} ESCAPE '\\'
    OR ${rooms.district} ILIKE ${pattern} ESCAPE '\\'
    OR ${rooms.city} ILIKE ${pattern} ESCAPE '\\'
    OR ${rooms.amenities}::text ILIKE ${pattern} ESCAPE '\\'
    OR ${rooms.nearby}::text ILIKE ${pattern} ESCAPE '\\'
  )`;
}

function buildPublicRoomWhereClause(filters: {
  q: string;
  district: string;
  price: string;
  minPrice: number;
  maxPrice: number;
  status: "" | "AVAILABLE" | "SOON" | "RENTED";
}): SQL {
  const conditions: SQL[] = [eq(rooms.publishStatus, "PUBLISHED")];

  if (filters.q) {
    conditions.push(buildSearchCondition(filters.q));
  }
  if (filters.district) {
    conditions.push(eq(rooms.district, filters.district));
  }
  if (filters.status) {
    conditions.push(eq(rooms.status, filters.status));
  }
  if (filters.price === "under3") {
    conditions.push(lt(rooms.basePrice, 3_000_000));
  } else if (filters.price === "3to5") {
    conditions.push(gte(rooms.basePrice, 3_000_000));
    conditions.push(lte(rooms.basePrice, 5_000_000));
  } else if (filters.price === "over5") {
    conditions.push(gt(rooms.basePrice, 5_000_000));
  }
  if (filters.minPrice > 0) {
    conditions.push(gte(rooms.basePrice, filters.minPrice));
  }
  if (filters.maxPrice > 0) {
    conditions.push(lte(rooms.basePrice, filters.maxPrice));
  }

  return and(...conditions) ?? eq(rooms.publishStatus, "PUBLISHED");
}

function buildPublicOrderBy(sort: PublicRoomSort) {
  if (sort === "low") return [asc(rooms.basePrice), desc(rooms.updatedAt), desc(rooms.id)];
  if (sort === "high") return [desc(rooms.basePrice), desc(rooms.updatedAt), desc(rooms.id)];
  if (sort === "area") return [desc(rooms.areaSqm), desc(rooms.updatedAt), desc(rooms.id)];
  return [desc(rooms.updatedAt), desc(rooms.id)];
}

export type SelectedRoomRow = {
  id: string;
  code: string;
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  status: string;
  publishStatus: string;
  areaSqm: number;
  maxOccupants: number;
  basePrice: number;
  depositMonths: number;
  address: string;
  district: string;
  city: string;
  latitude: number;
  longitude: number;
  amenities: string[];
  nearby: { label: string; distance: string }[];
  videoUrl: string | null;
  updatedAt: Date;
};

export function mapSpatialRowToSelectedRoom(row: SpatialRoomRow): SelectedRoomRow {
  return {
    id: row.id,
    code: row.code,
    slug: row.slug,
    title: row.title,
    shortDescription: row.short_description,
    description: row.description,
    status: row.status,
    publishStatus: row.publish_status,
    areaSqm: Number(row.area_sqm),
    maxOccupants: Number(row.max_occupants),
    basePrice: Number(row.base_price),
    depositMonths: Number(row.deposit_months),
    address: row.address,
    district: row.district,
    city: row.city,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    amenities: Array.isArray(row.amenities) ? row.amenities : [],
    nearby: Array.isArray(row.nearby) ? row.nearby : [],
    videoUrl: row.video_url,
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

// Hydrate O(N + M) dùng Map + Index-Only Scan room_media_cover_idx + giữ nguyên thứ tự sortOrder của bảng phí
export async function hydrateRooms(baseRows: SelectedRoomRow[]): Promise<Room[]> {
  if (!db || baseRows.length === 0) return [];
  const ids = baseRows.map((room) => room.id);

  const [feesRows, mediaRows] = await Promise.all([
    db
      .select({
        id: roomFees.id,
        roomId: roomFees.roomId,
        label: roomFees.label,
        amount: roomFees.amount,
        unit: roomFees.unit,
        note: roomFees.note,
        included: roomFees.included,
      })
      .from(roomFees)
      .where(inArray(roomFees.roomId, ids))
      .orderBy(asc(roomFees.sortOrder)),
    db
      .select({
        roomId: roomMedia.roomId,
        url: roomMedia.url,
      })
      .from(roomMedia)
      .where(and(inArray(roomMedia.roomId, ids), eq(roomMedia.kind, "IMAGE")))
      .orderBy(asc(roomMedia.sortOrder)),
  ]);

  const imagesByRoom = new Map<string, string[]>();
  for (const media of mediaRows) {
    const list = imagesByRoom.get(media.roomId);
    if (list) list.push(media.url);
    else imagesByRoom.set(media.roomId, [media.url]);
  }

  const feesByRoom = new Map<string, RoomFee[]>();
  for (const fee of feesRows) {
    const mapped: RoomFee = {
      id: fee.id,
      label: fee.label,
      amount: fee.amount,
      unit: fee.unit as RoomFee["unit"],
      note: fee.note ?? undefined,
      included: fee.included,
    };
    const list = feesByRoom.get(fee.roomId);
    if (list) list.push(mapped);
    else feesByRoom.set(fee.roomId, [mapped]);
  }

  return baseRows.map((room) => ({
    id: room.id,
    code: room.code,
    slug: room.slug,
    title: room.title,
    shortDescription: room.shortDescription,
    description: room.description,
    status: room.status as Room["status"],
    publishStatus: room.publishStatus as Room["publishStatus"],
    areaSqm: room.areaSqm,
    maxOccupants: room.maxOccupants,
    basePrice: room.basePrice,
    depositMonths: room.depositMonths,
    address: room.address,
    district: room.district,
    city: room.city,
    latitude: Number(room.latitude),
    longitude: Number(room.longitude),
    images: imagesByRoom.get(room.id) ?? [],
    amenities: room.amenities,
    fees: feesByRoom.get(room.id) ?? [],
    nearby: room.nearby,
    videoUrl: room.videoUrl ?? undefined,
    updatedAt: room.updatedAt.toISOString(),
  }));
}

// Hydrate siêu nhẹ cho trang danh sách phân trang: chỉ lấy 1 ảnh bìa (DISTINCT ON) + bảng phí của đúng trang hiện tại
export async function hydrateRoomCards(baseRows: SelectedRoomCardRow[]): Promise<Room[]> {
  if (!db || baseRows.length === 0) return [];
  const ids = baseRows.map((room) => room.id);

  const [feesRows, coverRows] = await Promise.all([
    db
      .select({
        id: roomFees.id,
        roomId: roomFees.roomId,
        label: roomFees.label,
        amount: roomFees.amount,
        unit: roomFees.unit,
        note: roomFees.note,
        included: roomFees.included,
      })
      .from(roomFees)
      .where(inArray(roomFees.roomId, ids))
      .orderBy(asc(roomFees.sortOrder)),
    db
      .selectDistinctOn([roomMedia.roomId], {
        roomId: roomMedia.roomId,
        url: roomMedia.url,
      })
      .from(roomMedia)
      .where(and(inArray(roomMedia.roomId, ids), eq(roomMedia.kind, "IMAGE")))
      .orderBy(asc(roomMedia.roomId), desc(roomMedia.isCover), asc(roomMedia.sortOrder)),
  ]);

  const coverByRoom = new Map<string, string>();
  for (const media of coverRows) {
    coverByRoom.set(media.roomId, media.url);
  }

  const feesByRoom = new Map<string, RoomFee[]>();
  for (const fee of feesRows) {
    const mapped: RoomFee = {
      id: fee.id,
      label: fee.label,
      amount: fee.amount,
      unit: fee.unit as RoomFee["unit"],
      note: fee.note ?? undefined,
      included: fee.included,
    };
    const list = feesByRoom.get(fee.roomId);
    if (list) list.push(mapped);
    else feesByRoom.set(fee.roomId, [mapped]);
  }

  return baseRows.map((room) => {
    const cover = coverByRoom.get(room.id);
    return {
      id: room.id,
      code: room.code,
      slug: room.slug,
      title: room.title,
      shortDescription: room.shortDescription,
      description: "",
      status: room.status as Room["status"],
      publishStatus: room.publishStatus as Room["publishStatus"],
      areaSqm: room.areaSqm,
      maxOccupants: room.maxOccupants,
      basePrice: room.basePrice,
      depositMonths: room.depositMonths,
      address: room.address,
      district: room.district,
      city: room.city,
      latitude: Number(room.latitude),
      longitude: Number(room.longitude),
      images: cover ? [cover] : [],
      amenities: room.amenities,
      fees: feesByRoom.get(room.id) ?? [],
      nearby: room.nearby,
      videoUrl: room.videoUrl ?? undefined,
      updatedAt: room.updatedAt.toISOString(),
    };
  });
}

export async function getHydratedRoomsByIds(orderedIds: string[]): Promise<Map<string, Room>> {
  const result = new Map<string, Room>();
  if (!db || orderedIds.length === 0) return result;
  const baseRows = await db.select(roomSelectColumns).from(rooms).where(inArray(rooms.id, orderedIds));
  const hydrated = await hydrateRooms(baseRows);
  for (const room of hydrated) {
    result.set(room.id, room);
  }
  return result;
}

// Chỉ hydrate các phòng PUBLISHED theo danh sách ID (dùng cho SavedProvider đồng bộ giá/trạng thái từ localStorage)
export async function getHydratedPublicRoomsByIdsStrict(ids: string[]): Promise<Room[]> {
  if (ids.length === 0) return [];
  const database = assertDbAvailable();
  try {
    const baseRows = await database
      .select(roomSelectColumns)
      .from(rooms)
      .where(and(inArray(rooms.id, ids), eq(rooms.publishStatus, "PUBLISHED")));
    return await hydrateRooms(baseRows);
  } catch (error) {
    throw asDatabaseUnavailableError("getHydratedPublicRoomsByIdsStrict", error);
  }
}

export async function getHydratedPublicRoomsByIds(ids: string[]): Promise<Room[]> {
  if (!db || ids.length === 0) return [];
  try {
    return await getHydratedPublicRoomsByIdsStrict(ids);
  } catch (error) {
    console.error("getHydratedPublicRoomsByIds failed.", error);
    return [];
  }
}

export const getPublicRoomById = cache(async (id: string): Promise<Room | null> => {
  if (!db || !id) return null;
  try {
    const base = await db
      .select(roomSelectColumns)
      .from(rooms)
      .where(and(eq(rooms.id, id), eq(rooms.publishStatus, "PUBLISHED")))
      .limit(1);
    const hydrated = await hydrateRooms(base);
    return hydrated[0] ?? null;
  } catch (error) {
    console.error("getPublicRoomById failed.", error);
    return null;
  }
});

// PostGIS 1-Roundtrip (giảm 3 -> 2 vòng DB: lấy thẳng 21 cột rooms + distance_meters + lọc q/status/price/area trước LIMIT rồi hydrate phí & ảnh song song)
export async function getNearbyPublicRooms(params: {
  lat: number;
  lng: number;
  radiusMeters: number;
  limit?: number;
  q?: string;
  status?: "AVAILABLE" | "SOON" | "RENTED";
  minPrice?: number;
  maxPrice?: number;
  minArea?: number;
  strict?: boolean;
}): Promise<Array<Room & { distanceMeters: number }>> {
  if (!db) {
    if (params.strict) {
      throw new DatabaseUnavailableError("DATABASE_URL chưa được cấu hình.");
    }
    return [];
  }
  try {
    const spatialRows = await executeParameterizedRadiusRooms({
      lat: params.lat,
      lng: params.lng,
      radiusMeters: params.radiusMeters,
      limit: params.limit ?? 80,
      q: params.q,
      status: params.status,
      minPrice: params.minPrice,
      maxPrice: params.maxPrice,
      minArea: params.minArea,
    });
    if (!spatialRows || spatialRows.length === 0) return [];

    const distanceById = new Map<string, number>();
    const selectedRows: SelectedRoomRow[] = [];
    for (const row of spatialRows) {
      distanceById.set(row.id, Math.round(Number(row.distance_meters)));
      selectedRows.push(mapSpatialRowToSelectedRoom(row));
    }

    const hydrated = await hydrateRooms(selectedRows);
    return hydrated.map((room) => ({
      ...room,
      distanceMeters: distanceById.get(room.id) ?? 0,
    }));
  } catch (error) {
    if (params.strict) {
      throw asDatabaseUnavailableError("getNearbyPublicRooms", error);
    }
    console.error("getNearbyPublicRooms PostGIS query failed.", error);
    return [];
  }
}

// In-flight deduplication chống Cache Stampede (Thundering Herd) kèm generation guard chống dính dữ liệu cũ sau khi Admin vừa commit
let inflightPublicRooms: { gen: number; promise: Promise<Room[]> } | null = null;
let inflightMarketSummary: { gen: number; promise: Promise<PublicMarketSummary> } | null = null;
let inflightSiteSettings: { gen: number; promise: Promise<SiteSettings> } | null = null;
let roomsInflightGen = 1;
let settingsInflightGen = 1;

export function invalidateRepositoryInflight(scope: "rooms" | "settings" | "all" = "all"): void {
  if (scope === "rooms" || scope === "all") {
    roomsInflightGen += 1;
    inflightPublicRooms = null;
    inflightMarketSummary = null;
  }
  if (scope === "settings" || scope === "all") {
    settingsInflightGen += 1;
    inflightSiteSettings = null;
  }
}

// Phân trang & lọc ngay trong PostgreSQL với thứ tự ổn định (tie-breaker `id DESC`) + hydrate siêu nhẹ 1 ảnh bìa/phòng
const fetchPaginatedPublicRoomsCached = unstable_cache(
  async (
    q: string,
    district: string,
    price: string,
    minPrice: number,
    maxPrice: number,
    status: "" | "AVAILABLE" | "SOON" | "RENTED",
    sort: PublicRoomSort,
    requestedPage: number,
    pageSize: number,
    clampPage: boolean,
  ): Promise<PaginatedRoomsResult> => {
    const database = assertDbAvailable();
    const whereClause = buildPublicRoomWhereClause({ q, district, price, minPrice, maxPrice, status });

    const countRows = await database
      .select({ total: sql<number>`COUNT(*)::int` })
      .from(rooms)
      .where(whereClause);
    const total = Number(countRows[0]?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const effectivePage = clampPage ? Math.min(requestedPage, totalPages) : requestedPage;

    if (total === 0 || (!clampPage && effectivePage > totalPages)) {
      return {
        items: [],
        total,
        page: effectivePage,
        requestedPage,
        pageSize,
        totalPages,
        hasNext: false,
        hasPrev: effectivePage > 1 && total > 0,
      };
    }

    const offset = (effectivePage - 1) * pageSize;
    const base = await database
      .select(roomCardSelectColumns)
      .from(rooms)
      .where(whereClause)
      .orderBy(...buildPublicOrderBy(sort))
      .limit(pageSize)
      .offset(offset);

    const items = await hydrateRoomCards(base);
    return {
      items,
      total,
      page: effectivePage,
      requestedPage,
      pageSize,
      totalPages,
      hasNext: effectivePage < totalPages,
      hasPrev: effectivePage > 1,
    };
  },
  ["ht-public-rooms-page-v1"],
  { revalidate: 60, tags: [PUBLIC_ROOMS_CACHE_TAG] },
);

const getPaginatedPublicRoomsMemo = cache(
  async (
    q: string,
    district: string,
    price: string,
    minPrice: number,
    maxPrice: number,
    status: "" | "AVAILABLE" | "SOON" | "RENTED",
    sort: PublicRoomSort,
    requestedPage: number,
    pageSize: number,
    clampPage: boolean,
  ): Promise<PaginatedRoomsResult> => {
    try {
      return await fetchPaginatedPublicRoomsCached(
        q,
        district,
        price,
        minPrice,
        maxPrice,
        status,
        sort,
        requestedPage,
        pageSize,
        clampPage,
      );
    } catch (error) {
      throw asDatabaseUnavailableError("getPaginatedPublicRoomsStrict", error);
    }
  },
);

export async function getPaginatedPublicRoomsStrict(
  params: PublicRoomFilterParams & {
    page?: number | string | null;
    pageSize?: number;
    clampPage?: boolean;
  } = {},
): Promise<PaginatedRoomsResult> {
  const q = normalizeFilterQuery(params.q);
  const district = normalizeFilterDistrict(params.district);
  const price = normalizeFilterPrice(params.price);
  const minPrice = normalizePositiveInt(params.minPrice);
  const maxPrice = normalizePositiveInt(params.maxPrice);
  const status = normalizeFilterStatus(params.status);
  const sort = normalizeFilterSort(params.sort);
  const requestedPage = parsePageParam(params.page);
  const pageSize = Math.min(100, Math.max(1, Math.trunc(params.pageSize ?? 12)));
  const clampPage = params.clampPage ?? true;

  return getPaginatedPublicRoomsMemo(
    q,
    district,
    price,
    minPrice,
    maxPrice,
    status,
    sort,
    requestedPage,
    pageSize,
    clampPage,
  );
}

// Tổng hợp MarketStats & danh sách quận từ toàn bộ tập khớp bộ lọc mà KHÔNG tải ảnh gallery hay mô tả dài
const fetchPublicMarketSummaryCached = unstable_cache(
  async (
    q: string,
    district: string,
    price: string,
    minPrice: number,
    maxPrice: number,
    status: "" | "AVAILABLE" | "SOON" | "RENTED",
  ): Promise<PublicMarketSummary> => {
    const database = assertDbAvailable();
    const whereClause = buildPublicRoomWhereClause({ q, district, price, minPrice, maxPrice, status });

    const baseRows = await database
      .select({
        id: rooms.id,
        status: rooms.status,
        basePrice: rooms.basePrice,
        areaSqm: rooms.areaSqm,
        depositMonths: rooms.depositMonths,
        district: rooms.district,
        city: rooms.city,
        updatedAt: rooms.updatedAt,
      })
      .from(rooms)
      .where(whereClause)
      .orderBy(desc(rooms.updatedAt), desc(rooms.id));

    if (baseRows.length === 0) {
      return {
        stats: computeMarketStats([]),
        districts: [],
        cities: [],
        coverImage: null,
      };
    }

    const ids = baseRows.map((row) => row.id);
    const firstRoomId = baseRows[0].id;

    const [feesRows, coverRows] = await Promise.all([
      database
        .select({
          id: roomFees.id,
          roomId: roomFees.roomId,
          label: roomFees.label,
          amount: roomFees.amount,
          unit: roomFees.unit,
          note: roomFees.note,
          included: roomFees.included,
        })
        .from(roomFees)
        .where(inArray(roomFees.roomId, ids))
        .orderBy(asc(roomFees.sortOrder)),
      database
        .select({ url: roomMedia.url })
        .from(roomMedia)
        .where(and(eq(roomMedia.roomId, firstRoomId), eq(roomMedia.kind, "IMAGE")))
        .orderBy(desc(roomMedia.isCover), asc(roomMedia.sortOrder))
        .limit(1),
    ]);

    const feesByRoom = new Map<string, RoomFee[]>();
    for (const fee of feesRows) {
      const mapped: RoomFee = {
        id: fee.id,
        label: fee.label,
        amount: fee.amount,
        unit: fee.unit as RoomFee["unit"],
        note: fee.note ?? undefined,
        included: fee.included,
      };
      const list = feesByRoom.get(fee.roomId);
      if (list) list.push(mapped);
      else feesByRoom.set(fee.roomId, [mapped]);
    }

    const inputs: MarketStatsRoomInput[] = baseRows.map((row) => ({
      status: row.status as Room["status"],
      basePrice: row.basePrice,
      areaSqm: row.areaSqm,
      depositMonths: row.depositMonths,
      district: row.district,
      city: row.city,
      updatedAt: row.updatedAt.toISOString(),
      fees: feesByRoom.get(row.id) ?? [],
    }));

    const districts = Array.from(new Set(baseRows.map((row) => row.district).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, "vi"),
    );
    const cities = Array.from(new Set(baseRows.map((row) => row.city.trim()).filter(Boolean)));

    return {
      stats: computeMarketStats(inputs),
      districts,
      cities,
      coverImage: coverRows[0]?.url ?? null,
    };
  },
  ["ht-public-market-summary-v1"],
  { revalidate: 60, tags: [PUBLIC_ROOMS_CACHE_TAG] },
);

const getPublicMarketSummaryMemo = cache(
  async (
    q: string,
    district: string,
    price: string,
    minPrice: number,
    maxPrice: number,
    status: "" | "AVAILABLE" | "SOON" | "RENTED",
  ): Promise<PublicMarketSummary> => {
    const isUnfiltered = !q && !district && price === "all" && minPrice === 0 && maxPrice === 0 && !status;
    try {
      if (isUnfiltered) {
        const gen = roomsInflightGen;
        if (!inflightMarketSummary || inflightMarketSummary.gen !== gen) {
          const entry = {
            gen,
            promise: fetchPublicMarketSummaryCached("", "", "all", 0, 0, "").finally(() => {
              if (inflightMarketSummary === entry) {
                inflightMarketSummary = null;
              }
            }),
          };
          inflightMarketSummary = entry;
        }
        return await inflightMarketSummary.promise;
      }
      return await fetchPublicMarketSummaryCached(q, district, price, minPrice, maxPrice, status);
    } catch (error) {
      throw asDatabaseUnavailableError("getPublicMarketSummaryStrict", error);
    }
  },
);

export async function getPublicMarketSummaryStrict(
  filters: Omit<PublicRoomFilterParams, "sort"> = {},
): Promise<PublicMarketSummary> {
  return getPublicMarketSummaryMemo(
    normalizeFilterQuery(filters.q),
    normalizeFilterDistrict(filters.district),
    normalizeFilterPrice(filters.price),
    normalizePositiveInt(filters.minPrice),
    normalizePositiveInt(filters.maxPrice),
    normalizeFilterStatus(filters.status),
  );
}

// Truy vấn siêu nhẹ cho /sitemap.xml: chỉ lấy slug, status, updatedAt (không join room_media / room_fees)
const fetchPublishedSitemapRoomsCached = unstable_cache(
  async (): Promise<PublishedSitemapRoom[]> => {
    const database = assertDbAvailable();
    const rows = await database
      .select({
        slug: rooms.slug,
        status: rooms.status,
        updatedAt: rooms.updatedAt,
      })
      .from(rooms)
      .where(eq(rooms.publishStatus, "PUBLISHED"))
      .orderBy(desc(rooms.updatedAt), desc(rooms.id));

    return rows.map((row) => ({
      slug: row.slug,
      status: row.status as Room["status"],
      updatedAt: row.updatedAt.toISOString(),
    }));
  },
  ["ht-sitemap-rooms-v1"],
  { revalidate: 60, tags: [PUBLIC_ROOMS_CACHE_TAG] },
);

export const getPublishedSitemapRoomsStrict = cache(async (): Promise<PublishedSitemapRoom[]> => {
  try {
    return await fetchPublishedSitemapRoomsCached();
  } catch (error) {
    throw asDatabaseUnavailableError("getPublishedSitemapRoomsStrict", error);
  }
});

// KHÔNG trả về [] khi DB lỗi để unstable_cache tuyệt đối không cache kết quả lỗi
const fetchPublishedRoomsCached = unstable_cache(
  async (): Promise<Room[]> => {
    const database = assertDbAvailable();
    const base = await database
      .select(roomSelectColumns)
      .from(rooms)
      .where(eq(rooms.publishStatus, "PUBLISHED"))
      .orderBy(desc(rooms.updatedAt));
    return await hydrateRooms(base);
  },
  ["ht-public-rooms-v2"],
  { revalidate: 60, tags: [PUBLIC_ROOMS_CACHE_TAG] },
);

export const getPublicRoomsStrict = cache(async (): Promise<Room[]> => {
  try {
    const gen = roomsInflightGen;
    if (!inflightPublicRooms || inflightPublicRooms.gen !== gen) {
      const entry = {
        gen,
        promise: fetchPublishedRoomsCached().finally(() => {
          if (inflightPublicRooms === entry) {
            inflightPublicRooms = null;
          }
        }),
      };
      inflightPublicRooms = entry;
    }
    return await inflightPublicRooms.promise;
  } catch (error) {
    throw asDatabaseUnavailableError("getPublicRoomsStrict", error);
  }
});

export const getPublicRooms = cache(async (): Promise<Room[]> => {
  if (!db) return [];
  try {
    return await getPublicRoomsStrict();
  } catch (error) {
    console.error("Public room query failed.", error);
    return [];
  }
});

// KHÔNG trả về null khi DB lỗi để unstable_cache chỉ cache 404 thật khi DB phản hồi 0 dòng
const fetchRoomBySlugCached = unstable_cache(
  async (slug: string): Promise<Room | null> => {
    const database = assertDbAvailable();
    const base = await database
      .select(roomSelectColumns)
      .from(rooms)
      .where(and(eq(rooms.slug, slug), eq(rooms.publishStatus, "PUBLISHED")))
      .limit(1);
    const hydrated = await hydrateRooms(base);
    return hydrated[0] ?? null;
  },
  ["ht-room-by-slug-v2"],
  { revalidate: 60, tags: [PUBLIC_ROOMS_CACHE_TAG] },
);

export const getRoomBySlugStrict = cache(async (slug: string): Promise<Room | null> => {
  try {
    return await fetchRoomBySlugCached(slug);
  } catch (error) {
    throw asDatabaseUnavailableError("getRoomBySlugStrict", error);
  }
});

export const getRoomBySlug = cache(async (slug: string): Promise<Room | null> => {
  if (!db) return null;
  try {
    return await getRoomBySlugStrict(slug);
  } catch (error) {
    console.error("Room query failed.", error);
    return null;
  }
});

// Dùng partial index `rooms_pub_active_updated_idx` -> 3 dòng đầu tiên tức thì
const fetchRelatedRoomsCached = unstable_cache(
  async (excludeId: string, limit: number): Promise<Room[]> => {
    const database = assertDbAvailable();
    const base = await database
      .select(roomSelectColumns)
      .from(rooms)
      .where(and(eq(rooms.publishStatus, "PUBLISHED"), ne(rooms.status, "RENTED"), ne(rooms.id, excludeId)))
      .orderBy(desc(rooms.updatedAt))
      .limit(limit);
    return await hydrateRooms(base);
  },
  ["ht-related-rooms-v2"],
  { revalidate: 60, tags: [PUBLIC_ROOMS_CACHE_TAG] },
);

export const getRelatedRooms = cache(async (excludeId: string, limit = 3): Promise<Room[]> => {
  if (!db) return [];
  try {
    return await fetchRelatedRoomsCached(excludeId, limit);
  } catch (error) {
    console.error("Related rooms query failed.", error);
    return [];
  }
});

export async function getPublishedRoomSlugs(): Promise<string[]> {
  if (!db) return [];
  try {
    const rows = await db
      .select({ slug: rooms.slug })
      .from(rooms)
      .where(eq(rooms.publishStatus, "PUBLISHED"))
      .orderBy(desc(rooms.updatedAt))
      .limit(200);
    return rows.map((row) => row.slug);
  } catch {
    return [];
  }
}

export async function getAdminRooms(): Promise<Room[]> {
  if (!db) return [];
  try {
    const base = await db.select(roomSelectColumns).from(rooms).orderBy(desc(rooms.updatedAt), desc(rooms.id));
    return hydrateRooms(base);
  } catch (error) {
    console.error("Admin room query failed.", error);
    return [];
  }
}

export async function getPaginatedAdminRooms(params: {
  q?: string;
  status?: string;
  publishStatus?: string;
  page?: number | string | null;
  pageSize?: number;
  clampPage?: boolean;
} = {}): Promise<PaginatedAdminRoomsResult> {
  const requestedPage = parsePageParam(params.page);
  const pageSize = Math.min(100, Math.max(1, Math.trunc(params.pageSize ?? 20)));
  const clampPage = params.clampPage ?? true;
  const emptyCounts: AdminRoomCounts = { total: 0, availablePublished: 0, soonPublished: 0, published: 0 };

  if (!db) {
    return {
      items: [],
      total: 0,
      page: 1,
      requestedPage,
      pageSize,
      totalPages: 1,
      hasNext: false,
      hasPrev: false,
      counts: emptyCounts,
    };
  }

  try {
    const cleanQ = normalizeFilterQuery(params.q);
    const normStatus = normalizeFilterStatus(params.status);
    const rawPub = (params.publishStatus ?? "").trim().toUpperCase();
    const normPub = rawPub === "PUBLISHED" || rawPub === "DRAFT" || rawPub === "ARCHIVED" ? rawPub : "";

    const conditions: SQL[] = [];
    if (cleanQ) {
      conditions.push(buildSearchCondition(cleanQ));
    }
    if (normStatus) {
      conditions.push(eq(rooms.status, normStatus));
    }
    if (normPub) {
      conditions.push(eq(rooms.publishStatus, normPub));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [globalCountRows, filteredCountRows] = await Promise.all([
      db
        .select({
          total: sql<number>`COUNT(*)::int`,
          availablePublished: sql<number>`COUNT(*) FILTER (WHERE ${rooms.publishStatus} = 'PUBLISHED' AND ${rooms.status} = 'AVAILABLE')::int`,
          soonPublished: sql<number>`COUNT(*) FILTER (WHERE ${rooms.publishStatus} = 'PUBLISHED' AND ${rooms.status} = 'SOON')::int`,
          published: sql<number>`COUNT(*) FILTER (WHERE ${rooms.publishStatus} = 'PUBLISHED')::int`,
        })
        .from(rooms),
      whereClause
        ? db.select({ total: sql<number>`COUNT(*)::int` }).from(rooms).where(whereClause)
        : Promise.resolve(null),
    ]);

    const counts: AdminRoomCounts = {
      total: Number(globalCountRows[0]?.total ?? 0),
      availablePublished: Number(globalCountRows[0]?.availablePublished ?? 0),
      soonPublished: Number(globalCountRows[0]?.soonPublished ?? 0),
      published: Number(globalCountRows[0]?.published ?? 0),
    };
    const total = filteredCountRows ? Number(filteredCountRows[0]?.total ?? 0) : counts.total;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const effectivePage = clampPage ? Math.min(requestedPage, totalPages) : requestedPage;

    if (total === 0 || (!clampPage && effectivePage > totalPages)) {
      return {
        items: [],
        total,
        page: effectivePage,
        requestedPage,
        pageSize,
        totalPages,
        hasNext: false,
        hasPrev: effectivePage > 1 && total > 0,
        counts,
      };
    }

    const offset = (effectivePage - 1) * pageSize;
    const baseQuery = db
      .select(roomCardSelectColumns)
      .from(rooms);
    const baseRows = await (whereClause ? baseQuery.where(whereClause) : baseQuery)
      .orderBy(desc(rooms.updatedAt), desc(rooms.id))
      .limit(pageSize)
      .offset(offset);

    const items = await hydrateRoomCards(baseRows);
    return {
      items,
      total,
      page: effectivePage,
      requestedPage,
      pageSize,
      totalPages,
      hasNext: effectivePage < totalPages,
      hasPrev: effectivePage > 1,
      counts,
    };
  } catch (error) {
    console.error("getPaginatedAdminRooms failed.", error);
    return {
      items: [],
      total: 0,
      page: 1,
      requestedPage,
      pageSize,
      totalPages: 1,
      hasNext: false,
      hasPrev: false,
      counts: emptyCounts,
    };
  }
}

export async function getAdminRoomById(id: string): Promise<Room | null> {
  if (!db) return null;
  try {
    const base = await db.select(roomSelectColumns).from(rooms).where(eq(rooms.id, id)).limit(1);
    const hydrated = await hydrateRooms(base);
    return hydrated[0] ?? null;
  } catch (error) {
    console.error("Admin single room query failed.", error);
    return null;
  }
}

export interface ContactStatsSummary {
  last7Days: { total: number; phone: number; zalo: number; messenger: number };
  last30Days: { total: number; phone: number; zalo: number; messenger: number };
  byRoomLast30Days: Record<string, number>;
}

function vietnamDateOffset(daysAgo: number): string {
  const date = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(date);
}

// Dùng index contact_stats_day_channel_idx (day DESC, channel) cho thống kê 7/30 ngày trên /admin
export async function getContactStatsSummary(): Promise<ContactStatsSummary> {
  const empty: ContactStatsSummary = {
    last7Days: { total: 0, phone: 0, zalo: 0, messenger: 0 },
    last30Days: { total: 0, phone: 0, zalo: 0, messenger: 0 },
    byRoomLast30Days: {},
  };
  if (!db) return empty;
  try {
    const day30 = vietnamDateOffset(29);
    const day7 = vietnamDateOffset(6);
    const rows = await db
      .select({
        roomId: contactDailyStats.roomId,
        channel: contactDailyStats.channel,
        day: contactDailyStats.day,
        total: sql<number>`SUM(${contactDailyStats.count})::int`,
      })
      .from(contactDailyStats)
      .where(gte(contactDailyStats.day, day30))
      .groupBy(contactDailyStats.roomId, contactDailyStats.channel, contactDailyStats.day);

    for (const row of rows) {
      const n = Number(row.total) || 0;
      empty.last30Days.total += n;
      if (row.channel === "phone") empty.last30Days.phone += n;
      else if (row.channel === "zalo") empty.last30Days.zalo += n;
      else if (row.channel === "messenger") empty.last30Days.messenger += n;

      if (row.day >= day7) {
        empty.last7Days.total += n;
        if (row.channel === "phone") empty.last7Days.phone += n;
        else if (row.channel === "zalo") empty.last7Days.zalo += n;
        else if (row.channel === "messenger") empty.last7Days.messenger += n;
      }

      if (row.roomId) {
        empty.byRoomLast30Days[row.roomId] = (empty.byRoomLast30Days[row.roomId] ?? 0) + n;
      }
    }
    return empty;
  } catch (error) {
    console.error("getContactStatsSummary failed.", error);
    return empty;
  }
}

const fetchSiteSettingsCached = unstable_cache(
  async (): Promise<SiteSettings> => {
    const database = assertDbAvailable();
    const result = await database.select().from(siteSettings).where(eq(siteSettings.id, "default")).limit(1);
    return result[0] ?? unconfiguredSettings;
  },
  ["ht-site-settings-v1"],
  { revalidate: 60, tags: [SITE_SETTINGS_CACHE_TAG] },
);

export const getSiteSettingsStrict = cache(async (): Promise<SiteSettings> => {
  try {
    const gen = settingsInflightGen;
    if (!inflightSiteSettings || inflightSiteSettings.gen !== gen) {
      const entry = {
        gen,
        promise: fetchSiteSettingsCached().finally(() => {
          if (inflightSiteSettings === entry) {
            inflightSiteSettings = null;
          }
        }),
      };
      inflightSiteSettings = entry;
    }
    return await inflightSiteSettings.promise;
  } catch (error) {
    throw asDatabaseUnavailableError("getSiteSettingsStrict", error);
  }
});

export const getSiteSettings = cache(async (): Promise<SiteSettings> => {
  if (!db) return unconfiguredSettings;
  try {
    return await getSiteSettingsStrict();
  } catch (error) {
    console.error("Site settings query failed.", error);
    return unconfiguredSettings;
  }
});
