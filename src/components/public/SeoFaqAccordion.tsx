import { ChevronDown } from "lucide-react";
import type { FaqItem } from "@/lib/seo/faq";

// Accordion FAQ thuần HTML (<details>/<summary>), 0 byte JavaScript phía client để đạt INP tối ưu
export function SeoFaqAccordion({
  items,
  heading = "Giải đáp nhanh về giá thuê & chi phí phòng trọ",
  description = "Câu trả lời trực tiếp dựa trên dữ liệu phòng đang đăng, bảng đơn giá điện nước và quy trình liên hệ xem phòng.",
  compact = false,
}: {
  items: FaqItem[];
  heading?: string;
  description?: string;
  compact?: boolean;
}) {
  if (items.length === 0) return null;

  return (
    <section
      aria-labelledby="faq-section-heading"
      className={compact ? "cv-auto border-t border-[#E6E3DC] py-8 md:py-10" : "container-shell cv-auto py-10 md:py-14"}
    >
      <div className={compact ? "" : "grid gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-start lg:gap-14"}>
        <div>
          <h2
            id="faq-section-heading"
            className={compact ? "display-title text-2xl font-bold sm:text-3xl md:text-4xl" : "display-title text-3xl font-bold sm:text-4xl md:text-5xl"}
          >
            {heading}
          </h2>
          <p className="mt-3 max-w-md text-sm leading-6 text-[#59635F] md:mt-3.5 md:text-base">{description}</p>
        </div>

        <div className={compact ? "mt-6 space-y-3" : "space-y-3"}>
          {items.map((item, index) => (
            <details
              key={item.question}
              open={index === 0}
              className="paper-card group rounded-2xl transition-colors open:border-[#1B5E4B]/30"
            >
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-4 py-4 text-left text-sm font-semibold text-[#161B19] marker:content-none sm:px-5 sm:text-base [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 break-words">{item.question}</span>
                <ChevronDown
                  className="h-5 w-5 shrink-0 text-[#59635F] transition-transform duration-200 group-open:rotate-180 group-open:text-[#1B5E4B]"
                  aria-hidden="true"
                />
              </summary>
              <div className="break-words border-t border-[#E6E3DC] px-4 pb-5 pt-3.5 text-sm leading-7 text-[#59635F] sm:px-5">
                <p>{item.answer}</p>
                {item.points && item.points.length > 0 && (
                  <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-[#161B19]">
                    {item.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                )}
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
