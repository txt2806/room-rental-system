"use client";

import dynamic from "next/dynamic";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SiteSettings } from "@/lib/types";
import type { FaqItem } from "@/lib/seo";
import { useSavedRooms } from "@/components/public/SavedProvider";
import type { LeafletControls, MapAnchor, MapBasemapStyle, MapStage } from "./LeafletCanvas";
import { INITIAL_REVEALED_COUNT, type NearbyRoom, type SwapTransitionState } from "./map-config";
import { MapFloatingFilterBar } from "./MapFloatingFilterBar";
import { MapGlassSearchStage } from "./MapGlassSearchStage";
import { MapRoomDetailPanel, MapSwapFlipOverlay } from "./MapRoomDetailPanel";
import { MapRoomListPanel } from "./MapRoomListPanel";
import { MapToolbarControls } from "./MapToolbarControls";
import { useMapRadiusSearch } from "./useMapRadiusSearch";

// Chỉ tải sớm chunk Leaflet trên màn hình lớn (Desktop) nơi bản đồ hiển thị trực tiếp bên trái Stage 1
const loadLeafletCanvas = () => import("./LeafletCanvas").then((mod) => mod.LeafletCanvas);
if (typeof window !== "undefined" && window.innerWidth >= 640) {
  void loadLeafletCanvas();
}

const LeafletCanvas = dynamic(loadLeafletCanvas, {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-[#eaedf0] text-sm font-medium text-stone-500">
      Đang mở bản đồ…
    </div>
  ),
});

export function MapExperience({
  initialRooms,
  initialAnchor,
  initialRadiusKm = 5,
  settings,
  serviceArea = "",
  faqItems = [],
  initialSelectedId,
  initialQuery,
  initialPrice = "all",
  initialStatus = "all",
  initialMinArea = 0,
  initialNearby = false,
  initialHasExplicitCoords = false,
}: {
  initialRooms: NearbyRoom[];
  initialAnchor?: MapAnchor;
  initialRadiusKm?: number;
  settings: SiteSettings;
  serviceArea?: string;
  faqItems?: FaqItem[];
  initialSelectedId?: string;
  initialQuery?: string;
  initialPrice?: string;
  initialStatus?: string;
  initialMinArea?: number;
  initialNearby?: boolean;
  initialHasExplicitCoords?: boolean;
}) {
  const { savedIds, toggleSaved } = useSavedRooms();

  const hasInitialRoom = Boolean(initialSelectedId && initialRooms.some((room) => room.id === initialSelectedId));
  const hasInitialListIntent = Boolean(
    initialQuery?.trim() ||
      initialNearby ||
      initialHasExplicitCoords ||
      initialPrice !== "all" ||
      initialStatus !== "all" ||
      initialMinArea > 0,
  );

  const [stage, setStage] = useState<MapStage>(
    hasInitialRoom ? "STAGE_3_DETAIL" : hasInitialListIntent ? "STAGE_2_LIST" : "STAGE_1_GLASS",
  );
  // Điều khiển đóng/mở bottom sheet & side panel trên Mobile / Tablet / màn xoay ngang
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(true);
  // Trên Mobile khi Stage 1 Liquid Glass che toàn màn hình, chỉ mount Leaflet khi người dùng bắt đầu tương tác/quét; Desktop luôn mount ngay
  const [mapReady, setMapReady] = useState<boolean>(hasInitialRoom || hasInitialListIntent);
  const [scanPulseActive, setScanPulseActive] = useState(false);
  const [basemapStyle, setBasemapStyle] = useState<MapBasemapStyle>("street");
  const [openPillMenu, setOpenPillMenu] = useState<"radius" | "area" | null>(null);
  const filterBarRef = useRef<HTMLDivElement>(null);

  // Stage 2: Load 5 phòng đầu + mở thêm +4 phòng mượt qua IntersectionObserver sentinel (KHÔNG ép scrollTo)
  const [revealedCount, setRevealedCount] = useState(INITIAL_REVEALED_COUNT);
  const [scrollHighlightedId, setScrollHighlightedId] = useState<string | null>(null);
  const listScrollRef = useRef<HTMLDivElement>(null);
  const listCardRefs = useRef<Record<string, HTMLElement | null>>({});
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);
  const scrollSyncRafRef = useRef<number | null>(null);

  // Stage 3: Chọn phòng + Zero-Delay Interruptible 0ms GPU FLIP + Sliding Border
  const [selectedId, setSelectedId] = useState<string>(
    hasInitialRoom ? initialSelectedId! : (initialRooms[0]?.id ?? ""),
  );
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [swapTransition, setSwapTransition] = useState<SwapTransitionState | null>(null);
  const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [borderRect, setBorderRect] = useState({ left: 0, width: 0, height: 0, ready: false });

  const rightPanelInnerRef = useRef<HTMLDivElement>(null);
  const heroCardRef = useRef<HTMLDivElement>(null);
  const bottomScrollRef = useRef<HTMLDivElement>(null);
  const bottomTrackRef = useRef<HTMLDivElement>(null);
  const bottomCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const leafletControlsRef = useRef<LeafletControls | null>(null);

  const triggerNonBlockingRadarPulse = useCallback(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setScanPulseActive(false);
      return;
    }
    if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
    setScanPulseActive(true);
    scanTimerRef.current = setTimeout(() => setScanPulseActive(false), 520);
  }, []);

  const handleRoomsLoaded = useCallback(() => {
    setRevealedCount(INITIAL_REVEALED_COUNT);
  }, []);

  const handlePlaceAnchorSelected = useCallback(() => {
    setMapReady(true);
    setMobileSheetOpen(true);
    setStage((current) => {
      if (current !== "STAGE_1_GLASS") {
        triggerNonBlockingRadarPulse();
      }
      return "STAGE_2_LIST";
    });
  }, [triggerNonBlockingRadarPulse]);

  const search = useMapRadiusSearch({
    initialRooms,
    initialAnchor,
    initialRadiusKm,
    initialQuery,
    initialPrice,
    initialStatus,
    initialMinArea,
    initialNearby,
    settings,
    serviceArea,
    onRoomsLoaded: handleRoomsLoaded,
    onPlaceAnchorSelected: handlePlaceAnchorSelected,
  });

  const { rooms } = search;

  const selectedProperty = useMemo(
    () => rooms.find((p) => p.id === selectedId) || rooms[0] || null,
    [rooms, selectedId],
  );
  const activeSelectedId = selectedProperty?.id ?? null;

  // Đồng bộ URL /map?... qua history.replaceState để nút Back / chia sẻ giữ đúng trạng thái phòng, bán kính & bộ lọc
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (search.regionInput.trim()) params.set("q", search.regionInput.trim());
    if (search.price !== "all") params.set("price", search.price);
    if (search.statusFilter !== "all") params.set("status", search.statusFilter);
    if (search.minArea > 0) params.set("minArea", String(search.minArea));
    if (search.radiusKm !== 5) params.set("radius", String(search.radiusKm));
    if (search.searchAnchor && !search.searchAnchor.isUserGps) {
      params.set("lat", search.searchAnchor.lat.toFixed(5));
      params.set("lng", search.searchAnchor.lng.toFixed(5));
    }
    if (stage === "STAGE_3_DETAIL" && activeSelectedId) {
      params.set("room", activeSelectedId);
    }
    const qs = params.toString();
    const targetUrl = qs ? `/map?${qs}` : "/map";
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (currentUrl !== targetUrl) {
      window.history.replaceState(null, "", targetUrl);
    }
  }, [
    search.regionInput,
    search.price,
    search.statusFilter,
    search.minArea,
    search.radiusKm,
    search.searchAnchor,
    stage,
    activeSelectedId,
  ]);

  useEffect(() => {
    if (mapReady) return;
    if (stage !== "STAGE_1_GLASS" || window.innerWidth >= 640) {
      setMapReady(true);
    }
  }, [mapReady, stage]);

  useEffect(() => {
    return () => {
      if (swapTimerRef.current) clearTimeout(swapTimerRef.current);
      if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!openPillMenu) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!filterBarRef.current?.contains(event.target as Node)) {
        setOpenPillMenu(null);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [openPillMenu]);

  // Sliding Border Indicator theo offsetLeft / offsetWidth / offsetHeight của thẻ đang chọn
  const updateSlidingBorderPosition = useCallback(() => {
    if (stage !== "STAGE_3_DETAIL" || !activeSelectedId) return;
    const activeCardEl = bottomCardRefs.current[activeSelectedId];
    if (activeCardEl) {
      setBorderRect({
        left: activeCardEl.offsetLeft,
        width: activeCardEl.offsetWidth,
        height: activeCardEl.offsetHeight,
        ready: true,
      });
    } else {
      setBorderRect((prev) => (prev.ready ? { ...prev, ready: false } : prev));
    }
  }, [stage, activeSelectedId]);

  useEffect(() => {
    if (stage !== "STAGE_3_DETAIL" || !activeSelectedId) return;
    updateSlidingBorderPosition();
    const activeCardEl = bottomCardRefs.current[activeSelectedId];
    const scrollContainer = bottomScrollRef.current;
    if (activeCardEl && scrollContainer) {
      const cardLeft = activeCardEl.offsetLeft;
      const cardRight = cardLeft + activeCardEl.offsetWidth;
      const viewLeft = scrollContainer.scrollLeft;
      const viewRight = viewLeft + scrollContainer.clientWidth;

      if (cardLeft < viewLeft + 12) {
        scrollContainer.scrollTo({ left: Math.max(0, cardLeft - 16), behavior: "smooth" });
      } else if (cardRight > viewRight - 12) {
        scrollContainer.scrollTo({
          left: cardRight - scrollContainer.clientWidth + 16,
          behavior: "smooth",
        });
      }
    }
    const raf = requestAnimationFrame(updateSlidingBorderPosition);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && bottomTrackRef.current) {
      observer = new ResizeObserver(() => updateSlidingBorderPosition());
      observer.observe(bottomTrackRef.current);
    }
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [stage, activeSelectedId, rooms.length, updateSlidingBorderPosition]);

  useEffect(() => {
    window.addEventListener("resize", updateSlidingBorderPosition);
    return () => window.removeEventListener("resize", updateSlidingBorderPosition);
  }, [updateSlidingBorderPosition]);

  // Sentinel IntersectionObserver: tự động nạp thêm +4 thẻ khi người dùng cuộn chạm đáy danh sách (không ép scrollTo)
  useEffect(() => {
    const root = listScrollRef.current;
    const sentinel = loadMoreSentinelRef.current;
    if (
      stage !== "STAGE_2_LIST" ||
      !root ||
      !sentinel ||
      revealedCount >= rooms.length ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRevealedCount((prev) => Math.min(rooms.length, prev + 4));
        }
      },
      { root, rootMargin: "120px 0px" },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [stage, revealedCount, rooms.length]);

  // Đồng bộ thẻ đang cuộn trong danh sách với ghim bản đồ
  useEffect(() => {
    const root = listScrollRef.current;
    if (stage !== "STAGE_2_LIST" || !root || typeof IntersectionObserver === "undefined") {
      setScrollHighlightedId(null);
      return;
    }

    const ratios = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const roomId = entry.target.getAttribute("data-room-id");
          if (!roomId) continue;
          if (entry.isIntersecting) ratios.set(roomId, entry.intersectionRatio);
          else ratios.delete(roomId);
        }

        if (scrollSyncRafRef.current !== null) cancelAnimationFrame(scrollSyncRafRef.current);
        scrollSyncRafRef.current = requestAnimationFrame(() => {
          let bestId: string | null = null;
          let bestRatio = 0;
          ratios.forEach((ratio, id) => {
            if (ratio > bestRatio) {
              bestRatio = ratio;
              bestId = id;
            }
          });
          setScrollHighlightedId(bestId);
        });
      },
      { root, threshold: [0.25, 0.55, 0.85], rootMargin: "-12% 0px -35% 0px" },
    );

    const visibleIds = rooms.slice(0, revealedCount).map((room) => room.id);
    for (const id of visibleIds) {
      const node = listCardRefs.current[id];
      if (node) observer.observe(node);
    }

    return () => {
      observer.disconnect();
      if (scrollSyncRafRef.current !== null) {
        cancelAnimationFrame(scrollSyncRafRef.current);
        scrollSyncRafRef.current = null;
      }
    };
  }, [stage, rooms, revealedCount]);

  const handleSearchRadius = useCallback(() => {
    setMapReady(true);
    setOpenPillMenu(null);
    setRevealedCount(INITIAL_REVEALED_COUNT);
    setMobileSheetOpen(true);
    setStage("STAGE_2_LIST");
    triggerNonBlockingRadarPulse();
  }, [triggerNonBlockingRadarPulse]);

  // Zero-Delay Interruptible FLIP giữa thẻ dải dưới và Hero Detail
  const handleSelectProperty = useCallback(
    (targetId: string) => {
      setOpenPillMenu(null);
      setMobileSheetOpen(true);

      if (stage !== "STAGE_3_DETAIL") {
        setSelectedId(targetId);
        setActiveImageIdx(0);
        setStage("STAGE_3_DETAIL");
        return;
      }

      const currentId = activeSelectedId ?? selectedId;
      if (targetId === currentId) return;

      if (swapTimerRef.current) clearTimeout(swapTimerRef.current);

      const incomingProp = rooms.find((p) => p.id === targetId);
      const outgoingProp = rooms.find((p) => p.id === currentId);
      const panelEl = rightPanelInnerRef.current;
      const heroEl = heroCardRef.current;
      const fromCardEl = bottomCardRefs.current[targetId];
      const toCardEl = bottomCardRefs.current[currentId];

      setSelectedId(targetId);
      setActiveImageIdx(0);

      if (panelEl && heroEl && fromCardEl && toCardEl && incomingProp && outgoingProp) {
        const panelBox = panelEl.getBoundingClientRect();
        const heroBox = heroEl.getBoundingClientRect();
        const fromBox = fromCardEl.getBoundingClientRect();
        const toBox = toCardEl.getBoundingClientRect();

        setSwapTransition({
          animKey: `${targetId}-${performance.now()}`,
          incomingProp,
          outgoingProp,
          heroRel: {
            top: heroBox.top - panelBox.top,
            left: heroBox.left - panelBox.left,
            width: heroBox.width,
            height: heroBox.height,
          },
          fromRel: {
            top: fromBox.top - panelBox.top,
            left: fromBox.left - panelBox.left,
            width: fromBox.width,
            height: fromBox.height,
          },
          toRel: {
            top: toBox.top - panelBox.top,
            left: toBox.left - panelBox.left,
            width: toBox.width,
            height: toBox.height,
          },
        });

        swapTimerRef.current = setTimeout(() => setSwapTransition(null), 420);
      } else {
        setSwapTransition(null);
      }
    },
    [stage, activeSelectedId, selectedId, rooms],
  );

  const handleResetAllFilters = useCallback(() => {
    search.resetAllFilters();
    setOpenPillMenu(null);
  }, [search]);

  const handleControlsReady = useCallback((controls: LeafletControls) => {
    leafletControlsRef.current = controls;
  }, []);

  const handleBackToList = useCallback(() => {
    setMobileSheetOpen(true);
    setStage("STAGE_2_LIST");
  }, []);
  const handleOpenGlassStage = useCallback(() => {
    setStage("STAGE_1_GLASS");
  }, []);

  const isSheetStage = stage === "STAGE_2_LIST" || stage === "STAGE_3_DETAIL";
  const roomsListHref = useMemo(() => {
    const params = new URLSearchParams();
    if (search.regionInput.trim()) params.set("q", search.regionInput.trim());
    if (search.price !== "all") params.set("price", search.price);
    if (search.statusFilter !== "all") params.set("status", search.statusFilter.toLowerCase());
    const qs = params.toString();
    return qs ? `/rooms?${qs}` : "/rooms";
  }, [search.regionInput, search.price, search.statusFilter]);

  return (
    <main
      id="main-content"
      className="relative h-[calc(100dvh-60px)] w-full select-none overflow-hidden bg-[#eaedf0] sm:h-[calc(100dvh-64px)] lg:h-[calc(100dvh-74px)]"
    >
      <h1 className="sr-only">Bản đồ tìm phòng trọ {settings.brandName || "HT Apartment"}</h1>

      {/* 1. Lớp bản đồ Leaflet tương tác */}
      <div className="absolute inset-0">
        {mapReady ? (
          <LeafletCanvas
            rooms={rooms}
            selectedId={activeSelectedId}
            highlightedId={scrollHighlightedId}
            stage={stage}
            mobileSheetOpen={mobileSheetOpen}
            basemapStyle={basemapStyle}
            scanPulseActive={scanPulseActive}
            isLocating={search.isLocating}
            onSelect={handleSelectProperty}
            searchAnchor={search.activeAnchor}
            hasCustomAnchor={Boolean(search.searchAnchor)}
            defaultCenter={search.defaultCenter}
            radiusMeters={search.radiusMeters}
            showRadiusCircle={true}
            onControlsReady={handleControlsReady}
          />
        ) : (
          <div
            aria-hidden="true"
            className="h-full w-full bg-[radial-gradient(circle_at_30%_25%,rgba(27,94,75,0.12),transparent_55%),linear-gradient(180deg,#eef1ef_0%,#e4e8e5_100%)]"
          />
        )}
      </div>

      {/* 2. Stage 1: Form tìm kiếm Liquid Glass */}
      <MapGlassSearchStage
        visible={stage === "STAGE_1_GLASS"}
        regionInput={search.regionInput}
        onRegionInputChange={search.handleRegionInputChange}
        onSelectPlaceSuggestion={search.handleSelectPlaceSuggestion}
        onClearAnchor={search.clearAnchorAndQuery}
        onSearchRadius={handleSearchRadius}
        biasLat={search.biasLat}
        biasLng={search.biasLng}
        serviceArea={serviceArea}
        onLocateMe={search.handleLocateMe}
        isLocating={search.isLocating}
        isLocated={Boolean(search.searchAnchor?.isUserGps)}
        hasAnchor={Boolean(search.searchAnchor)}
        activeAnchor={search.activeAnchor}
        radiusKm={search.radiusKm}
        onRadiusKmChange={search.setRadiusKm}
        statusFilter={search.statusFilter}
        onStatusFilterChange={search.setStatusFilter}
        price={search.price}
        onPriceChange={search.setPrice}
        roomsCount={rooms.length}
        faqItems={faqItems}
      />

      {/* 3. Stage 2 & 3: Thanh bộ lọc nổi góc trái + gợi ý địa điểm */}
      <MapFloatingFilterBar
        visible={stage !== "STAGE_1_GLASS"}
        filterBarRef={filterBarRef}
        statusFilter={search.statusFilter}
        onStatusFilterChange={search.setStatusFilter}
        price={search.price}
        onPriceChange={search.setPrice}
        radiusKm={search.radiusKm}
        onRadiusKmChange={search.setRadiusKm}
        minArea={search.minArea}
        onMinAreaChange={search.setMinArea}
        openPillMenu={openPillMenu}
        onTogglePillMenu={setOpenPillMenu}
        onOpenGlassStage={handleOpenGlassStage}
        regionInput={search.regionInput}
        onRegionInputChange={search.handleRegionInputChange}
        onSelectPlaceSuggestion={search.handleSelectPlaceSuggestion}
        onClearAnchor={search.clearAnchorAndQuery}
        biasLat={search.biasLat}
        biasLng={search.biasLng}
        serviceArea={serviceArea}
        hasAnchor={Boolean(search.searchAnchor)}
      />

      {/* 4. Cụm công cụ bản đồ (hướng dẫn, chuyển lớp, vẽ bán kính, GPS, zoom) */}
      <MapToolbarControls
        faqItems={faqItems}
        radiusKm={search.radiusKm}
        roomsCount={rooms.length}
        activeAnchor={search.activeAnchor}
        roomsListHref={roomsListHref}
        basemapStyle={basemapStyle}
        onChangeBasemap={setBasemapStyle}
        onOpenGlassStage={handleOpenGlassStage}
        onLocateMe={search.handleLocateMe}
        isLocating={search.isLocating}
        isUserGps={Boolean(search.searchAnchor?.isUserGps)}
        onZoomIn={() => leafletControlsRef.current?.zoomIn()}
        onZoomOut={() => leafletControlsRef.current?.zoomOut()}
      />

      {/* 5. Nút nổi mở lại Bottom Sheet / Panel khi người dùng thu gọn trên Mobile, Tablet hoặc xoay ngang */}
      {isSheetStage && !mobileSheetOpen && (
        <div className="pointer-events-none fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-[580] flex justify-center lg:hidden">
          <button
            type="button"
            data-map-sheet-reopen="true"
            onClick={() => setMobileSheetOpen(true)}
            className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-[#161B19] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_14px_34px_rgba(22,27,25,0.34)] transition-transform active:scale-95"
          >
            <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {stage === "STAGE_3_DETAIL" && selectedProperty
                ? `Mở phòng ${selectedProperty.code} · Liên hệ`
                : `Mở danh sách (${rooms.length} phòng)`}
            </span>
          </button>
        </div>
      )}

      {/* 6. Panel bên phải (Desktop/Tablet) / Bottom Sheet (Mobile) */}
      <div
        data-map-sheet-open={isSheetStage && mobileSheetOpen ? "true" : "false"}
        className={`absolute inset-x-2.5 bottom-[max(10px,env(safe-area-inset-bottom))] top-auto z-[600] ${
          stage === "STAGE_3_DETAIL" ? "h-[min(74dvh,560px)]" : "h-[min(62dvh,520px)]"
        } transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:inset-x-auto md:bottom-3 md:right-3 md:top-3 md:h-auto md:max-h-none md:w-[min(410px,52vw)] lg:bottom-4 lg:right-4 lg:top-4 lg:w-[min(640px,48vw)] ${
          !isSheetStage
            ? "pointer-events-none translate-y-[115%] opacity-0 md:translate-x-[115%] md:translate-y-0"
            : mobileSheetOpen
              ? "pointer-events-auto translate-y-0 opacity-100 md:translate-x-0"
              : "pointer-events-none translate-y-[115%] opacity-0 md:translate-x-[115%] md:translate-y-0 lg:pointer-events-auto lg:translate-x-0 lg:translate-y-0 lg:opacity-100"
        }`}
      >
        <div
          ref={rightPanelInnerRef}
          className="relative flex h-full w-full flex-col overflow-hidden rounded-[22px] border border-white bg-white/95 p-3 shadow-[0_20px_60px_rgba(0,0,0,0.14)] backdrop-blur-xl sm:rounded-[24px] sm:p-4 lg:p-5"
        >
          {/* Thanh kéo & nút thu gọn Bottom Sheet / Panel trên Mobile, Tablet và màn xoay ngang */}
          <div className="mb-1.5 flex shrink-0 items-center justify-between gap-2 border-b border-stone-100 pb-1 lg:hidden">
            <span className="h-1.5 w-10 rounded-full bg-stone-300" aria-hidden="true" />
            <button
              type="button"
              data-map-sheet-close="true"
              onClick={() => setMobileSheetOpen(false)}
              className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-xs font-semibold text-[#59635F] transition-colors hover:bg-stone-100 hover:text-[#161B19]"
            >
              <span>Thu gọn</span>
              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-hidden">
            {stage === "STAGE_2_LIST" && (
              <MapRoomListPanel
                rooms={rooms}
                revealedCount={revealedCount}
                onRevealMore={() => setRevealedCount((prev) => Math.min(rooms.length, prev + 4))}
                isFetchingRadius={search.isFetchingRadius}
                radiusKm={search.radiusKm}
                activeAnchor={search.activeAnchor}
                onExpandRadius={() => search.setRadiusKm((prev) => Math.min(15, prev + 3))}
                onResetAllFilters={handleResetAllFilters}
                onSelectRoom={handleSelectProperty}
                savedIds={savedIds}
                onToggleSaved={toggleSaved}
                listScrollRef={listScrollRef}
                listCardRefs={listCardRefs}
                loadMoreSentinelRef={loadMoreSentinelRef}
              />
            )}

            {stage === "STAGE_3_DETAIL" && (
              <MapRoomDetailPanel
                rooms={rooms}
                selectedProperty={selectedProperty}
                settings={settings}
                activeImageIdx={activeImageIdx}
                onChangeImageIdx={setActiveImageIdx}
                onBackToList={handleBackToList}
                onSelectRoom={handleSelectProperty}
                onResetAllFilters={handleResetAllFilters}
                savedIds={savedIds}
                onToggleSaved={toggleSaved}
                swapTransition={swapTransition}
                borderRect={borderRect}
                heroCardRef={heroCardRef}
                bottomScrollRef={bottomScrollRef}
                bottomTrackRef={bottomTrackRef}
                bottomCardRefs={bottomCardRefs}
              />
            )}
          </div>

          <MapSwapFlipOverlay swapTransition={swapTransition} settings={settings} />
        </div>
      </div>
    </main>
  );
}
