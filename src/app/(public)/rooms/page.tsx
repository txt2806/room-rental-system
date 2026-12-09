import type { Metadata } from "next";
import Link from "next/link";
import { LayoutGrid, LocateFixed, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { AnimatedCard } from "@/components/motion/AnimatedCard";
import { AnimatedReveal } from "@/components/motion/AnimatedReveal";
import { MaskedTextReveal } from "@/components/motion/MaskedTextReveal";
import { MotionRoot } from "@/components/motion/MotionRoot";
import { PaginationNav } from "@/components/public/PaginationNav";
import { RoomCard } from "@/components/public/RoomCard";
import { RoomsCatalogFilter } from "@/components/public/RoomsCatalogFilter";
import { SeoBentoStats } from "@/components/public/SeoBentoStats";
import { SeoFaqAccordion } from "@/components/public/SeoFaqAccordion";
import { SiteFooter } from "@/components/public/SiteFooter";
import { formatVnd } from "@/lib/format";
import {
  getPaginatedPublicRoomsStrict,
  getPublicMarketSummaryStrict,
  getSiteSettings,
} from "@/lib/repository";
import {
  buildRoomsListFaq,
  buildRoomsListJsonLd,
  buildRoomsListMetadata,
  resolveServiceArea,
  serializeJsonLd,
} from "@/lib/seo";

export const revalidate = 60;

const ROOMS_PAGE_SIZE = 12;

type RoomsSearchParams = {
  q?: string;
  price?: string;
  status?: string;
  district?: string;
  sort?: string;
  page?: string;
};

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<RoomsSearchParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const price = params.price ?? "all";
  const status = (params.status ?? "all").trim().toLowerCase();
  const district = params.district ?? "all";
  const sort = params.sort ?? "new";

  const [paginated, allSummary, settings] = await Promise.all([
    getPaginatedPublicRoomsStrict({
      q: query,
      price,
      status,
      district,
      sort,
      page: params.page,
      pageSize: ROOMS_PAGE_SIZE,
      clampPage: true,
    }),
    getPublicMarketSummaryStrict(),
    getSiteSettings(),
  ]);

  return buildRoomsListMetadata(allSummary, settings, params, {
    page: paginated.page,
    requestedPage: paginated.requestedPage,
    totalPages: paginated.totalPages,
  });
}

// 100% Server Component — Tab Danh sách phòng đặt cạnh Bản đồ (/map), giữ trọn semantic HTML & SEO/GEO/AEO
export default async function RoomsListPage({
  searchParams,
}: {
  searchParams: Promise<RoomsSearchParams>;
}) {
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const price = params.price ?? "all";
  const status = (params.status ?? "all").trim().toLowerCase();
  const district = params.district ?? "all";
  const sort = params.sort ?? "new";

  const hasActiveFilter = Boolean(
    query || price !== "all" || status !== "all" || district !== "all" || sort !== "new",
  );
  const hasWhereFilter = Boolean(query || price !== "all" || status !== "all" || district !== "all");

  const [paginated, allSummary, filteredSummary, settings] = await Promise.all([
    getPaginatedPublicRoomsStrict({
      q: query,
      price,
      status,
      district,
      sort,
      page: params.page,
      pageSize: ROOMS_PAGE_SIZE,
      clampPage: true,
    }),
    getPublicMarketSummaryStrict(),
    hasWhereFilter
      ? getPublicMarketSummaryStrict({ q: query, price, status, district })
      : Promise.resolve(null),
    getSiteSettings(),
  ]);

  const { items: pageRooms, total: filteredTotal, page: currentPage, totalPages } = paginated;
  const districts = allSummary.districts;
  const allStats = allSummary.stats;
  const activeStats = filteredSummary ? filteredSummary.stats : allStats;
  const faqItems = buildRoomsListFaq(allSummary, settings);
  const jsonLd = buildRoomsListJsonLd(pageRooms, settings, faqItems, {
    stats: allStats,
    cities: allSummary.cities,
    totalCount: filteredTotal,
    page: currentPage,
    pageSize: ROOMS_PAGE_SIZE,
  });
  const brand = settings.brandName || "HT Apartment";
  const area = resolveServiceArea(settings, allSummary);

  const mapParams = new URLSearchParams();
  if (query) mapParams.set("q", query);
  if (district !== "all") mapParams.set("district", district);
  if (price !== "all") mapParams.set("price", price);
  if (status !== "all") mapParams.set("status", status);
  const mapHref = mapParams.toString() ? `/map?${mapParams.toString()}` : "/map";

  const paginationQueryParams = {
    q: query || undefined,
    price: price !== "all" ? price : undefined,
    status: status !== "all" ? status : undefined,
    district: district !== "all" ? district : undefined,
    sort: sort !== "new" ? sort : undefined,
  };

  const activeFilterParts: string[] = [];
  if (district !== "all") activeFilterParts.push(`khu vực ${district}`);
  if (query) activeFilterParts.push(`từ khóa "${query}"`);
  if (price === "under3") activeFilterParts.push("tiền thuê dưới 3 triệu");
  if (price === "3to5") activeFilterParts.push("tiền thuê 3–5 triệu");
  if (price === "over5") activeFilterParts.push("tiền thuê trên 5 triệu");
  if (status === "available") activeFilterParts.push("chỉ phòng còn trống");
  if (status === "soon") activeFilterParts.push("chỉ phòng sắp trống");
  if (status === "rented") activeFilterParts.push("chỉ phòng đã thuê");

  const resultsHeading = hasActiveFilter
    ? `Kết quả lọc (${filteredTotal} phòng${activeFilterParts.length > 0 ? ` — ${activeFilterParts.join(", ")}` : ""})`
    : `Toàn bộ ${filteredTotal} phòng đang đăng (${activeStats.availableCount} còn trống)`;

  const updatedDateLabel = activeStats.latestUpdatedAt
    ? new Intl.DateTimeFormat("vi-VN", { dateStyle: "long" }).format(new Date(activeStats.latestUpdatedAt))
    : null;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      <MotionRoot>
        <main id="main-content">
        <section className="container-shell pb-10 pt-6 md:pb-14 md:pt-10">
          <nav className="mb-4 text-sm text-stone-600" aria-label="Đường dẫn">
            <ol className="flex flex-wrap items-center gap-1.5">
              <li>
                <Link href="/" className="hover:text-[#141413] hover:underline">
                  Trang chủ
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page" className="font-semibold text-[#141413]">
                Danh sách phòng
              </li>
            </ol>
          </nav>

          <div className="mb-6 flex flex-col justify-between gap-5 md:mb-8 lg:flex-row lg:items-end">
            <div className="max-w-3xl">
              <MaskedTextReveal immediate>
                <h1 className="display-title text-4xl font-bold sm:text-5xl md:text-6xl">
                  Danh sách phòng trọ công khai{area ? ` tại ${area}` : ""}.
                </h1>
              </MaskedTextReveal>
              <p className="mt-4 max-w-2xl text-base leading-7 text-[#59635F]">
                Đang xem <strong className="font-semibold text-[#161B19]">{filteredTotal}</strong> /{" "}
                {allStats.totalRooms} phòng trên {brand} ({activeStats.availableCount} còn trống
                {activeStats.soonCount > 0 ? `, ${activeStats.soonCount} sắp trống` : ""})
                {totalPages > 1 ? ` · Trang ${currentPage}/${totalPages}` : ""}.
                {activeStats.minPrice !== null && activeStats.maxPrice !== null ? (
                  <>
                    {" "}
                    Tiền thuê cơ bản trong nhóm này từ{" "}
                    <strong className="price-number font-semibold text-[#161B19]">
                      {formatVnd(activeStats.minPrice, true)} – {formatVnd(activeStats.maxPrice, true)}/tháng
                    </strong>
                    .
                  </>
                ) : null}
                {updatedDateLabel ? ` Cập nhật gần nhất ${updatedDateLabel}.` : ""}
              </p>
            </div>

            {/* Segmented Switcher giữa Danh sách (/rooms) và Bản đồ (/map) */}
            <div className="grid w-full grid-cols-1 gap-1 rounded-2xl border border-[#E6E3DC] bg-white p-1.5 shadow-sm min-[340px]:grid-cols-2 min-[340px]:rounded-full sm:inline-flex sm:w-fit">
              <span
                aria-current="page"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[#161B19] px-3.5 text-xs font-semibold text-white sm:gap-2 sm:px-4 sm:text-sm"
              >
                <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />
                Danh sách ({filteredTotal})
              </span>
              <Link
                href={mapHref}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-[#161B19] transition-colors hover:bg-[#EAF4F0] hover:text-[#1B5E4B] sm:gap-2 sm:px-4 sm:text-sm"
              >
                <LocateFixed className="h-4 w-4 shrink-0 text-[#1B5E4B]" aria-hidden="true" />
                Xem bản đồ
              </Link>
            </div>
          </div>

          <div className="mb-6 md:mb-8">
            <RoomsCatalogFilter
              initialQuery={query}
              initialPrice={price}
              initialStatus={status}
              initialDistrict={district}
              initialSort={sort}
              districts={districts}
            />
          </div>

          {/* Heading H2 đúng cấp bậc trước các RoomCard (H3) + giải đáp nhanh ngân sách tiền thuê vs tổng chi phí */}
          <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[#E6E3DC] pb-5 md:flex-row md:items-end">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-[-0.025em] text-[#161B19] sm:text-3xl">
                {resultsHeading}
              </h2>
              {activeStats.minPrice !== null && activeStats.minEstimate !== null && (
                <p className="mt-2 flex items-start gap-2 text-sm leading-6 text-[#59635F]">
                  <ShieldCheck className="mt-1 h-4 w-4 shrink-0 text-[#1B5E4B]" aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-[#161B19]">Lưu ý ngân sách:</strong> Bộ lọc tính theo{" "}
                    <em>tiền thuê phòng</em> (từ {formatVnd(activeStats.minPrice, true)}/tháng); tổng chi phí ở thực tế
                    cho 1 người (cộng điện 70 kWh, nước theo đơn vị niêm yết và dịch vụ) trong nhóm này từ{" "}
                    <strong className="price-number font-semibold text-[#161B19]">
                      {formatVnd(activeStats.minEstimate, true)}/tháng
                    </strong>
                    .
                  </span>
                </p>
              )}
            </div>
          </div>

          {pageRooms.length > 0 ? (
            <>
              <div className="grid gap-x-5 gap-y-7 sm:grid-cols-2 md:gap-x-6 md:gap-y-8 lg:grid-cols-4">
                {pageRooms.map((room, index) => (
                  <AnimatedCard key={room.id} index={index}>
                    <RoomCard
                      room={room}
                      priority={index === 0}
                      fetchPriority={index === 0 ? "high" : undefined}
                    />
                  </AnimatedCard>
                ))}
              </div>

              <PaginationNav
                basePath="/rooms"
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={filteredTotal}
                pageSize={ROOMS_PAGE_SIZE}
                queryParams={paginationQueryParams}
              />
            </>
          ) : (
            <div className="rounded-3xl border border-stone-200 bg-white px-6 py-16 text-center">
              <SlidersHorizontal className="mx-auto h-9 w-9 text-stone-400" aria-hidden="true" />
              <h3 className="mt-4 text-xl font-semibold text-[#161B19]">
                Không tìm thấy phòng phù hợp bộ lọc hiện tại
              </h3>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-stone-600">
                Hiện chưa có phòng công khai nào khớp đồng thời các tiêu chí bạn chọn. Hãy nới rộng khoảng tiền thuê,
                bỏ lọc khu vực hoặc chuyển sang bản đồ quét theo bán kính 1–15 km.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/rooms"
                  className="inline-flex min-h-11 items-center rounded-full bg-[#141413] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1B5E4B]"
                >
                  Xem toàn bộ {allStats.totalRooms} phòng
                </Link>
                <Link
                  href="/map"
                  className="inline-flex min-h-11 items-center rounded-full border border-stone-300 bg-white px-5 text-sm font-semibold text-[#141413] transition-colors hover:border-[#1B5E4B] hover:text-[#1B5E4B]"
                >
                  Tìm trên bản đồ
                </Link>
              </div>
            </div>
          )}
        </section>

        <AnimatedReveal>
          <SeoBentoStats
            stats={activeStats}
            serviceArea={area}
            brandName={brand}
            scopeLabel={
              hasActiveFilter
                ? `Số liệu tổng hợp riêng cho ${filteredTotal} phòng khớp bộ lọc hiện tại trên ${brand}.`
                : `Số liệu tổng hợp từ toàn bộ ${allStats.totalRooms} phòng đang đăng công khai${area ? ` tại ${area}` : ""} trên ${brand}.`
            }
          />
        </AnimatedReveal>

        <AnimatedReveal>
          <SeoFaqAccordion
            items={faqItems}
            heading={`Giải đáp khi so sánh phòng trên ${brand}`}
            description="Phân biệt tiền thuê cơ bản với tổng chi phí tháng và cách đọc bảng phí điện nước trước khi hẹn xem."
          />
        </AnimatedReveal>

        <SiteFooter settings={settings} />
        </main>
      </MotionRoot>
    </>
  );
}
