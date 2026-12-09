import { NextResponse } from "next/server";
import { z } from "zod";
import { autocompletePlaces } from "@/lib/places";
import { getSiteSettings } from "@/lib/repository";
import {
  RATE_LIMITERS,
  buildRateLimitHeaders,
  consumeRateLimit,
  rateLimitExceededResponse,
  sanitizeText,
} from "@/lib/security";

const querySchema = z.object({
  q: z
    .string()
    .transform((v) => sanitizeText(v, 120))
    .refine((v) => v.length >= 1),
  lat: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? Number(v) : undefined))
    .refine((v) => v === undefined || (Number.isFinite(v) && v >= -90 && v <= 90)),
  lng: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? Number(v) : undefined))
    .refine((v) => v === undefined || (Number.isFinite(v) && v >= -180 && v <= 180)),
});

export async function GET(request: Request) {
  const rl = await consumeRateLimit(request, RATE_LIMITERS.placesAutocompleteLimiter);
  if (!rl.allowed) return rateLimitExceededResponse(rl);
  const rlHeaders = buildRateLimitHeaders(rl);

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    q: url.searchParams.get("q") ?? "",
    lat: url.searchParams.get("lat") ?? undefined,
    lng: url.searchParams.get("lng") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ suggestions: [], provider: "none" }, { status: 200, headers: rlHeaders });
  }

  const settings = await getSiteSettings();
  const biasLat = parsed.data.lat ?? settings.defaultLatitude;
  const biasLng = parsed.data.lng ?? settings.defaultLongitude;

  const result = await autocompletePlaces(parsed.data.q, biasLat, biasLng);

  return NextResponse.json(result, {
    headers: {
      "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300",
      "Cloudflare-CDN-Cache-Control": "public, max-age=120, stale-while-revalidate=300, stale-if-error=86400",
      ...rlHeaders,
    },
  });
}
