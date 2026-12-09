"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, MapPin, MessageCircle, PhoneCall, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { PaginationNav } from "@/components/public/PaginationNav";
import type { AdminRoomCounts, ContactStatsSummary } from "@/lib/repository";
import type { Room } from "@/lib/types";
import { formatVnd } from "@/lib/format";
import { QuickPriceForm } from "./QuickPriceForm";

export function PropertiesManager({
  rooms,
  counts,
  pagination,
  initialFilters,
  contactStats,
}: {
  rooms: Room[];
  counts: AdminRoomCounts;
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  initialFilters: {
    q: string;
    status: "ALL" | Room["status"];
    publish: "ALL" | Room["publishStatus"];
  };
  contactStats?: ContactStatsSummary;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [query, setQuery] = useState(initialFilters.q);
  const [statusFilter, setStatusFilter] = useState<"ALL" | Room["status"]>(initialFilters.status);
  const [publishFilter, setPublishFilter] = useState<"ALL" | Room["publishStatus"]>(initialFilters.publish);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const isFirstQueryRef = useRef(true);
  const navTimerRef = useRef<number | null>(null);
  const stateRef = useRef({ query, statusFilter, publishFilter });
  stateRef.current = { query, statusFilter, publishFilter };

  const buildUrl = useCallback(
    (nextQ: string, nextStatus: "ALL" | Room["status"], nextPublish: "ALL" | Room["publishStatus"]) => {
      const params = new URLSearchParams();
      if (nextQ.trim()) params.set("q", nextQ.trim());
      if (nextStatus !== "ALL") params.set("status", nextStatus);
      if (nextPublish !== "ALL") params.set("publish", nextPublish);
      const qs = params.toString();
      return qs ? `/admin?${qs}` : "/admin";
    },
    [],
  );

  const scheduleNavigate = useCallback(
    (
      next: { query?: string; statusFilter?: "ALL" | Room["status"]; publishFilter?: "ALL" | Room["publishStatus"] },
      delayMs = 0,
    ) => {
      const merged = { ...stateRef.current, ...next };
      stateRef.current = merged;
      if (navTimerRef.current !== null) window.clearTimeout(navTimerRef.current);
      const run = () => {
        navTimerRef.current = null;
        startTransition(() => {
          router.replace(buildUrl(merged.query, merged.statusFilter, merged.publishFilter), { scroll: false });
        });
      };
      if (delayMs <= 0) {
        run();
      } else {
        navTimerRef.current = window.setTimeout(run, delayMs);
      }
    },
    [buildUrl, router, startTransition],
  );

  useEffect(() => {
    return () => {
      if (navTimerRef.current !== null) window.clearTimeout(navTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (isFirstQueryRef.current) {
      isFirstQueryRef.current = false;
      return;
    }
    scheduleNavigate({ query }, 220);
  }, [query, scheduleNavigate]);

  const paginationQueryParams = {
    q: initialFilters.q || undefined,
    status: initialFilters.status !== "ALL" ? initialFilters.status : undefined,
    publish: initialFilters.publish !== "ALL" ? initialFilters.publish : undefined,
  };

  const handleDelete = async (room: Room) => {
    const confirmed = window.confirm(`Xác nhận xóa phòng ${room.code} — "${room.title}"?`);
    if (!confirmed) return;

    setDeletingId(room.id);
    try {
      const response = await fetch(`/api/admin/rooms/${room.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const payload = (await response.json().catch(() => ({}))) as {
        dbSaved?: boolean;
        cacheRefreshed?: boolean;
        retrySlugs?: string[];
        message?: string;
        error?: string;
      };
      if (!response.ok) {
        toast.error(payload.error || "Không thể xóa phòng.");
        return;
      }
      if (payload.dbSaved && payload.cacheRefreshed === false) {
        toast.warning(payload.message || `Đã xóa phòng ${room.code} khỏi DB nhưng làm mới cache chưa hoàn tất.`);
      } else {
        toast.success(payload.message || `Đã xóa phòng ${room.code}.`);
      }
      router.refresh();
    } catch {
      toast.error("Lỗi kết nối khi xóa phòng.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Thống kê kho phòng (chỉ tính Còn trống / Sắp trống trên các phòng PUBLISHED) */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="paper-card rounded-2xl p-4">
          <dt className="text-xs font-semibold text-[#59635F]">Tổng kho phòng</dt>
          <dd className="price-number mt-1 text-2xl font-bold text-[#161B19]">{counts.total}</dd>
        </div>
        <div className="rounded-2xl border border-[#1B5E4B]/15 bg-[#EAF4F0] p-4">
          <dt className="text-xs font-semibold text-[#1B5E4B]">Đang đăng · Còn trống</dt>
          <dd className="price-number mt-1 text-2xl font-bold text-[#161B19]">{counts.availablePublished}</dd>
        </div>
        <div className="paper-card rounded-2xl p-4">
          <dt className="text-xs font-semibold text-[#59635F]">Đang đăng · Sắp trống</dt>
          <dd className="price-number mt-1 text-2xl font-bold text-[#161B19]">{counts.soonPublished}</dd>
        </div>
        <div className="paper-card rounded-2xl p-4">
          <dt className="text-xs font-semibold text-[#59635F]">Tổng đang công khai</dt>
          <dd className="price-number mt-1 text-2xl font-bold text-[#1B5E4B]">{counts.published}</dd>
        </div>
      </dl>

      {/* Thống kê lượt bấm liên hệ Gọi / Zalo / Messenger (7 ngày & 30 ngày theo giờ Việt Nam) */}
      {contactStats && (
        <div className="paper-card grid gap-4 rounded-2xl p-4 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-xl bg-[#F8F7F4] px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-[#59635F]">Lượt bấm liên hệ (7 ngày qua)</p>
              <p className="price-number mt-0.5 text-xl font-bold text-[#161B19]">{contactStats.last7Days.total} lượt</p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF4F0] px-2.5 py-1 text-[#1B5E4B]">
                <PhoneCall className="h-3 w-3" aria-hidden="true" />
                Gọi {contactStats.last7Days.phone}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-blue-700">
                Zalo {contactStats.last7Days.zalo}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2.5 py-1 text-purple-700">
                <MessageCircle className="h-3 w-3" aria-hidden="true" />
                FB {contactStats.last7Days.messenger}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl bg-[#F8F7F4] px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-[#59635F]">Lượt bấm liên hệ (30 ngày qua)</p>
              <p className="price-number mt-0.5 text-xl font-bold text-[#161B19]">{contactStats.last30Days.total} lượt</p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full bg-white px-2.5 py-1 text-[#1B5E4B]">Gọi {contactStats.last30Days.phone}</span>
              <span className="rounded-full bg-white px-2.5 py-1 text-blue-700">Zalo {contactStats.last30Days.zalo}</span>
              <span className="rounded-full bg-white px-2.5 py-1 text-purple-700">FB {contactStats.last30Days.messenger}</span>
            </div>
          </div>
        </div>
      )}

      {/* Thanh lọc quản trị (Trạng thái trống + Trạng thái xuất bản) */}
      <div className="paper-card flex flex-col gap-3 rounded-2xl p-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex min-h-10 flex-1 items-center gap-2 rounded-xl border border-[#E6E3DC] bg-[#F8F7F4] px-3 focus-within:border-[#1B5E4B] focus-within:bg-white">
            <Search className="h-4 w-4 text-[#59635F]" aria-hidden="true" />
            <span className="sr-only">Tìm mã phòng hoặc tên phòng</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm theo mã phòng, tên, quận..."
              className="w-full bg-transparent text-sm text-[#161B19] outline-none"
            />
          </label>

          <div className="flex flex-wrap gap-1.5">
            {(["ALL", "AVAILABLE", "SOON", "RENTED"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setStatusFilter(st);
                  scheduleNavigate({ statusFilter: st }, 0);
                }}
                className={`min-h-9 rounded-full px-3 text-xs font-semibold transition-colors ${
                  statusFilter === st
                    ? "bg-[#1B5E4B] text-white"
                    : "bg-[#F8F7F4] text-[#161B19] hover:bg-[#EAF4F0]"
                }`}
              >
                {st === "ALL" ? "Tất cả" : st === "AVAILABLE" ? "Còn trống" : st === "SOON" ? "Sắp trống" : "Đã thuê"}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#E6E3DC]/70 pt-2.5 text-xs">
          <span className="mr-1 font-semibold text-[#59635F]">Xuất bản:</span>
          {(["ALL", "PUBLISHED", "DRAFT", "ARCHIVED"] as const).map((pub) => (
            <button
              key={pub}
              type="button"
              onClick={() => {
                setPublishFilter(pub);
                scheduleNavigate({ publishFilter: pub }, 0);
              }}
              className={`min-h-8 rounded-full px-3 text-xs font-semibold transition-colors ${
                publishFilter === pub
                  ? "bg-[#161B19] text-white"
                  : "bg-[#F8F7F4] text-[#59635F] hover:bg-stone-200/70 hover:text-[#161B19]"
              }`}
            >
              {pub === "ALL" ? "Mọi trạng thái" : pub === "PUBLISHED" ? "Công khai" : pub === "DRAFT" ? "Nháp" : "Lưu trữ"}
            </button>
          ))}
        </div>
      </div>

      {/* Danh sách quản trị kho phòng */}
      <div className="grid gap-4">
        {rooms.map((room) => {
          const roomClicks30d = contactStats?.byRoomLast30Days[room.id] ?? 0;
          return (
            <article
              key={room.id}
              className="paper-card grid gap-4 rounded-3xl p-4 sm:grid-cols-[156px_1fr_auto] sm:items-center"
            >
              <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-stone-200">
                {room.images[0] ? (
                  <Image src={room.images[0]} alt={room.title} fill className="object-cover" sizes="156px" />
                ) : (
                  <div className="grid h-full w-full place-items-center text-xs font-bold text-stone-500">
                    {room.code}
                  </div>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      room.status === "AVAILABLE"
                        ? "bg-[#EAF4F0] text-[#1B5E4B]"
                        : room.status === "SOON"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-stone-200 text-stone-700"
                    }`}
                  >
                    {room.status}
                  </span>
                  <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-bold text-[#161B19]">
                    {room.publishStatus}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F8F7F4] px-2.5 py-0.5 text-[11px] font-medium text-[#59635F]">
                    <MapPin className="h-3 w-3 text-[#1B5E4B]" aria-hidden="true" />
                    {room.latitude.toFixed(4)}, {room.longitude.toFixed(4)}
                  </span>
                  {roomClicks30d > 0 && (
                    <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                      {roomClicks30d} lượt hỏi (30 ngày)
                    </span>
                  )}
                </div>
                <h2 className="mt-2 truncate font-display text-lg font-bold text-[#161B19]">{room.title}</h2>
                <p className="mt-0.5 text-sm text-[#59635F]">
                  <strong className="text-[#161B19]">{room.code}</strong> · {room.district} ·{" "}
                  <span className="price-number font-semibold text-[#161B19]">{formatVnd(room.basePrice, true)}</span>
                  /tháng · {room.fees.length} khoản phí
                </p>
                <QuickPriceForm id={room.id} price={room.basePrice} />
              </div>

              <div className="flex items-center gap-2 sm:flex-col sm:items-end">
                <Link
                  href={`/admin/rooms/${room.id}`}
                  className="inline-flex min-h-10 items-center gap-1 rounded-full bg-[#161B19] px-4 text-xs font-bold text-white transition-colors hover:bg-[#1B5E4B]"
                >
                  Chỉnh sửa <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  disabled={deletingId === room.id}
                  onClick={() => void handleDelete(room)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3.5 text-xs font-bold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {deletingId === room.id ? "Đang xóa…" : "Xóa"}
                </button>
              </div>
            </article>
          );
        })}

        {rooms.length === 0 && (
          <div className="paper-card rounded-3xl p-10 text-center text-sm text-[#59635F]">
            Không có phòng nào khớp bộ lọc hiện tại.
          </div>
        )}
      </div>

      <PaginationNav
        basePath="/admin"
        currentPage={pagination.page}
        totalPages={pagination.totalPages}
        totalItems={pagination.total}
        pageSize={pagination.pageSize}
        queryParams={paginationQueryParams}
      />
    </div>
  );
}
