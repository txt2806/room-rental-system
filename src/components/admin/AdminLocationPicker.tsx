"use client";

import dynamic from "next/dynamic";
import {
  CheckCircle2,
  ChevronDown,
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { PlaceDetails, PlaceSuggestion, ReverseGeocodeResult } from "@/lib/places";
import { haversineMeters } from "@/lib/geo";

const AdminLeafletMap = dynamic(
  () => import("./AdminLeafletMap").then((mod) => mod.AdminLeafletMap),
  {
    ssr: false,
    loading: () => (
      <div className="grid h-[300px] w-full place-items-center rounded-2xl border border-[#E6E3DC] bg-stone-100 text-xs font-medium text-[#59635F] sm:h-[360px]">
        Đang tải bản đồ chọn vị trí…
      </div>
    ),
  },
);

const FALLBACK_HANOI: [number, number] = [21.0285, 105.8542];

interface AdminLocationPickerProps {
  latitude: number | undefined;
  longitude: number | undefined;
  address: string;
  district: string;
  city: string;
  defaultCenter?: { latitude: number; longitude: number };
  hasConfirmedPin: boolean;
  exifSuggestion: { lat: number; lng: number; driftMeters: number | null } | null;
  errorMessage?: string;
  onCoordsChange: (lat: number, lng: number, meta?: { confirmed?: boolean }) => void;
  onApplyAddressFields: (fields: { address?: string; district?: string; city?: string }) => void;
  onDismissExif: () => void;
}

export function AdminLocationPicker({
  latitude,
  longitude,
  address,
  district,
  city,
  defaultCenter,
  hasConfirmedPin,
  exifSuggestion,
  errorMessage,
  onCoordsChange,
  onApplyAddressFields,
  onDismissExif,
}: AdminLocationPickerProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [geocodingAddress, setGeocodingAddress] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [reverseLoading, setReverseLoading] = useState(false);
  const [resolvedAddress, setResolvedAddress] = useState<ReverseGeocodeResult | null>(null);
  const [manualCoordInput, setManualCoordInput] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const skipNextFetchRef = useRef(false);
  const reverseAbortRef = useRef<AbortController | null>(null);

  const hasValidCoords =
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    (latitude !== 0 || longitude !== 0);

  const mapCenter: [number, number] = hasValidCoords
    ? [latitude, longitude]
    : defaultCenter && (defaultCenter.latitude !== 0 || defaultCenter.longitude !== 0)
      ? [defaultCenter.latitude, defaultCenter.longitude]
      : FALLBACK_HANOI;
  const [biasLat, biasLng] = mapCenter;

  const pin = hasValidCoords ? { lat: latitude, lng: longitude } : null;

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({
          q: trimmed,
          lat: String(biasLat),
          lng: String(biasLng),
        });
        const response = await fetch(`/api/places/autocomplete?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("autocomplete failed");
        const payload = (await response.json()) as { suggestions?: PlaceSuggestion[] };
        setSuggestions(payload.suggestions ?? []);
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 240);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, biasLat, biasLng]);

  const runReverseGeocode = async (lat: number, lng: number, autoFillIfEmpty = true) => {
    reverseAbortRef.current?.abort();
    const controller = new AbortController();
    reverseAbortRef.current = controller;
    setReverseLoading(true);
    try {
      const response = await fetch(`/api/admin/places/reverse?lat=${lat}&lng=${lng}`, {
        credentials: "same-origin",
        signal: controller.signal,
      });
      if (!response.ok) return;
      const payload = (await response.json()) as { data?: ReverseGeocodeResult | null };
      if (!payload.data) return;
      setResolvedAddress(payload.data);

      // Chỉ tự động điền những ô địa chỉ đang trống để không ghi đè dữ liệu Admin đã gõ tay
      if (autoFillIfEmpty) {
        const patch: { address?: string; district?: string; city?: string } = {};
        if (!address.trim() && payload.data.address) patch.address = payload.data.address;
        if (!district.trim() && payload.data.district) patch.district = payload.data.district;
        if (!city.trim() && payload.data.city) patch.city = payload.data.city;
        if (Object.keys(patch).length > 0) {
          onApplyAddressFields(patch);
        }
      }
    } catch {
      /* ignore abort / network glitch */
    } finally {
      if (!controller.signal.aborted) setReverseLoading(false);
    }
  };

  const handlePickOnMap = (lat: number, lng: number) => {
    onCoordsChange(lat, lng, { confirmed: true });
    void runReverseGeocode(lat, lng, true);
  };

  const handleSelectSuggestion = async (item: PlaceSuggestion) => {
    skipNextFetchRef.current = true;
    setResolvingId(item.id);
    try {
      let lat = item.lat;
      let lng = item.lng;
      let nextAddress = item.address || item.mainText;
      let nextDistrict = item.district;
      let nextCity = item.city;
      let displayLabel = item.fullText;

      if ((lat === null || lng === null) && item.placeId) {
        const res = await fetch(`/api/places/details?placeId=${encodeURIComponent(item.placeId)}`);
        if (res.ok) {
          const payload = (await res.json()) as { data?: PlaceDetails };
          if (payload.data) {
            lat = payload.data.lat;
            lng = payload.data.lng;
            nextAddress = payload.data.address || nextAddress;
            nextDistrict = payload.data.district || nextDistrict;
            nextCity = payload.data.city || nextCity;
            displayLabel = payload.data.formattedAddress || displayLabel;
          }
        }
      }

      if (typeof lat !== "number" || typeof lng !== "number") {
        toast.error("Không lấy được vị trí của địa điểm này. Hãy thử chọn trực tiếp trên bản đồ.");
        return;
      }

      const cleanLat = Number(lat.toFixed(6));
      const cleanLng = Number(lng.toFixed(6));
      onCoordsChange(cleanLat, cleanLng, { confirmed: true });
      setSearchQuery(displayLabel);
      setDropdownOpen(false);
      setResolvedAddress({
        address: nextAddress || "",
        district: nextDistrict || "",
        city: nextCity || "",
        displayName: displayLabel,
      });

      const patch: { address?: string; district?: string; city?: string } = {};
      if (!address.trim() && nextAddress) patch.address = nextAddress;
      if (!district.trim() && nextDistrict) patch.district = nextDistrict;
      if (!city.trim() && nextCity) patch.city = nextCity;
      if (Object.keys(patch).length > 0) {
        onApplyAddressFields(patch);
      }

      if (!nextDistrict || !nextCity) {
        void runReverseGeocode(cleanLat, cleanLng, true);
      }

      toast.success("Đã ghim vị trí theo địa chỉ đã chọn. Bạn có thể kéo ghim để chỉnh sát ngõ/số nhà.");
    } finally {
      setResolvingId(null);
    }
  };

  const handleGeocodeTypedAddress = async () => {
    const combined = [address.trim(), district.trim(), city.trim()].filter(Boolean).join(", ");
    if (combined.length < 3) {
      toast.error("Hãy nhập Địa chỉ chi tiết hoặc Quận / Huyện trước khi định vị.");
      return;
    }

    setGeocodingAddress(true);
    try {
      const params = new URLSearchParams({
        q: combined,
        lat: String(mapCenter[0]),
        lng: String(mapCenter[1]),
      });
      const response = await fetch(`/api/places/autocomplete?${params.toString()}`);
      if (!response.ok) throw new Error("Geocode failed");
      const payload = (await response.json()) as { suggestions?: PlaceSuggestion[] };
      const best = payload.suggestions?.[0];
      if (!best) {
        toast.error("Chưa tìm thấy địa chỉ này trên bản đồ. Hãy thử tìm tên đường gần nhất hoặc bấm trực tiếp lên bản đồ.");
        return;
      }

      let lat = best.lat;
      let lng = best.lng;
      if ((lat === null || lng === null) && best.placeId) {
        const res = await fetch(`/api/places/details?placeId=${encodeURIComponent(best.placeId)}`);
        if (res.ok) {
          const det = (await res.json()) as { data?: PlaceDetails };
          lat = det.data?.lat ?? null;
          lng = det.data?.lng ?? null;
        }
      }

      if (typeof lat !== "number" || typeof lng !== "number") {
        toast.error("Không xác định được ghim cho địa chỉ này. Hãy bấm chọn trực tiếp trên bản đồ.");
        return;
      }

      const cleanLat = Number(lat.toFixed(6));
      const cleanLng = Number(lng.toFixed(6));
      onCoordsChange(cleanLat, cleanLng, { confirmed: true });
      setResolvedAddress({
        address: best.address || address.trim(),
        district: best.district || district.trim(),
        city: best.city || city.trim(),
        displayName: best.fullText,
      });
      toast.success("Đã tìm thấy và ghim vị trí theo địa chỉ! Kéo nhẹ ghim nếu cần chỉnh sát số nhà.");
    } catch {
      toast.error("Lỗi kết nối khi tìm vị trí theo địa chỉ.");
    } finally {
      setGeocodingAddress(false);
    }
  };

  const handleUseCurrentGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("Trình duyệt không hỗ trợ định vị GPS.");
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        onCoordsChange(lat, lng, { confirmed: true });
        void runReverseGeocode(lat, lng, true);
        setLocatingGps(false);
        toast.success("Đã ghim theo vị trí GPS hiện tại của bạn.");
      },
      () => {
        setLocatingGps(false);
        toast.error("Không lấy được vị trí GPS (hãy cấp quyền vị trí hoặc chọn trực tiếp trên bản đồ).");
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const handleParseManualCoords = () => {
    const match = manualCoordInput.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (!match) {
      toast.error("Định dạng không đúng. Ví dụ hợp lệ: 21.0368, 105.7824");
      return;
    }
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      toast.error("Tọa độ nằm ngoài phạm vi hợp lệ.");
      return;
    }
    onCoordsChange(Number(lat.toFixed(6)), Number(lng.toFixed(6)), { confirmed: true });
    void runReverseGeocode(lat, lng, true);
    setManualCoordInput("");
    toast.success("Đã cập nhật ghim bản đồ theo tọa độ vừa dán.");
  };

  const exifDriftMeters =
    exifSuggestion && pin
      ? Math.round(haversineMeters(pin.lat, pin.lng, exifSuggestion.lat, exifSuggestion.lng))
      : exifSuggestion?.driftMeters ?? null;

  const showApplyResolvedChip =
    Boolean(resolvedAddress) &&
    Boolean(
      (resolvedAddress?.address && resolvedAddress.address !== address.trim()) ||
        (resolvedAddress?.district && resolvedAddress.district !== district.trim()) ||
        (resolvedAddress?.city && resolvedAddress.city !== city.trim()),
    );

  const showDropdown = dropdownOpen && (searching || suggestions.length > 0);

  return (
    <div className="rounded-2xl border border-[#1B5E4B]/20 bg-[#EAF4F0]/55 p-4 md:col-span-2">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1B5E4B]">
            <MapPin className="h-4 w-4" aria-hidden="true" />
            Vị trí phòng trên bản đồ (Chọn bằng địa chỉ hoặc thả ghim)
          </span>
          <p className="mt-0.5 text-xs text-[#59635F]">
            Không cần nhập tọa độ thủ công — chỉ cần tìm tên đường/ngõ hoặc bấm trực tiếp lên bản đồ, hệ thống tự lưu tọa độ chuẩn cho tìm kiếm bán kính.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={geocodingAddress}
            onClick={() => void handleGeocodeTypedAddress()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#1B5E4B]/30 bg-white px-3.5 text-xs font-semibold text-[#1B5E4B] transition-colors hover:bg-[#1B5E4B] hover:text-white disabled:opacity-60"
          >
            {geocodingAddress ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Tìm từ địa chỉ đã nhập</span>
          </button>

          <button
            type="button"
            disabled={locatingGps}
            onClick={handleUseCurrentGps}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#161B19] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1B5E4B] disabled:opacity-60"
          >
            {locatingGps ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Vị trí hiện tại</span>
          </button>
        </div>
      </div>

      {/* Thanh tìm nhanh địa chỉ / địa điểm để đưa ghim tới ngay */}
      <div ref={containerRef} className="relative mb-3">
        <div className="flex min-h-11 items-center gap-2.5 rounded-xl border border-[#D8D4CA] bg-white px-3.5 focus-within:border-[#1B5E4B]">
          {searching ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#1B5E4B]" aria-hidden="true" />
          ) : (
            <Search className="h-4 w-4 shrink-0 text-[#1B5E4B]" aria-hidden="true" />
          )}
          <input
            type="text"
            value={searchQuery}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setDropdownOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && suggestions[0]) {
                e.preventDefault();
                void handleSelectSuggestion(suggestions[0]);
              } else if (e.key === "Escape") {
                setDropdownOpen(false);
              }
            }}
            placeholder="Tìm địa chỉ, ngõ, tên đường hoặc trường học gần phòng (VD: Ngõ 68 Cầu Giấy, Hà Nội)…"
            className="w-full bg-transparent py-2.5 text-sm text-[#161B19] outline-none placeholder:text-[#59635F]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSuggestions([]);
                setDropdownOpen(false);
              }}
              aria-label="Xóa ô tìm địa chỉ"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#59635F] hover:bg-stone-100 hover:text-[#161B19]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {showDropdown && (
          <div className="absolute left-0 right-0 top-full z-[600] mt-1.5 overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white shadow-xl">
            {searching && suggestions.length === 0 ? (
              <div className="flex items-center gap-2 px-4 py-3 text-xs text-[#59635F]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1B5E4B]" aria-hidden="true" />
                <span>Đang tìm gợi ý địa chỉ…</span>
              </div>
            ) : (
              <ul className="max-h-64 divide-y divide-stone-100 overflow-y-auto p-1">
                {suggestions.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void handleSelectSuggestion(item);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[#EAF4F0]/70"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#EAF4F0] text-[#1B5E4B]">
                        {resolvingId === item.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <MapPin className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-[#161B19]">{item.mainText}</span>
                        <span className="block truncate text-xs text-[#59635F]">{item.secondaryText}</span>
                      </span>
                      {item.category && (
                        <span className="hidden shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-[#59635F] sm:inline">
                          {item.category}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Gợi ý EXIF GPS + cảnh báo lệch > 50m */}
      {exifSuggestion && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/80 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
          <span>
            Phát hiện vị trí chụp trong ảnh tải lên
            {exifDriftMeters !== null && exifDriftMeters > 50
              ? ` (lệch ${exifDriftMeters}m so với ghim hiện tại)`
              : ""}
            .
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onCoordsChange(exifSuggestion.lat, exifSuggestion.lng, { confirmed: true });
                void runReverseGeocode(exifSuggestion.lat, exifSuggestion.lng, true);
                onDismissExif();
                toast.success("Đã đưa ghim về vị trí chụp trong ảnh EXIF.");
              }}
              className="rounded-full bg-[#1B5E4B] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#144B3B]"
            >
              Đưa ghim về vị trí ảnh
            </button>
            <button
              type="button"
              onClick={onDismissExif}
              className="rounded-full px-2 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              Bỏ qua
            </button>
          </div>
        </div>
      )}

      {/* Bản đồ Leaflet tương tác bấm chọn & kéo ghim */}
      <AdminLeafletMap center={mapCenter} pin={pin} onPickPosition={handlePickOnMap} />

      {/* Thanh trạng thái vị trí gọn gàng thay thế cho 2 ô nhập vĩ độ/kinh độ */}
      <div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-[#E6E3DC] bg-white px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          {hasValidCoords ? (
            <div className="flex items-start gap-2">
              <CheckCircle2
                className={`mt-0.5 h-4 w-4 shrink-0 ${hasConfirmedPin ? "text-[#1B5E4B]" : "text-amber-600"}`}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#161B19]">
                  {hasConfirmedPin
                    ? "Đã ghim vị trí phòng trên bản đồ"
                    : "Đang hiển thị tâm khu vực mặc định — hãy tìm địa chỉ hoặc bấm lên bản đồ để ghim chính xác"}
                </p>
                <p className="mt-0.5 truncate text-xs text-[#59635F]">
                  {reverseLoading
                    ? "Đang nhận diện địa chỉ tại ghim…"
                    : resolvedAddress?.displayName ||
                      ([address, district, city].filter(Boolean).join(", ") || "Vị trí ghim hiện tại")}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs font-semibold text-amber-800">
              Chưa có ghim vị trí — hãy tìm địa chỉ ở ô trên hoặc bấm trực tiếp vào bản đồ.
            </p>
          )}
        </div>

        {hasValidCoords && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-[#F8F7F4] px-2.5 py-1 font-mono text-[11px] text-[#59635F]">
              {latitude.toFixed(5)}, {longitude.toFixed(5)}
            </span>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#1B5E4B] hover:underline"
            >
              Mở Google Maps <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        )}
      </div>

      {/* Gợi ý 1 chạm cập nhật ô Địa chỉ / Quận / Thành phố khi Admin di chuyển ghim */}
      {showApplyResolvedChip && resolvedAddress && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1B5E4B]/20 bg-white px-3.5 py-2 text-xs">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-[#161B19]">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#1B5E4B]" aria-hidden="true" />
            <span className="truncate">
              Gợi ý địa chỉ tại ghim: <strong>{resolvedAddress.displayName}</strong>
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              onApplyAddressFields({
                address: resolvedAddress.address || undefined,
                district: resolvedAddress.district || undefined,
                city: resolvedAddress.city || undefined,
              });
              toast.success("Đã cập nhật ô địa chỉ theo vị trí ghim.");
            }}
            className="shrink-0 rounded-full bg-[#EAF4F0] px-3 py-1 font-bold text-[#1B5E4B] transition-colors hover:bg-[#1B5E4B] hover:text-white"
          >
            Điền vào ô địa chỉ
          </button>
        </div>
      )}

      {errorMessage && <p className="mt-2 text-xs font-semibold text-red-700">{errorMessage}</p>}

      {/* Tùy chọn nâng cao thu gọn: chỉ mở khi muốn dán nhanh tọa độ copy từ Google Maps */}
      <details className="mt-3 text-xs text-[#59635F]">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-semibold text-[#59635F] hover:text-[#161B19]">
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          Tùy chọn nâng cao: dán tọa độ từ Google Maps (nếu có)
        </summary>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={manualCoordInput}
            onChange={(e) => setManualCoordInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleParseManualCoords();
              }
            }}
            placeholder="Dán dạng: 21.0368, 105.7824"
            className="min-h-9 min-w-[220px] flex-1 rounded-xl border border-[#E6E3DC] bg-white px-3 text-xs text-[#161B19] outline-none focus:border-[#1B5E4B]"
          />
          <button
            type="button"
            onClick={handleParseManualCoords}
            className="min-h-9 rounded-full border border-[#1B5E4B]/30 bg-white px-3.5 text-xs font-semibold text-[#1B5E4B] hover:bg-[#1B5E4B] hover:text-white"
          >
            Đặt ghim
          </button>
        </div>
      </details>
    </div>
  );
}
