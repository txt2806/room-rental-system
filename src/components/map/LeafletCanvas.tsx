"use client";

import "leaflet/dist/leaflet.css";
import { memo, useEffect, useRef, useState } from "react";
import L from "leaflet";
import type { Room } from "@/lib/types";
import { formatVnd } from "@/lib/format";

export type MapStage = "STAGE_1_GLASS" | "STAGE_2_SCAN" | "STAGE_2_LIST" | "STAGE_3_DETAIL";
export type MapBasemapStyle = "street" | "satellite" | "minimal";

export interface LeafletControls {
  zoomIn: () => void;
  zoomOut: () => void;
}

export interface MapAnchor {
  lat: number;
  lng: number;
  label: string;
  isUserGps: boolean;
}

interface LeafletCanvasProps {
  rooms: Room[];
  selectedId: string | null;
  highlightedId?: string | null;
  stage: MapStage;
  mobileSheetOpen?: boolean;
  basemapStyle?: MapBasemapStyle;
  scanPulseActive?: boolean;
  isLocating: boolean;
  onSelect: (id: string) => void;
  searchAnchor: MapAnchor | null;
  hasCustomAnchor?: boolean;
  defaultCenter: [number, number];
  radiusMeters: number;
  showRadiusCircle: boolean;
  onControlsReady?: (controls: LeafletControls) => void;
}

function zoomForRadius(radiusMeters: number) {
  if (radiusMeters <= 1500) return 14;
  if (radiusMeters <= 3500) return 13;
  if (radiusMeters <= 7000) return 12;
  return 11;
}

function offsetLatLngForPanel(
  map: L.Map,
  latLng: L.LatLngExpression,
  zoom: number,
  stage: MapStage,
  mobileSheetOpen: boolean,
): L.LatLng {
  if (typeof window === "undefined") {
    return L.latLng(latLng);
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isSheetStage = stage === "STAGE_2_LIST" || stage === "STAGE_3_DETAIL";

  // Mobile (< 768px): khi Bottom Sheet đang mở, đẩy tâm xuống dưới (tăng projected.y) để ghim hiển thị gọn ở khoảng trống phía trên
  if (vw < 768) {
    if (isSheetStage && mobileSheetOpen) {
      const sheetRatio = stage === "STAGE_3_DETAIL" ? 0.32 : 0.24;
      const shiftY = Math.min(220, Math.round(vh * sheetRatio));
      const projected = map.project(latLng, zoom);
      return map.unproject(L.point(projected.x, projected.y + shiftY), zoom);
    }
    return L.latLng(latLng);
  }

  // Tablet (768..1023px): chỉ bù ngang khi panel phải đang mở
  if (vw < 1024 && isSheetStage && !mobileSheetOpen) {
    return L.latLng(latLng);
  }

  const rightPanelWidth = vw >= 1024 ? Math.min(640, vw * 0.48) : Math.min(410, vw * 0.52);
  const shiftX = Math.min(rightPanelWidth / 2, vw * 0.25);
  const projected = map.project(latLng, zoom);
  return map.unproject(L.point(projected.x + shiftX, projected.y), zoom);
}

function LeafletCanvasInner({
  rooms,
  selectedId,
  highlightedId = null,
  stage,
  mobileSheetOpen = true,
  basemapStyle = "street",
  scanPulseActive = false,
  isLocating,
  onSelect,
  searchAnchor,
  hasCustomAnchor = false,
  defaultCenter,
  radiusMeters,
  showRadiusCircle,
  onControlsReady,
}: LeafletCanvasProps) {
  const elementRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const basemapGroupRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const markerSigByIdRef = useRef<Map<string, string>>(new Map());
  const radiusLayerRef = useRef<L.Circle | null>(null);
  const locationLayerRef = useRef<L.CircleMarker | null>(null);
  const onSelectRef = useRef(onSelect);
  const onControlsReadyRef = useRef(onControlsReady);
  const initialCenterRef = useRef<L.LatLngExpression>(defaultCenter);
  const initialZoomRef = useRef<number>(zoomForRadius(radiusMeters));
  const isFirstCameraRef = useRef(true);
  const [radarPoint, setRadarPoint] = useState<{ x: number; y: number } | null>(null);

  onSelectRef.current = onSelect;
  onControlsReadyRef.current = onControlsReady;

  // Khởi tạo bản đồ Leaflet đúng ngay cấp zoom mục tiêu theo bán kính (tránh tải 2 lần tile zoom 13 rồi flyTo zoom 12)
  useEffect(() => {
    if (!elementRef.current || mapRef.current) return;
    const map = L.map(elementRef.current, {
      center: initialCenterRef.current,
      zoom: initialZoomRef.current,
      minZoom: 10,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: true,
      fadeAnimation: false,
    });

    basemapGroupRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    onControlsReadyRef.current?.({
      zoomIn: () => map.zoomIn(),
      zoomOut: () => map.zoomOut(),
    });

    const markersMap = markersByIdRef.current;
    const markerSigMap = markerSigByIdRef.current;
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 60);
    const onWindowResize = () => map.invalidateSize();
    window.addEventListener("resize", onWindowResize);

    return () => {
      window.clearTimeout(resizeTimer);
      window.removeEventListener("resize", onWindowResize);
      map.remove();
      mapRef.current = null;
      basemapGroupRef.current = null;
      markersMap.clear();
      markerSigMap.clear();
    };
  }, []);

  // Chuyển đổi 3 lớp bản đồ miễn phí hoàn toàn (không cần API key): Chi tiết phố ngõ OSM | Vệ tinh thực tế Esri | Tối giản sáng
  useEffect(() => {
    const group = basemapGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (basemapStyle === "satellite") {
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 19,
          maxNativeZoom: 18,
          detectRetina: true,
          keepBuffer: 0,
          updateWhenZooming: false,
          attribution: "Imagery &copy; Esri",
        },
      ).addTo(group);
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 19,
          maxNativeZoom: 18,
          detectRetina: true,
          keepBuffer: 0,
          updateWhenZooming: false,
          opacity: 0.9,
        },
      ).addTo(group);
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 19,
          maxNativeZoom: 18,
          detectRetina: true,
          keepBuffer: 0,
          updateWhenZooming: false,
          opacity: 0.95,
        },
      ).addTo(group);
      return;
    }

    if (basemapStyle === "minimal") {
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 19,
          maxNativeZoom: 16,
          detectRetina: true,
          keepBuffer: 0,
          updateWhenZooming: false,
          attribution: "Tiles &copy; Esri",
        },
      ).addTo(group);
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 19,
          maxNativeZoom: 16,
          detectRetina: true,
          keepBuffer: 0,
          updateWhenZooming: false,
          opacity: 0.95,
        },
      ).addTo(group);
      return;
    }

    // Mặc định "street": OpenStreetMap Standard (detectRetina: true giữ độ nét cao trên Mobile -> Best Practices 100)
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      maxNativeZoom: 19,
      detectRetina: true,
      keepBuffer: 0,
      updateWhenZooming: false,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(group);
  }, [basemapStyle]);

  // Diff marker theo room.id thay vì clearLayers() hủy/tạo lại toàn bộ DOM khi đổi bộ lọc hoặc bán kính
  const showPins = stage !== "STAGE_1_GLASS";
  useEffect(() => {
    const map = mapRef.current;
    const layer = markerLayerRef.current;
    if (!map || !layer) return;

    const markersMap = markersByIdRef.current;
    const sigMap = markerSigByIdRef.current;

    if (!showPins) {
      if (markersMap.size > 0) {
        layer.clearLayers();
        markersMap.clear();
        sigMap.clear();
      }
      return;
    }

    const prefersReducedMotion =
      typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const incomingIds = new Set(rooms.map((room) => room.id));

    // 1. Gỡ các marker đã rời khỏi vùng lọc
    markersMap.forEach((marker, id) => {
      if (!incomingIds.has(id)) {
        layer.removeLayer(marker);
        markersMap.delete(id);
        sigMap.delete(id);
      }
    });

    // 2. Giữ nguyên DOM marker không đổi; chỉ tạo mới hoặc cập nhật các phòng có thay đổi
    let newIndex = 0;
    rooms.forEach((room, index) => {
      const sig = `${room.basePrice}|${room.status}|${room.latitude}|${room.longitude}|${room.title}`;
      const existingMarker = markersMap.get(room.id);
      if (existingMarker && sigMap.get(room.id) === sig) {
        return;
      }

      const delayMs = prefersReducedMotion ? 0 : Math.min(newIndex * 30, 180);
      newIndex += 1;
      const statusSuffix =
        room.status === "RENTED" ? " (Đã thuê)" : room.status === "SOON" ? " (Sắp trống)" : "";
      const statusClass =
        room.status === "RENTED" ? " is-rented" : room.status === "SOON" ? " is-soon" : "";

      const icon = L.divIcon({
        className: "",
        html: `<div class="map-price-marker${statusClass}${prefersReducedMotion ? "" : " animate-map-pin-pop"}" style="animation-delay:${delayMs}ms" role="button" aria-label="${escapeHtml(room.title)}, ${formatVnd(room.basePrice, true)} mỗi tháng${statusSuffix}">
          <span class="map-price-marker-pill">${formatVnd(room.basePrice, true)}</span>
          <span class="map-price-marker-dot-wrap">
            <span class="map-price-marker-ping hidden"></span>
            <span class="map-price-marker-dot"></span>
          </span>
        </div>`,
        iconSize: [1, 1],
        iconAnchor: [0, 0],
      });

      if (existingMarker) {
        existingMarker.setLatLng([room.latitude, room.longitude]);
        existingMarker.setIcon(icon);
        sigMap.set(room.id, sig);
        return;
      }

      const marker = L.marker([room.latitude, room.longitude], {
        icon,
        riseOnHover: true,
        keyboard: true,
        zIndexOffset: 10 + index,
        title: `${room.title} — ${formatVnd(room.basePrice, true)}/tháng`,
      })
        .on("click", () => onSelectRef.current(room.id))
        .addTo(layer);

      markersMap.set(room.id, marker);
      sigMap.set(room.id, sig);
    });
  }, [rooms, showPins]);

  // Cập nhật trạng thái active / zIndexOffset in-place mà KHÔNG hủy DOM marker (transition mượt không nháy)
  useEffect(() => {
    if (!showPins) return;
    const activeId =
      stage === "STAGE_3_DETAIL" ? selectedId : stage === "STAGE_2_LIST" ? highlightedId : null;

    let idx = 0;
    markersByIdRef.current.forEach((marker, id) => {
      const isActive = id === activeId;
      marker.setZIndexOffset(isActive ? 1000 : 10 + idx);
      const el = marker.getElement();
      if (el) {
        const root = el.querySelector(".map-price-marker");
        const ping = el.querySelector(".map-price-marker-ping");
        if (root) root.classList.toggle("active", isActive);
        if (ping) ping.classList.toggle("hidden", !isActive);
      }
      idx += 1;
    });
  }, [stage, selectedId, highlightedId, rooms, showPins]);

  // Vòng bán kính thật theo tọa độ địa lý (nét đứt ở Stage 1, viền đen ở Stage 2 & 3)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    radiusLayerRef.current?.remove();
    locationLayerRef.current?.remove();
    radiusLayerRef.current = null;
    locationLayerRef.current = null;

    const anchor: [number, number] = searchAnchor ? [searchAnchor.lat, searchAnchor.lng] : defaultCenter;
    const isGps = Boolean(searchAnchor?.isUserGps);
    const tooltipLabel = searchAnchor
      ? searchAnchor.isUserGps
        ? "Vị trí của bạn"
        : `Tâm tìm kiếm: ${searchAnchor.label}`
      : "Tâm khu vực tìm kiếm";

    if (stage === "STAGE_1_GLASS") {
      radiusLayerRef.current = L.circle(anchor, {
        radius: radiusMeters,
        color: isGps ? "#0068ff" : "#133829",
        weight: 2,
        dashArray: "8 6",
        fillColor: isGps ? "#0068ff" : "#133829",
        fillOpacity: 0.08,
        interactive: false,
      }).addTo(map);

      locationLayerRef.current = L.circleMarker(anchor, {
        radius: 8,
        color: "#ffffff",
        weight: 3,
        fillColor: isGps ? "#0068ff" : "#133829",
        fillOpacity: 1,
      })
        .bindTooltip(tooltipLabel)
        .addTo(map);
      return;
    }

    if (showRadiusCircle || hasCustomAnchor) {
      radiusLayerRef.current = L.circle(anchor, {
        radius: radiusMeters,
        color: "#141414",
        weight: 2,
        fillColor: "#94a3b8",
        fillOpacity: 0.14,
        interactive: false,
      }).addTo(map);
    }

    if (hasCustomAnchor && searchAnchor) {
      locationLayerRef.current = L.circleMarker([searchAnchor.lat, searchAnchor.lng], {
        radius: 8,
        color: "#ffffff",
        weight: 3,
        fillColor: isGps ? "#0068ff" : "#133829",
        fillOpacity: 1,
      })
        .bindTooltip(tooltipLabel)
        .addTo(map);
    }
  }, [searchAnchor, hasCustomAnchor, defaultCenter, radiusMeters, stage, showRadiusCircle]);

  // Camera pan/zoom mượt trên Leaflet thật (bù offset ngang Desktop & bù dọc Mobile Bottom Sheet)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const anchor: [number, number] = searchAnchor
      ? [searchAnchor.lat, searchAnchor.lng]
      : rooms[0]
        ? [rooms[0].latitude, rooms[0].longitude]
        : defaultCenter;

    const firstMount = isFirstCameraRef.current;
    isFirstCameraRef.current = false;

    if (stage === "STAGE_1_GLASS") {
      const targetZoom = zoomForRadius(radiusMeters);
      const target = offsetLatLngForPanel(map, anchor, targetZoom, stage, mobileSheetOpen);
      if (firstMount) {
        map.setView(target, targetZoom, { animate: false });
      } else {
        map.flyTo(target, targetZoom, { animate: true, duration: 0.65 });
      }
    } else if (stage === "STAGE_2_SCAN" || stage === "STAGE_2_LIST") {
      const targetZoom = searchAnchor || showRadiusCircle ? zoomForRadius(radiusMeters) : 13;
      const target = offsetLatLngForPanel(map, anchor, targetZoom, stage, mobileSheetOpen);
      if (firstMount) {
        map.setView(target, targetZoom, { animate: false });
      } else {
        map.flyTo(target, targetZoom, { animate: true, duration: 0.75 });
      }
    } else if (stage === "STAGE_3_DETAIL") {
      const room = rooms.find((item) => item.id === selectedId);
      if (room) {
        const targetZoom = 15;
        const target = offsetLatLngForPanel(map, [room.latitude, room.longitude], targetZoom, stage, mobileSheetOpen);
        if (firstMount) {
          map.setView(target, targetZoom, { animate: false });
        } else {
          map.flyTo(target, targetZoom, {
            animate: true,
            duration: 0.75,
            easeLinearity: 0.22,
          });
        }
      }
    }
  }, [stage, mobileSheetOpen, selectedId, searchAnchor, radiusMeters, showRadiusCircle, rooms, defaultCenter]);

  // Chiếu tâm sóng quét radar lên tọa độ pixel thực tế của Leaflet (chạy nền không chặn danh sách)
  const showRadar = stage === "STAGE_2_SCAN" || scanPulseActive || isLocating;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showRadar) {
      setRadarPoint(null);
      return;
    }

    const updatePoint = () => {
      const anchor: [number, number] = searchAnchor ? [searchAnchor.lat, searchAnchor.lng] : defaultCenter;
      const point = map.latLngToContainerPoint(anchor);
      setRadarPoint({ x: point.x, y: point.y });
    };

    updatePoint();
    map.on("move zoom resize", updatePoint);
    return () => {
      map.off("move zoom resize", updatePoint);
    };
  }, [showRadar, searchAnchor, defaultCenter]);

  return (
    <div
      className={`relative h-full w-full origin-center transition-transform duration-[950ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        stage === "STAGE_1_GLASS" ? "scale-[1.02]" : "scale-100"
      }`}
    >
      <div ref={elementRef} className="h-full w-full" aria-label="Bản đồ vị trí các phòng trọ" />

      {showRadar && radarPoint && (
        <div
          className="pointer-events-none absolute z-[420]"
          style={{ left: `${radarPoint.x}px`, top: `${radarPoint.y}px` }}
          aria-hidden="true"
        >
          <div className="h-[380px] w-[380px] -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full border-2 border-[#133829]/55 bg-[#133829]/[0.12]" />
          <div className="absolute left-0 top-0 h-[240px] w-[240px] -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full border border-[#0068FF]/45 bg-[#0068FF]/10" />
        </div>
      )}
    </div>
  );
}

export const LeafletCanvas = memo(LeafletCanvasInner);

function escapeHtml(value: string) {
  return value.replace(
    /[&<>'"]/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "'": "&#39;",
        '"': "&quot;",
      })[character] || character,
  );
}
