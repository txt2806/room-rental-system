import type { SiteSettings } from "@/lib/types";

let warnedMissingSiteUrl = false;

export function getSiteUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!envUrl && process.env.NODE_ENV === "production" && !warnedMissingSiteUrl) {
    warnedMissingSiteUrl = true;
    console.warn(
      "[SEO] NEXT_PUBLIC_SITE_URL chưa được cấu hình ở môi trường production; đang tạm dùng http://localhost:3000.",
    );
  }
  const raw = envUrl || "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

export function buildCanonicalUrl(pathname: string): string {
  const base = getSiteUrl();
  const normalized = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return normalized === "/" ? base : `${base}${normalized}`;
}

export function isPlaceholderServiceArea(serviceArea?: string | null): boolean {
  const clean = serviceArea?.trim().toLocaleLowerCase("vi") ?? "";
  if (!clean) return true;
  return (
    clean.includes("khu vực bạn đang") ||
    clean === "chưa cập nhật" ||
    clean === "đang cập nhật"
  );
}

/**
 * Xác định khu vực phục vụ có căn cứ thực tế:
 * 1. Ưu tiên `site_settings.serviceArea` nếu đã cấu hình thật (không phải chuỗi placeholder).
 * 2. Nếu chưa cấu hình, suy ra từ cột `city` của các phòng công khai thật trong DB.
 * 3. Nếu kho phòng cũng trống, trả về chuỗi rỗng để giao diện diễn đạt trung thực, không tự bịa địa danh.
 */
export function resolveServiceArea(
  settings: SiteSettings,
  roomsOrCities: Array<{ city: string }> | { cities: string[] },
): string {
  if (!isPlaceholderServiceArea(settings.serviceArea)) {
    return settings.serviceArea.trim();
  }
  const rawCities = Array.isArray(roomsOrCities)
    ? roomsOrCities.map((room) => room.city)
    : roomsOrCities.cities;
  const cities = Array.from(new Set(rawCities.map((city) => city.trim()).filter(Boolean)));
  if (cities.length === 1) return cities[0];
  if (cities.length > 1) return cities.slice(0, 3).join(", ");
  return "";
}

export function serializeJsonLd(data: unknown): string {
  // Thoát toàn bộ ký tự có thể phá khối <script> hoặc gây lỗi JS line separator (OWASP XSS Defense)
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
