"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { Layers, Minus, Plus } from "lucide-react";

interface AdminLeafletMapProps {
  center: [number, number];
  pin: { lat: number; lng: number } | null;
  zoom?: number;
  onPickPosition: (lat: number, lng: number) => void;
}

function createAdminPinIcon(): L.DivIcon {
  return L.divIcon({
    className: "admin-pin-marker",
    html: `<div style="position:relative;width:36px;height:44px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 6px 12px rgba(22,27,25,0.35));">
      <svg width="36" height="44" viewBox="0 0 36 44" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M18 2C9.716 2 3 8.716 3 17C3 27.5 18 42 18 42C18 42 33 27.5 33 17C33 8.716 26.284 2 18 2Z" fill="#1B5E4B" stroke="#FFFFFF" stroke-width="2.5"/>
        <circle cx="18" cy="16.5" r="5.5" fill="#FFFFFF"/>
      </svg>
    </div>`,
    iconSize: [36, 44],
    iconAnchor: [18, 42],
  });
}

export function AdminLeafletMap({ center, pin, zoom = 16, onPickPosition }: AdminLeafletMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const basemapGroupRef = useRef<L.LayerGroup | null>(null);
  const onPickRef = useRef(onPickPosition);
  onPickRef.current = onPickPosition;

  const [basemap, setBasemap] = useState<"street" | "satellite">("street");

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const initialCenter: [number, number] = pin ? [pin.lat, pin.lng] : center;
    const map = L.map(el, {
      center: initialCenter,
      zoom: pin ? Math.max(zoom, 16) : Math.min(zoom, 13),
      zoomControl: false,
      attributionControl: false,
    });

    const basemapGroup = L.layerGroup().addTo(map);
    basemapGroupRef.current = basemapGroup;

    map.on("click", (event: L.LeafletMouseEvent) => {
      const lat = Number(event.latlng.lat.toFixed(6));
      const lng = Number(event.latlng.lng.toFixed(6));
      onPickRef.current(lat, lng);
    });

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      basemapGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cập nhật lớp nền Bản đồ phố / Vệ tinh
  useEffect(() => {
    const group = basemapGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (basemap === "satellite") {
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        { maxZoom: 19, maxNativeZoom: 18, detectRetina: true },
      ).addTo(group);
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
        { maxZoom: 19, maxNativeZoom: 18, detectRetina: true, opacity: 0.9 },
      ).addTo(group);
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
        { maxZoom: 19, maxNativeZoom: 18, detectRetina: true, opacity: 0.95 },
      ).addTo(group);
      return;
    }

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      maxNativeZoom: 19,
      detectRetina: true,
    }).addTo(group);
  }, [basemap]);

  // Đồng bộ vị trí ghim kéo thả + di chuyển bản đồ mượt
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!pin) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }

    const latLng: [number, number] = [pin.lat, pin.lng];

    if (!markerRef.current) {
      const marker = L.marker(latLng, {
        icon: createAdminPinIcon(),
        draggable: true,
        autoPan: true,
      }).addTo(map);

      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        onPickRef.current(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });

      markerRef.current = marker;
    } else {
      const current = markerRef.current.getLatLng();
      if (Math.abs(current.lat - pin.lat) > 1e-6 || Math.abs(current.lng - pin.lng) > 1e-6) {
        markerRef.current.setLatLng(latLng);
      }
    }

    const currentCenter = map.getCenter();
    const dist = map.distance(currentCenter, latLng);
    if (dist > 30) {
      map.flyTo(latLng, Math.max(map.getZoom(), 16), { duration: 0.55 });
    }
  }, [pin]);

  return (
    <div className="relative h-[300px] w-full overflow-hidden rounded-2xl border border-[#E6E3DC] bg-stone-100 sm:h-[360px]">
      <div ref={containerRef} className="h-full w-full cursor-crosshair" />

      {/* Gợi ý thao tác nổi góc trên trái */}
      <div className="pointer-events-none absolute left-3 top-3 z-[400] max-w-[calc(100%-120px)] rounded-full border border-white/80 bg-white/92 px-3 py-1.5 text-[11px] font-semibold text-[#161B19] shadow-sm backdrop-blur-md">
        Bấm lên bản đồ hoặc kéo ghim xanh để đặt đúng nhà trọ
      </div>

      {/* Nút đổi bản đồ phố / vệ tinh & zoom */}
      <div className="absolute right-3 top-3 z-[400] flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => setBasemap((prev) => (prev === "street" ? "satellite" : "street"))}
          title={basemap === "street" ? "Chuyển sang ảnh vệ tinh" : "Chuyển sang bản đồ đường phố"}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[#E6E3DC] bg-white/95 px-2.5 text-xs font-semibold text-[#161B19] shadow-sm backdrop-blur-md transition-colors hover:border-[#1B5E4B] hover:text-[#1B5E4B]"
        >
          <Layers className="h-3.5 w-3.5 text-[#1B5E4B]" aria-hidden="true" />
          <span>{basemap === "street" ? "Vệ tinh" : "Đường phố"}</span>
        </button>

        <div className="flex flex-col overflow-hidden rounded-xl border border-[#E6E3DC] bg-white/95 shadow-sm backdrop-blur-md">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Phóng to bản đồ"
            className="grid h-9 w-9 place-items-center text-[#161B19] transition-colors hover:bg-[#EAF4F0] hover:text-[#1B5E4B]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="h-px bg-[#E6E3DC]" />
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Thu nhỏ bản đồ"
            className="grid h-9 w-9 place-items-center text-[#161B19] transition-colors hover:bg-[#EAF4F0] hover:text-[#1B5E4B]"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
