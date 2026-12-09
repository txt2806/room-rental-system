import { getPublicRoomsStrict, getSiteSettingsStrict, isDatabaseUnavailableError } from "@/lib/repository";
import { buildLlmsTxt } from "@/lib/seo";

// Dynamic để không bake bản 0 phòng khi build và luôn trả 503 (no-store) nếu DB mất kết nối
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [allRooms, settings] = await Promise.all([getPublicRoomsStrict(), getSiteSettingsStrict()]);
    const body = buildLlmsTxt(allRooms, settings);

    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=60",
        "Cloudflare-CDN-Cache-Control": "public, max-age=60, stale-while-revalidate=60",
      },
    });
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      return new Response("Service Unavailable: room directory database is temporarily unreachable.\n", {
        status: 503,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store, private",
          "Cloudflare-CDN-Cache-Control": "no-store",
          "Retry-After": "30",
        },
      });
    }
    throw error;
  }
}
