import { NextResponse } from "next/server";
import { requireSuperAdminApi } from "@/lib/auth";
import {
  RATE_LIMITERS,
  consumeRateLimit,
  getClientIp,
  logSecurityEvent,
  rateLimitExceededResponse,
} from "@/lib/security";
import {
  MAX_UPLOAD_FILE_BYTES,
  MAX_UPLOAD_FILES_PER_REQUEST,
  MAX_UPLOAD_TOTAL_BYTES,
  cleanupStaleUploadTempFiles,
  saveUploadedRoomImage,
} from "@/lib/upload-storage";

const NO_STORE = {
  "Cache-Control": "no-store, private",
  "Cloudflare-CDN-Cache-Control": "no-store",
};

const MAX_CONCURRENT_UPLOADS = 2;
const uploadGuard = globalThis as unknown as { __htActiveUploads?: number };

// POST /api/admin/uploads — Upload nhiều ảnh phòng vào storage/uploads/rooms (RBAC SUPER_ADMIN + Magic Bytes + Strip EXIF/GPS + Concurrency Guard)
export async function POST(request: Request) {
  const rl = await consumeRateLimit(request, RATE_LIMITERS.adminMutationLimiter);
  if (!rl.allowed) return rateLimitExceededResponse(rl);

  const auth = await requireSuperAdminApi();
  if (!auth.ok) {
    logSecurityEvent({ event: "ADMIN_UNAUTHORIZED_API", ip: getClientIp(request), path: "POST /api/admin/uploads" });
    return auth.response;
  }

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("multipart/form-data")) {
    return NextResponse.json(
      { ok: false, error: "Yêu cầu multipart/form-data khi tải ảnh lên." },
      { status: 415, headers: NO_STORE },
    );
  }

  const currentActive = uploadGuard.__htActiveUploads ?? 0;
  if (currentActive >= MAX_CONCURRENT_UPLOADS) {
    return NextResponse.json(
      { ok: false, error: "Máy chủ đang xử lý lượt tải ảnh khác. Vui lòng thử lại sau vài giây." },
      { status: 503, headers: { ...NO_STORE, "Retry-After": "3" } },
    );
  }

  uploadGuard.__htActiveUploads = currentActive + 1;

  try {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { ok: false, error: "Không đọc được dữ liệu ảnh tải lên." },
        { status: 400, headers: NO_STORE },
      );
    }

    const rawEntries = [...formData.getAll("files"), ...formData.getAll("file")];
    const files = rawEntries.filter((entry): entry is File => entry instanceof File && entry.size > 0);
    if (files.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Vui lòng chọn ít nhất 1 tệp ảnh." },
        { status: 400, headers: NO_STORE },
      );
    }
    if (files.length > MAX_UPLOAD_FILES_PER_REQUEST) {
      return NextResponse.json(
        { ok: false, error: `Mỗi lượt chỉ tải lên tối đa ${MAX_UPLOAD_FILES_PER_REQUEST} ảnh.` },
        { status: 400, headers: NO_STORE },
      );
    }

    let totalBytes = 0;
    for (const file of files) {
      if (file.size > MAX_UPLOAD_FILE_BYTES) {
        return NextResponse.json(
          { ok: false, error: `Ảnh "${file.name}" vượt quá giới hạn 8 MB.` },
          { status: 413, headers: NO_STORE },
        );
      }
      totalBytes += file.size;
    }
    if (totalBytes > MAX_UPLOAD_TOTAL_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Tổng dung lượng các ảnh trong 1 lượt vượt quá 15 MB." },
        { status: 413, headers: NO_STORE },
      );
    }

    const uploadedUrls: string[] = [];
    try {
      for (const file of files) {
        const arrayBuf = await file.arrayBuffer();
        const saved = await saveUploadedRoomImage(Buffer.from(arrayBuf));
        uploadedUrls.push(saved.url);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Tệp ảnh không hợp lệ.";
      return NextResponse.json({ ok: false, error: message }, { status: 400, headers: NO_STORE });
    }

    // Dọn nền các file .tmp-* tồn đọng nếu tiến trình từng bị ngắt giữa chừng
    void cleanupStaleUploadTempFiles();

    logSecurityEvent({
      event: "ADMIN_ROOM_MUTATION",
      ip: getClientIp(request),
      actor: auth.session.email,
      path: "POST /api/admin/uploads",
      meta: { count: uploadedUrls.length, totalBytes },
    });

    return NextResponse.json({ ok: true, urls: uploadedUrls }, { status: 201, headers: NO_STORE });
  } finally {
    uploadGuard.__htActiveUploads = Math.max(0, (uploadGuard.__htActiveUploads ?? 1) - 1);
  }
}

