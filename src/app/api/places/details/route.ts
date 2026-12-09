import { NextResponse } from "next/server";
import { resolveGooglePlaceDetails } from "@/lib/places";
import {
  RATE_LIMITERS,
  buildRateLimitHeaders,
  consumeRateLimit,
  googlePlaceIdSchema,
  rateLimitExceededResponse,
} from "@/lib/security";

export async function GET(request: Request) {
  const rl = await consumeRateLimit(request, RATE_LIMITERS.placesAutocompleteLimiter);
  if (!rl.allowed) return rateLimitExceededResponse(rl);
  const rlHeaders = buildRateLimitHeaders(rl);

  const url = new URL(request.url);
  const parsed = googlePlaceIdSchema.safeParse(url.searchParams.get("placeId") ?? "");
  if (!parsed.success) {
    return NextResponse.json({ error: "placeId không hợp lệ." }, { status: 400, headers: rlHeaders });
  }

  const details = await resolveGooglePlaceDetails(parsed.data);
  if (!details) {
    return NextResponse.json({ error: "Không tìm thấy tọa độ địa điểm." }, { status: 404, headers: rlHeaders });
  }

  return NextResponse.json(
    { data: details },
    {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        "Cloudflare-CDN-Cache-Control": "public, max-age=3600, stale-while-revalidate=86400, stale-if-error=86400",
        ...rlHeaders,
      },
    },
  );
}
