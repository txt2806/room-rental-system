import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

type PaginationQueryValue = string | number | undefined | null;

function buildPageHref(
  basePath: string,
  page: number,
  queryParams: Record<string, PaginationQueryValue>,
  hash?: string,
): string {
  const params = new URLSearchParams();
  for (const [key, raw] of Object.entries(queryParams)) {
    if (key === "page") continue;
    if (raw === undefined || raw === null) continue;
    const str = String(raw).trim();
    if (!str) continue;
    params.set(key, str);
  }
  if (page > 1) {
    params.set("page", String(page));
  }
  const qs = params.toString();
  const suffix = hash ? `#${hash.replace(/^#/, "")}` : "";
  return `${qs ? `${basePath}?${qs}` : basePath}${suffix}`;
}

function buildPageSlots(currentPage: number, totalPages: number): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const slots: Array<number | "ellipsis"> = [1];
  const windowStart = Math.max(2, currentPage - 1);
  const windowEnd = Math.min(totalPages - 1, currentPage + 1);

  if (windowStart > 2) {
    slots.push("ellipsis");
  }
  for (let p = windowStart; p <= windowEnd; p += 1) {
    slots.push(p);
  }
  if (windowEnd < totalPages - 1) {
    slots.push("ellipsis");
  }
  slots.push(totalPages);
  return slots;
}

/**
 * Server Component phân trang thuần `<Link>` (Zero Client JS, Googlebot crawlable, WCAG 2.2 AA 44×44px).
 * Tự bỏ `?page=1` trên trang đầu để giữ canonical URL sạch và bảo toàn toàn bộ query lọc đang chọn.
 */
export function PaginationNav({
  basePath,
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  queryParams = {},
  hash,
  itemLabel = "phòng",
}: {
  basePath: string;
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  queryParams?: Record<string, PaginationQueryValue>;
  hash?: string;
  itemLabel?: string;
}) {
  if (totalPages <= 1 || totalItems <= 0) return null;

  const safeCurrent = Math.min(Math.max(1, currentPage), totalPages);
  const startItem = (safeCurrent - 1) * pageSize + 1;
  const endItem = Math.min(safeCurrent * pageSize, totalItems);
  const slots = buildPageSlots(safeCurrent, totalPages);

  return (
    <nav
      aria-label="Phân trang danh sách"
      className="mt-8 flex flex-col items-center justify-between gap-4 border-t border-[#E6E3DC] pt-6 sm:flex-row md:mt-10"
    >
      <p className="text-xs font-medium text-[#59635F] sm:text-sm">
        Hiển thị{" "}
        <strong className="price-number font-semibold text-[#161B19]">
          {startItem}–{endItem}
        </strong>{" "}
        trong tổng số{" "}
        <strong className="price-number font-semibold text-[#161B19]">{totalItems}</strong> {itemLabel}{" "}
        <span className="text-[#59635F]">
          (Trang {safeCurrent}/{totalPages})
        </span>
      </p>

      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {safeCurrent > 1 ? (
          <Link
            href={buildPageHref(basePath, safeCurrent - 1, queryParams, hash)}
            rel="prev"
            aria-label={`Trang trước (Trang ${safeCurrent - 1})`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E6E3DC] bg-white px-3.5 text-xs font-semibold text-[#161B19] transition-colors hover:border-[#1B5E4B] hover:text-[#1B5E4B] sm:px-4 sm:text-sm"
          >
            <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Trước</span>
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className="inline-flex min-h-11 cursor-not-allowed items-center gap-1.5 rounded-full border border-[#E6E3DC]/70 bg-[#F8F7F4] px-3.5 text-xs font-semibold text-[#59635F]/60 sm:px-4 sm:text-sm"
          >
            <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Trước</span>
          </span>
        )}

        <ol className="flex items-center gap-1">
          {slots.map((slot, index) =>
            slot === "ellipsis" ? (
              <li
                key={`ellipsis-${index}`}
                aria-hidden="true"
                className="inline-flex min-h-11 min-w-8 items-center justify-center text-sm font-semibold text-[#59635F]"
              >
                …
              </li>
            ) : slot === safeCurrent ? (
              <li key={slot}>
                <span
                  aria-current="page"
                  className="price-number inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-[#161B19] px-3 text-xs font-bold text-white sm:text-sm"
                >
                  {slot}
                </span>
              </li>
            ) : (
              <li key={slot}>
                <Link
                  href={buildPageHref(basePath, slot, queryParams, hash)}
                  aria-label={`Trang ${slot}`}
                  className="price-number inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[#E6E3DC] bg-white px-3 text-xs font-semibold text-[#161B19] transition-colors hover:border-[#1B5E4B] hover:bg-[#EAF4F0] hover:text-[#1B5E4B] sm:text-sm"
                >
                  {slot}
                </Link>
              </li>
            ),
          )}
        </ol>

        {safeCurrent < totalPages ? (
          <Link
            href={buildPageHref(basePath, safeCurrent + 1, queryParams, hash)}
            rel="next"
            aria-label={`Trang sau (Trang ${safeCurrent + 1})`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E6E3DC] bg-white px-3.5 text-xs font-semibold text-[#161B19] transition-colors hover:border-[#1B5E4B] hover:text-[#1B5E4B] sm:px-4 sm:text-sm"
          >
            <span>Sau</span>
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className="inline-flex min-h-11 cursor-not-allowed items-center gap-1.5 rounded-full border border-[#E6E3DC]/70 bg-[#F8F7F4] px-3.5 text-xs font-semibold text-[#59635F]/60 sm:px-4 sm:text-sm"
          >
            <span>Sau</span>
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </span>
        )}
      </div>
    </nav>
  );
}
