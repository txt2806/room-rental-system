import type { Metadata } from "next";
import { preconnect } from "react-dom";
import { MapExperience } from "@/components/map/MapExperience";
import type { MapAnchor } from "@/components/map/LeafletCanvas";
import { PRICE_OPTIONS } from "@/components/map/map-config";
import { getNearbyPublicRooms, getPublicRoomById, getPublicRooms, getSiteSettings } from "@/lib/repository";
import {
  buildMapFaq,
  buildMapJsonLd,
  buildMapMetadata,
  resolveServiceArea,
  serializeJsonLd,
} from "@/lib/seo";

export const revalidate = 60;

type MapSearchParams = {
  room?: string;
  q?: string;
  district?: string;
  price?: string;
  status?: string;
  minArea?: string;
  nearby?: string;
  lat?: string;
  lng?: string;
  sort?: string;
  radius?: string;
};

function parseInitialRadiusKm(raw?: string): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1) return 5;
  return Math.min(15, Math.round(num));
}

function normalizeInitialStatus(raw?: string): "all" | "AVAILABLE" | "SOON" {
  const normalized = (raw ?? "").trim().toUpperCase();
  if (normalized === "AVAILABLE" || normalized === "SOON") return normalized;
  return "all";
}

function normalizeInitialPrice(raw?: string): string {
  const normalized = (raw ?? "").trim();
  return PRICE_OPTIONS.some((opt) => opt.value === normalized) ? normalized : "all";
}

function normalizeInitialMinArea(raw?: string): number {
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? Math.min(200, Math.round(num)) : 0;
}

async function resolveInitialSpatialQuery(params: MapSearchParams) {
  const settings = await getSiteSettings();
  const radiusKm = parseInitialRadiusKm(params.radius);
  const initialPrice = normalizeInitialPrice(params.price);
  const initialStatus = normalizeInitialStatus(params.status);
  const initialMinArea = normalizeInitialMinArea(params.minArea);
  const initialNearby = params.nearby === "1" || params.nearby === "true";
  const effectiveQuery =
    params.q?.trim() || (params.district && params.district !== "all" ? params.district.trim() : "");

  const paramLat = Number(params.lat);
  const paramLng = Number(params.lng);
  const hasExplicitCoords =
    Boolean(params.lat && params.lng) &&
    Number.isFinite(paramLat) &&
    Number.isFinite(paramLng) &&
    paramLat >= -90 &&
    paramLat <= 90 &&
    paramLng >= -180 &&
    paramLng <= 180;

  let anchorLat = settings.defaultLatitude;
  let anchorLng = settings.defaultLongitude;
  let anchorLabel = "Tâm bản đồ mặc định";
  let hasResolvedAnchor = false;

  if (hasExplicitCoords) {
    anchorLat = paramLat;
    anchorLng = paramLng;
    anchorLabel = effectiveQuery || "Vị trí đã chọn";
    hasResolvedAnchor = true;
  } else if (params.room) {
    const targetRoom = await getPublicRoomById(params.room);
    if (targetRoom) {
      anchorLat = targetRoom.latitude;
      anchorLng = targetRoom.longitude;
      anchorLabel = targetRoom.district;
      hasResolvedAnchor = true;
    }
  }

  // Fallback khi tọa độ mặc định chưa cấu hình (0, 0) HOẶC khi user truyền ?q= / ?district= từ trang chủ / danh sách
  const needsRoomLookup =
    !hasResolvedAnchor &&
    ((anchorLat === 0 && anchorLng === 0) || Boolean(effectiveQuery));

  if (needsRoomLookup) {
    const allRooms = await getPublicRooms();
    if (effectiveQuery) {
      const normalized = effectiveQuery.toLocaleLowerCase("vi");
      const matched = allRooms.find((room) =>
        `${room.district} ${room.address} ${room.city} ${room.title} ${room.code}`
          .toLocaleLowerCase("vi")
          .includes(normalized),
      );
      if (matched) {
        anchorLat = matched.latitude;
        anchorLng = matched.longitude;
        anchorLabel = effectiveQuery;
        hasResolvedAnchor = true;
      }
    }
    if (!hasResolvedAnchor && anchorLat === 0 && anchorLng === 0 && allRooms[0]) {
      anchorLat = allRooms[0].latitude;
      anchorLng = allRooms[0].longitude;
      anchorLabel = allRooms[0].district || allRooms[0].city || "Khu vực đang đăng";
    }
  }

  let anchor: MapAnchor = {
    lat: anchorLat,
    lng: anchorLng,
    label: anchorLabel,
    isUserGps: false,
  };

  const priceOpt = PRICE_OPTIONS.find((opt) => opt.value === initialPrice);

  // CHỈ truy vấn các phòng nằm trong bán kính bằng PostGIS ST_DWithin + GiST và đẩy từ khóa q vào SQL trước LIMIT
  const sqlKeyword = effectiveQuery && !hasResolvedAnchor ? effectiveQuery : undefined;
  const nearbyRooms = await getNearbyPublicRooms({
    lat: anchor.lat,
    lng: anchor.lng,
    radiusMeters: radiusKm * 1000,
    q: sqlKeyword,
    minPrice: priceOpt?.min,
    maxPrice: priceOpt?.max,
    minArea: initialMinArea > 0 ? initialMinArea : undefined,
    status: initialStatus !== "all" ? initialStatus : undefined,
    limit: 80,
  });

  const serviceArea = resolveServiceArea(settings, nearbyRooms);
  if (!hasExplicitCoords && !params.room && !effectiveQuery && serviceArea) {
    anchor = { ...anchor, label: serviceArea };
  }

  return {
    settings,
    anchor,
    radiusKm,
    nearbyRooms,
    serviceArea,
    effectiveQuery,
    initialPrice,
    initialStatus,
    initialMinArea,
    initialNearby,
    hasExplicitCoords,
  };
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<MapSearchParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const { settings, nearbyRooms } = await resolveInitialSpatialQuery(params);
  return buildMapMetadata(nearbyRooms, settings, params);
}

function getInitialOsmTileUrl(lat: number, lng: number, radiusKm: number): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
  const radiusMeters = radiusKm * 1000;
  const z = radiusMeters <= 1500 ? 14 : radiusMeters <= 3500 ? 13 : radiusMeters <= 7000 ? 12 : 11;
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
}

export default async function MapPage({
  searchParams,
}: {
  searchParams: Promise<MapSearchParams>;
}) {
  preconnect("https://tile.openstreetmap.org");
  const params = await searchParams;
  const {
    settings,
    anchor,
    radiusKm,
    nearbyRooms,
    serviceArea,
    effectiveQuery,
    initialPrice,
    initialStatus,
    initialMinArea,
    initialNearby,
    hasExplicitCoords,
  } = await resolveInitialSpatialQuery(params);

  // Preload tile trung tâm chỉ trên Desktop (>= 640px) nơi bản đồ hiển thị trực tiếp ngay từ Stage 1
  const centerTileUrl = getInitialOsmTileUrl(anchor.lat, anchor.lng, radiusKm);

  // FAQ và tóm tắt được truyền trực tiếp để hiển thị rõ ràng, người dùng mở đọc được trong giao diện Map (KHÔNG ẩn trong sr-only)
  const faqItems = buildMapFaq(nearbyRooms, settings);
  const jsonLd = buildMapJsonLd(nearbyRooms, settings, faqItems);

  return (
    <>
      {centerTileUrl && (
        <link
          rel="preload"
          as="image"
          href={centerTileUrl}
          media="(min-width: 640px)"
          fetchPriority="high"
        />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      <MapExperience
        initialRooms={nearbyRooms}
        initialAnchor={anchor}
        initialRadiusKm={radiusKm}
        settings={settings}
        serviceArea={serviceArea}
        faqItems={faqItems}
        initialSelectedId={params.room}
        initialQuery={effectiveQuery}
        initialPrice={initialPrice}
        initialStatus={initialStatus}
        initialMinArea={initialMinArea}
        initialNearby={initialNearby}
        initialHasExplicitCoords={hasExplicitCoords}
      />
    </>
  );
}
