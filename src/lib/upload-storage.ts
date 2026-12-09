import { createHash, randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { roomMedia } from "@/db/schema";

export const UPLOAD_URL_PREFIX = "/uploads/rooms/";
export const MAX_UPLOAD_FILE_BYTES = 8 * 1024 * 1024; // 8 MiB / ảnh
export const MAX_UPLOAD_TOTAL_BYTES = 15 * 1024 * 1024; // 15 MiB tổng ảnh / lượt
export const MAX_UPLOAD_MULTIPART_BYTES = 16 * 1024 * 1024; // 16 MiB gồm multipart framing (khớp Nginx & Middleware)
export const MAX_UPLOAD_FILES_PER_REQUEST = 10;
const MAX_INPUT_PIXELS = 40_000_000; // Chặn decompression bomb (~40 MP)

const SAFE_UPLOAD_FILENAME_REGEX = /^[a-f0-9]{24}\.(jpg|png|webp|avif)$/;

export function getRoomsUploadDir(): string {
  const root = process.env.UPLOAD_STORAGE_DIR?.trim() || path.join(process.cwd(), "storage", "uploads");
  return path.resolve(root, "rooms");
}

export interface DetectedImageType {
  ext: "jpg" | "png" | "webp" | "avif";
  mime: "image/jpeg" | "image/png" | "image/webp" | "image/avif";
}

// Kiểm tra chữ ký nhị phân thực tế (Magic Bytes) — KHÔNG tin phần mở rộng hay MIME trình duyệt gửi lên; chặn cứng SVG/HTML/script
export function detectSafeRasterImage(buffer: Buffer): DetectedImageType | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }

  // AVIF: ....ftypavif / ftypavis
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buffer.subarray(8, 12).toString("ascii");
    if (brand === "avif" || brand === "avis") {
      return { ext: "avif", mime: "image/avif" };
    }
  }

  return null;
}

export function mimeForFilename(filename: string): string | null {
  if (!SAFE_UPLOAD_FILENAME_REGEX.test(filename)) return null;
  if (filename.endsWith(".jpg")) return "image/jpeg";
  if (filename.endsWith(".png")) return "image/png";
  if (filename.endsWith(".webp")) return "image/webp";
  if (filename.endsWith(".avif")) return "image/avif";
  return null;
}

export async function saveUploadedRoomImage(buffer: Buffer): Promise<{
  url: string;
  filename: string;
  mime: string;
  size: number;
}> {
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_FILE_BYTES) {
    throw new Error("Kích thước ảnh không hợp lệ (tối đa 8 MB mỗi ảnh).");
  }

  const detected = detectSafeRasterImage(buffer);
  if (!detected) {
    throw new Error("Định dạng file không hợp lệ. Chỉ chấp nhận ảnh thực JPEG, PNG, WebP hoặc AVIF.");
  }

  // Re-encode bằng sharp: tự động xoay theo EXIF Orientation (.rotate()) và XÓA 100% metadata EXIF/GPS/XMP/IPTC (không gọi .withMetadata())
  let sanitizedBuffer: Buffer;
  try {
    const pipeline = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "truncated" }).rotate();
    if (detected.ext === "jpg") {
      sanitizedBuffer = await pipeline.jpeg({ quality: 86, mozjpeg: true }).toBuffer();
    } else if (detected.ext === "png") {
      sanitizedBuffer = await pipeline.png({ compressionLevel: 8 }).toBuffer();
    } else if (detected.ext === "webp") {
      sanitizedBuffer = await pipeline.webp({ quality: 84 }).toBuffer();
    } else {
      sanitizedBuffer = await pipeline.avif({ quality: 65 }).toBuffer();
    }
  } catch {
    throw new Error("Tệp ảnh bị lỗi, không thể giải mã an toàn hoặc vượt quá độ phân giải cho phép.");
  }

  if (sanitizedBuffer.length === 0 || sanitizedBuffer.length > MAX_UPLOAD_FILE_BYTES) {
    throw new Error("Ảnh sau khi xử lý vượt quá giới hạn 8 MB.");
  }

  const hash = createHash("sha256").update(sanitizedBuffer).digest("hex").slice(0, 24);
  const filename = `${hash}.${detected.ext}`;
  const dir = getRoomsUploadDir();
  await mkdir(dir, { recursive: true });

  const finalPath = path.join(dir, filename);
  // Khử trùng lặp theo SHA-256 trên byte sạch sau khi strip EXIF: nếu ảnh giống hệt đã có sẵn thì tái sử dụng ngay
  try {
    const existing = await stat(finalPath);
    if (existing.isFile() && existing.size === sanitizedBuffer.length) {
      return {
        url: `${UPLOAD_URL_PREFIX}${filename}`,
        filename,
        mime: detected.mime,
        size: existing.size,
      };
    }
  } catch {
    /* File chưa tồn tại — ghi mới nguyên tử */
  }

  const tempPath = path.join(dir, `.tmp-${hash}-${randomBytes(6).toString("hex")}`);
  await writeFile(tempPath, sanitizedBuffer, { mode: 0o644 });
  try {
    await rename(tempPath, finalPath);
  } catch (error) {
    await unlink(tempPath).catch(() => undefined);
    throw error;
  }

  return {
    url: `${UPLOAD_URL_PREFIX}${filename}`,
    filename,
    mime: detected.mime,
    size: sanitizedBuffer.length,
  };
}

// Dọn các file .tmp-* bị bỏ lại nếu tiến trình upload từng gián đoạn đột ngột
export async function cleanupStaleUploadTempFiles(maxAgeMs = 15 * 60 * 1000): Promise<number> {
  const dir = getRoomsUploadDir();
  let removed = 0;
  try {
    const entries = await readdir(dir);
    const cutoff = Date.now() - maxAgeMs;
    for (const name of entries) {
      if (!name.startsWith(".tmp-")) continue;
      const fullPath = path.resolve(dir, name);
      if (!fullPath.startsWith(dir + path.sep)) continue;
      const info = await stat(fullPath).catch(() => null);
      if (info && info.isFile() && info.mtimeMs < cutoff) {
        await unlink(fullPath).catch(() => undefined);
        removed += 1;
      }
    }
  } catch {
    /* Thư mục chưa tồn tại hoặc không đọc được */
  }
  return removed;
}

// Dọn các file ảnh upload không còn tham chiếu trong room_media (VD: admin upload rồi đóng trang không lưu)
export async function cleanupDanglingRoomUploads(maxAgeMs = 24 * 60 * 60 * 1000): Promise<number> {
  if (!db) return 0;
  const dir = getRoomsUploadDir();
  let removed = 0;
  try {
    const entries = await readdir(dir);
    const cutoff = Date.now() - maxAgeMs;
    const candidates: Array<{ name: string; url: string; fullPath: string }> = [];

    for (const name of entries) {
      if (!SAFE_UPLOAD_FILENAME_REGEX.test(name)) continue;
      const fullPath = path.resolve(dir, name);
      if (!fullPath.startsWith(dir + path.sep)) continue;
      const info = await stat(fullPath).catch(() => null);
      if (info && info.isFile() && info.mtimeMs < cutoff) {
        candidates.push({ name, url: `${UPLOAD_URL_PREFIX}${name}`, fullPath });
      }
    }
    if (candidates.length === 0) return 0;

    const usedRows = await db
      .select({ url: roomMedia.url })
      .from(roomMedia)
      .where(inArray(roomMedia.url, candidates.map((c) => c.url)));
    const usedSet = new Set(usedRows.map((row) => row.url));

    for (const item of candidates) {
      if (usedSet.has(item.url)) continue;
      await unlink(item.fullPath).catch(() => undefined);
      removed += 1;
    }
  } catch (error) {
    console.error("cleanupDanglingRoomUploads failed:", error);
  }
  return removed;
}

export async function readUploadedRoomImage(filename: string): Promise<{
  buffer: Buffer;
  mime: string;
  etag: string;
  size: number;
} | null> {
  const mime = mimeForFilename(filename);
  if (!mime) return null;

  const dir = getRoomsUploadDir();
  const fullPath = path.resolve(dir, filename);
  if (!fullPath.startsWith(dir + path.sep)) return null;

  try {
    const [fileStat, buffer] = await Promise.all([stat(fullPath), readFile(fullPath)]);
    if (!fileStat.isFile()) return null;
    return {
      buffer,
      mime,
      etag: `"${filename}-${fileStat.size}"`,
      size: fileStat.size,
    };
  } catch {
    return null;
  }
}

// Dọn an toàn file ảnh upload mồ côi khi xóa phòng hoặc gỡ ảnh (chỉ xóa nếu 0 bản ghi room_media còn tham chiếu)
export async function cleanupOrphanUploadedImages(candidateUrls: string[]): Promise<void> {
  const localUrls = Array.from(
    new Set(
      candidateUrls.filter((url) => {
        if (!url.startsWith(UPLOAD_URL_PREFIX)) return false;
        const filename = url.slice(UPLOAD_URL_PREFIX.length);
        return SAFE_UPLOAD_FILENAME_REGEX.test(filename);
      }),
    ),
  );
  if (localUrls.length === 0 || !db) return;

  try {
    const stillUsed = await db
      .select({ url: roomMedia.url })
      .from(roomMedia)
      .where(inArray(roomMedia.url, localUrls));
    const usedSet = new Set(stillUsed.map((row) => row.url));
    const dir = getRoomsUploadDir();

    for (const url of localUrls) {
      if (usedSet.has(url)) continue;
      const filename = url.slice(UPLOAD_URL_PREFIX.length);
      const fullPath = path.resolve(dir, filename);
      if (fullPath.startsWith(dir + path.sep)) {
        await unlink(fullPath).catch(() => undefined);
      }
    }
  } catch (error) {
    console.error("cleanupOrphanUploadedImages failed:", error);
  }
}
