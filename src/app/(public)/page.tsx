import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, LayoutGrid, LocateFixed, Map, MapPin, Search, SlidersHorizontal } from "lucide-react";
import { AnimatedCard } from "@/components/motion/AnimatedCard";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { AnimatedHero, AnimatedHeroItem } from "@/components/motion/AnimatedHero";
import { AnimatedReveal } from "@/components/motion/AnimatedReveal";
import { EditorialImageReveal } from "@/components/motion/EditorialImageReveal";
import { HeroParallaxFrame } from "@/components/motion/HeroParallaxFrame";
import { HeroParallaxLayer } from "@/components/motion/HeroParallaxLayer";
import { MagneticAction } from "@/components/motion/MagneticAction";
import { MarqueeTicker } from "@/components/motion/MarqueeTicker";
import { MaskedTextReveal } from "@/components/motion/MaskedTextReveal";
import { MotionRoot } from "@/components/motion/MotionRoot";
import { ScrollScaleShowcase } from "@/components/motion/ScrollScaleShowcase";
import { ContactLinks } from "@/components/public/ContactLinks";
import { HomeSearchBar } from "@/components/public/HomeSearchBar";
import { PaginationNav } from "@/components/public/PaginationNav";
import { RoomCard } from "@/components/public/RoomCard";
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
  buildHomeFaq,
  buildHomeJsonLd,
  buildHomeMetadata,
  resolveServiceArea,
  serializeJsonLd,
} from "@/lib/seo";

export const revalidate = 60;

const HOME_PAGE_SIZE = 8;

type HomeSearchParams = {
  q?: string;
  price?: string;
  sort?: string;
  status?: string;
  page?: string;
};

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<HomeSearchParams>;
}): Promise<Metadata> {
  const [params, marketSummary, settings] = await Promise.all([
    searchParams,
    getPublicMarketSummaryStrict(),
    getSiteSettings(),
  ]);
  return buildHomeMetadata(marketSummary, settings, params);
}

// 100% Server Component: Toàn bộ Heading, semantic HTML (<section>, <article>, <dl>, <details>, <footer>) và rooms.map() chạy trên Server
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<HomeSearchParams>;
}) {
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const price = params.price ?? "all";
  const sort = params.sort ?? "new";
  const status = (params.status ?? "all").trim().toLowerCase();

  const [paginated, marketSummary, settings] = await Promise.all([
    getPaginatedPublicRoomsStrict({
      q: query,
      price,
      sort,
      status,
      page: params.page,
      pageSize: HOME_PAGE_SIZE,
      clampPage: true,
    }),
    getPublicMarketSummaryStrict(),
    getSiteSettings(),
  ]);

  const { items: pageRooms, total: matchedTotal, page: currentPage, totalPages } = paginated;
  const { stats, cities } = marketSummary;
  const faqItems = buildHomeFaq(marketSummary, settings);
  const jsonLd = buildHomeJsonLd(pageRooms, settings, faqItems, {
    stats,
    cities,
    totalCount: stats.totalRooms,
    page: currentPage,
    pageSize: HOME_PAGE_SIZE,
  });
  const brand = settings.brandName || "HT Apartment";
  const area = resolveServiceArea(settings, marketSummary);
  const activeDistrictNames = stats.districts.slice(0, 4).map((d) => d.name);
  const marqueeFacts = [
    `Kênh môi giới phòng trọ${area ? ` ${area}` : ""} công khai giá thuê`,
    "Tách rõ đơn giá điện, nước, dịch vụ và ước tính chi phí tháng",
    "Không yêu cầu tạo tài khoản hay đặt cọc qua website",
    "Liên hệ trực tiếp người phụ trách qua Gọi điện · Zalo · Messenger",
    "Bản đồ lọc phòng theo bán kính đường chim bay 1–15 km",
    ...activeDistrictNames.map((name) => `Phòng trọ khu vực ${name}`),
  ];

  const paginationQueryParams = {
    q: query || undefined,
    price: price !== "all" ? price : undefined,
    sort: sort !== "new" ? sort : undefined,
    status: status !== "all" ? status : undefined,
  };

  return (
    <>
      <link
        rel="preload"
        as="image"
        href="/hero-room-mobile.webp"
        media="(max-width: 640px)"
        fetchPriority="high"
      />
      <link
        rel="preload"
        as="image"
        href="/hero-room-desktop.webp"
        media="(min-width: 641px)"
        fetchPriority="high"
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      <MotionRoot>
        <main id="main-content">
          {/* HERO SECTION — Cân đối chiều cao vừa vặn cả Mobile (từ 320px) và Desktop */}
          <section className="container-shell relative pt-4 md:pt-7">
            <HeroParallaxFrame
              className="hero-photo relative min-h-[430px] overflow-hidden rounded-[24px] shadow-[0_26px_80px_-34px_rgba(20,20,19,0.26)] sm:min-h-[540px] sm:rounded-[28px] md:min-h-[600px] md:rounded-[34px]"
              background={
                <picture>
                  <source media="(max-width: 640px)" srcSet="/hero-room-mobile.webp" type="image/webp" />
                  <source media="(min-width: 641px)" srcSet="/hero-room-desktop.webp" type="image/webp" />
                  <img
                    src="/hero-room-desktop.webp"
                    alt={`Không gian phòng trọ công khai tại ${brand}`}
                    width={1200}
                    height={800}
                    fetchPriority="high"
                    decoding="sync"
                    className="h-full w-full object-cover object-center"
                  />
                </picture>
              }
            >
              <div className="relative z-10 grid min-h-[420px] items-center gap-8 px-4 pb-16 pt-8 min-[360px]:px-5 sm:min-h-[520px] sm:px-8 sm:pb-20 sm:pt-12 md:min-h-[580px] md:px-14 md:pb-24 lg:grid-cols-[1.22fr_0.78fr] lg:px-16">
                <AnimatedHero className="min-w-0 max-w-[740px] text-left">
                  <MaskedTextReveal immediate delay={0.05}>
                    <h1 className="display-title max-w-[690px] text-[28px] font-bold min-[360px]:text-[34px] sm:text-[52px] lg:text-[66px]">
                      Thuê phòng trọ{area ? ` ${area}` : ""} rõ giá thuê và chi phí hàng tháng.
                    </h1>
                  </MaskedTextReveal>

                  <AnimatedHeroItem y={14}>
                    <p className="mt-4 max-w-xl text-sm leading-6 text-[#59635F] sm:mt-6 sm:text-base sm:leading-7 md:text-lg md:leading-8">
                      {brand} là kênh môi giới phòng trọ trực tiếp{area ? ` tại ${area}` : ""}
                      {activeDistrictNames.length > 0 ? ` (hiện có phòng tại ${activeDistrictNames.join(", ")})` : ""}.
                      Mỗi tin phòng công khai ảnh, diện tích, đơn giá điện nước và tổng chi phí ước tính để bạn liên hệ
                      xem phòng trực tiếp không cần tài khoản.
                    </p>
                  </AnimatedHeroItem>

                  <AnimatedHeroItem y={14}>
                    <div className="mt-6 grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2 sm:mt-8 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
                      <MagneticAction className="w-full sm:w-auto">
                        <a
                          href="#rooms"
                          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#161B19] px-4 text-sm font-semibold text-white shadow-[0_14px_30px_-10px_rgba(22,27,25,0.45)] transition-colors hover:bg-[#1B5E4B] sm:w-auto sm:px-6 md:min-h-[52px] md:px-7 md:text-base"
                        >
                          <Search className="h-4 w-4 shrink-0 md:h-5 md:w-5" aria-hidden="true" />
                          <span>Xem phòng ngay</span>
                        </a>
                      </MagneticAction>

                      <MagneticAction className="w-full sm:w-auto">
                        <Link
                          href="/map"
                          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-[#E6E3DC] bg-white/95 px-4 text-sm font-semibold text-[#161B19] backdrop-blur-md transition-colors hover:border-[#1B5E4B] hover:text-[#1B5E4B] sm:w-auto sm:px-6 md:min-h-[52px] md:px-7 md:text-base"
                        >
                          <Map className="h-4 w-4 shrink-0 text-[#1B5E4B] md:h-5 md:w-5" aria-hidden="true" />
                          <span>Tìm trên bản đồ</span>
                        </Link>
                      </MagneticAction>

                      <Link
                        href="/rooms"
                        className="group inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold text-[#161B19] transition-colors hover:text-[#1B5E4B] min-[380px]:col-span-2 sm:col-span-1 sm:min-h-12 sm:justify-start"
                      >
                        <span>So sánh toàn bộ {stats.totalRooms} phòng</span>
                        <ArrowRight
                          className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:translate-x-1"
                          aria-hidden="true"
                        />
                      </Link>
                    </div>
                  </AnimatedHeroItem>

                  {/* Mobile Compact Liquid Glass Snapshot Pill */}
                  <AnimatedHeroItem y={10} className="mt-5 lg:hidden">
                    <div className="liquid-glass-capsule inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl px-3.5 py-2 text-xs font-semibold text-[#161B19]">
                      <span className="inline-flex items-center gap-1.5 text-[#1B5E4B]">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                        {stats.availableCount > 0
                          ? `${stats.availableCount} phòng trống`
                          : `${stats.totalRooms} tin công khai`}
                      </span>
                      {stats.minPrice !== null && stats.maxPrice !== null && (
                        <>
                          <span className="text-stone-300" aria-hidden="true">·</span>
                          <span className="price-number">
                            {formatVnd(stats.minPrice, true)} – {formatVnd(stats.maxPrice, true)}/th
                          </span>
                        </>
                      )}
                    </div>
                  </AnimatedHeroItem>
                </AnimatedHero>

                {/* Thẻ kính nổi dữ liệu thật (100% computed từ PostgreSQL — zero fake numbers) */}
                <HeroParallaxLayer className="hidden lg:block lg:justify-self-end" offset={-42} delay={0.32}>
                  <aside
                    aria-label="Tổng quan nhanh nguồn phòng"
                    className="map-liquid-glass w-[340px] rounded-[28px] p-6 text-[#161B19]"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-2 rounded-full bg-[#1B5E4B] px-3 py-1 text-xs font-semibold text-white">
                        <span className="h-2 w-2 rounded-full bg-emerald-300" aria-hidden="true" />
                        {stats.availableCount > 0 ? (
                          <>
                            <AnimatedCounter value={stats.availableCount} /> phòng sẵn xem
                          </>
                        ) : (
                          <>
                            <AnimatedCounter value={stats.totalRooms} /> tin công khai
                          </>
                        )}
                      </span>
                      {area && <span className="text-xs font-medium text-[#59635F]">{area}</span>}
                    </div>

                    {stats.minPrice !== null && stats.maxPrice !== null ? (
                      <div className="mt-5 border-b border-[#E6E3DC] pb-5">
                        <p className="text-xs font-medium text-[#59635F]">Khoảng giá đang đăng</p>
                        <p className="price-number mt-1 text-2xl font-bold tracking-[-0.02em] text-[#161B19]">
                          {formatVnd(stats.minPrice, true)} – {formatVnd(stats.maxPrice, true)}
                          <span className="ml-1 text-xs font-medium text-[#59635F]">/tháng</span>
                        </p>
                      </div>
                    ) : (
                      <div className="mt-5 border-b border-[#E6E3DC] pb-5">
                        <p className="text-sm font-semibold text-[#161B19]">Nguồn phòng đang được cập nhật</p>
                      </div>
                    )}

                    {stats.districts.length > 0 && (
                      <div className="mt-4">
                        <p className="text-xs font-medium text-[#59635F]">Khu vực nổi bật</p>
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {stats.districts.slice(0, 4).map((district) => (
                            <Link
                              key={district.name}
                              href={`/rooms?q=${encodeURIComponent(district.name)}`}
                              className="inline-flex items-center gap-1 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#161B19] transition-colors hover:bg-[#1B5E4B] hover:text-white"
                            >
                              <MapPin className="h-3 w-3 text-[#1B5E4B]" aria-hidden="true" />
                              {district.name}
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="mt-5 grid grid-cols-2 gap-2">
                      <Link
                        href="/rooms"
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl bg-white/95 px-3 text-xs font-semibold text-[#161B19] transition-colors hover:bg-[#EAF4F0] hover:text-[#1B5E4B]"
                      >
                        <LayoutGrid className="h-3.5 w-3.5 text-[#1B5E4B]" aria-hidden="true" />
                        Xem danh sách
                      </Link>
                      <Link
                        href="/map"
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl bg-[#161B19] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#1B5E4B]"
                      >
                        <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                        Quét bản đồ
                      </Link>
                    </div>
                  </aside>
                </HeroParallaxLayer>
              </div>
            </HeroParallaxFrame>

            <HomeSearchBar
              initialQuery={query}
              initialPrice={price}
              initialSort={sort}
              initialStatus={status}
            />
          </section>

          {/* EDITORIAL KINETIC RIBBON — GPU translate3d vô tận, tự dừng khi prefers-reduced-motion */}
          <section aria-label="Cam kết minh bạch" className="mt-8 border-y border-[#E6E3DC] bg-white/70 py-3.5 md:mt-10">
            <MarqueeTicker>
              {marqueeFacts.map((fact) => (
                <span
                  key={fact}
                  className="inline-flex items-center gap-3 text-xs font-semibold tracking-[0.01em] text-[#161B19] md:text-sm"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-[#1B5E4B]" aria-hidden="true" />
                  {fact}
                </span>
              ))}
            </MarqueeTicker>
          </section>

          {/* LƯỚI DANH SÁCH PHÒNG — Vòng lặp .map() chạy 100% trên Server */}
          <section id="rooms" className="container-shell scroll-mt-24 py-10 md:py-14">
            <div className="mb-6 flex flex-col justify-between gap-4 sm:mb-8 md:flex-row md:items-end">
              <div className="max-w-3xl">
                <MaskedTextReveal>
                  <h2 className="display-title text-[28px] font-bold min-[360px]:text-[30px] sm:text-4xl md:text-6xl">
                    So sánh phòng trọ rõ giá thuê và bảng phí trước khi đi xem.
                  </h2>
                </MaskedTextReveal>
                <AnimatedReveal y={14} delay={0.1}>
                  <p className="mt-4 max-w-2xl text-sm leading-6 text-[#59635F] sm:mt-5 sm:text-base sm:leading-7">
                    Đang hiển thị <strong className="font-semibold text-[#161B19]">{pageRooms.length}</strong> /{" "}
                    <strong className="font-semibold text-[#161B19]">{matchedTotal}</strong> phòng công khai
                    {area ? ` tại ${area}` : ""} — bấm vào từng thẻ để xem bảng đơn giá điện nước, tổng ước tính 1
                    người hoặc chuyển sang bản đồ quét bán kính 1–15 km.
                  </p>
                </AnimatedReveal>
              </div>

              {/* Thanh chuyển chế độ xem Danh sách / Bản đồ */}
              <AnimatedReveal y={14} delay={0.14} className="w-full sm:w-fit">
                <div className="grid w-full grid-cols-1 gap-1 rounded-2xl border border-[#E6E3DC] bg-white p-1.5 shadow-sm min-[340px]:grid-cols-2 min-[340px]:rounded-full sm:inline-flex sm:w-fit">
                  <Link
                    href="/rooms"
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[#161B19] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1B5E4B] sm:gap-2 sm:px-4 sm:text-sm"
                  >
                    <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Danh sách
                  </Link>
                  <Link
                    href="/map"
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-[#161B19] transition-colors hover:bg-[#EAF4F0] hover:text-[#1B5E4B] sm:gap-2 sm:px-4 sm:text-sm"
                  >
                    <LocateFixed className="h-4 w-4 shrink-0 text-[#1B5E4B]" aria-hidden="true" />
                    Bản đồ
                  </Link>
                </div>
              </AnimatedReveal>
            </div>

            {pageRooms.length > 0 ? (
              <>
                <div className="grid gap-x-5 gap-y-7 sm:grid-cols-2 md:gap-x-6 md:gap-y-8 lg:grid-cols-4">
                  {pageRooms.map((room, index) => (
                    <AnimatedCard key={room.id} index={index}>
                      <RoomCard room={room} />
                    </AnimatedCard>
                  ))}
                </div>

                <PaginationNav
                  basePath="/"
                  hash="rooms"
                  currentPage={currentPage}
                  totalPages={totalPages}
                  totalItems={matchedTotal}
                  pageSize={HOME_PAGE_SIZE}
                  queryParams={paginationQueryParams}
                />

                <AnimatedReveal className="mt-8 flex flex-col items-start justify-between gap-5 rounded-[26px] border border-[#E6E3DC] bg-white px-5 py-5 sm:flex-row sm:items-center md:mt-10 md:px-8 md:py-6">
                  <div>
                    <p className="font-display text-lg font-bold tracking-[-0.02em] text-[#161B19]">
                      Muốn lọc sâu theo quận, diện tích và trạng thái trống?
                    </p>
                    <p className="mt-0.5 text-sm text-[#59635F]">
                      Mở trang Danh sách phòng để so sánh nhanh hoặc Bản đồ để quét theo bán kính quanh trường học.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <MagneticAction>
                      <Link
                        href="/rooms"
                        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#161B19] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1B5E4B]"
                      >
                        Tất cả {stats.totalRooms} phòng
                        <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                      </Link>
                    </MagneticAction>
                    <Link
                      href="/map"
                      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#E6E3DC] bg-[#F8F7F4] px-5 text-sm font-semibold text-[#161B19] transition-colors hover:border-[#1B5E4B] hover:text-[#1B5E4B]"
                    >
                      <Map className="h-4 w-4 shrink-0 text-[#1B5E4B]" aria-hidden="true" />
                      Xem trên bản đồ
                    </Link>
                  </div>
                </AnimatedReveal>
              </>
            ) : (
              <div className="rounded-3xl border border-[#E6E3DC] bg-white px-6 py-14 text-center">
                <SlidersHorizontal className="mx-auto h-9 w-9 text-[#59635F]" aria-hidden="true" />
                <h3 className="mt-4 text-xl font-semibold">Chưa có phòng khớp tiêu chí</h3>
                <p className="mt-2 text-[#59635F]">Thử bỏ từ khóa khu vực hoặc mở rộng khoảng giá thuê.</p>
                <Link
                  href="/#rooms"
                  className="mt-5 inline-flex min-h-11 items-center rounded-full bg-[#161B19] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1B5E4B]"
                >
                  Xóa bộ lọc
                </Link>
              </div>
            )}
          </section>

          {/* ABOUT US — Editorial Spread tách bạch với nhịp thở thoáng */}
          <section id="about" className="cv-auto container-shell scroll-mt-24 py-10 md:py-14">
            <div className="grid items-center gap-8 md:grid-cols-[.92fr_1.08fr] md:gap-14">
              <EditorialImageReveal className="aspect-[4/3] rounded-[24px] sm:aspect-[4/5] sm:rounded-[30px]" parallaxPx={26}>
                <Image
                  src="/about-room.jpg"
                  alt="Góc bàn ăn trong căn phòng ấm"
                  fill
                  sizes="(max-width: 768px) 92vw, 42vw"
                  quality={75}
                  className="object-cover"
                />
              </EditorialImageReveal>

              <div className="min-w-0 max-w-xl">
                <MaskedTextReveal>
                  <h2 className="display-title text-[28px] font-bold min-[360px]:text-[32px] sm:text-5xl md:text-6xl">
                    Một đầu mối môi giới, thông tin chi phí minh bạch.
                  </h2>
                </MaskedTextReveal>
                <AnimatedReveal y={16} delay={0.1}>
                  <p className="mt-5 text-sm leading-7 text-[#59635F] sm:mt-7 sm:text-base sm:leading-8 md:text-lg">
                    {brand} đóng vai trò đơn vị môi giới trực tiếp giúp bạn so sánh phòng, tính trước tổng ngân sách thực
                    tế và hỏi tình trạng trống với người phụ trách ({settings.brokerName || brand}). Mọi tin phòng ghi rõ
                    mã phòng, tiền thuê, đơn giá điện nước, tiền cọc và ngày cập nhật gần nhất.
                  </p>
                </AnimatedReveal>
                <AnimatedReveal y={18} delay={0.18}>
                  <div className="mt-7 grid grid-cols-1 gap-4 border-t border-[#E6E3DC] pt-6 min-[380px]:grid-cols-3 min-[380px]:gap-3 sm:mt-10 sm:gap-6 sm:pt-7">
                    <div>
                      <strong className="font-display block text-lg tracking-[-0.02em] text-[#161B19] sm:text-2xl">
                        Ảnh rõ
                      </strong>
                      <span className="mt-1 block text-xs leading-5 text-[#59635F] sm:text-sm sm:leading-6">
                        Xem trước không gian thật
                      </span>
                    </div>
                    <div>
                      <strong className="font-display block text-lg tracking-[-0.02em] text-[#161B19] sm:text-2xl">
                        Phí rõ
                      </strong>
                      <span className="mt-1 block text-xs leading-5 text-[#59635F] sm:text-sm sm:leading-6">
                        Minh bạch từng khoản điện nước
                      </span>
                    </div>
                    <div>
                      <strong className="font-display block text-lg tracking-[-0.02em] text-[#161B19] sm:text-2xl">
                        Hỏi nhanh
                      </strong>
                      <span className="mt-1 block text-xs leading-5 text-[#59635F] sm:text-sm sm:leading-6">
                        1 chạm mở Gọi · Zalo · FB
                      </span>
                    </div>
                  </div>
                </AnimatedReveal>
              </div>
            </div>
          </section>

          {/* BENTO STATS — Render Server 100%, bọc AnimatedReveal qua {children} */}
          <AnimatedReveal className="cv-auto">
            <SeoBentoStats stats={stats} serviceArea={area} brandName={brand} />
          </AnimatedReveal>

          {/* CONTACT BANNER — Chỉ 1 lớp ScrollScaleShowcase (bỏ 3 lớp whileInView lồng nhau tránh composite stall) */}
          <section id="contact" className="cv-auto container-shell scroll-mt-24 py-10 md:py-14">
            <ScrollScaleShowcase>
              <div className="relative flex min-h-[430px] flex-col justify-end overflow-hidden rounded-[26px] p-3 pt-44 shadow-[0_28px_80px_-34px_rgba(22,27,25,0.25)] sm:block sm:min-h-[480px] sm:p-0 md:min-h-[520px] md:rounded-[32px]">
                <div className="absolute inset-0 overflow-hidden rounded-[26px] md:rounded-[32px]">
                  <Image
                    src="/contact-room.jpg"
                    alt="Không gian phòng với tông màu ấm"
                    fill
                    sizes="(max-width: 768px) 94vw, (max-width: 1400px) 92vw, 1320px"
                    quality={75}
                    className="object-cover"
                  />
                </div>
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-black/10 to-transparent" />
                <div className="relative z-10 w-full rounded-[22px] bg-white/95 p-5 shadow-[0_24px_70px_rgba(22,27,25,0.22)] backdrop-blur-md min-[360px]:p-6 sm:absolute sm:bottom-9 sm:right-9 sm:w-[448px] sm:rounded-[26px] md:p-9">
                  <h2 className="display-title text-[24px] font-bold min-[360px]:text-[26px] sm:text-4xl md:text-[42px]">
                    Bạn đang tìm phòng gần nơi học?
                  </h2>
                  <p className="mt-3 text-sm leading-6 text-[#59635F] sm:mt-4 sm:leading-7 md:text-base">
                    Cho {brand} biết khu vực và ngân sách dự kiến. Bạn sẽ nhận được danh sách phòng phù hợp kèm bảng phí rõ
                    ràng để tự quyết định.
                  </p>
                  <div className="mt-5 sm:mt-6">
                    <ContactLinks
                      settings={{
                        brandName: settings.brandName,
                        phone: settings.phone,
                        zalo: settings.zalo,
                        messenger: settings.messenger,
                      }}
                      label="Liên hệ tư vấn"
                    />
                  </div>
                </div>
              </div>
            </ScrollScaleShowcase>
          </section>

          {/* ZERO-JS FAQ ACCORDION */}
          <AnimatedReveal className="cv-auto">
            <SeoFaqAccordion items={faqItems} />
          </AnimatedReveal>

          <SiteFooter settings={settings} />
        </main>
      </MotionRoot>
    </>
  );
}
