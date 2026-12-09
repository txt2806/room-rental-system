"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpDown, LocateFixed, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { EditorialSelect } from "./EditorialSelect";

const PRICE_SELECT_OPTIONS = [
  { value: "all", label: "Mọi mức giá", description: "Hiển thị toàn bộ phân khúc" },
  { value: "under3", label: "Dưới 3 triệu", description: "Tiết kiệm cho sinh viên" },
  { value: "3to5", label: "3 – 5 triệu", description: "Phòng khép kín đầy đủ nội thất" },
  { value: "over5", label: "Trên 5 triệu", description: "Studio rộng, ban công thoáng" },
] as const;

const SORT_SELECT_OPTIONS = [
  { value: "new", label: "Mới cập nhật" },
  { value: "low", label: "Giá tăng dần" },
  { value: "high", label: "Giá giảm dần" },
] as const;

// Client island quản lý bộ lọc nổi kiểu Liquid Glass ở đáy Hero — tối ưu gọn gàng trên Mobile (375px)
export function HomeSearchBar({
  initialQuery = "",
  initialPrice = "all",
  initialSort = "new",
  initialStatus = "all",
}: {
  initialQuery?: string;
  initialPrice?: string;
  initialSort?: string;
  initialStatus?: string;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [query, setQuery] = useState(initialQuery);
  const [price, setPrice] = useState(initialPrice);
  const [sort, setSort] = useState(initialSort);
  const [status, setStatus] = useState(initialStatus);
  const isFirstQueryRef = useRef(true);
  const navTimerRef = useRef<number | null>(null);
  const stateRef = useRef({ query, price, sort, status });
  stateRef.current = { query, price, sort, status };

  const buildUrl = useCallback(
    (nextQ: string, nextPrice: string, nextSort: string, nextStatus: string, withHash = false) => {
      const params = new URLSearchParams();
      if (nextQ.trim()) params.set("q", nextQ.trim());
      if (nextPrice !== "all") params.set("price", nextPrice);
      if (nextSort !== "new") params.set("sort", nextSort);
      if (nextStatus !== "all") params.set("status", nextStatus);
      const qs = params.toString();
      return `${qs ? `/?${qs}` : "/"}${withHash ? "#rooms" : ""}`;
    },
    [],
  );

  // Micro-coalesce 90ms cho chip/dropdown để nhấn đơn nhanh nhưng đổi liên tiếp không bắn thừa request
  const scheduleNavigate = useCallback(
    (next: { query?: string; price?: string; sort?: string; status?: string }, delayMs = 90) => {
      const merged = { ...stateRef.current, ...next };
      stateRef.current = merged;
      if (navTimerRef.current !== null) window.clearTimeout(navTimerRef.current);
      const run = () => {
        navTimerRef.current = null;
        startTransition(() => {
          router.replace(buildUrl(merged.query, merged.price, merged.sort, merged.status, false), { scroll: false });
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
    scheduleNavigate({ query }, 180);
  }, [query, scheduleNavigate]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    scheduleNavigate({ query }, 0);
    document.getElementById("rooms")?.scrollIntoView({ behavior: "smooth" });
  };

  const hasActiveFilter = Boolean(query.trim() || price !== "all" || sort !== "new" || status !== "all");

  const resetFilters = () => {
    setQuery("");
    setPrice("all");
    setSort("new");
    setStatus("all");
    scheduleNavigate({ query: "", price: "all", sort: "new", status: "all" }, 0);
  };

  const quickChips: Array<{ id: string; label: string; active: boolean; onClick: () => void }> = [
    {
      id: "under3",
      label: "Dưới 3 triệu",
      active: price === "under3",
      onClick: () => {
        const next = price === "under3" ? "all" : "under3";
        setPrice(next);
        scheduleNavigate({ price: next });
      },
    },
    {
      id: "3to5",
      label: "3 – 5 triệu",
      active: price === "3to5",
      onClick: () => {
        const next = price === "3to5" ? "all" : "3to5";
        setPrice(next);
        scheduleNavigate({ price: next });
      },
    },
    {
      id: "available",
      label: "Chỉ phòng trống",
      active: status === "available",
      onClick: () => {
        const next = status === "available" ? "all" : "available";
        setStatus(next);
        scheduleNavigate({ status: next });
      },
    },
    {
      id: "low",
      label: "Giá tốt nhất",
      active: sort === "low",
      onClick: () => {
        const next = sort === "low" ? "new" : "low";
        setSort(next);
        scheduleNavigate({ sort: next });
      },
    },
  ];

  const nearbyMapHref = (() => {
    const params = new URLSearchParams({ nearby: "1" });
    if (query.trim()) params.set("q", query.trim());
    if (price !== "all") params.set("price", price);
    if (status !== "all") params.set("status", status);
    return `/map?${params.toString()}`;
  })();

  return (
    <div className="relative z-20 mx-auto -mt-7 max-w-[1140px] sm:-mt-9 md:-mt-11">
      <form
        method="GET"
        action="/#rooms"
        onSubmit={handleSubmit}
        className="map-liquid-glass rounded-[24px] p-3 sm:rounded-[28px] sm:p-4"
      >
        {/* Trên Mobile: Ô tìm kiếm hàng 1 -> Giá & Sắp xếp 2 cột gọn hàng 2 -> Nút tìm hàng 3 */}
        <div className="rounded-[18px] bg-white/95 p-1.5 shadow-[0_8px_28px_rgba(22,27,25,0.06)] sm:rounded-[20px] md:grid md:grid-cols-[1.4fr_0.95fr_0.95fr_auto] md:items-center md:gap-1.5">
          <label className="flex min-h-12 items-center gap-2.5 rounded-2xl px-3.5 transition-colors hover:bg-[#F8F7F4] focus-within:bg-[#F8F7F4] md:min-h-14 md:gap-3 md:px-4">
            <Search className="h-4 w-4 shrink-0 text-[#1B5E4B] md:h-5 md:w-5" aria-hidden="true" />
            <span className="sr-only">Khu vực, tên đường hoặc trường học</span>
            <input
              name="q"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nhập quận, tên đường, mã phòng hoặc tiện ích..."
              className="w-full bg-transparent text-sm font-medium text-[#161B19] outline-none placeholder:font-normal placeholder:text-[#59635F]"
            />
          </label>

          <div className="mt-1.5 grid grid-cols-1 gap-1 border-t border-stone-100 pt-1.5 min-[360px]:grid-cols-2 md:contents">
            <div className="md:border-l md:border-stone-100 md:pl-1">
              <EditorialSelect
                name="price"
                value={price}
                onChange={(val) => {
                  setPrice(val);
                  scheduleNavigate({ price: val });
                }}
                options={PRICE_SELECT_OPTIONS}
                ariaLabel="Chọn khoảng giá thuê"
                icon={<SlidersHorizontal className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />}
                variant="inline"
                menuMinWidth={240}
              />
            </div>

            <div className="border-t border-stone-100 pt-1 min-[360px]:border-l min-[360px]:border-t-0 min-[360px]:pl-1 min-[360px]:pt-0">
              <EditorialSelect
                name="sort"
                value={sort}
                onChange={(val) => {
                  setSort(val);
                  scheduleNavigate({ sort: val });
                }}
                options={SORT_SELECT_OPTIONS}
                ariaLabel="Sắp xếp phòng trọ"
                icon={<ArrowUpDown className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />}
                variant="inline"
                menuMinWidth={200}
              />
            </div>
          </div>

          <button
            type="submit"
            className="mt-2 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-[#161B19] px-6 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(22,27,25,0.45)] transition-[background-color,transform] duration-200 hover:scale-[1.015] hover:bg-[#1B5E4B] active:scale-[0.97] md:mt-0 md:min-h-14 md:w-auto md:rounded-[16px] md:px-7"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            Tìm phòng
          </button>
        </div>

        {/* Bộ lọc nhanh 1 chạm — nhịp gap thoáng 8-10px, vùng chạm tối thiểu 44px */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 px-0.5 pb-0.5">
          <div className="flex flex-wrap items-center gap-2">
            {quickChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.onClick}
                aria-pressed={chip.active}
                className={`min-h-11 rounded-full px-3.5 py-2 text-xs font-semibold transition-[background-color,color,transform] duration-150 active:scale-95 ${
                  chip.active
                    ? "bg-[#1B5E4B] text-white shadow-sm"
                    : "bg-white/85 text-[#161B19] hover:bg-white"
                }`}
              >
                {chip.label}
              </button>
            ))}

            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-[#59635F] transition-colors hover:bg-white/80 hover:text-[#161B19]"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Đặt lại
              </button>
            )}
          </div>

          <Link
            href={nearbyMapHref}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#1B5E4B]/20 bg-[#EAF4F0] px-4 py-2 text-xs font-semibold text-[#1B5E4B] transition-colors hover:bg-[#1B5E4B] hover:text-white"
          >
            <LocateFixed className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Gần tôi trên bản đồ
          </Link>
        </div>
      </form>
    </div>
  );
}
