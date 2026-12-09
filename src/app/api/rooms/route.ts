import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getHydratedPublicRoomsByIdsStrict,
  getPaginatedPublicRoomsStrict,
  isDatabaseUnavailableError,
} from "@/lib/repository";
import {
  RATE_LIMITERS,
  buildRateLimitHeaders,
  consumeRateLimit,
  rateLimitExceededResponse,
  sanitizeText,
} from "@/lib/security";

const uuidSchema = z.string().uuid();

const querySchema = z.object({
  q: z
    .string()
    .optional()
    .transform((value) => (value ? sanitizeText(value, 120) : "")),
  district: z
    .string()
    .optional()
    .transform((value) => (value ? sanitizeText(value, 100) : "")),
  price: z.enum(["all", "under3", "3to5", "over5"]).optional().default("all"),
  status: z.enum(["all", "available", "soon", "rented", "AVAILABLE", "SOON", "RENTED"]).optional().default("all"),
  sort: z.enum(["new", "low", "high", "area"]).optional().default("new"),
  minPrice: z
    .string()
    .optional()
    .transform((value) => (value && value.trim() !== "" ? Number(value) : 0))
    .refine((value) => Number.isFinite(value) && value >= 0 && value <= 500_000_000),
  maxPrice: z
    .string()
    .optional()
    .transform((value) => (value && value.trim() !== "" ? Number(value) : 0))
    .refine((value) => Number.isFinite(value) && value >= 0 && value <= 500_000_000),
  page: z
    .string()
    .optional()
    .transform((value) => (value && value.trim() !== "" ? Number(value) : 1))
    .refine((value) => Number.isInteger(value) && value >= 1 && value <= 10_000),
  limit: z
    .string()
    .optional()
    .transform((value) => (value && value.trim() !== "" ? Number(value) : 24))
    .refine((value) => Number.isInteger(value) && value >= 1 && value <= 100),
  ids: z
    .string()
    .optional()
    .transform((value) => {
      if (!value) return undefined;
      const list = value
        .split(",")
        .map((item) => item.trim())
        .filter((item) => uuidSchema.safeParse(item).success);
      return Array.from(new Set(list)).slice(0, 50);
    }),
});

export async function GET(request: Request) {
  const rl = await consumeRateLimit(request, RATE_LIMITERS.globalLimiter);
  if (!rl.allowed) return rateLimitExceededResponse(rl);
  const rlHeaders = buildRateLimitHeaders(rl);

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    q: url.searchParams.get("q") ?? undefined,
    district: url.searchParams.get("district") ?? undefined,
    price: url.searchParams.get("price") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    sort: url.searchParams.get("sort") ?? undefined,
    minPrice: url.searchParams.get("minPrice") ?? undefined,
    maxPrice: url.searchParams.get("maxPrice") ?? undefined,
    page: url.searchParams.get("page") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    ids: url.searchParams.get("ids") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Tham số tìm kiếm không hợp lệ." }, { status: 400, headers: rlHeaders });
  }

  try {
    // Đồng bộ trực tiếp danh sách phòng yêu thích từ localStorage — KHÔNG cache CDN để phản ánh ẩn/sửa giá ngay lập tức
    if (parsed.data.ids !== undefined) {
      const byIds = await getHydratedPublicRoomsByIdsStrict(parsed.data.ids);
      return NextResponse.json(
        { data: byIds, count: byIds.length },
        {
          headers: {
            "Cache-Control": "private, no-store",
            "Cloudflare-CDN-Cache-Control": "no-store",
            ...rlHeaders,
          },
        },
      );
    }

    const result = await getPaginatedPublicRoomsStrict({
      q: parsed.data.q,
      district: parsed.data.district,
      price: parsed.data.price,
      status: parsed.data.status,
      sort: parsed.data.sort,
      minPrice: parsed.data.minPrice,
      maxPrice: parsed.data.maxPrice,
      page: parsed.data.page,
      pageSize: parsed.data.limit,
      clampPage: false,
    });

    // Bypass CDN cache cho API tìm phòng (query string đa dạng không thể purge từng URL; đã có Next.js unstable_cache phía ứng dụng vô hiệu hóa tức thì)
    return NextResponse.json(
      {
        data: result.items,
        count: result.items.length,
        pagination: {
          page: result.page,
          limit: result.pageSize,
          total: result.total,
          totalPages: result.totalPages,
          hasNext: result.hasNext,
          hasPrev: result.hasPrev,
        },
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
          "Cloudflare-CDN-Cache-Control": "no-store",
          ...rlHeaders,
        },
      },
    );
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      return NextResponse.json(
        { error: "Hệ thống dữ liệu phòng tạm thời không khả dụng. Vui lòng thử lại sau ít phút." },
        {
          status: 503,
          headers: {
            "Cache-Control": "no-store, private",
            "Cloudflare-CDN-Cache-Control": "no-store",
            "Retry-After": "30",
            ...rlHeaders,
          },
        },
      );
    }
    throw error;
  }
}
