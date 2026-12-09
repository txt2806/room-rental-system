import { NextResponse } from "next/server";
import { readUploadedRoomImage } from "@/lib/upload-storage";

type RouteContext = { params: Promise<{ filename: string }> };

// Phục vụ ảnh upload cục bộ (/uploads/rooms/<hash>.<ext>) cho local dev/start & trình tối ưu ảnh /_next/image
export async function GET(request: Request, context: RouteContext) {
  const { filename } = await context.params;
  const file = await readUploadedRoomImage(filename);
  if (!file) {
    return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const ifNoneMatch = request.headers.get("if-none-match");
  const baseHeaders = {
    "Content-Type": file.mime,
    ETag: file.etag,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };

  if (ifNoneMatch && ifNoneMatch === file.etag) {
    return new NextResponse(null, { status: 304, headers: baseHeaders });
  }

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(file.size),
    },
  });
}

