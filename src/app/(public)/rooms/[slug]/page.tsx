import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import Link from "next/link";
import { CalendarClock, Check, MapPin, Navigation, ShieldCheck } from "lucide-react";
import { RoomGallery } from "@/components/public/RoomGallery";
import { ContactLinks } from "@/components/public/ContactLinks";
import { StickyMobileContact } from "@/components/public/StickyMobileContact";
import { RoomCard } from "@/components/public/RoomCard";
import { RoomSaveButton } from "@/components/public/RoomCardInteractive";
import { SeoFaqAccordion } from "@/components/public/SeoFaqAccordion";
import { SiteFooter } from "@/components/public/SiteFooter";
import { estimatedMonthly, feeUnit, formatVnd } from "@/lib/format";
import { getPublishedRoomSlugs, getRelatedRooms, getRoomBySlugStrict, getSiteSettings } from "@/lib/repository";
import {
  buildRoomFaq,
  buildRoomJsonLd,
  buildRoomMetadata,
  buildRoomMonthlyCostDirectAnswer,
  serializeJsonLd,
} from "@/lib/seo";

// ISR 60s + dynamicParams = true: mở khóa bfcache 100% & TTFB < 15ms; slug sai vẫn trả đúng HTTP 404 thật nhờ notFound() tại generateMetadata + htmlLimitedBots
export const revalidate = 60;
export const dynamicParams = true;

export async function generateStaticParams() {
  const slugs = await getPublishedRoomSlugs();
  return slugs.map((slug) => ({ slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [slug, settings] = await Promise.all([params.then((p) => p.slug), getSiteSettings()]);
  // Dùng getRoomBySlugStrict: chỉ trả 404 khi DB xác nhận không tồn tại/chưa publish; lỗi DB sẽ ném 5xx (không bao giờ 404)
  const room = await getRoomBySlugStrict(slug);
  if (!room) notFound();
  return buildRoomMetadata(room, settings);
}

export default async function RoomDetailPage({ params }: Props) {
  const slug = (await params).slug;
  const [room, settings] = await Promise.all([getRoomBySlugStrict(slug), getSiteSettings()]);
  if (!room) notFound();
  const related = await getRelatedRooms(room.id, 3);

  const estimate = estimatedMonthly(room);
  const costDirectAnswer = buildRoomMonthlyCostDirectAnswer(room, settings);
  const faqItems = buildRoomFaq(room, settings);
  const jsonLd = buildRoomJsonLd(room, settings, faqItems);
  const brand = settings.brandName || "HT Apartment";
  const contactSettings = {
    brandName: settings.brandName,
    phone: settings.phone,
    zalo: settings.zalo,
    messenger: settings.messenger,
  };
  const contactRoom = {
    id: room.id,
    code: room.code,
    slug: room.slug,
    title: room.title,
    status: room.status,
  };
  const galleryRoom = {
    title: room.title,
    images: room.images,
    videoUrl: room.videoUrl,
  };
  const waterFee = room.fees.find((fee) => fee.label.toLocaleLowerCase("vi").includes("nước"));
  const waterEstimateNote =
    waterFee && !waterFee.included && waterFee.unit === "m3"
      ? "70 kWh điện và 4 m³ nước"
      : "70 kWh điện và phí niêm yết";
  const statusBannerClass =
    room.status === "AVAILABLE"
      ? "bg-[#1B5E4B]"
      : room.status === "SOON"
        ? "bg-amber-800"
        : "bg-[#2C3330]";

  return (
    <main id="main-content" className="pb-[calc(88px+env(safe-area-inset-bottom))] lg:pb-0">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <div className="container-shell pt-6 md:pt-10">
        <nav className="mb-5 text-sm text-stone-600" aria-label="Đường dẫn">
          <ol className="flex flex-wrap items-center gap-1">
            <li>
              <Link href="/" className="hover:text-[#141413] hover:underline">
                Trang chủ
              </Link>
            </li>
            <li aria-hidden="true" className="px-1.5">
              /
            </li>
            <li>
              <Link href="/rooms" className="hover:text-[#141413] hover:underline">
                Danh sách phòng
              </Link>
            </li>
            <li aria-hidden="true" className="px-1.5">
              /
            </li>
            <li>
              <Link
                href={`/rooms?district=${encodeURIComponent(room.district)}`}
                className="hover:text-[#141413] hover:underline"
              >
                {room.district}
              </Link>
            </li>
            <li aria-hidden="true" className="px-1.5">
              /
            </li>
            <li aria-current="page" className="font-semibold text-[#141413]">
              {room.code}
            </li>
          </ol>
        </nav>

        <div className="relative">
          <RoomGallery
            room={galleryRoom}
            initialCover={
              <Image
                src={room.images[0] || "/img.png"}
                alt={`${room.title}, ảnh 1`}
                fill
                sizes="(max-width: 640px) 360px, (max-width: 1400px) 90vw, 1320px"
                quality={68}
                className="object-cover"
                priority
                fetchPriority="high"
              />
            }
          />
        </div>

        <div className="mt-4 grid gap-0 sm:mt-5 lg:-mt-[96px] lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-12">
          <aside className="relative z-30 mx-0 overflow-hidden rounded-[22px] border border-[#E6E3DC] bg-white shadow-[0_24px_80px_rgba(22,27,25,.14)] sm:rounded-[24px] lg:sticky lg:top-[96px] lg:col-start-2 lg:row-start-1 lg:mx-0 lg:w-[380px] lg:justify-self-end">
            <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white sm:px-5 sm:py-3.5 ${statusBannerClass}`}>
              <span className="min-w-0 text-xs font-semibold leading-snug sm:text-sm">
                {room.status === "AVAILABLE"
                  ? "Còn trống — có thể hỏi xem phòng"
                  : room.status === "SOON"
                    ? "Sắp trống — liên hệ đặt lịch xem trước"
                    : "Đã thuê — hỏi phòng tương tự"}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <span className="rounded-full bg-black/25 px-2.5 py-1 text-xs font-bold sm:px-3">{room.code}</span>
                <RoomSaveButton
                  roomId={room.id}
                  roomTitle={room.title}
                  roomCode={room.code}
                  slug={room.slug}
                  district={room.district}
                  address={room.address}
                  basePrice={room.basePrice}
                  areaSqm={room.areaSqm}
                  status={room.status}
                  coverImage={room.images[0]}
                />
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <h1 className="break-words font-display text-xl font-bold tracking-[-.03em] text-[#161B19] min-[360px]:text-2xl sm:text-3xl">{room.title}</h1>
              <p className="mt-2.5 flex gap-2 text-sm leading-6 text-[#59635F] sm:mt-3">
                <MapPin className="mt-1 h-4 w-4 shrink-0 text-[#1B5E4B]" aria-hidden="true" />
                <span className="min-w-0 break-words">
                  {room.address}, {room.district}
                </span>
              </p>
              <div className="my-4 rounded-2xl border border-[#1B5E4B]/15 bg-[#EAF4F0] p-3.5 sm:my-5 sm:p-4">
                <p className="text-xs font-semibold text-[#1B5E4B]">Giá thuê mỗi tháng</p>
                <p className="price-number mt-1 break-words text-xl font-bold text-[#161B19] min-[360px]:text-2xl sm:text-3xl">{formatVnd(room.basePrice)}</p>
                <p className="mt-1.5 text-xs leading-5 text-[#59635F] sm:mt-2">
                  Ước tính từ {formatVnd(estimate.total)} với 1 người ({waterEstimateNote})
                  {!estimate.complete && "; chưa gồm phí cần xác nhận"}.
                </p>
              </div>
              <ContactLinks settings={contactSettings} room={contactRoom} />
            </div>
          </aside>

          <div className="mt-6 min-w-0 lg:col-start-1 lg:row-start-1 lg:mt-0 lg:pt-[116px]">
            <div className="scrollbar-none sticky top-[60px] z-20 flex gap-1.5 overflow-x-auto border-y border-[#E6E3DC] bg-[#F8F7F4]/95 py-2 backdrop-blur sm:top-[64px] lg:top-[74px]">
              <a href="#overview" className="min-h-11 shrink-0 rounded-full px-4 py-3 text-sm font-semibold hover:bg-white">
                Thông tin phòng
              </a>
              <a href="#amenities" className="min-h-11 shrink-0 rounded-full px-4 py-3 text-sm font-semibold hover:bg-white">
                Tiện ích
              </a>
              <a href="#fees" className="min-h-11 shrink-0 rounded-full px-4 py-3 text-sm font-semibold hover:bg-white">
                Chi phí
              </a>
              <a href="#location" className="min-h-11 shrink-0 rounded-full px-4 py-3 text-sm font-semibold hover:bg-white">
                Vị trí
              </a>
              <a href="#faq" className="min-h-11 shrink-0 rounded-full px-4 py-3 text-sm font-semibold hover:bg-white">
                Hỏi đáp
              </a>
            </div>

            <section id="overview" className="scroll-mt-32 py-8 md:py-10">
              <p className="text-sm font-semibold text-[#1B5E4B]">{room.code}</p>
              <h2 className="display-title mt-3 text-4xl font-bold md:text-5xl">
                Tổng quan phòng {room.code} tại {room.district}
              </h2>
              <p className="mt-5 max-w-3xl text-lg leading-8 text-[#59635F]">{room.description}</p>
              <dl className="mt-7 grid gap-3 sm:grid-cols-3">
                <div className="paper-card rounded-2xl p-4">
                  <dt className="text-xs text-[#59635F]">Diện tích</dt>
                  <dd className="mt-1 block text-xl font-bold text-[#161B19]">{room.areaSqm} m²</dd>
                </div>
                <div className="paper-card rounded-2xl p-4">
                  <dt className="text-xs text-[#59635F]">Số người</dt>
                  <dd className="mt-1 block text-xl font-bold text-[#161B19]">Tối đa {room.maxOccupants}</dd>
                </div>
                <div className="paper-card rounded-2xl p-4">
                  <dt className="text-xs text-[#59635F]">Tiền cọc</dt>
                  <dd className="mt-1 block text-xl font-bold text-[#161B19]">{room.depositMonths} tháng</dd>
                </div>
              </dl>
              <p className="mt-5 flex items-center gap-2 text-sm text-[#59635F]">
                <CalendarClock className="h-4 w-4 text-[#1B5E4B]" aria-hidden="true" />
                Cập nhật{" "}
                <time dateTime={room.updatedAt}>
                  {new Intl.DateTimeFormat("vi-VN", { dateStyle: "long" }).format(new Date(room.updatedAt))}
                </time>
              </p>
            </section>

            {room.amenities.length > 0 && (
              <section id="amenities" className="cv-auto scroll-mt-32 border-t border-[#E6E3DC] py-8 md:py-10">
                <h2 className="display-title text-4xl font-bold">Tiện ích có sẵn</h2>
                <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                  {room.amenities.map((amenity) => (
                    <li key={amenity} className="paper-card flex min-h-14 items-center rounded-2xl px-4 font-medium text-[#161B19]">
                      <span className="mr-3 grid h-7 w-7 place-items-center rounded-full bg-[#EAF4F0]">
                        <Check className="h-4 w-4 text-[#1B5E4B]" aria-hidden="true" />
                      </span>
                      {amenity}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section id="fees" className="cv-auto scroll-mt-32 border-t border-[#E6E3DC] py-8 md:py-10">
              <h2 className="display-title text-4xl font-bold">Chi phí mỗi tháng</h2>
              <p className="mt-3 max-w-2xl leading-7 text-[#59635F]">
                Mỗi khoản ghi rõ đơn vị tính. Mức ước tính thay đổi theo lượng điện, nước thực tế và số người ở.
              </p>
              <dl className="mt-6 overflow-hidden rounded-3xl border border-[#E6E3DC] bg-white">
                <div className="flex flex-col gap-1.5 border-b border-[#E6E3DC] p-4 min-[340px]:grid min-[340px]:grid-cols-[minmax(0,1fr)_auto] min-[340px]:gap-4 sm:p-5">
                  <dt className="min-w-0 break-words">
                    <strong>Tiền thuê</strong>
                    <span className="mt-1 block text-sm text-[#59635F]">/phòng/tháng</span>
                  </dt>
                  <dd className="price-number break-words font-bold min-[340px]:text-right">{formatVnd(room.basePrice)}</dd>
                </div>
                {room.fees.map((fee) => (
                  <div
                    key={fee.id}
                    className="flex flex-col gap-1.5 border-b border-[#E6E3DC] p-4 last:border-0 min-[340px]:grid min-[340px]:grid-cols-[minmax(0,1fr)_auto] min-[340px]:gap-4 sm:p-5"
                  >
                    <dt className="min-w-0 break-words">
                      <strong>{fee.label}</strong>
                      <span className="mt-1 block text-sm text-[#59635F]">
                        {fee.note || (fee.included ? "Đã gồm trong giá" : `Tính theo ${feeUnit(fee)}`)}
                      </span>
                    </dt>
                    <dd className="price-number break-words font-bold min-[340px]:text-right">
                      {fee.included
                        ? "Đã gồm"
                        : fee.amount === null
                          ? "Cần xác nhận"
                          : `${formatVnd(fee.amount)}${feeUnit(fee)}`}
                    </dd>
                  </div>
                ))}
              </dl>

              {/* Câu trả lời trực tiếp AEO cạnh bảng phí — khớp 100% phép tính estimatedMonthly(room, 1) */}
              <div className="mt-5 rounded-2xl border border-[#1B5E4B]/20 bg-[#EAF4F0] p-5">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-[#1B5E4B]" aria-hidden="true" />
                  <div className="space-y-2.5 text-sm leading-6 text-[#161B19]">
                    <h3 className="font-display text-base font-bold text-[#161B19]">
                      Một người ở phòng {room.code} tốn khoảng bao nhiêu mỗi tháng?
                    </h3>
                    <p>{costDirectAnswer.summary}</p>
                    <ul className="list-disc space-y-1 pl-5 text-xs leading-5 text-[#2E3834]">
                      {costDirectAnswer.calculatedItems.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                      {costDirectAnswer.includedItems.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                      {costDirectAnswer.unpricedItems.map((line) => (
                        <li key={line} className="font-semibold text-amber-900">
                          Chưa cộng vào ước tính: {line}
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-[#59635F]">
                      Mức tổng <strong className="price-number text-[#161B19]">{formatVnd(estimate.total)}/tháng</strong>{" "}
                      chỉ mang tính tham khảo cho 1 người ở; hãy xác nhận lại biểu phí hiện hành với {brand} trước khi xem phòng.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <section id="location" className="cv-auto scroll-mt-32 border-t border-[#E6E3DC] py-8 md:py-10">
              <h2 className="display-title text-4xl font-bold">Vị trí và xung quanh</h2>
              <p className="mt-3 flex items-center gap-2 text-[#59635F]">
                <MapPin className="h-4 w-4 text-[#1B5E4B]" aria-hidden="true" />
                {room.address}, {room.district}, {room.city}
              </p>
              {room.nearby.length > 0 && (
                <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                  {room.nearby.map((place) => (
                    <li key={place.label} className="paper-card flex items-center justify-between rounded-2xl p-4">
                      <span className="font-medium text-[#161B19]">{place.label}</span>
                      <span className="text-sm text-[#59635F]">{place.distance}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  href={`/map?room=${room.id}`}
                  className="inline-flex min-h-12 items-center rounded-full bg-[#161B19] px-5 font-semibold text-white transition-colors hover:bg-[#1B5E4B]"
                >
                  <MapPin className="mr-2 h-5 w-5" aria-hidden="true" />
                  Mở trên bản đồ
                </Link>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${room.latitude},${room.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-12 items-center rounded-full border border-[#E6E3DC] bg-white px-5 font-semibold text-[#161B19] transition-colors hover:border-[#1B5E4B] hover:text-[#1B5E4B]"
                >
                  <Navigation className="mr-2 h-4 w-4 text-[#1B5E4B]" aria-hidden="true" />
                  Chỉ đường Google Maps
                </a>
              </div>
            </section>

            <div id="faq" className="cv-auto scroll-mt-36">
              <SeoFaqAccordion
                items={faqItems}
                heading={`Giải đáp nhanh về phòng ${room.code}`}
                description={`Tổng hợp thông tin chi phí, tiền cọc và cách hẹn xem phòng ${room.code} tại ${room.district}.`}
                compact
              />
            </div>
          </div>
        </div>
      </div>

      {related.length > 0 && (
        <section className="container-shell border-t border-[#E6E3DC] py-10 md:py-14">
          <h2 className="display-title text-4xl font-bold md:text-5xl">Có thể bạn cũng phù hợp</h2>
          <div className="mt-8 grid gap-x-5 gap-y-7 sm:grid-cols-2 md:gap-x-6 md:gap-y-8 lg:grid-cols-3">
            {related.map((item) => (
              <div key={item.id} className="transition-transform duration-300 hover:-translate-y-1">
                <RoomCard room={item} />
              </div>
            ))}
          </div>
        </section>
      )}
      <SiteFooter settings={settings} />
      <StickyMobileContact settings={contactSettings} room={{ ...contactRoom, basePrice: room.basePrice }} />
    </main>
  );
}
