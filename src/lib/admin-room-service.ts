import { eq, sql } from "drizzle-orm";
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { roomFees, roomMedia, rooms } from "@/db/schema";
import {
  PUBLIC_ROOMS_CACHE_TAG,
  SITE_SETTINGS_CACHE_TAG,
  invalidateRepositoryInflight,
} from "@/lib/repository";
import {
  getAllowedImageHosts,
  invalidateSpatialCache,
  nullableFiniteInt,
  requiredFiniteInt,
  requiredFiniteNumber,
  sanitizeHttpsUrl,
  sanitizeMultilineText,
  sanitizeRoomImageUrl,
  sanitizeText,
} from "@/lib/security";
import { cleanupOrphanUploadedImages } from "@/lib/upload-storage";

export interface CacheRefreshResult {
  ok: boolean;
  localNextRevalidated: boolean;
  spatialCacheInvalidated: boolean;
  redisEpochInvalidated: boolean | "not-configured";
  cloudflarePurged: boolean | "not-configured";
  purgedPaths: string[];
  failedTargets: Array<"next-cache" | "redis-spatial" | "cloudflare-cdn">;
  warnings: string[];
}

const feeItemSchema = z.object({
  label: z.string().trim().min(1, "Tên khoản phí không được trống.").max(80),
  amount: nullableFiniteInt(0, 100_000_000, "Số tiền phí phải là số nguyên không âm."),
  unit: z.enum(["kwh", "m3", "person_month", "room_month", "vehicle_month"]),
  included: z.boolean().optional().default(false),
  note: z.string().trim().max(240).optional().default(""),
});

const adminRoomPayloadSchema = z.object({
  id: z.string().uuid().optional().or(z.literal("")),
  code: z.string().trim().min(2, "Mã phòng tối thiểu 2 ký tự.").max(24),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/, "Slug chỉ gồm chữ thường, số và dấu gạch ngang."),
  title: z.string().trim().min(5, "Tên phòng tối thiểu 5 ký tự.").max(180),
  shortDescription: z.string().trim().min(10, "Mô tả ngắn tối thiểu 10 ký tự.").max(320),
  description: z.string().trim().min(20, "Mô tả đầy đủ tối thiểu 20 ký tự.").max(5000, "Mô tả tối đa 5.000 ký tự."),
  status: z.enum(["AVAILABLE", "SOON", "RENTED"]),
  publishStatus: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
  areaSqm: requiredFiniteNumber(5, 1000, "Diện tích phải từ 5 m² đến 1.000 m²."),
  maxOccupants: requiredFiniteInt(1, 20, "Số người tối đa phải từ 1 đến 20."),
  basePrice: requiredFiniteInt(100_000, 500_000_000, "Giá thuê phải từ 100.000 đ đến 500.000.000 đ."),
  depositMonths: requiredFiniteInt(0, 12, "Tiền cọc phải từ 0 đến 12 tháng."),
  address: z.string().trim().min(5, "Địa chỉ tối thiểu 5 ký tự.").max(250),
  district: z.string().trim().min(2, "Quận/Huyện không được để trống.").max(100),
  city: z.string().trim().min(2, "Tỉnh/Thành không được để trống.").max(100),
  latitude: requiredFiniteNumber(-90, 90, "Vĩ độ phải nằm trong [-90, 90]."),
  longitude: requiredFiniteNumber(-180, 180, "Kinh độ phải nằm trong [-180, 180]."),
  amenities: z.union([z.string(), z.array(z.string())]).default(""),
  nearby: z
    .union([
      z.string(),
      z.array(z.object({ label: z.string().trim().min(1), distance: z.string().trim().default("") })),
    ])
    .default(""),
  videoUrl: z.string().trim().optional().default(""),
  images: z.union([z.string(), z.array(z.string())]),
  // Danh sách phí động 5 đơn vị (ưu tiên) + tương thích ngược payload cũ electricity/water/service
  fees: z.array(feeItemSchema).max(20).optional(),
  electricity: nullableFiniteInt(0, 100_000_000, "Giá điện không hợp lệ.").optional(),
  water: nullableFiniteInt(0, 100_000_000, "Giá nước không hợp lệ.").optional(),
  service: nullableFiniteInt(0, 100_000_000, "Phí dịch vụ không hợp lệ.").optional(),
});

function parseNewlineList(value: string | string[]): string[] {
  const list = Array.isArray(value) ? value : value.split(/\r?\n/);
  return list.map((item) => item.trim()).filter(Boolean);
}

// Tiện ích tách theo dòng đúng như nhãn form (không cắt vỡ cụm tiếng Việt có dấu phẩy)
function parseAmenities(value: string | string[]): string[] {
  const list = parseNewlineList(value);
  return list.map((item) => sanitizeText(item, 80)).filter(Boolean);
}

function parseNearby(
  value: string | Array<{ label: string; distance: string }>,
): Array<{ label: string; distance: string }> {
  if (Array.isArray(value)) {
    return value
      .map((item) => ({
        label: sanitizeText(item.label, 80),
        distance: sanitizeText(item.distance, 40),
      }))
      .filter((item) => item.label);
  }
  return value
    .split(/\r?\n/)
    .map((line) => {
      const [label = "", distance = ""] = line.split("|").map((item) => item.trim());
      return { label: sanitizeText(label, 80), distance: sanitizeText(distance, 40) };
    })
    .filter((item) => item.label);
}

async function purgeCloudflareUrls(paths: string[]): Promise<{
  status: "not-configured" | "ok" | "failed";
  error?: string;
}> {
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  const zoneId = process.env.CLOUDFLARE_ZONE_ID?.trim();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!apiToken || !zoneId || !siteUrl) {
    return { status: "not-configured" };
  }

  let origin: string;
  try {
    origin = new URL(siteUrl).origin;
  } catch {
    return { status: "failed", error: "NEXT_PUBLIC_SITE_URL không hợp lệ để purge Cloudflare." };
  }

  // Tuyệt đối KHÔNG gọi purge_everything; chỉ purge chính xác các URL bị ảnh hưởng (tối đa 30 URL/lượt)
  const files = Array.from(new Set(paths))
    .slice(0, 30)
    .map((p) => `${origin}${p}`);
  if (files.length === 0) return { status: "ok" };

  let lastError = "Cloudflare purge thất bại.";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(
        `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/purge_cache`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ files }),
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        },
      );
      const payload = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        errors?: Array<{ message?: string }>;
      };
      if (res.ok && payload.success === true) {
        return { status: "ok" };
      }
      const apiMsg = payload.errors?.[0]?.message || `HTTP ${res.status}`;
      lastError = `Cloudflare Purge lỗi (${apiMsg})`;
      if (res.status < 500 && res.status !== 429) {
        break;
      }
    } catch (error) {
      lastError = `Cloudflare Purge lỗi mạng (${error instanceof Error ? error.message : String(error)})`;
    }
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 300));
    }
  }

  console.warn("[Cloudflare Purge] Failed after retry:", lastError);
  return { status: "failed", error: lastError };
}

function buildMutationMessage(savedMsg: string, cacheRefresh: CacheRefreshResult): string {
  if (cacheRefresh.ok) {
    return `${savedMsg} Bản công khai đã được làm mới ngay.`;
  }
  const detail = cacheRefresh.warnings.join("; ");
  return `${savedMsg} Tuy nhiên làm mới bản công khai chưa hoàn tất (${detail}). Không cần gửi lại thay đổi — bạn có thể bấm thử làm mới cache.`;
}

// Cơ chế làm mới cache thống nhất CHỈ chạy sau khi PostgreSQL commit thành công (không bao giờ ném lỗi làm mất trạng thái đã lưu DB)
export async function revalidateAllPublicRoomPaths(slugs: string[] = []): Promise<CacheRefreshResult> {
  const uniqueSlugs = Array.from(new Set(slugs.map((s) => s.trim()).filter(Boolean)));
  const publicPaths = [
    "/",
    "/rooms",
    "/map",
    "/sitemap.xml",
    "/llms.txt",
    ...uniqueSlugs.map((slug) => `/rooms/${slug}`),
  ];

  const failedTargets: CacheRefreshResult["failedTargets"] = [];
  const warnings: string[] = [];

  // 1. Xóa ngay in-flight dedup trong repository & tăng epoch spatial cache (bộ nhớ + Redis nếu bật)
  invalidateRepositoryInflight("rooms");
  const spatialResult = await invalidateSpatialCache();
  if (spatialResult.redisOk === false) {
    failedTargets.push("redis-spatial");
    warnings.push(`Redis spatial cache chưa tăng epoch (${spatialResult.redisError || "lỗi kết nối"})`);
  }

  // 2. Vô hiệu hóa Next.js Data Cache (tag) và Full Route Cache (path) cho toàn bộ trang công khai + cả slug cũ/mới
  let localNextRevalidated = true;
  try {
    revalidateTag(PUBLIC_ROOMS_CACHE_TAG);
    for (const path of publicPaths) {
      revalidatePath(path);
    }
    revalidatePath("/admin");
  } catch (error) {
    localNextRevalidated = false;
    failedTargets.push("next-cache");
    const reason = error instanceof Error ? error.message : String(error);
    console.error("[CacheRefresh] Next.js revalidate failed after DB commit:", error);
    warnings.push(`Next.js revalidate gặp lỗi (${reason})`);
  }

  // 3. Purge chính xác URL HTML trên Cloudflare Edge (chỉ khi có cấu hình; API tìm phòng bypass CDN hoàn toàn)
  const cfResult = await purgeCloudflareUrls(publicPaths);
  if (cfResult.status === "failed") {
    failedTargets.push("cloudflare-cdn");
    warnings.push(cfResult.error || "Cloudflare CDN purge thất bại");
  }

  return {
    ok: failedTargets.length === 0,
    localNextRevalidated,
    spatialCacheInvalidated: true,
    redisEpochInvalidated: spatialResult.redisOk,
    cloudflarePurged: cfResult.status === "not-configured" ? "not-configured" : cfResult.status === "ok",
    purgedPaths: publicPaths,
    failedTargets,
    warnings,
  };
}

export async function revalidateSiteSettingsAfterCommit(): Promise<CacheRefreshResult> {
  const publicPaths = ["/", "/rooms", "/map", "/llms.txt"];
  const failedTargets: CacheRefreshResult["failedTargets"] = [];
  const warnings: string[] = [];

  invalidateRepositoryInflight("settings");

  let localNextRevalidated = true;
  try {
    revalidateTag(SITE_SETTINGS_CACHE_TAG);
    revalidatePath("/", "layout");
    revalidatePath("/llms.txt");
    revalidatePath("/admin/settings");
  } catch (error) {
    localNextRevalidated = false;
    failedTargets.push("next-cache");
    warnings.push(`Next.js revalidate cài đặt gặp lỗi (${error instanceof Error ? error.message : String(error)})`);
  }

  const cfResult = await purgeCloudflareUrls(publicPaths);
  if (cfResult.status === "failed") {
    failedTargets.push("cloudflare-cdn");
    warnings.push(cfResult.error || "Cloudflare CDN purge thất bại");
  }

  return {
    ok: failedTargets.length === 0,
    localNextRevalidated,
    spatialCacheInvalidated: true,
    redisEpochInvalidated: "not-configured",
    cloudflarePurged: cfResult.status === "not-configured" ? "not-configured" : cfResult.status === "ok",
    purgedPaths: publicPaths,
    failedTargets,
    warnings,
  };
}

function extractPgErrorCode(error: unknown): { code?: string; constraint?: string } {
  if (!error || typeof error !== "object") return {};
  const err = error as { code?: string; constraint_name?: string; constraint?: string; cause?: unknown };
  if (err.code) return { code: err.code, constraint: err.constraint_name || err.constraint };
  if (err.cause && typeof err.cause === "object") {
    const cause = err.cause as { code?: string; constraint_name?: string; constraint?: string };
    return { code: cause.code, constraint: cause.constraint_name || cause.constraint };
  }
  return {};
}

export async function upsertRoomTransactional(
  rawInput: unknown,
  explicitId?: string,
): Promise<
  | {
      ok: true;
      id: string;
      slug: string;
      dbSaved: true;
      cacheRefresh: CacheRefreshResult;
      retrySlugs: string[];
      message: string;
    }
  | { ok: false; status: number; dbSaved?: false; message: string }
> {
  if (!db) {
    return { ok: false, status: 503, message: "Chưa kết nối DATABASE_URL. Không có dữ liệu nào được ghi." };
  }

  const parsed = adminRoomPayloadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      message: parsed.error.issues[0]?.message || "Dữ liệu phòng chưa hợp lệ.",
    };
  }

  const { id: bodyId, amenities, nearby, images, fees, electricity, water, service, videoUrl, ...data } = parsed.data;
  const targetId = explicitId || bodyId || undefined;

  const rawImageUrls = parseNewlineList(images);
  if (rawImageUrls.length === 0) {
    return { ok: false, status: 400, message: "Cần ít nhất một ảnh phòng hợp lệ." };
  }
  const safeImages: string[] = [];
  const allowedHostsLabel = getAllowedImageHosts().join(", ");
  for (const url of rawImageUrls) {
    const clean = sanitizeRoomImageUrl(url);
    if (!clean) {
      return {
        ok: false,
        status: 400,
        message: `URL ảnh "${url.slice(0, 60)}" không hợp lệ hoặc chưa thuộc danh sách domain được phép (${allowedHostsLabel}). Hãy tải ảnh trực tiếp lên máy chủ hoặc dùng đường dẫn /uploads/rooms/...`,
      };
    }
    safeImages.push(clean);
  }

  let safeVideoUrl: string | null = null;
  if (videoUrl) {
    const cleanVideo = sanitizeHttpsUrl(videoUrl);
    if (!cleanVideo) {
      return { ok: false, status: 400, message: "URL video phải sử dụng giao thức HTTPS an toàn." };
    }
    safeVideoUrl = cleanVideo;
  }

  // Chuẩn hóa danh sách phí động (giữ nguyên toàn bộ 5 đơn vị, included, amount: null, note, sortOrder)
  const normalizedFees =
    fees && fees.length > 0
      ? fees.map((item, idx) => ({
          label: sanitizeText(item.label, 80),
          amount: item.included ? (item.amount ?? 0) : item.amount,
          unit: item.unit,
          included: Boolean(item.included),
          note: item.note ? sanitizeText(item.note, 240) : null,
          sortOrder: idx,
        }))
      : [
          {
            label: "Điện",
            amount: electricity ?? null,
            unit: "kwh" as const,
            included: electricity === 0,
            note: null,
            sortOrder: 0,
          },
          {
            label: "Nước",
            amount: water ?? null,
            unit: "person_month" as const,
            included: water === 0,
            note: null,
            sortOrder: 1,
          },
          {
            label: "Dịch vụ",
            amount: service ?? null,
            unit: "room_month" as const,
            included: service === 0,
            note: null,
            sortOrder: 2,
          },
        ];

  const safeAmenities = parseAmenities(amenities);
  const safeNearby = parseNearby(nearby);
  const safeCode = sanitizeText(data.code, 24);
  const safeTitle = sanitizeText(data.title, 180);
  const safeShortDesc = sanitizeText(data.shortDescription, 320);
  const safeDescription = sanitizeMultilineText(data.description, 5000);
  const safeAddress = sanitizeText(data.address, 250);
  const safeDistrict = sanitizeText(data.district, 100);
  const safeCity = sanitizeText(data.city, 100);

  try {
    const result = await db.transaction(async (tx) => {
      let previousSlug: string | undefined;
      let removedMediaUrls: string[] = [];

      if (targetId) {
        const [existing] = await tx
          .select({ slug: rooms.slug })
          .from(rooms)
          .where(eq(rooms.id, targetId))
          .limit(1);
        previousSlug = existing?.slug;

        const oldMedia = await tx
          .select({ url: roomMedia.url })
          .from(roomMedia)
          .where(eq(roomMedia.roomId, targetId));
        const nextSet = new Set(safeImages);
        removedMediaUrls = oldMedia.map((m) => m.url).filter((url) => !nextSet.has(url));
      }

      const postgisPoint = sql`ST_SetSRID(ST_MakePoint(${data.longitude}, ${data.latitude}), 4326)`;

      const [saved] = targetId
        ? await tx
            .update(rooms)
            .set({
              code: safeCode,
              slug: data.slug,
              title: safeTitle,
              shortDescription: safeShortDesc,
              description: safeDescription,
              status: data.status,
              publishStatus: data.publishStatus,
              areaSqm: data.areaSqm,
              maxOccupants: data.maxOccupants,
              basePrice: data.basePrice,
              depositMonths: data.depositMonths,
              address: safeAddress,
              district: safeDistrict,
              city: safeCity,
              latitude: data.latitude,
              longitude: data.longitude,
              location: postgisPoint as unknown as { x: number; y: number },
              amenities: safeAmenities,
              nearby: safeNearby,
              videoUrl: safeVideoUrl,
              updatedAt: new Date(),
              version: sql`${rooms.version} + 1`,
            })
            .where(eq(rooms.id, targetId))
            .returning({ id: rooms.id, slug: rooms.slug })
        : await tx
            .insert(rooms)
            .values({
              code: safeCode,
              slug: data.slug,
              title: safeTitle,
              shortDescription: safeShortDesc,
              description: safeDescription,
              status: data.status,
              publishStatus: data.publishStatus,
              areaSqm: data.areaSqm,
              maxOccupants: data.maxOccupants,
              basePrice: data.basePrice,
              depositMonths: data.depositMonths,
              address: safeAddress,
              district: safeDistrict,
              city: safeCity,
              latitude: data.latitude,
              longitude: data.longitude,
              location: postgisPoint as unknown as { x: number; y: number },
              amenities: safeAmenities,
              nearby: safeNearby,
              videoUrl: safeVideoUrl,
            })
            .returning({ id: rooms.id, slug: rooms.slug });

      if (!saved) return null;

      await tx.delete(roomFees).where(eq(roomFees.roomId, saved.id));
      if (normalizedFees.length > 0) {
        await tx.insert(roomFees).values(
          normalizedFees.map((item) => ({
            roomId: saved.id,
            label: item.label,
            amount: item.amount,
            unit: item.unit,
            included: item.included,
            note: item.note,
            sortOrder: item.sortOrder,
          })),
        );
      }

      await tx.delete(roomMedia).where(eq(roomMedia.roomId, saved.id));
      await tx.insert(roomMedia).values(
        safeImages.map((url, index) => ({
          roomId: saved.id,
          kind: "IMAGE",
          url,
          alt: `${safeTitle} — ảnh ${index + 1}`,
          sortOrder: index,
          isCover: index === 0,
        })),
      );

      return { id: saved.id, slug: saved.slug, previousSlug, removedMediaUrls };
    });

    if (!result) {
      return { ok: false, status: 404, message: "Không tìm thấy phòng để cập nhật." };
    }

    if (result.removedMediaUrls.length > 0) {
      void cleanupOrphanUploadedImages(result.removedMediaUrls);
    }

    const affectedSlugs = Array.from(
      new Set([result.slug, result.previousSlug].filter((s): s is string => Boolean(s))),
    );
    const cacheRefresh = await revalidateAllPublicRoomPaths(affectedSlugs);
    const baseMsg = targetId ? "Đã cập nhật phòng vào cơ sở dữ liệu." : "Đã tạo phòng mới vào cơ sở dữ liệu.";

    return {
      ok: true,
      id: result.id,
      slug: result.slug,
      dbSaved: true,
      cacheRefresh,
      retrySlugs: affectedSlugs,
      message: buildMutationMessage(baseMsg, cacheRefresh),
    };
  } catch (error) {
    const pgErr = extractPgErrorCode(error);
    if (pgErr.code === "23505") {
      const conflictField = pgErr.constraint?.includes("slug")
        ? "Slug URL đã tồn tại ở phòng khác."
        : pgErr.constraint?.includes("code")
          ? "Mã phòng đã tồn tại ở phòng khác."
          : "Mã phòng hoặc Slug URL bị trùng với phòng khác.";
      return { ok: false, status: 409, dbSaved: false, message: conflictField };
    }
    console.error("upsertRoomTransactional failed:", error);
    return {
      ok: false,
      status: 500,
      dbSaved: false,
      message: "Không thể lưu phòng. Kiểm tra kết nối cơ sở dữ liệu.",
    };
  }
}

export async function updateRoomQuickPriceTransactional(
  id: string,
  basePrice: number,
): Promise<
  | {
      ok: true;
      id: string;
      slug: string;
      dbSaved: true;
      cacheRefresh: CacheRefreshResult;
      retrySlugs: string[];
      message: string;
    }
  | { ok: false; status: number; dbSaved?: false; message: string }
> {
  if (!db) {
    return { ok: false, status: 503, dbSaved: false, message: "Chưa kết nối DATABASE_URL." };
  }

  let saved: { id: string; slug: string } | undefined;
  try {
    saved = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(rooms)
        .set({ basePrice, updatedAt: new Date(), version: sql`${rooms.version} + 1` })
        .where(eq(rooms.id, id))
        .returning({ id: rooms.id, slug: rooms.slug });
      return updated;
    });
  } catch (error) {
    console.error("updateRoomQuickPriceTransactional DB commit failed:", error);
    return { ok: false, status: 500, dbSaved: false, message: "Không thể cập nhật giá. Kiểm tra cơ sở dữ liệu." };
  }

  if (!saved) {
    return { ok: false, status: 404, dbSaved: false, message: "Không tìm thấy phòng cần cập nhật." };
  }

  // Chỉ làm mới cache SAU KHI PostgreSQL đã commit thành công; lỗi cache không bao giờ làm mất trạng thái dbSaved
  const retrySlugs = [saved.slug];
  const cacheRefresh = await revalidateAllPublicRoomPaths(retrySlugs);
  return {
    ok: true,
    id: saved.id,
    slug: saved.slug,
    dbSaved: true,
    cacheRefresh,
    retrySlugs,
    message: buildMutationMessage("Đã lưu giá thuê mới vào cơ sở dữ liệu.", cacheRefresh),
  };
}

export async function deleteRoomTransactional(
  id: string,
): Promise<
  | {
      ok: true;
      slug: string;
      dbSaved: true;
      cacheRefresh: CacheRefreshResult;
      retrySlugs: string[];
      message: string;
    }
  | { ok: false; status: number; dbSaved?: false; message: string }
> {
  if (!db) {
    return { ok: false, status: 503, dbSaved: false, message: "Chưa kết nối DATABASE_URL." };
  }
  const parsedId = z.string().uuid().safeParse(id);
  if (!parsedId.success) {
    return { ok: false, status: 400, dbSaved: false, message: "ID phòng không hợp lệ." };
  }

  let deletedResult: { deleted: { id: string; slug: string }; mediaUrls: string[] } | null = null;
  try {
    deletedResult = await db.transaction(async (tx) => {
      const mediaRows = await tx
        .select({ url: roomMedia.url })
        .from(roomMedia)
        .where(eq(roomMedia.roomId, parsedId.data));

      const [deleted] = await tx
        .delete(rooms)
        .where(eq(rooms.id, parsedId.data))
        .returning({ id: rooms.id, slug: rooms.slug });

      if (!deleted) return null;
      return { deleted, mediaUrls: mediaRows.map((m) => m.url) };
    });
  } catch (error) {
    console.error("deleteRoomTransactional DB commit failed:", error);
    return { ok: false, status: 500, dbSaved: false, message: "Không thể xóa phòng. Kiểm tra kết nối cơ sở dữ liệu." };
  }

  if (!deletedResult) {
    return { ok: false, status: 404, dbSaved: false, message: "Không tìm thấy phòng cần xóa." };
  }

  if (deletedResult.mediaUrls.length > 0) {
    void cleanupOrphanUploadedImages(deletedResult.mediaUrls);
  }

  const retrySlugs = [deletedResult.deleted.slug];
  const cacheRefresh = await revalidateAllPublicRoomPaths(retrySlugs);
  return {
    ok: true,
    slug: deletedResult.deleted.slug,
    dbSaved: true,
    cacheRefresh,
    retrySlugs,
    message: buildMutationMessage("Đã xóa phòng khỏi cơ sở dữ liệu.", cacheRefresh),
  };
}
