import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSuperAdminApi } from "@/lib/auth";
import { reverseGeocodeCoords } from "@/lib/places";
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

const querySchema = z.object({
  lat: z
    .string()
    .transform((v) => Number(v))
    .refine((v) => Number.isFinite(v) && v >= -90 && v <= 90),
  lng: z
    .string()
    .transform((v) => Number(v))
    .refine((v) => Number.isFinite(v) && v >= -180 && v <= 180),
});

// Isolated Admin Reverse Geocoding: dịch tọa độ ghim trên bản đồ Admin -> địa chỉ / quận / thành phố
export async function GET(request: Request) {
  const rl = await consumeRateLimit(request, RATE_LIMITERS.adminMutationLimiter);
  if (!rl.allowed) return rateLimitExceededResponse(rl);

  const auth = await requireSuperAdminApi();
  if (!auth.ok) {
    logSecurityEvent({ event: "ADMIN_UNAUTHORIZED_API", ip: getClientIp(request), path: "/api/admin/places/reverse" });
    return auth.response;
  }

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    lat: url.searchParams.get("lat") ?? "",
    lng: url.searchParams.get("lng") ?? "",
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Tọa độ không hợp lệ." }, { status: 400, headers: NO_STORE });
  }

  const data = await reverseGeocodeCoords(parsed.data.lat, parsed.data.lng);
  if (!data) {
    return NextResponse.json({ data: null }, { status: 200, headers: NO_STORE });
  }

  return NextResponse.json({ data }, { headers: NO_STORE });
}
