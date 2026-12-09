import { estimatedMonthly, feeUnit, formatVnd } from "@/lib/format";
import type { Room, SiteSettings } from "@/lib/types";
import { resolveServiceArea } from "./config";
import { computeMarketStats, type MarketStats } from "./stats";

export type SeoMarketSource = Room[] | { stats: MarketStats; cities: string[] };

function resolveStatsFromSource(source: SeoMarketSource): MarketStats {
  return Array.isArray(source) ? computeMarketStats(source) : source.stats;
}

export interface FaqItem {
  question: string;
  answer: string;
  points?: string[];
}

function formatRangeVnd(min: number, max: number, compact = false): string {
  if (min === max) return formatVnd(min, compact);
  return `${formatVnd(min, compact)} – ${formatVnd(max, compact)}`;
}

function formatStatusVi(status: Room["status"]): string {
  if (status === "AVAILABLE") return "Còn trống";
  if (status === "SOON") return "Sắp trống";
  return "Đã thuê";
}

function formatDateVi(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "long" }).format(new Date(ts));
}

function buildRealFeeSummaryText(stats: MarketStats, brand: string): string {
  const { feeSummary } = stats;
  const parts: string[] = [];

  if (feeSummary.electricityMin !== null && feeSummary.electricityMax !== null) {
    parts.push(`điện ${formatRangeVnd(feeSummary.electricityMin, feeSummary.electricityMax)}/kWh`);
  } else if (feeSummary.hasIncludedElectricity) {
    parts.push("điện đã gồm trong giá ở một số phòng");
  }

  const waterParts: string[] = [];
  if (feeSummary.waterPerPersonMin !== null && feeSummary.waterPerPersonMax !== null) {
    waterParts.push(`${formatRangeVnd(feeSummary.waterPerPersonMin, feeSummary.waterPerPersonMax)}/người/tháng`);
  }
  if (feeSummary.waterPerM3Min !== null && feeSummary.waterPerM3Max !== null) {
    waterParts.push(`${formatRangeVnd(feeSummary.waterPerM3Min, feeSummary.waterPerM3Max)}/m³`);
  }
  if (feeSummary.hasIncludedWater) {
    waterParts.push("hoặc đã gồm trong giá thuê");
  }
  if (waterParts.length > 0) {
    parts.push(`nước ${waterParts.join(" hoặc ")}`);
  }

  if (parts.length === 0) {
    return `Mỗi phòng trên ${brand} đều hiển thị bảng phí tách riêng theo đơn vị; các khoản chưa niêm yết đơn giá sẽ được ghi rõ "Cần xác nhận" để bạn hỏi trực tiếp trước khi xem phòng.`;
  }

  return `Trong các phòng đang đăng trên ${brand}, mức đơn giá hiện ghi nhận gồm ${parts.join("; ")}. Các khoản dịch vụ khác (internet, vệ sinh chung, gửi xe...) được tách riêng theo từng phòng${feeSummary.hasUnpricedFees ? "; khoản nào chưa có đơn giá cố định đều ghi rõ để bạn xác nhận trước khi hẹn xem" : ""}.`;
}

/**
 * Câu trả lời trực tiếp cho câu hỏi AEO trọng tâm trên /rooms/[slug]:
 * "Một người ở phòng này tốn khoảng bao nhiêu mỗi tháng?"
 * Dùng CHÍNH XÁC công thức `estimatedMonthly(room, 1)` giống giao diện bảng phí.
 */
export function buildRoomMonthlyCostDirectAnswer(room: Room, settings: SiteSettings): {
  summary: string;
  calculatedItems: string[];
  includedItems: string[];
  unpricedItems: string[];
} {
  const brand = settings.brandName || "HT Apartment";
  const estimate = estimatedMonthly(room, 1);

  const calculatedItems: string[] = [`Tiền thuê phòng: ${formatVnd(room.basePrice)}/phòng/tháng`];
  const includedItems: string[] = [];
  const unpricedItems: string[] = [];

  for (const fee of room.fees) {
    if (fee.included) {
      includedItems.push(`${fee.label} (đã gồm trong tiền thuê)`);
      continue;
    }
    if (fee.amount === null) {
      unpricedItems.push(`${fee.label}${fee.note ? ` (${fee.note})` : " (cần xác nhận)"}`);
      continue;
    }
    if (fee.unit === "kwh") {
      calculatedItems.push(
        `${fee.label}: ${formatVnd(fee.amount)}/kWh × 70 kWh = ${formatVnd(fee.amount * 70)}`,
      );
    } else if (fee.unit === "m3") {
      calculatedItems.push(
        `${fee.label}: ${formatVnd(fee.amount)}/m³ × 4 m³ = ${formatVnd(fee.amount * 4)}`,
      );
    } else {
      calculatedItems.push(`${fee.label}: ${formatVnd(fee.amount)}${feeUnit(fee)}`);
    }
  }

  const unpricedNote =
    unpricedItems.length > 0
      ? ` Khoản chưa có đơn giá cố định cần hỏi lại ${brand} trước khi xem phòng: ${unpricedItems.join(", ")}.`
      : "";
  const includedNote =
    includedItems.length > 0 ? ` Đã bao gồm trong tiền thuê: ${includedItems.join(", ")}.` : "";

  const summary = `Với giả định 1 người ở dùng khoảng 70 kWh điện và 4 m³ nước mỗi tháng, phòng ${room.code} có tổng chi phí ước tính khoảng ${formatVnd(estimate.total)}/tháng (gồm tiền thuê cơ bản ${formatVnd(room.basePrice)}/tháng cộng các khoản phí đã niêm yết đơn giá).${includedNote}${unpricedNote}`;

  return { summary, calculatedItems, includedItems, unpricedItems };
}

/**
 * FAQ riêng cho Trang chủ (`/`): định vị môi giới, khu vực xác nhận, ngân sách vs tổng chi phí, cách liên hệ không cần tài khoản.
 */
export function buildHomeFaq(source: SeoMarketSource, settings: SiteSettings): FaqItem[] {
  const brand = settings.brandName || "HT Apartment";
  const area = resolveServiceArea(settings, source);
  const stats = resolveStatsFromSource(source);
  const activeDistricts = stats.districts.map((d) => d.name);

  const areaAnswer =
    stats.totalRooms > 0
      ? `${brand} là website môi giới phòng trọ trực tiếp cho sinh viên và người đi làm${area ? ` tại ${area}` : ""}. Trong các phòng đang đăng trên ${brand}, hiện có ${stats.totalRooms} tin công khai (${stats.availableCount} còn trống${stats.soonCount > 0 ? `, ${stats.soonCount} sắp trống` : ""})${activeDistricts.length > 0 ? ` tập trung tại ${activeDistricts.join(", ")}` : ""}.`
      : `${brand} là website môi giới phòng trọ trực tiếp${area ? ` tại ${area}` : ""}. Hiện danh sách phòng công khai đang được cập nhật; bạn có thể liên hệ trực tiếp ${brand} để nhận các phòng còn trống phù hợp khu vực và ngân sách.`;

  const budgetAnswer =
    stats.totalRooms > 0 && stats.minPrice !== null && stats.maxPrice !== null && stats.minEstimate !== null && stats.maxEstimate !== null
      ? `Khi chọn ngân sách, cần tách riêng tiền thuê phòng và tổng chi phí ở hàng tháng (tiền thuê + điện, nước, dịch vụ). Trong các phòng đang đăng trên ${brand}, tiền thuê cơ bản từ ${formatRangeVnd(stats.minPrice, stats.maxPrice, true)}/tháng; nếu cộng ước tính điện (70 kWh), nước (4 m³ hoặc theo người) và dịch vụ cho 1 người thì tổng chi phí tham khảo khoảng ${formatRangeVnd(stats.minEstimate, stats.maxEstimate, true)}/tháng.`
      : `Khi tìm phòng theo ngân sách, bạn nên tách riêng tiền thuê phòng cơ bản và tổng chi phí ở hàng tháng (gồm điện, nước, dịch vụ). Hiện chưa có đủ dữ liệu phòng công khai để tính khoảng giá; bạn hãy liên hệ trực tiếp ${brand} và nêu mức tổng chi phí tối đa mỗi tháng để được lọc phòng phù hợp.`;

  const depositText =
    stats.feeSummary.depositMonths.length > 0
      ? `Mức tiền cọc trong các phòng đang đăng hiện là ${stats.feeSummary.depositMonths.join(" hoặc ")} tháng tiền phòng.`
      : "Mức tiền cọc được ghi cụ thể trong từng tin phòng.";

  return [
    {
      question: `${brand} là đơn vị gì và đang có phòng ở những khu vực nào?`,
      answer: areaAnswer,
    },
    {
      question: "Có phòng nào dưới ngân sách của tôi không? Nên tính tiền thuê hay tổng chi phí tháng?",
      answer: budgetAnswer,
    },
    {
      question: `Giá điện, nước và phí dịch vụ trên ${brand} được công khai như thế nào?`,
      answer: buildRealFeeSummaryText(stats, brand),
    },
    {
      question: `Tiền cọc và cách hẹn xem phòng qua ${brand} có cần đăng ký tài khoản không?`,
      answer: `${depositText} Website không yêu cầu tạo tài khoản hay đặt cọc trực tuyến: bạn có thể lưu phòng quan tâm ngay trên trình duyệt, sau đó bấm Liên hệ (Gọi điện, Zalo hoặc Messenger) kèm mã phòng để xác nhận tình trạng trống và hẹn xem trực tiếp.`,
    },
  ];
}

/**
 * FAQ riêng cho Trang Danh sách phòng (`/rooms`): tập trung so sánh giá, ngân sách và chi phí thực tế trong danh mục.
 */
export function buildRoomsListFaq(source: SeoMarketSource, settings: SiteSettings): FaqItem[] {
  const brand = settings.brandName || "HT Apartment";
  const stats = resolveStatsFromSource(source);
  const updatedText = stats.latestUpdatedAt ? ` (cập nhật gần nhất ngày ${formatDateVi(stats.latestUpdatedAt)})` : "";

  const priceSummaryAnswer =
    stats.totalRooms > 0 && stats.minPrice !== null && stats.maxPrice !== null && stats.averagePrice !== null
      ? `Trong ${stats.totalRooms} phòng đang đăng trên ${brand}${updatedText}, tiền thuê cơ bản dao động từ ${formatRangeVnd(stats.minPrice, stats.maxPrice, true)}/tháng (trung bình ${formatVnd(stats.averagePrice, true)}/tháng, diện tích trung bình ${stats.averageAreaSqm} m²). Hiện có ${stats.availableCount} phòng còn trống${stats.soonCount > 0 ? ` và ${stats.soonCount} phòng sắp trống` : ""}.`
      : `Hiện chưa có đủ dữ liệu phòng công khai trong danh sách của ${brand} để tổng hợp khoảng giá. Bạn có thể liên hệ trực tiếp ${brand} để hỏi nguồn phòng mới nhất theo khu vực mong muốn.`;

  const budgetCompareAnswer =
    stats.totalRooms > 0 && stats.minPrice !== null && stats.minEstimate !== null
      ? `Bộ lọc mức giá trên trang Danh sách phòng lọc theo tiền thuê cơ bản (chưa gồm điện, nước, dịch vụ). Để không vượt tổng ngân sách thực tế, hãy mở từng phòng xem dòng "Ước tính từ" cho 1 người — ví dụ trong các phòng đang đăng, phòng có tiền thuê thấp nhất từ ${formatVnd(stats.minPrice, true)}/tháng có tổng chi phí ước tính từ ${formatVnd(stats.minEstimate, true)}/tháng${stats.feeSummary.hasUnpricedFees ? " (chưa tính các khoản ghi Cần xác nhận nếu có)" : ""}.`
      : `Bộ lọc mức giá trên trang Danh sách phòng áp dụng cho tiền thuê phòng cơ bản. Khi có phòng khớp bộ lọc, hệ thống sẽ hiển thị thêm tổng chi phí ước tính cho 1 người (tiền phòng + điện, nước, dịch vụ) để bạn đối chiếu sát ngân sách thực tế.`;

  return [
    {
      question: `Mặt bằng giá thuê và số phòng còn trống trong danh sách ${brand} hiện ra sao?`,
      answer: priceSummaryAnswer,
    },
    {
      question: "Có phòng nào dưới ngân sách của tôi không? Tiền thuê khác tổng chi phí ở chỗ nào?",
      answer: budgetCompareAnswer,
    },
    {
      question: "Cần xem những khoản phí nào khi so sánh hai phòng cùng tầm giá?",
      answer: `${buildRealFeeSummaryText(stats, brand)} Bạn nên đối chiếu cùng lúc tiền thuê, đơn giá điện, cách tính nước (theo người hay theo m³), phí dịch vụ và tiền cọc trước khi chốt lịch xem.`,
    },
  ];
}

/**
 * FAQ riêng cho Trang Bản đồ (`/map`):
 * PHẢI khớp 1:1 với nội dung hiển thị trong phần Hướng dẫn sử dụng bản đồ trên trang /map (không ẩn trong sr-only).
 */
export function buildMapFaq(rooms: Room[], settings: SiteSettings): FaqItem[] {
  const brand = settings.brandName || "HT Apartment";
  const area = resolveServiceArea(settings, rooms);

  return [
    {
      question: `Làm sao tìm phòng trọ gần trường học hoặc nơi làm việc trên bản đồ ${brand}?`,
      answer: `Bạn nhập tên đường, quận hoặc địa điểm${area ? ` tại ${area}` : ""} vào ô tìm kiếm trên bản đồ (hoặc bấm nút Định vị GPS), sau đó kéo thanh bán kính từ 1 đến 15 km và bấm Quét bán kính. Danh sách bên cạnh chỉ hiển thị các phòng nằm trong phạm vi bạn vừa chọn.`,
    },
    {
      question: "Khoảng cách trên bản đồ có phải quãng đường di chuyển thực tế không?",
      answer: `Không. Vòng bán kính 1–15 km và khoảng cách hiển thị trên thẻ phòng được tính theo đường chim bay (khoảng cách địa lý trực tiếp bằng PostGIS) để lọc nhanh khu vực. Để biết quãng đường đi xe và thời gian di chuyển thực tế theo tuyến phố, hãy bấm nút "Chỉ đường" trên thẻ phòng để mở Google Maps.`,
    },
    {
      question: "Nếu không bật hoặc từ chối quyền định vị GPS thì tìm phòng trên bản đồ như thế nào?",
      answer: `Bạn vẫn dùng đầy đủ tính năng bản đồ mà không cần GPS: gõ tên quận, tuyến đường hoặc trường học vào ô tìm khu vực để đặt tâm tìm kiếm thủ công, điều chỉnh bán kính 1–15 km, hoặc chuyển sang trang Danh sách phòng để lọc theo quận và mức giá.`,
    },
  ];
}

/**
 * FAQ riêng cho Trang Chi tiết phòng (`/rooms/[slug]`):
 * Chọn câu hỏi dựa trên đặc điểm có thật trong dữ liệu của từng phòng.
 */
export function buildRoomFaq(room: Room, settings: SiteSettings): FaqItem[] {
  const brand = settings.brandName || "HT Apartment";
  const costAnswer = buildRoomMonthlyCostDirectAnswer(room, settings);
  const updatedDate = formatDateVi(room.updatedAt);

  const items: FaqItem[] = [
    {
      question: `Một người ở phòng ${room.code} tốn khoảng bao nhiêu mỗi tháng?`,
      answer: costAnswer.summary,
    },
    {
      question: `Phòng ${room.code} tại ${room.district} hiện còn trống không, cọc mấy tháng và ở tối đa mấy người?`,
      answer: `Phòng ${room.title} (${room.code}) tại ${room.address}, ${room.district}, ${room.city} hiện có trạng thái "${formatStatusVi(room.status)}"${updatedDate ? ` (cập nhật ngày ${updatedDate})` : ""}. Diện tích ${room.areaSqm} m², sức chứa tối đa ${room.maxOccupants} người và mức cọc tham khảo ${room.depositMonths} tháng tiền phòng.`,
    },
  ];

  if (room.amenities.length > 0 || room.nearby.length > 0) {
    const parts: string[] = [];
    if (room.amenities.length > 0) {
      parts.push(`Tiện ích ghi nhận trong phòng gồm: ${room.amenities.join(", ")}.`);
    }
    if (room.nearby.length > 0) {
      const nearbyText = room.nearby
        .map((place) => (place.distance ? `${place.label} (${place.distance})` : place.label))
        .join(", ");
      parts.push(`Địa điểm xung quanh được ghi nhận: ${nearbyText}.`);
    }
    items.push({
      question: `Phòng ${room.code} có sẵn tiện ích gì và gần những điểm nào?`,
      answer: parts.join(" "),
    });
  }

  items.push({
    question: `Cách xác nhận phòng trống và hẹn xem phòng ${room.code} nhanh nhất là gì?`,
    answer: `Bạn không cần tạo tài khoản hay đặt cọc trên website. Bấm nút Liên hệ ngay trên trang này để gọi điện, nhắn Zalo hoặc Messenger cho ${brand} — hệ thống tự động sao chép sẵn mã phòng ${room.code} kèm đường dẫn để bạn gửi trực tiếp.`,
  });

  return items;
}
