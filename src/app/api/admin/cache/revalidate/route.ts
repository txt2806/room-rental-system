import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSuperAdminApi } from "@/lib/auth";
import { revalidateAllPublicRoomPaths, revalidateSiteSettingsAfterCommit } from "@/lib/admin-room-service";
import {
  RATE_LIMITERS,
  consumeRateLimit,
  getClientIp,
  logSecurityEvent,
  rateLimitExceededResponse,
} from "@/lib/security";

const NO_STORE = {
  "Cache-Control": "no-store, private",
  "Cloudflare-CDN-Cache-Control": "no-store",
};

const retryBodySchema = z.object({
  slugs: z
    .array(z.string().trim().regex(/^[a-z0-9-]+$/).max(160))
    .max(20)
    .optional()
    .default([]),
  includeSettings: z.boolean().optional().default(false),
});

// POST /api/admin/cache/revalidate — Thử làm mới lại cache công khai sau khi DB đã commit (không ghi lại DB)
export async function POST(request: Request) {
  const rl = await consumeRateLimit(request, RATE_LIMITERS.adminMutationLimiter);
  if (!rl.allowed) return rateLimitExceededResponse(rl);

  const auth = await requireSuperAdminApi();
  if (!auth.ok) {
    logSecurityEvent({ event: "ADMIN_UNAUTHORIZED_API", ip: getClientIp(request), path: "POST /api/admin/cache/revalidate" });
    return auth.response;
  }

  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return NextResponse.json({ error: "Yêu cầu Content-Type: application/json." }, { status: 415, headers: NO_STORE });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = retryBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Danh sách slug làm mới cache không hợp lệ." }, { status: 400, headers: NO_STORE });
  }

  const roomResult = await revalidateAllPublicRoomPaths(parsed.data.slugs);
  const settingsResult = parsed.data.includeSettings ? await revalidateSiteSettingsAfterCommit() : null;

  const ok = roomResult.ok && (settingsResult ? settingsResult.ok : true);
  const warnings = [...roomResult.warnings, ...(settingsResult?.warnings ?? [])];

  logSecurityEvent({
    event: "ADMIN_ROOM_MUTATION",
    ip: getClientIp(request),
    actor: auth.session.email,
    path: "POST /api/admin/cache/revalidate",
    meta: { ok, slugsCount: parsed.data.slugs.length, warningsCount: warnings.length },
  });

  if (!ok) {
    return NextResponse.json(
      {
        ok: false,
        cacheRefresh: roomResult,
        warnings,
        error: `Thử làm mới cache vẫn chưa hoàn tất (${warnings.join("; ")}).`,
      },
      { status: 502, headers: NO_STORE },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      cacheRefresh: roomResult,
      message: "Đã làm mới lại toàn bộ bản công khai thành công.",
    },
    { status: 200, headers: NO_STORE },
  );
}
