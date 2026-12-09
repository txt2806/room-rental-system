import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSuperAdminApi } from "@/lib/auth";
import { deleteRoomTransactional, upsertRoomTransactional } from "@/lib/admin-room-service";
import { getAdminRoomById } from "@/lib/repository";
import {
  RATE_LIMITERS,
  consumeRateLimit,
  getClientIp,
  logSecurityEvent,
  rateLimitExceededResponse,
} from "@/lib/security";

const NO_STORE = { "Cache-Control": "no-store, private", "Cloudflare-CDN-Cache-Control": "no-store" };
type RouteContext = { params: Promise<{ id: string }> };

// GET /api/admin/rooms/[id]
export async function GET(request: Request, context: RouteContext) {
  const rl = await consumeRateLimit(request, RATE_LIMITERS.adminMutationLimiter);
  if (!rl.allowed) return rateLimitExceededResponse(rl);

  const auth = await requireSuperAdminApi();
  if (!auth.ok) {
    logSecurityEvent({ event: "ADMIN_UNAUTHORIZED_API", ip: getClientIp(request), path: "GET /api/admin/rooms/[id]" });
    return auth.response;
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "ID phòng không hợp lệ." }, { status: 400, headers: NO_STORE });
  }

  const room = await getAdminRoomById(id);
  if (!room) {
    return NextResponse.json({ error: "Không tìm thấy phòng." }, { status: 404, headers: NO_STORE });
  }

  return NextResponse.json({ data: room }, { headers: NO_STORE });
}

// PUT /api/admin/rooms/[id] (Update room + PostGIS ST_MakePoint)
export async function PUT(request: Request, context: RouteContext) {
  const rl = await consumeRateLimit(request, RATE_LIMITERS.adminMutationLimiter);
  if (!rl.allowed) return rateLimitExceededResponse(rl);

  const auth = await requireSuperAdminApi();
  if (!auth.ok) {
    logSecurityEvent({ event: "ADMIN_UNAUTHORIZED_API", ip: getClientIp(request), path: "PUT /api/admin/rooms/[id]" });
    return auth.response;
  }

  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return NextResponse.json({ error: "Yêu cầu Content-Type: application/json." }, { status: 415, headers: NO_STORE });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "ID phòng không hợp lệ." }, { status: 400, headers: NO_STORE });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Payload JSON không hợp lệ." }, { status: 400, headers: NO_STORE });
  }

  const result = await upsertRoomTransactional(body, id);
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status, headers: NO_STORE });
  }

  logSecurityEvent({
    event: "ADMIN_ROOM_MUTATION",
    ip: getClientIp(request),
    actor: auth.session.email,
    path: `PUT /api/admin/rooms/${id}`,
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
    { headers: NO_STORE },
  );
}

// DELETE /api/admin/rooms/[id]
export async function DELETE(request: Request, context: RouteContext) {
  const rl = await consumeRateLimit(request, RATE_LIMITERS.adminMutationLimiter);
  if (!rl.allowed) return rateLimitExceededResponse(rl);

  const auth = await requireSuperAdminApi();
  if (!auth.ok) {
    logSecurityEvent({ event: "ADMIN_UNAUTHORIZED_API", ip: getClientIp(request), path: "DELETE /api/admin/rooms/[id]" });
    return auth.response;
  }

  const { id } = await context.params;
  const result = await deleteRoomTransactional(id);
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status, headers: NO_STORE });
  }

  logSecurityEvent({
    event: "ADMIN_ROOM_MUTATION",
    ip: getClientIp(request),
    actor: auth.session.email,
    path: `DELETE /api/admin/rooms/${id}`,
    meta: { cacheRefreshed: result.cacheRefresh.ok },
  });

  return NextResponse.json(
    {
      ok: true,
      dbSaved: result.dbSaved,
      cacheRefreshed: result.cacheRefresh.ok,
      cacheWarnings: result.cacheRefresh.warnings,
      retrySlugs: result.retrySlugs,
      message: result.message,
    },
    { headers: NO_STORE },
  );
}
