import { NextResponse } from "next/server";

// Endpoint kiểm tra sức khỏe tối giản cho Docker & Nginx nội bộ (không truy vấn dữ liệu nhạy cảm)
export async function GET() {
  return NextResponse.json(
    { ok: true, service: "ht-apartment" },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    },
  );
}
