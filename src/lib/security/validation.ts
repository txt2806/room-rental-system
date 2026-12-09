import { z } from "zod";

// Layer 3: HTML / XSS sanitization cho text input & query params (1 dòng)
export function sanitizeText(value: string, maxLength = 120): string {
  return value
    .replace(/\0/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

// Sanitization cho nội dung nhiều dòng (mô tả phòng) — giữ xuống dòng, cắt HTML & ký tự điều khiển
export function sanitizeMultilineText(value: string, maxLength = 5000): string {
  return value
    .replace(/\0/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, maxLength);
}

// Chặn SSRF tới IP nội bộ / cloud metadata (169.254.169.254, loopback, RFC1918, IPv6 private)
function isPrivateOrUnsafeHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "::" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan")
  ) {
    return true;
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }

  if (
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("fe80:") ||
    host.startsWith("::ffff:")
  ) {
    return true;
  }

  return false;
}

export function getAllowedImageHosts(): string[] {
  const hosts = new Set<string>(["images.unsplash.com"]);
  const raw = process.env.NEXT_PUBLIC_ALLOWED_IMAGE_HOSTS ?? "";
  for (const item of raw.split(",")) {
    const clean = item.trim().toLowerCase();
    if (clean && /^[a-z0-9.-]+$/.test(clean) && !isPrivateOrUnsafeHostname(clean)) {
      hosts.add(clean);
    }
  }
  return Array.from(hosts);
}

export function sanitizeHttpsUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    if (trimmed.includes("\0") || trimmed.includes("..")) return null;
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    if (isPrivateOrUnsafeHostname(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

// Bảo vệ next/image & CSP: chỉ cho phép ảnh nội bộ (/uploads/rooms/..., /...) hoặc host nằm trong whitelist
export function sanitizeRoomImageUrl(value: string): string | null {
  const clean = sanitizeHttpsUrl(value);
  if (!clean) return null;
  if (clean.startsWith("/")) return clean;
  try {
    const host = new URL(clean).hostname.toLowerCase();
    const allowed = getAllowedImageHosts();
    return allowed.includes(host) ? clean : null;
  } catch {
    return null;
  }
}

// Strict numeric parsers thay z.coerce.number() — KHÔNG bao giờ ép "", null, undefined hay NaN thành 0
export function requiredFiniteNumber(min: number, max: number, message: string) {
  return z
    .unknown()
    .transform((raw) => {
      if (typeof raw === "number") return raw;
      if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (!trimmed) return Number.NaN;
        return Number(trimmed);
      }
      return Number.NaN;
    })
    .refine((value) => Number.isFinite(value) && value >= min && value <= max, { message });
}

export function requiredFiniteInt(min: number, max: number, message: string) {
  return requiredFiniteNumber(min, max, message).refine((value) => Number.isInteger(value), { message });
}

export function nullableFiniteInt(min: number, max: number, message: string) {
  return z
    .unknown()
    .transform((raw) => {
      if (raw === null || raw === undefined) return null;
      if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (!trimmed) return null;
        return Number(trimmed);
      }
      if (typeof raw === "number") return Number.isFinite(raw) ? raw : Number.NaN;
      return Number.NaN;
    })
    .refine(
      (value) => value === null || (Number.isInteger(value) && value >= min && value <= max),
      { message },
    );
}

// Chặn Path Traversal & SSRF cho Google Places API placeId
export const googlePlaceIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{8,200}$/, "placeId không hợp lệ.");

const requiredCoordinate = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .transform(Number)
    .refine((value) => Number.isFinite(value) && value >= min && value <= max, {
      message: `Tọa độ phải nằm trong [${min}, ${max}]`,
    });

const optionalInt = (min: number, max: number) =>
  z
    .string()
    .optional()
    .transform((value) => (value && value.trim() !== "" ? Number(value) : undefined))
    .refine((value) => value === undefined || (Number.isInteger(value) && value >= min && value <= max));

// Strict Zod schema cho Radius Search API — hỗ trợ status không phân biệt hoa/thường
export const geoSearchSchema = z
  .object({
    lat: requiredCoordinate(-90, 90),
    lng: requiredCoordinate(-180, 180),
    radiusKm: z
      .string()
      .optional()
      .transform((value) => (value && value.trim() !== "" ? Number(value) : undefined))
      .refine((value) => value === undefined || (Number.isFinite(value) && value >= 0.1 && value <= 50), {
        message: "radiusKm phải nằm trong 0.1 đến 50 km",
      }),
    radius: z
      .string()
      .optional()
      .transform((value) => (value && value.trim() !== "" ? Number(value) : undefined))
      .refine((value) => value === undefined || (Number.isFinite(value) && value >= 100 && value <= 50_000), {
        message: "radius phải nằm trong 100m đến 50.000m (50 km)",
      }),
    q: z
      .string()
      .optional()
      .transform((value) => (value ? sanitizeText(value, 120) : undefined)),
    minPrice: optionalInt(0, 500_000_000),
    maxPrice: optionalInt(0, 500_000_000),
    minArea: optionalInt(0, 500),
    status: z
      .string()
      .optional()
      .transform((value) => {
        const up = value?.trim().toUpperCase();
        return up === "AVAILABLE" || up === "SOON" || up === "RENTED" ? up : up ? "__INVALID__" : undefined;
      })
      .refine((value) => value !== "__INVALID__", { message: "Trạng thái phòng không hợp lệ." }) as z.ZodType<
      "AVAILABLE" | "SOON" | "RENTED" | undefined
    >,
  })
  .transform((data) => {
    const radiusMeters =
      data.radiusKm !== undefined
        ? Math.round(data.radiusKm * 1000)
        : data.radius !== undefined
          ? Math.round(data.radius)
          : 5000;

    return {
      lat: data.lat,
      lng: data.lng,
      radiusMeters: Math.min(50_000, Math.max(100, radiusMeters)),
      q: data.q,
      minPrice: data.minPrice,
      maxPrice: data.maxPrice,
      minArea: data.minArea,
      status: data.status,
    };
  });

export type ValidatedGeoSearch = z.infer<typeof geoSearchSchema>;
