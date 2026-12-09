"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Heart, MapPin, Maximize2, Navigation, Trash2, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import type { Room, RoomStatus } from "@/lib/types";
import { formatVnd } from "@/lib/format";

interface SavedRoomSnapshot {
  id: string;
  code: string;
  slug: string;
  title: string;
  district: string;
  address?: string;
  basePrice: number;
  areaSqm?: number;
  status?: RoomStatus;
  coverImage?: string;
  savedAt: number;
}

type SavedContextValue = {
  savedIds: string[];
  savedRooms: SavedRoomSnapshot[];
  savedCount: number;
  toggleSaved: (id: string, snapshot?: Omit<SavedRoomSnapshot, "id" | "savedAt">) => void;
  clearAllSaved: () => void;
  openSaved: () => void;
};

const SavedContext = createContext<SavedContextValue | null>(null);
const STORAGE_KEY_V2 = "ht-apartment:saved-rooms:v2";
const LEGACY_STORAGE_KEY = "ht-apartment:saved-rooms";

function roomToSnapshot(room: Room, savedAt = Date.now()): SavedRoomSnapshot {
  return {
    id: room.id,
    code: room.code,
    slug: room.slug,
    title: room.title,
    district: room.district,
    address: room.address,
    basePrice: room.basePrice,
    areaSqm: room.areaSqm,
    status: room.status,
    coverImage: room.images[0],
    savedAt,
  };
}

function readSavedStateFromStorage(): { ids: string[]; snapshots: SavedRoomSnapshot[] } {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (Array.isArray(parsed)) {
        const snapshots = parsed.filter(
          (item): item is SavedRoomSnapshot =>
            Boolean(item && typeof item === "object" && typeof item.id === "string" && typeof item.slug === "string"),
        );
        return { ids: snapshots.map((s) => s.id), snapshots };
      }
    }

    // Tương thích ngược với khóa localStorage v1 (chỉ lưu mảng string[])
    const rawLegacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawLegacy) {
      const parsedLegacy = JSON.parse(rawLegacy);
      if (Array.isArray(parsedLegacy)) {
        const ids = parsedLegacy.filter((id): id is string => typeof id === "string");
        return { ids, snapshots: [] };
      }
    }
  } catch {
    return { ids: [], snapshots: [] };
  }
  return { ids: [], snapshots: [] };
}

function writeSavedStateToStorage(snapshots: SavedRoomSnapshot[], ids: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(snapshots));
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    /* Trình duyệt có thể chặn localStorage trong chế độ riêng tư gắt */
  }
}

export function SavedProvider({ children }: { children: React.ReactNode }) {
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [savedRooms, setSavedRooms] = useState<SavedRoomSnapshot[]>([]);
  const [open, setOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const savedRoomsRef = useRef<SavedRoomSnapshot[]>([]);
  const savedIdsRef = useRef<string[]>([]);
  const requestSeqRef = useRef(0);
  savedRoomsRef.current = savedRooms;
  savedIdsRef.current = savedIds;

  const hydrateIdsFromServer = useCallback(async (idsToFetch: string[]) => {
    if (idsToFetch.length === 0) return;
    const seq = ++requestSeqRef.current;
    setSyncing(true);
    try {
      const response = await fetch(`/api/rooms?ids=${encodeURIComponent(idsToFetch.join(","))}`, {
        cache: "no-store",
      });
      if (!response.ok || seq !== requestSeqRef.current) return;
      const payload = (await response.json()) as { data?: Room[] };
      if (!Array.isArray(payload.data) || seq !== requestSeqRef.current) return;

      const liveById = new Map(payload.data.map((room) => [room.id, room]));
      const currentRooms = savedRoomsRef.current;
      const currentIds = savedIdsRef.current;
      const prevMap = new Map(currentRooms.map((item) => [item.id, item]));
      const fetchedSet = new Set(idsToFetch);

      // Giữ lại các ID mới được user bấm lưu thêm trong lúc fetch đang bay; loại bỏ ID đã bị xóa/ẩn khỏi server (200 OK)
      const nextSnapshots: SavedRoomSnapshot[] = [];
      const nextIds: string[] = [];
      for (const id of currentIds) {
        if (fetchedSet.has(id)) {
          const live = liveById.get(id);
          if (live) {
            nextIds.push(id);
            nextSnapshots.push(roomToSnapshot(live, prevMap.get(id)?.savedAt ?? Date.now()));
          }
        } else {
          nextIds.push(id);
          const existing = prevMap.get(id);
          if (existing) nextSnapshots.push(existing);
        }
      }

      setSavedRooms(nextSnapshots);
      setSavedIds(nextIds);
      writeSavedStateToStorage(nextSnapshots, nextIds);
    } catch {
      /* Giữ nguyên bản chụp localStorage khi mất mạng */
    } finally {
      if (seq === requestSeqRef.current) {
        setSyncing(false);
      }
    }
  }, []);

  // Đọc localStorage khi mount, đồng bộ đa tab qua sự kiện `storage`, và đồng bộ nền lúc rảnh để loại phòng đã xóa/ẩn
  useEffect(() => {
    const initial = readSavedStateFromStorage();
    savedIdsRef.current = initial.ids;
    savedRoomsRef.current = initial.snapshots;
    setSavedIds(initial.ids);
    setSavedRooms(initial.snapshots);

    let idleHandle: number | null = null;
    let timeoutHandle: number | null = null;

    if (initial.ids.length > 0) {
      if (initial.snapshots.length < initial.ids.length) {
        void hydrateIdsFromServer(initial.ids);
      } else {
        const sync = () => void hydrateIdsFromServer(savedIdsRef.current);
        const ric = typeof window.requestIdleCallback === "function" ? window.requestIdleCallback.bind(window) : null;
        if (ric) {
          idleHandle = ric(sync, { timeout: 3500 });
        } else {
          timeoutHandle = globalThis.setTimeout(sync, 1600) as unknown as number;
        }
      }
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY_V2 || event.key === LEGACY_STORAGE_KEY) {
        const next = readSavedStateFromStorage();
        savedIdsRef.current = next.ids;
        savedRoomsRef.current = next.snapshots;
        setSavedIds(next.ids);
        setSavedRooms(next.snapshots);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
      if (idleHandle !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleHandle);
      }
      if (timeoutHandle !== null) {
        globalThis.clearTimeout(timeoutHandle);
      }
    };
  }, [hydrateIdsFromServer]);

  // Mỗi lần mở Drawer "Phòng đã lưu", làm mới giá & tình trạng trống cho đúng các ID đã lưu
  useEffect(() => {
    if (!open) return;
    if (savedIdsRef.current.length > 0) {
      void hydrateIdsFromServer(savedIdsRef.current);
    }
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key === "Tab") trapFocus(event, dialogRef.current);
    };
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.body.style.overflow = oldOverflow;
      previous?.focus();
    };
  }, [open, hydrateIdsFromServer]);

  const toggleSaved = useCallback(
    (id: string, snapshot?: Omit<SavedRoomSnapshot, "id" | "savedAt">) => {
      // Hủy hiệu lực request đồng bộ cũ đang bay để tránh ghi đè thao tác vừa bấm của người dùng
      requestSeqRef.current += 1;
      const currentIds = savedIdsRef.current;
      const currentRooms = savedRoomsRef.current;
      const exists = currentIds.includes(id);
      if (exists) {
        const nextIds = currentIds.filter((item) => item !== id);
        const nextSnapshots = currentRooms.filter((item) => item.id !== id);
        savedIdsRef.current = nextIds;
        savedRoomsRef.current = nextSnapshots;
        setSavedIds(nextIds);
        setSavedRooms(nextSnapshots);
        writeSavedStateToStorage(nextSnapshots, nextIds);
        toast.info(snapshot?.code ? `Đã bỏ lưu phòng ${snapshot.code}` : "Đã bỏ lưu phòng yêu thích");
        return;
      }

      const nextIds = [id, ...currentIds];
      const nextSnapshots = snapshot
        ? [{ id, ...snapshot, savedAt: Date.now() }, ...currentRooms.filter((item) => item.id !== id)]
        : currentRooms;

      savedIdsRef.current = nextIds;
      savedRoomsRef.current = nextSnapshots;
      setSavedIds(nextIds);
      setSavedRooms(nextSnapshots);
      writeSavedStateToStorage(nextSnapshots, nextIds);
      toast.success(snapshot?.code ? `Đã lưu phòng ${snapshot.code} vào trình duyệt` : "Đã lưu phòng yêu thích");

      if (!snapshot) {
        void hydrateIdsFromServer(nextIds);
      }
    },
    [hydrateIdsFromServer],
  );

  const clearAllSaved = useCallback(() => {
    requestSeqRef.current += 1;
    savedIdsRef.current = [];
    savedRoomsRef.current = [];
    setSavedIds([]);
    setSavedRooms([]);
    writeSavedStateToStorage([], []);
    toast.info("Đã xóa toàn bộ danh sách phòng đã lưu");
  }, []);

  const value = useMemo(
    () => ({
      savedIds,
      savedRooms,
      savedCount: savedRooms.length,
      toggleSaved,
      clearAllSaved,
      openSaved: () => setOpen(true),
    }),
    [savedIds, savedRooms, toggleSaved, clearAllSaved],
  );

  return (
    <SavedContext.Provider value={value}>
      {children}
      {open && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-[920] bg-black/35 backdrop-blur-[2px] transition-opacity duration-200"
            aria-label="Đóng danh sách đã lưu"
            onClick={() => setOpen(false)}
          />
          <aside
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="saved-title"
            className="animate-slide-right-down fixed inset-y-0 right-0 z-[930] flex w-full max-w-md flex-col bg-[#F8F7F4] shadow-2xl"
          >
              <div className="flex items-start justify-between gap-3 border-b border-[#E6E3DC] px-5 py-4">
                <div>
                  <h2 id="saved-title" className="font-display text-2xl font-bold tracking-tight text-[#161B19]">
                    Phòng đã lưu ({savedRooms.length})
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-[#59635F]">
                    Lưu cục bộ bằng localStorage trên trình duyệt — không cần đăng nhập.
                    {syncing ? " Đang đồng bộ giá mới nhất..." : ""}
                  </p>
                </div>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={() => setOpen(false)}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[#E6E3DC] bg-white text-[#161B19] shadow-sm transition-colors hover:bg-[#EAF4F0]"
                  aria-label="Đóng"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {savedRooms.length === 0 ? (
                  <div className="mt-10 rounded-3xl border border-[#E6E3DC] bg-white p-8 text-center">
                    <Heart className="mx-auto h-9 w-9 text-[#59635F]" aria-hidden="true" />
                    <p className="mt-4 font-semibold text-[#161B19]">Chưa có phòng yêu thích nào</p>
                    <p className="mt-2 text-sm leading-6 text-[#59635F]">
                      Bấm biểu tượng trái tim trên thẻ phòng ở Trang chủ, Danh sách hoặc Bản đồ để lưu và so sánh nhanh.
                    </p>
                    <Link
                      href="/map?nearby=1"
                      onClick={() => setOpen(false)}
                      className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#1B5E4B] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#144b3b]"
                    >
                      <Navigation className="h-4 w-4" aria-hidden="true" />
                      Tìm phòng quanh tôi trên bản đồ
                    </Link>
                  </div>
                ) : (
                  savedRooms.map((room) => (
                    <article
                      key={room.id}
                      className="grid grid-cols-[104px_1fr] gap-3 rounded-2xl border border-[#E6E3DC] bg-white p-2.5 shadow-sm transition-colors hover:border-[#1B5E4B]/35"
                    >
                      <Link
                        href={`/rooms/${room.slug}`}
                        onClick={() => setOpen(false)}
                        className="relative min-h-28 overflow-hidden rounded-xl bg-stone-100"
                      >
                        {room.coverImage ? (
                          <Image
                            src={room.coverImage}
                            alt={`Phòng ${room.code}`}
                            fill
                            sizes="104px"
                            className="object-cover"
                          />
                        ) : (
                          <span className="grid h-full w-full place-items-center text-xs font-semibold text-[#59635F]">
                            {room.code}
                          </span>
                        )}
                        {room.status && (
                          <span
                            className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white ${
                              room.status === "AVAILABLE"
                                ? "bg-[#1B5E4B]/95"
                                : room.status === "SOON"
                                  ? "bg-amber-700/95"
                                  : "bg-[#161B19]/85"
                            }`}
                          >
                            {room.status === "AVAILABLE"
                              ? "Trống"
                              : room.status === "SOON"
                                ? "Sắp trống"
                                : "Đã thuê"}
                          </span>
                        )}
                      </Link>
                      <div className="flex min-w-0 flex-col justify-between py-0.5 pr-0.5">
                        <div>
                          <div className="flex items-start justify-between gap-1.5">
                            <Link
                              href={`/rooms/${room.slug}`}
                              onClick={() => setOpen(false)}
                              className="line-clamp-2 text-sm font-semibold leading-5 text-[#161B19] hover:text-[#1B5E4B] hover:underline"
                            >
                              {room.title}
                            </Link>
                            <button
                              type="button"
                              onClick={() => toggleSaved(room.id, room)}
                              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#F8F7F4] text-[#59635F] transition-colors hover:bg-red-50 hover:text-red-700"
                              aria-label={`Bỏ lưu ${room.title}`}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#59635F]">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3 text-[#1B5E4B]" aria-hidden="true" />
                              {room.district}
                            </span>
                            {room.areaSqm ? (
                              <span className="inline-flex items-center gap-1">
                                <Maximize2 className="h-3 w-3" aria-hidden="true" />
                                {room.areaSqm} m²
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <p className="price-number text-base font-bold text-[#161B19]">
                            {formatVnd(room.basePrice, true)}
                            <span className="text-[11px] font-medium text-[#59635F]">/th</span>
                          </p>
                          <Link
                            href={`/map?room=${room.id}`}
                            onClick={() => setOpen(false)}
                            className="inline-flex items-center gap-1 rounded-full bg-[#EAF4F0] px-2.5 py-1 text-[11px] font-semibold text-[#1B5E4B] transition-colors hover:bg-[#1B5E4B] hover:text-white"
                          >
                            <MapPin className="h-3 w-3" aria-hidden="true" />
                            Bản đồ
                          </Link>
                        </div>
                      </div>
                    </article>
                  ))
                )}
              </div>

              {savedRooms.length > 0 && (
                <div className="flex items-center justify-between gap-3 border-t border-[#E6E3DC] bg-white px-5 py-3.5">
                  <button
                    type="button"
                    onClick={clearAllSaved}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-[#59635F] transition-colors hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Xóa tất cả
                  </button>
                  <Link
                    href="/rooms"
                    onClick={() => setOpen(false)}
                    className="inline-flex min-h-10 items-center rounded-full bg-[#161B19] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1B5E4B]"
                  >
                    Xem thêm phòng khác
                  </Link>
                </div>
              )}
          </aside>
        </>
      )}
    </SavedContext.Provider>
  );
}

export function useSavedRooms() {
  const context = useContext(SavedContext);
  if (!context) throw new Error("useSavedRooms must be used within SavedProvider");
  return context;
}

function trapFocus(event: KeyboardEvent, container: HTMLElement | null) {
  if (!container) return;
  const items = Array.from(
    container.querySelectorAll<HTMLElement>(
      "button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
    ),
  ).filter((item) => !item.hasAttribute("disabled"));
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
