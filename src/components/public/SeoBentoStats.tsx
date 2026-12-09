import Link from "next/link";
import { ArrowUpRight, MapPin } from "lucide-react";
import { formatVnd } from "@/lib/format";
import type { MarketStats } from "@/lib/seo/stats";

export function SeoBentoStats({
  stats,
  serviceArea,
  brandName,
  scopeLabel,
}: {
  stats: MarketStats;
  serviceArea: string;
  brandName: string;
  scopeLabel?: string;
}) {
  if (stats.totalRooms === 0) return null;

  const scopeText =
    scopeLabel ??
    `Số liệu tổng hợp trực tiếp từ các phòng đang đăng công khai${serviceArea ? ` tại ${serviceArea}` : ""} trên ${brandName}.`;

  return (
    <section
      id="market-overview"
      aria-labelledby="market-overview-heading"
      className="container-shell cv-auto scroll-mt-24 py-10 md:py-14"
    >
      <div className="mb-6 flex flex-col justify-between gap-4 md:mb-8 md:flex-row md:items-end">
        <div>
          <h2 id="market-overview-heading" className="display-title text-3xl font-bold sm:text-4xl md:text-5xl">
            Tổng quan giá thuê &amp; phòng trống
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#59635F] md:mt-3.5 md:text-base">
            {scopeText}
          </p>
        </div>
        <Link
          href="/map"
          className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full border border-[#E6E3DC] bg-white px-5 text-sm font-semibold text-[#161B19] transition-colors hover:border-[#1B5E4B] hover:text-[#1B5E4B]"
        >
          Xem trên bản đồ bán kính
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {/* Bento Grid 2x2: chỉ dùng <dt> và <dd> bên trong <dl> > <div> để đạt chuẩn HTML5 & Accessibility 100 */}
      <div className="grid gap-5 md:grid-cols-12 md:gap-6">
        <dl className="grid grid-cols-1 gap-4 min-[380px]:grid-cols-2 sm:gap-5 md:col-span-7">
          <div className="paper-card flex min-w-0 flex-col justify-between rounded-[20px] p-4 sm:rounded-[24px] sm:p-6">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#59635F] sm:text-xs">
              Tiền thuê trung bình
            </dt>
            <dd className="price-number mt-2.5 break-words text-2xl font-bold text-[#161B19] sm:mt-3 sm:text-3xl md:text-4xl">
              {stats.averagePrice !== null ? formatVnd(stats.averagePrice, true) : "—"}
              <span className="ml-1 text-xs font-medium text-[#59635F] sm:text-sm">/th</span>
            </dd>
            {stats.minPrice !== null && stats.maxPrice !== null && (
              <dd className="mt-2 text-[11px] leading-4 text-[#59635F] sm:text-xs sm:leading-5">
                Tiền phòng{" "}
                <strong className="text-[#161B19]">{formatVnd(stats.minPrice, true)}</strong> –{" "}
                <strong className="text-[#161B19]">{formatVnd(stats.maxPrice, true)}</strong>
              </dd>
            )}
          </div>

          <div className="flex min-w-0 flex-col justify-between rounded-[20px] bg-[#1B5E4B] p-4 text-white shadow-[0_18px_40px_-22px_rgba(27,94,75,0.55)] sm:rounded-[24px] sm:p-6">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-white/80 sm:text-xs">
              Phòng đang mở thuê
            </dt>
            <dd className="price-number mt-2.5 break-words text-2xl font-bold sm:mt-3 sm:text-3xl md:text-4xl">
              {stats.availableCount}
              <span className="ml-1 text-xs font-medium text-white/85 sm:ml-1.5 sm:text-base">trống</span>
            </dd>
            <dd className="mt-2 text-[11px] leading-4 text-white/85 sm:text-xs sm:leading-5">
              Tổng {stats.totalRooms} tin
              {stats.soonCount > 0 ? ` · ${stats.soonCount} sắp trống` : ""}
              {stats.rentedCount > 0 ? ` · ${stats.rentedCount} đã thuê` : ""}
            </dd>
          </div>

          <div className="min-w-0 rounded-[20px] border border-[#1B5E4B]/15 bg-[#EAF4F0] p-4 sm:rounded-[24px] sm:p-6">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#1B5E4B] sm:text-xs">
              Tổng chi phí 1 người
            </dt>
            <dd className="price-number mt-2.5 break-words text-lg font-bold text-[#161B19] min-[380px]:text-xl sm:mt-3 sm:text-2xl md:text-3xl">
              {stats.minEstimate && stats.maxEstimate
                ? stats.minEstimate === stats.maxEstimate
                  ? formatVnd(stats.minEstimate, true)
                  : `${formatVnd(stats.minEstimate, true)}–${formatVnd(stats.maxEstimate, true)}`
                : `${stats.averageAreaSqm ?? "—"} m²`}
            </dd>
            <dd className="mt-2 text-[11px] leading-4 text-[#59635F] sm:text-xs sm:leading-5">
              Ước tính gồm điện (70 kWh), nước (4 m³) &amp; phí đã niêm yết.
            </dd>
          </div>

          <div className="paper-card flex min-w-0 flex-col justify-between rounded-[20px] p-4 sm:rounded-[24px] sm:p-6">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#59635F] sm:text-xs">
              Diện tích trung bình
            </dt>
            <dd className="price-number mt-2.5 break-words text-2xl font-bold text-[#161B19] sm:mt-3 sm:text-3xl">
              {stats.averageAreaSqm ?? "—"} m²
            </dd>
            <dd className="mt-2 text-[11px] leading-4 text-[#59635F] sm:text-xs sm:leading-5">
              Không cần đăng nhập · lưu phòng tại trình duyệt &amp; liên hệ trực tiếp.
            </dd>
          </div>
        </dl>

        {/* Cột khu vực: Internal link ngữ nghĩa sang /rooms?district=... */}
        <div className="paper-card flex min-w-0 flex-col justify-between rounded-[24px] p-5 sm:p-6 md:col-span-5">
          <div>
            <h3 className="font-display text-xl font-bold text-[#161B19]">
              Khu vực đang có phòng đăng
            </h3>
            <p className="mt-1.5 text-xs leading-5 text-[#59635F]">
              Chọn khu vực để lọc nhanh danh sách phòng kèm khoảng tiền thuê cơ bản.
            </p>

            <ul className="mt-4 divide-y divide-[#E6E3DC]">
              {stats.districts.slice(0, 6).map((district) => (
                <li key={district.name} className="py-1.5 first:pt-0 last:pb-0">
                  <Link
                    href={`/rooms?district=${encodeURIComponent(district.name)}`}
                    className="group flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl py-1.5 transition-colors hover:text-[#1B5E4B]"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <MapPin className="h-4 w-4 shrink-0 text-[#59635F] group-hover:text-[#1B5E4B]" aria-hidden="true" />
                      <span className="break-words font-semibold text-[#161B19] group-hover:text-[#1B5E4B]">
                        {district.name}
                      </span>
                      <span className="shrink-0 rounded-full bg-[#EAF4F0] px-2 py-0.5 text-[11px] font-medium text-[#1B5E4B]">
                        {district.count} phòng
                      </span>
                    </span>
                    <span className="price-number shrink-0 text-xs font-bold text-[#161B19]">
                      {district.minPrice === district.maxPrice
                        ? formatVnd(district.minPrice, true)
                        : `${formatVnd(district.minPrice, true)} – ${formatVnd(district.maxPrice, true)}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {stats.latestUpdatedAt && (
            <p className="mt-5 border-t border-[#E6E3DC] pt-3 text-xs text-[#59635F]">
              Cập nhật gần nhất:{" "}
              <time dateTime={stats.latestUpdatedAt}>
                {new Intl.DateTimeFormat("vi-VN", { dateStyle: "long" }).format(new Date(stats.latestUpdatedAt))}
              </time>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
