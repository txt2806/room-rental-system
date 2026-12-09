import { NextResponse } from "next/server";
import { checkDatabaseReadiness } from "@/lib/repository";

export const dynamic = "force-dynamic";

// Readiness probe kiểm tra kết nối PostgreSQL thật với timeout ngắn (chỉ dùng nội bộ VPS/Docker/monitoring, Nginx chặn từ public)
export async function GET() {
  const result = await checkDatabaseReadiness(1500);
  const headers: Record<string, string> = {
    "Cache-Control": "no-store, private",
    "Cloudflare-CDN-Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
  };

  if (!result.ok) {
    headers["Retry-After"] = "10";
    return NextResponse.json(
      {
        ok: false,
        service: "ht-apartment",
        db: "down",
        latencyMs: result.latencyMs,
      },
      { status: 503, headers },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      service: "ht-apartment",
      db: "up",
      latencyMs: result.latencyMs,
    },
    { status: 200, headers },
  );
}
