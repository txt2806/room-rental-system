import type { Metadata } from "next";
import { formatVnd } from "@/lib/format";
import type { Room, SiteSettings } from "@/lib/types";
import { buildCanonicalUrl, resolveServiceArea } from "./config";
import { computeMarketStats, type MarketStats } from "./stats";

export type MetadataMarketSource =
  | Room[]
  | {
      stats: MarketStats;
      cities: string[];
      coverImage: string | null;
    };

function getDefaultOgImage(): string {
  return buildCanonicalUrl("/hero-room.jpg");
}

function resolveMetadataMarket(source: MetadataMarketSource): {
  stats: MarketStats;
  ogImage: string;
} {
  if (Array.isArray(source)) {
    return {
      stats: computeMarketStats(source),
      ogImage: source[0]?.images[0] || getDefaultOgImage(),
    };
  }
  return {
    stats: source.stats,
    ogImage: source.coverImage || getDefaultOgImage(),
  };
}

export function buildHomeMetadata(
  source: MetadataMarketSource,
  settings: SiteSettings,
  params?: { q?: string; price?: string; sort?: string; status?: string; page?: string },
): Metadata {
  const brand = settings.brandName || "HT Apartment";
  const area = resolveServiceArea(settings, source);
  const { stats, ogImage } = resolveMetadataMarket(source);
  const canonical = buildCanonicalUrl("/");
  const parsedPage = params?.page ? Number(params.page) : 1;
  const hasPageParam = Boolean(params?.page && (!Number.isInteger(parsedPage) || parsedPage !== 1));
  const hasFilterParams = Boolean(
    params?.q?.trim() ||
      (params?.price && params.price !== "all") ||
      (params?.sort && params.sort !== "new") ||
      (params?.status && params.status !== "all") ||
      hasPageParam,
  );

  const areaSuffix = area ? ` ${area}` : "";
  const title = `Thuê phòng trọ${areaSuffix} rõ giá thuê & điện nước | ${brand}`;

  const districtNote =
    stats.districts.length > 0
      ? ` Khu vực đang đăng: ${stats.districts.slice(0, 4).map((d) => d.name).join(", ")}.`
      : "";
  const priceNote =
    stats.minPrice !== null && stats.maxPrice !== null
      ? ` Giá thuê từ ${formatVnd(stats.minPrice, true)}–${formatVnd(stats.maxPrice, true)}/tháng (${stats.availableCount} phòng trống).`
      : "";
  const description = `${brand} là kênh môi giới phòng trọ${areaSuffix} công khai giá thuê, đơn giá điện nước và chi phí tháng ước tính.${districtNote}${priceNote} Liên hệ trực tiếp không cần tài khoản.`;

  return {
    title: { absolute: title },
    description,
    alternates: { canonical },
    robots: hasFilterParams ? { index: false, follow: true } : undefined,
    openGraph: {
      title,
      description,
      url: canonical,
      type: "website",
      locale: "vi_VN",
      siteName: brand,
      images: [{ url: ogImage, width: 1200, height: 800, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  };
}

export function buildRoomsListMetadata(
  source: MetadataMarketSource,
  settings: SiteSettings,
  params?: {
    q?: string;
    price?: string;
    status?: string;
    district?: string;
    sort?: string;
    page?: string;
  },
  pagination?: {
    page: number;
    requestedPage: number;
    totalPages: number;
  },
): Metadata {
  const brand = settings.brandName || "HT Apartment";
  const area = resolveServiceArea(settings, source);
  const { stats, ogImage } = resolveMetadataMarket(source);
  const filterArea = params?.district && params.district !== "all" ? params.district : params?.q?.trim();
  const hasFilterParams = Boolean(
    params?.q?.trim() ||
      (params?.price && params.price !== "all") ||
      (params?.status && params.status !== "all") ||
      (params?.district && params.district !== "all") ||
      (params?.sort && params.sort !== "new"),
  );

  const rawPage = params?.page?.trim();
  const parsedRawPage = rawPage ? Number(rawPage) : 1;
  const isInvalidPageParam = Boolean(rawPage && (!Number.isInteger(parsedRawPage) || parsedRawPage < 1));
  const currentPage = pagination?.page ?? (isInvalidPageParam ? 1 : parsedRawPage);
  const totalPages = pagination?.totalPages ?? 1;
  const isOutOfRangePage = Boolean(pagination && pagination.requestedPage > totalPages);
  const isCleanPaginatedPage = !hasFilterParams && !isInvalidPageParam && !isOutOfRangePage && currentPage > 1;

  // Trang 2+ sạch (không lọc) dùng self-referencing canonical `/rooms?page=N` để Googlebot lập chỉ mục toàn bộ kho phòng
  const canonical = isCleanPaginatedPage ? buildCanonicalUrl(`/rooms?page=${currentPage}`) : buildCanonicalUrl("/rooms");
  const shouldNoIndex = hasFilterParams || isInvalidPageParam || isOutOfRangePage;

  const areaSuffix = area ? ` ${area}` : "";
  const baseTitle = filterArea
    ? `Phòng trọ ${filterArea}${area ? `, ${area}` : ""} — So sánh giá thuê & điện nước`
    : `Danh sách phòng trọ${areaSuffix} — Lọc theo quận, giá thuê & trạng thái`;
  const title = isCleanPaginatedPage ? `${baseTitle} — Trang ${currentPage}` : baseTitle;

  const priceNote =
    stats.minPrice !== null && stats.maxPrice !== null
      ? ` Giá thuê cơ bản từ ${formatVnd(stats.minPrice, true)}–${formatVnd(stats.maxPrice, true)}/tháng.`
      : "";
  const pageNote = isCleanPaginatedPage ? ` (Trang ${currentPage}/${totalPages})` : "";
  const description = filterArea
    ? `So sánh phòng trọ đang đăng khu vực ${filterArea}${area ? `, ${area}` : ""} kèm diện tích, đơn giá điện nước, ước tính chi phí tháng và liên hệ trực tiếp ${brand}.`
    : `So sánh ${stats.totalRooms} phòng trọ công khai${area ? ` tại ${area}` : ""}${pageNote} (${stats.availableCount} còn trống).${priceNote} Lọc nhanh theo khu vực, ngân sách và trạng thái trống.`;

  return {
    title,
    description,
    alternates: { canonical },
    robots: shouldNoIndex ? { index: false, follow: true } : undefined,
    openGraph: {
      title: `${title} | ${brand}`,
      description,
      url: canonical,
      type: "website",
      locale: "vi_VN",
      siteName: brand,
      images: [{ url: ogImage, width: 1200, height: 800, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | ${brand}`,
      description,
      images: [ogImage],
    },
  };
}

export function buildMapMetadata(
  rooms: Room[],
  settings: SiteSettings,
  params: {
    q?: string;
    district?: string;
    room?: string;
    lat?: string;
    lng?: string;
    sort?: string;
    radius?: string;
    price?: string;
    status?: string;
    minArea?: string;
    nearby?: string;
  },
): Metadata {
  const brand = settings.brandName || "HT Apartment";
  const area = resolveServiceArea(settings, rooms);
  const canonical = buildCanonicalUrl("/map");
  const areaQuery = params.q?.trim() || (params.district && params.district !== "all" ? params.district.trim() : "");
  // Mọi URL bản đồ mang tham số tìm kiếm / tọa độ / bán kính / bộ lọc / phòng đều đặt noindex, follow để tránh trùng lặp chỉ mục
  const hasQueryParams = Boolean(
    areaQuery ||
      params.lat ||
      params.lng ||
      params.sort ||
      params.radius ||
      params.room ||
      (params.price && params.price !== "all") ||
      (params.status && params.status !== "all") ||
      params.minArea ||
      params.nearby,
  );
  const stats = computeMarketStats(rooms);
  const areaSuffix = area ? ` ${area}` : "";

  const title = areaQuery
    ? `Bản đồ tìm phòng trọ quanh ${areaQuery} — Bán kính 1–15 km`
    : `Bản đồ tìm phòng trọ${areaSuffix} theo bán kính 1–15 km`;

  const description = areaQuery
    ? `Xem vị trí phòng trọ quanh ${areaQuery} theo bán kính đường chim bay 1–15 km, so sánh giá thuê, chi phí điện nước và mở chỉ đường thực tế trên Google Maps cùng ${brand}.`
    : `Tìm phòng trọ${area ? ` tại ${area}` : ""} gần trường học hoặc nơi làm việc theo bán kính 1–15 km. Hiện có ${stats.availableCount} phòng trống trong vùng quét mặc định, hỗ trợ tìm không cần GPS và liên hệ trực tiếp ${brand}.`;
  const ogImage = rooms[0]?.images[0] || getDefaultOgImage();

  return {
    title,
    description,
    alternates: { canonical },
    robots: hasQueryParams ? { index: false, follow: true } : undefined,
    openGraph: {
      title: `${title} | ${brand}`,
      description,
      url: canonical,
      type: "website",
      locale: "vi_VN",
      siteName: brand,
      images: [{ url: ogImage, width: 1200, height: 800, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | ${brand}`,
      description,
      images: [ogImage],
    },
  };
}

export function buildRoomMetadata(room: Room, settings: SiteSettings): Metadata {
  const brand = settings.brandName || "HT Apartment";
  const canonical = buildCanonicalUrl(`/rooms/${room.slug}`);
  const statusLabel =
    room.status === "AVAILABLE" ? "Còn trống" : room.status === "SOON" ? "Sắp trống" : "Đã thuê";
  const title = `${room.title} (${room.code}) — ${room.district} ${formatVnd(room.basePrice, true)}/tháng`;
  const description = `Phòng ${room.code} (${statusLabel}) tại ${room.address}, ${room.district}, ${room.city}. Diện tích ${room.areaSqm} m², giá thuê ${formatVnd(room.basePrice)}/tháng, cọc ${room.depositMonths} tháng. Xem bảng phí điện nước chi tiết và liên hệ trực tiếp ${brand}.`;
  const cover = room.images[0] || getDefaultOgImage();

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title: `${title} | ${brand}`,
      description,
      url: canonical,
      type: "article",
      locale: "vi_VN",
      siteName: brand,
      images: [{ url: cover, width: 1200, height: 800, alt: `${room.title} (${room.code}) — ${room.district}` }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | ${brand}`,
      description,
      images: [cover],
    },
  };
}
