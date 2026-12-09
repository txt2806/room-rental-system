import { formatVnd } from "@/lib/format";
import type { Room, SiteSettings } from "@/lib/types";
import { buildCanonicalUrl, getSiteUrl, resolveServiceArea } from "./config";
import type { FaqItem } from "./faq";
import { computeMarketStats, type MarketStats } from "./stats";

export interface ListJsonLdOptions {
  stats?: MarketStats;
  cities?: string[];
  totalCount?: number;
  page?: number;
  pageSize?: number;
}

function mapAvailability(status: Room["status"]): string {
  if (status === "AVAILABLE") return "https://schema.org/InStock";
  if (status === "SOON") return "https://schema.org/PreOrder";
  return "https://schema.org/OutOfStock";
}

function buildFaqSchemaNode(faqItems: FaqItem[], pageId: string) {
  return {
    "@type": "FAQPage",
    "@id": `${pageId}#faq`,
    mainEntity: faqItems.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.points && item.points.length > 0 ? `${item.answer} ${item.points.join(" ")}` : item.answer,
      },
    })),
  };
}

function buildSameAs(settings: SiteSettings): string[] {
  const urls: string[] = [];
  const zaloDigits = settings.zalo.replace(/[^+\d]/g, "");
  if (zaloDigits) urls.push(`https://zalo.me/${zaloDigits}`);
  const messenger = settings.messenger
    .trim()
    .replace(/^https?:\/\/(www\.)?(m\.me\/|facebook\.com\/)/i, "")
    .split(/[/?#]/)[0]
    ?.trim();
  if (messenger && /^[A-Za-z0-9._-]{2,80}$/.test(messenger)) {
    urls.push(`https://m.me/${messenger}`);
  }
  return urls;
}

export function buildHomeJsonLd(
  publicRooms: Room[],
  settings: SiteSettings,
  faqItems: FaqItem[],
  options?: ListJsonLdOptions,
) {
  const siteUrl = getSiteUrl();
  const stats = options?.stats ?? computeMarketStats(publicRooms);
  const brand = settings.brandName || "HT Apartment";
  const area = resolveServiceArea(settings, options?.cities ? { cities: options.cities } : publicRooms);
  const sameAs = buildSameAs(settings);
  const page = Math.max(1, options?.page ?? 1);
  const pageSize = Math.max(1, options?.pageSize ?? 20);
  const offset = (page - 1) * pageSize;
  const totalCount = options?.totalCount ?? publicRooms.length;

  const areaServed: Record<string, unknown>[] = [];
  if (area) {
    areaServed.push({
      "@type": "AdministrativeArea",
      name: area,
    });
  }
  for (const district of stats.districts) {
    areaServed.push({
      "@type": "AdministrativeArea",
      name: area && !district.name.includes(area) ? `${district.name}, ${area}` : district.name,
    });
  }

  // Không xuất địa chỉ văn phòng (PostalAddress) hoặc tọa độ doanh nghiệp (GeoCoordinates) từ tọa độ tâm bản đồ mặc định khi chưa có địa chỉ văn phòng xác minh
  const organizationNode: Record<string, unknown> = {
    "@type": "RealEstateAgent",
    "@id": `${siteUrl}/#organization`,
    name: brand,
    description: `${brand} là website môi giới phòng trọ công khai giá thuê, đơn giá điện nước và liên hệ trực tiếp không cần đăng nhập${area ? ` tại ${area}` : ""}.`,
    url: siteUrl,
    logo: buildCanonicalUrl("/img.png"),
    image: buildCanonicalUrl("/img.png"),
    ...(areaServed.length > 0 ? { areaServed } : {}),
    ...(settings.phone ? { telephone: settings.phone } : {}),
    ...(stats.minPrice && stats.maxPrice
      ? { priceRange: `${formatVnd(stats.minPrice, true)} - ${formatVnd(stats.maxPrice, true)}` }
      : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
    ...(settings.phone
      ? {
          contactPoint: {
            "@type": "ContactPoint",
            telephone: settings.phone,
            contactType: "customer service",
            areaServed: "VN",
            availableLanguage: ["Vietnamese"],
          },
        }
      : {}),
  };

  const graph: Record<string, unknown>[] = [
    organizationNode,
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#website`,
      url: siteUrl,
      name: brand,
      inLanguage: "vi-VN",
      publisher: { "@id": `${siteUrl}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${buildCanonicalUrl("/rooms")}?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
  ];

  if (faqItems.length > 0) {
    graph.push(buildFaqSchemaNode(faqItems, siteUrl));
  }

  if (publicRooms.length > 0) {
    graph.push({
      "@type": "ItemList",
      "@id": `${siteUrl}/#room-list`,
      name: `Danh sách phòng trọ công khai tại ${brand}`,
      numberOfItems: totalCount,
      itemListElement: publicRooms.slice(0, 20).map((room, index) => ({
        "@type": "ListItem",
        position: offset + index + 1,
        url: buildCanonicalUrl(`/rooms/${room.slug}`),
        name: `${room.code} — ${room.title} (${room.district}, ${room.city})`,
      })),
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

export function buildRoomsListJsonLd(
  publicRooms: Room[],
  settings: SiteSettings,
  faqItems: FaqItem[],
  options?: ListJsonLdOptions,
) {
  const siteUrl = getSiteUrl();
  const page = Math.max(1, options?.page ?? 1);
  const pageSize = Math.max(1, options?.pageSize ?? 12);
  const offset = (page - 1) * pageSize;
  const totalCount = options?.totalCount ?? publicRooms.length;
  const listUrl = buildCanonicalUrl(page > 1 ? `/rooms?page=${page}` : "/rooms");
  const baseListUrl = buildCanonicalUrl("/rooms");
  const brand = settings.brandName || "HT Apartment";
  const area = resolveServiceArea(settings, options?.cities ? { cities: options.cities } : publicRooms);

  const graph: Record<string, unknown>[] = [
    {
      "@type": "CollectionPage",
      "@id": `${listUrl}#page`,
      url: listUrl,
      name: `Danh sách phòng trọ công khai${area ? ` tại ${area}` : ""}${page > 1 ? ` — Trang ${page}` : ""} — ${brand}`,
      description: `So sánh phòng trọ công khai theo quận, giá thuê cơ bản, ước tính tổng chi phí tháng và trạng thái phòng trống tại ${brand}.`,
      inLanguage: "vi-VN",
      isPartOf: { "@id": `${siteUrl}/#website` },
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${listUrl}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Trang chủ", item: siteUrl },
        { "@type": "ListItem", position: 2, name: "Danh sách phòng trọ", item: baseListUrl },
      ],
    },
  ];

  if (faqItems.length > 0) {
    graph.push(buildFaqSchemaNode(faqItems, listUrl));
  }

  if (publicRooms.length > 0) {
    graph.push({
      "@type": "ItemList",
      "@id": `${listUrl}#rooms`,
      numberOfItems: totalCount,
      itemListElement: publicRooms.slice(0, 30).map((room, index) => ({
        "@type": "ListItem",
        position: offset + index + 1,
        url: buildCanonicalUrl(`/rooms/${room.slug}`),
        name: `${room.code} — ${room.title} (${room.district}, ${room.city})`,
      })),
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

export function buildMapJsonLd(publicRooms: Room[], settings: SiteSettings, faqItems: FaqItem[]) {
  const siteUrl = getSiteUrl();
  const mapUrl = buildCanonicalUrl("/map");
  const brand = settings.brandName || "HT Apartment";
  const area = resolveServiceArea(settings, publicRooms);

  const graph: Record<string, unknown>[] = [
    {
      "@type": "CollectionPage",
      "@id": `${mapUrl}#page`,
      url: mapUrl,
      name: `Bản đồ tìm phòng trọ${area ? ` tại ${area}` : ""} — ${brand}`,
      description: `Tìm phòng trọ theo bán kính đường chim bay 1–15 km, lọc giá thuê và mở chỉ đường thực tế qua Google Maps cùng ${brand}.`,
      inLanguage: "vi-VN",
      isPartOf: { "@id": `${siteUrl}/#website` },
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${mapUrl}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Trang chủ", item: siteUrl },
        { "@type": "ListItem", position: 2, name: "Bản đồ phòng trọ", item: mapUrl },
      ],
    },
  ];

  // Chỉ xuất FAQPage khi danh sách câu hỏi này được render rõ ràng, người dùng mở đọc được trên giao diện /map
  if (faqItems.length > 0) {
    graph.push(buildFaqSchemaNode(faqItems, mapUrl));
  }

  if (publicRooms.length > 0) {
    graph.push({
      "@type": "ItemList",
      "@id": `${mapUrl}#rooms`,
      numberOfItems: publicRooms.length,
      itemListElement: publicRooms.slice(0, 20).map((room, index) => ({
        "@type": "ListItem",
        position: index + 1,
        url: buildCanonicalUrl(`/rooms/${room.slug}`),
        name: `${room.code} — ${room.title} (${room.district})`,
      })),
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

export function buildRoomJsonLd(room: Room, settings: SiteSettings, faqItems: FaqItem[]) {
  const siteUrl = getSiteUrl();
  const roomUrl = buildCanonicalUrl(`/rooms/${room.slug}`);
  const brand = settings.brandName || "HT Apartment";

  const apartmentNode: Record<string, unknown> = {
    "@type": "Apartment",
    "@id": `${roomUrl}#apartment`,
    name: room.title,
    description: room.shortDescription,
    ...(room.images.length > 0 ? { image: room.images } : {}),
    floorSize: {
      "@type": "QuantitativeValue",
      value: room.areaSqm,
      unitCode: "MTK",
    },
    occupancy: {
      "@type": "QuantitativeValue",
      maxValue: room.maxOccupants,
    },
    address: {
      "@type": "PostalAddress",
      streetAddress: room.address,
      addressLocality: room.district,
      addressRegion: room.city,
      addressCountry: "VN",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: room.latitude,
      longitude: room.longitude,
    },
    ...(room.amenities.length > 0
      ? {
          amenityFeature: room.amenities.map((amenity) => ({
            "@type": "LocationFeatureSpecification",
            name: amenity,
            value: true,
          })),
        }
      : {}),
  };

  const graph: Record<string, unknown>[] = [
    {
      "@type": "BreadcrumbList",
      "@id": `${roomUrl}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Trang chủ", item: siteUrl },
        { "@type": "ListItem", position: 2, name: "Danh sách phòng trọ", item: buildCanonicalUrl("/rooms") },
        { "@type": "ListItem", position: 3, name: `${room.title} (${room.code})`, item: roomUrl },
      ],
    },
    {
      "@type": "RealEstateListing",
      "@id": `${roomUrl}#listing`,
      url: roomUrl,
      name: `${room.title} (${room.code})`,
      description: room.description,
      dateModified: room.updatedAt,
      inLanguage: "vi-VN",
      ...(room.images[0] ? { primaryImageOfPage: room.images[0] } : {}),
      mainEntity: { "@id": `${roomUrl}#apartment` },
      offers: { "@id": `${roomUrl}#offer` },
    },
    apartmentNode,
    {
      "@type": "Offer",
      "@id": `${roomUrl}#offer`,
      url: roomUrl,
      price: room.basePrice,
      priceCurrency: "VND",
      availability: mapAvailability(room.status),
      itemOffered: { "@id": `${roomUrl}#apartment` },
      seller: {
        "@type": "RealEstateAgent",
        "@id": `${siteUrl}/#organization`,
        name: brand,
        ...(settings.phone ? { telephone: settings.phone } : {}),
      },
    },
  ];

  if (faqItems.length > 0) {
    graph.push(buildFaqSchemaNode(faqItems, roomUrl));
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}
