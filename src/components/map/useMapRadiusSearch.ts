"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { SiteSettings } from "@/lib/types";
import type { PlaceSuggestion } from "@/lib/places";
import { haversineMeters } from "@/lib/geo";
import type { MapAnchor } from "./LeafletCanvas";
import { PRICE_OPTIONS, type NearbyRoom } from "./map-config";

interface UseMapRadiusSearchOptions {
  initialRooms: NearbyRoom[];
  initialAnchor?: MapAnchor;
  initialRadiusKm: number;
  initialQuery?: string;
  initialPrice?: string;
  initialStatus?: string;
  initialMinArea?: number;
  initialNearby?: boolean;
  settings: SiteSettings;
  serviceArea: string;
  onRoomsLoaded?: () => void;
  onPlaceAnchorSelected?: () => void;
}

export function useMapRadiusSearch({
  initialRooms,
  initialAnchor,
  initialRadiusKm,
  initialQuery,
  initialPrice = "all",
  initialStatus = "all",
  initialMinArea = 0,
  initialNearby = false,
  settings,
  serviceArea,
  onRoomsLoaded,
  onPlaceAnchorSelected,
}: UseMapRadiusSearchOptions) {
  const [useConfiguredDefault, setUseConfiguredDefault] = useState(false);

  const defaultCenter = useMemo<[number, number]>(() => {
    if (initialAnchor && !useConfiguredDefault) return [initialAnchor.lat, initialAnchor.lng];
    const hasConfiguredCenter =
      Number.isFinite(settings.defaultLatitude) &&
      Number.isFinite(settings.defaultLongitude) &&
      (settings.defaultLatitude !== 0 || settings.defaultLongitude !== 0);
    if (hasConfiguredCenter) {
      return [settings.defaultLatitude, settings.defaultLongitude];
    }
    if (initialRooms[0]) {
      return [initialRooms[0].latitude, initialRooms[0].longitude];
    }
    return [0, 0];
  }, [initialAnchor, useConfiguredDefault, settings.defaultLatitude, settings.defaultLongitude, initialRooms]);

  const defaultAnchor = useMemo<MapAnchor>(
    () =>
      !useConfiguredDefault && initialAnchor
        ? initialAnchor
        : {
            lat: defaultCenter[0],
            lng: defaultCenter[1],
            label: serviceArea || "Tâm bản đồ mặc định",
            isUserGps: false,
          },
    [initialAnchor, useConfiguredDefault, defaultCenter, serviceArea],
  );

  const [regionInput, setRegionInput] = useState(initialQuery?.trim() ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery?.trim() ?? "");
  const [price, setPrice] = useState<string>(initialPrice);
  const [statusFilter, setStatusFilter] = useState<string>(initialStatus);
  const [minArea, setMinArea] = useState<number>(initialMinArea);
  const [radiusKm, setRadiusKm] = useState(initialRadiusKm);
  const [debouncedRadiusKm, setDebouncedRadiusKm] = useState(initialRadiusKm);
  const [isLocating, setIsLocating] = useState(false);
  const [isFetchingRadius, setIsFetchingRadius] = useState(false);
  const [searchAnchor, setSearchAnchor] = useState<MapAnchor | null>(null);
  const [rooms, setRooms] = useState<NearbyRoom[]>(initialRooms);
  const isFirstFetchRef = useRef(true);
  const placeReqSeqRef = useRef(0);
  const autoLocateTriggeredRef = useRef(false);
  const onRoomsLoadedRef = useRef(onRoomsLoaded);
  onRoomsLoadedRef.current = onRoomsLoaded;

  const activeAnchor = searchAnchor ?? defaultAnchor;
  const radiusMeters = radiusKm * 1000;
  const debouncedRadiusMeters = debouncedRadiusKm * 1000;
  const biasLat = searchAnchor?.lat ?? defaultCenter[0];
  const biasLng = searchAnchor?.lng ?? defaultCenter[1];

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(regionInput.trim()), 260);
    return () => window.clearTimeout(timer);
  }, [regionInput]);

  // Debounce 180ms cho kéo slider bán kính: vòng bán kính đổi tức thì 60fps nhưng chỉ gọi API sau khi dừng tay
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedRadiusKm(radiusKm), 180);
    return () => window.clearTimeout(timer);
  }, [radiusKm]);

  // Truy vấn /api/rooms/nearby kèm AbortController: tự hủy request cũ ngay khi người dùng đổi bán kính/bộ lọc liên tiếp
  useEffect(() => {
    const hasCustomFilter = Boolean(
      searchAnchor ||
        useConfiguredDefault ||
        debouncedRadiusKm !== initialRadiusKm ||
        price !== initialPrice ||
        statusFilter !== initialStatus ||
        minArea !== initialMinArea ||
        debouncedQuery !== (initialQuery?.trim() ?? ""),
    );

    if (isFirstFetchRef.current) {
      isFirstFetchRef.current = false;
      if (!hasCustomFilter) return;
    }

    const controller = new AbortController();
    const priceOpt = PRICE_OPTIONS.find((item) => item.value === price);
    const params = new URLSearchParams({
      lat: String(activeAnchor.lat),
      lng: String(activeAnchor.lng),
      radius: String(debouncedRadiusMeters),
    });
    if (priceOpt?.min !== undefined) params.set("minPrice", String(priceOpt.min));
    if (priceOpt?.max !== undefined) params.set("maxPrice", String(priceOpt.max));
    if (minArea > 0) params.set("minArea", String(minArea));
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (debouncedQuery && (!searchAnchor || debouncedQuery !== searchAnchor.label)) {
      params.set("q", debouncedQuery);
    }

    setIsFetchingRadius(true);
    fetch(`/api/rooms/nearby?${params.toString()}`, { signal: controller.signal, cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("nearby unavailable"))))
      .then((payload: { data?: NearbyRoom[] }) => {
        setRooms(payload.data ?? []);
        onRoomsLoadedRef.current?.();
      })
      .catch((error: { name?: string }) => {
        if (error?.name === "AbortError") return;
        const fallback = initialRooms
          .map((room) => ({
            ...room,
            distanceMeters: Math.round(
              haversineMeters(activeAnchor.lat, activeAnchor.lng, room.latitude, room.longitude),
            ),
          }))
          .filter((room) => room.distanceMeters <= debouncedRadiusMeters)
          .sort((a, b) => a.distanceMeters - b.distanceMeters);
        setRooms(fallback);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsFetchingRadius(false);
      });

    return () => controller.abort();
  }, [
    activeAnchor,
    searchAnchor,
    useConfiguredDefault,
    debouncedRadiusKm,
    initialRadiusKm,
    debouncedRadiusMeters,
    price,
    initialPrice,
    statusFilter,
    initialStatus,
    minArea,
    initialMinArea,
    debouncedQuery,
    initialQuery,
    initialRooms,
  ]);

  const handleRegionInputChange = useCallback((val: string) => {
    setRegionInput(val);
    setSearchAnchor((prev) => {
      if (!prev) return null;
      if (!val.trim() || prev.isUserGps || val.trim() !== prev.label) {
        return null;
      }
      return prev;
    });
  }, []);

  const handleLocateMe = useCallback(() => {
    // Bấm lại khi đang ở chế độ GPS -> tắt định vị về tâm mặc định
    if (searchAnchor?.isUserGps) {
      setSearchAnchor(null);
      toast.info("Đã tắt định vị GPS — quay về tâm bản đồ mặc định.");
      return;
    }

    if (!navigator.geolocation) {
      toast.error("Trình duyệt không hỗ trợ định vị GPS.");
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false);
        setSearchAnchor({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          label: "Vị trí của tôi",
          isUserGps: true,
        });
        // Không ghi "Vị trí của tôi" vào ô text tìm kiếm để tránh kích hoạt /api/places/autocomplete vô ích
        setRegionInput("");
        setDebouncedQuery("");
        toast.success(`Đã định vị — đang tải phòng trong bán kính ${radiusKm} km.`);
        onPlaceAnchorSelected?.();
      },
      () => {
        setIsLocating(false);
        toast.error("Không lấy được vị trí GPS. Hãy nhập khu vực để xem gợi ý bản đồ.");
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  }, [radiusKm, searchAnchor, onPlaceAnchorSelected]);

  // Tự động kích hoạt định vị GPS 1 lần nếu người dùng bấm nút "Gần tôi" (/map?nearby=1)
  useEffect(() => {
    if (!initialNearby || autoLocateTriggeredRef.current) return;
    autoLocateTriggeredRef.current = true;
    handleLocateMe();
  }, [initialNearby, handleLocateMe]);

  const handleSelectPlaceSuggestion = useCallback(
    async (suggestion: PlaceSuggestion) => {
      const seq = ++placeReqSeqRef.current;
      let lat = suggestion.lat;
      let lng = suggestion.lng;
      let label = suggestion.mainText;

      if ((lat === null || lng === null) && suggestion.placeId) {
        try {
          const response = await fetch(`/api/places/details?placeId=${encodeURIComponent(suggestion.placeId)}`);
          if (seq !== placeReqSeqRef.current) return;
          if (response.ok) {
            const payload = (await response.json()) as {
              data?: { lat: number; lng: number; mainText?: string };
            };
            if (payload.data) {
              lat = payload.data.lat;
              lng = payload.data.lng;
              label = payload.data.mainText || suggestion.mainText;
            }
          }
        } catch {
          if (seq !== placeReqSeqRef.current) return;
        }
      }

      if (seq !== placeReqSeqRef.current) return;
      setRegionInput(label);

      if (lat !== null && lng !== null) {
        setSearchAnchor({ lat, lng, label, isUserGps: false });
        toast.success(`Đã đặt tâm bản đồ tại ${label} (${radiusKm} km).`);
        onPlaceAnchorSelected?.();
      } else {
        setSearchAnchor(null);
      }
    },
    [radiusKm, onPlaceAnchorSelected],
  );

  const clearAnchorAndQuery = useCallback(() => {
    placeReqSeqRef.current += 1;
    setRegionInput("");
    setDebouncedQuery("");
    setSearchAnchor(null);
    setUseConfiguredDefault(true);
  }, []);

  const resetAllFilters = useCallback(() => {
    clearAnchorAndQuery();
    setPrice("all");
    setStatusFilter("all");
    setMinArea(0);
    setRadiusKm(5);
    setDebouncedRadiusKm(5);
  }, [clearAnchorAndQuery]);

  return {
    defaultCenter,
    regionInput,
    handleRegionInputChange,
    price,
    setPrice,
    statusFilter,
    setStatusFilter,
    minArea,
    setMinArea,
    radiusKm,
    setRadiusKm,
    radiusMeters,
    isLocating,
    isFetchingRadius,
    searchAnchor,
    activeAnchor,
    rooms,
    biasLat,
    biasLng,
    handleLocateMe,
    handleSelectPlaceSuggestion,
    clearAnchorAndQuery,
    resetAllFilters,
  };
}
