import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSuperAdminApi } from "@/lib/auth";
import { upsertRoomTransactional } from "@/lib/admin-room-service";
import { getPaginatedAdminRooms } from "@/lib/repository";
import {
  RATE_LIMITERS,
  consumeRateLimit,
  getClientIp,
  logSecurityEvent,
  rateLimitExceededResponse,
  sanitizeText,
} from "@/lib/security";

const NO_STORE = { "Cache-Control": "no-store, private", "Cloudflare-CDN-Cache-Control": "no-store" };

const adminListQuerySchema = z.object({
  q: z
    .string()
    .optional()
    .transform((value) => (value ? sanitizeText(value, 120) : "")),
  status: z.enum(["ALL", "AVAILABLE", "SOON", "RENTED"]).optional().default("ALL"),
  publishStatus: z.enum(["ALL", "PUBLISHED", "DRAFT", "ARCHIVED"]).optional().default("ALL"),
  page: z
    .string()
    .optional()
    .transform((value) => (value && value.trim() !== "" ? Number(value) : 1))
    .refine((value) => Number.isInteger(value) && value >= 1 && value <= 10_000),
  limit: z
    .string()
    .optional()
    .transform((value) => (value && value.trim() !== "" ? Number(value) : 20))
    .refine((value) => Number.isInteger(value) && value >= 1 && value <= 100),
});

// Isolated Admin Namespace: GET /api/admin/rooms (RBAC SUPER_ADMIN required, DB-side pagination)
export async function GET(request: Request) {
  const rl = await consumeRateLimit(request, RATE_LIMITERS.adminMutationLimiter);
  if (!rl.allowed) return rateLimitExceededResponse(rl);

  const auth = await requireSuperAdminApi();
  if (!auth.ok) {
    logSecurityEvent({ event: "ADMIN_UNAUTHORIZED_API", ip: getClientIp(request), path: "/api/admin/rooms" });
    return auth.response;
  }

  const url = new URL(request.url);
  const parsed = adminListQuerySchema.safeParse({
    q: url.searchParams.get("q") ?? undefined,
    status: url.searchParams.get("status")?.toUpperCase() ?? undefined,
    publishStatus: (url.searchParams.get("publishStatus") ?? url.searchParams.get("publish"))?.toUpperCase() ?? undefined,
    page: url.searchParams.get("page") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Tham số phân trang không hợp lệ." }, { status: 400, headers: NO_STORE });
  }

  const result = await getPaginatedAdminRooms({
    q: parsed.data.q,
    status: parsed.data.status === "ALL" ? undefined : parsed.data.status,
    publishStatus: parsed.data.publishStatus === "ALL" ? undefined : parsed.data.publishStatus,
    page: parsed.data.page,
    pageSize: parsed.data.limit,
    clampPage: false,
  });

  return NextResponse.json(
    {
      data: result.items,
      count: result.items.length,
      counts: result.counts,
      pagination: {
        page: result.page,
        limit: result.pageSize,
        total: result.total,
        totalPages: result.totalPages,
        hasNext: result.hasNext,
        hasPrev: result.hasPrev,
      },
    },
    { headers: NO_STORE },
  );
}

// Isolated Admin Namespace: POST /api/admin/rooms (Create room + PostGIS ST_MakePoint)
export async function POST(request: Request) {
  const rl = await consumeRateLimit(request, RATE_LIMITERS.adminMutationLimiter);
  if (!rl.allowed) return rateLimitExceededResponse(rl);

  const auth = await requireSuperAdminApi();
  if (!auth.ok) {
    logSecurityEvent({ event: "ADMIN_UNAUTHORIZED_API", ip: getClientIp(request), path: "POST /api/admin/rooms" });
    return auth.response;
  }

  // Chặn Simple Form CSRF bằng cách yêu cầu Content-Type: application/json
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return NextResponse.json({ error: "Yêu cầu Content-Type: application/json." }, { status: 415, headers: NO_STORE });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Payload JSON không hợp lệ." }, { status: 400, headers: NO_STORE });
  }

  const result = await upsertRoomTransactional(body);
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status, headers: NO_STORE });
  }

  logSecurityEvent({
    event: "ADMIN_ROOM_MUTATION",
    ip: getClientIp(request),
    actor: auth.session.email,
    path: "POST /api/admin/rooms",
    meta: { roomId: result.id, slug: result.slug },
  });

  return NextResponse.json(
    {
      ok: true,
      id: result.id,
      slug: result.slug,
      dbSaved: result.dbSaved,
      cacheRefreshed: result.cacheRefresh.ok,
      cacheWarnings: result.cacheRefresh.warnings,
      retrySlugs: result.retrySlugs,
      message: result.message,
    },
    { status: 201, headers: NO_STORE },
  );
}
