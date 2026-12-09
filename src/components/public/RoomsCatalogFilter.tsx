"use client";

import { useRouter } from "next/navigation";
import { ArrowUpDown, MapPin, RotateCcw, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { EditorialSelect } from "./EditorialSelect";

const CATALOG_SORT_OPTIONS = [
  { value: "new", label: "Mới cập nhật" },
  { value: "low", label: "Giá tăng dần" },
  { value: "high", label: "Giá giảm dần" },
  { value: "area", label: "Diện tích lớn nhất" },
] as const;

// Client island quản lý bộ lọc URL cho trang /rooms — tuyệt đối KHÔNG nhận mảng rooms[]
export function RoomsCatalogFilter({
  initialQuery = "",
  initialPrice = "all",
  initialStatus = "all",
  initialDistrict = "all",
  initialSort = "new",
  districts = [],
}: {
  initialQuery?: string;
  initialPrice?: string;
  initialStatus?: string;
  initialDistrict?: string;
  initialSort?: string;
  districts?: string[];
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [query, setQuery] = useState(initialQuery);
  const [price, setPrice] = useState(initialPrice);
  const [status, setStatus] = useState(initialStatus);
  const [district, setDistrict] = useState(initialDistrict);
  const [sort, setSort] = useState(initialSort);
  const isFirstQueryRef = useRef(true);
  const navTimerRef = useRef<number | null>(null);
  const stateRef = useRef({ query, price, status, district, sort });
  stateRef.current = { query, price, status, district, sort };

  const buildUrl = useCallback(
    (nextQ: string, nextPrice: string, nextStatus: string, nextDistrict: string, nextSort: string) => {
      const params = new URLSearchParams();
      if (nextQ.trim()) params.set("q", nextQ.trim());
      if (nextPrice !== "all") params.set("price", nextPrice);
      if (nextStatus !== "all") params.set("status", nextStatus);
      if (nextDistrict !== "all") params.set("district", nextDistrict);
      if (nextSort !== "new") params.set("sort", nextSort);
      const qs = params.toString();
      return qs ? `/rooms?${qs}` : "/rooms";
    },
    [],
  );

  // Micro-coalesce 90ms cho chip/dropdown để nhấn đơn phản hồi nhanh nhưng đổi A -> B -> C liên tiếp chỉ phát 1 request RSC
  const scheduleNavigate = useCallback(
    (next: { query?: string; price?: string; status?: string; district?: string; sort?: string }, delayMs = 90) => {
      const merged = { ...stateRef.current, ...next };
      stateRef.current = merged;
      if (navTimerRef.current !== null) window.clearTimeout(navTimerRef.current);
      const run = () => {
        navTimerRef.current = null;
        startTransition(() => {
          router.replace(buildUrl(merged.query, merged.price, merged.status, merged.district, merged.sort), {
            scroll: false,
          });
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

  // Ô gõ chữ tự do debounce 180ms; chip & dropdown gom nhịp 90ms
  useEffect(() => {
    if (isFirstQueryRef.current) {
      isFirstQueryRef.current = false;
      return;
    }
    scheduleNavigate({ query }, 180);
  }, [query, scheduleNavigate]);

  const hasFilter = Boolean(
    query.trim() || price !== "all" || status !== "all" || district !== "all" || sort !== "new",
  );

  const resetAll = () => {
    setQuery("");
    setPrice("all");
    setStatus("all");
    setDistrict("all");
    setSort("new");
    scheduleNavigate({ query: "", price: "all", status: "all", district: "all", sort: "new" }, 0);
  };

  const statusOptions = [
    { value: "all", label: "Tất cả trạng thái" },
    { value: "available", label: "Còn trống" },
    { value: "soon", label: "Sắp trống" },
  ];

  const priceOptions = [
    { value: "all", label: "Mọi mức giá" },
    { value: "under3", label: "Dưới 3 triệu" },
    { value: "3to5", label: "3 – 5 triệu" },
    { value: "over5", label: "Trên 5 triệu" },
  ];

  const districtOptions = useMemo(
    () => [
      { value: "all", label: "Tất cả khu vực" },
      ...districts.map((item) => ({ value: item, label: item })),
    ],
    [districts],
  );

  return (
    <form
      method="GET"
      action="/rooms"
      onSubmit={(e) => {
        e.preventDefault();
        router.replace(buildUrl(query, price, status, district, sort), { scroll: false });
      }}
      className="rounded-[24px] border border-[#E6E3DC] bg-white p-4 shadow-[0_14px_40px_-24px_rgba(22,27,25,0.14)] sm:rounded-[26px] sm:p-5"
    >
      <div className="grid gap-2.5 md:grid-cols-[1.5fr_0.9fr_0.9fr_auto] md:items-center md:gap-3">
        <label className="flex min-h-12 items-center gap-2.5 rounded-2xl border border-[#E6E3DC] bg-[#F8F7F4]/80 px-3.5 transition-colors focus-within:border-[#1B5E4B] focus-within:bg-white sm:px-4">
          <Search className="h-4 w-4 shrink-0 text-[#1B5E4B]" aria-hidden="true" />
          <span className="sr-only">Tìm theo tên đường, khu vực, tiện ích hoặc mã phòng</span>
          <input
            name="q"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo đường, khu vực, tiện ích..."
            className="w-full bg-transparent text-sm font-medium text-[#161B19] outline-none placeholder:font-normal placeholder:text-[#59635F]"
          />
        </label>

        <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 md:contents">
          <EditorialSelect
            name="district"
            value={district}
            onChange={(val) => {
              setDistrict(val);
              scheduleNavigate({ district: val });
            }}
            options={districtOptions}
            ariaLabel="Chọn quận khu vực"
            icon={<MapPin className="h-3.5 w-3.5 text-[#1B5E4B] md:h-4 md:w-4" aria-hidden="true" />}
            variant="boxed"
            menuMinWidth={210}
          />

          <EditorialSelect
            name="sort"
            value={sort}
            onChange={(val) => {
              setSort(val);
              scheduleNavigate({ sort: val });
            }}
            options={CATALOG_SORT_OPTIONS}
            ariaLabel="Sắp xếp danh sách phòng"
            icon={<ArrowUpDown className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />}
            variant="boxed"
            menuMinWidth={210}
          />
        </div>

        <button
          type="submit"
          className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-[#161B19] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#1B5E4B] md:min-h-12"
        >
          Lọc phòng
        </button>
      </div>

      {/* Bộ lọc chip xuống dòng tự nhiên, vùng chạm tối thiểu 44px */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3 md:mt-3.5 md:pt-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {statusOptions.map((option) => {
            const active = status === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  setStatus(option.value);
                  scheduleNavigate({ status: option.value });
                }}
                aria-pressed={active}
                className={`min-h-11 rounded-full px-3.5 py-2 text-xs font-semibold transition-[color,background-color,transform] duration-200 active:scale-95 ${
                  active
                    ? "bg-[#1B5E4B] text-white"
                    : "bg-[#F8F7F4] text-[#161B19] hover:bg-[#EAF4F0]"
                }`}
              >
                {option.label}
              </button>
            );
          })}

          <span className="mx-1 hidden h-4 w-px shrink-0 bg-stone-200 sm:inline-block" aria-hidden="true" />

          {priceOptions.map((option) => {
            const active = price === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  setPrice(option.value);
                  scheduleNavigate({ price: option.value });
                }}
                aria-pressed={active}
                className={`min-h-11 rounded-full px-3.5 py-2 text-xs font-semibold transition-[color,background-color,border-color,transform] duration-200 active:scale-95 ${
                  active
                    ? "bg-[#161B19] text-white"
                    : "border border-[#E6E3DC] bg-white text-[#161B19] hover:border-[#1B5E4B]"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        {hasFilter && (
          <button
            type="button"
            onClick={resetAll}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-[#59635F] transition-colors hover:bg-[#F8F7F4] hover:text-[#161B19]"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Xóa bộ lọc
          </button>
        )}
      </div>
    </form>
  );
}
