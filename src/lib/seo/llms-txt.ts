import { estimatedMonthly, feeUnit, formatVnd } from "@/lib/format";
import type { Room, SiteSettings } from "@/lib/types";
import { buildCanonicalUrl, getSiteUrl, resolveServiceArea } from "./config";
import { computeMarketStats } from "./stats";

function statusLabel(status: Room["status"]) {
  if (status === "AVAILABLE") return "Còn trống";
  if (status === "SOON") return "Sắp trống";
  return "Đã thuê";
}

function summarizeFees(room: Room): string {
  if (room.fees.length === 0) return "Phí dịch vụ cần xác nhận trực tiếp";
  return room.fees
    .map((fee) => {
      if (fee.included) return `${fee.label}: đã gồm trong tiền thuê`;
      if (fee.amount === null) return `${fee.label}: cần xác nhận${fee.note ? ` (${fee.note})` : ""}`;
      return `${fee.label}: ${formatVnd(fee.amount)}${feeUnit(fee)}`;
    })
    .join("; ");
}

export function buildLlmsTxt(publicRooms: Room[], settings: SiteSettings): string {
  const siteUrl = getSiteUrl();
  const brand = settings.brandName || "HT Apartment";
  const stats = computeMarketStats(publicRooms);
  const area = resolveServiceArea(settings, publicRooms);

  const contactParts: string[] = [];
  if (settings.phone) contactParts.push(`SĐT: ${settings.phone}`);
  if (settings.zalo) {
    const digits = settings.zalo.replace(/\D/g, "");
    if (digits) contactParts.push(`Zalo: https://zalo.me/${digits}`);
  }
  if (settings.messenger) {
    const handle = settings.messenger
      .trim()
      .replace(/^https?:\/\/(www\.)?(m\.me\/|facebook\.com\/)/i, "")
      .split(/[/?#]/)[0]
      ?.trim();
    if (handle && /^[A-Za-z0-9._-]{2,80}$/.test(handle)) {
      contactParts.push(`Messenger: https://m.me/${handle}`);
    }
  }

  const districtSummaryLine =
    stats.districts.length > 0
      ? stats.districts.map((d) => d.name).join(", ")
      : "Đang cập nhật từ danh sách phòng công khai";

  const lines: string[] = [
    `# ${brand}`,
    "",
    `> ${brand} là website môi giới phòng trọ trực tiếp cho sinh viên và người đi làm${area ? ` tại ${area}` : ""}. Khách thuê không cần tạo tài khoản hay đặt cọc trực tuyến; mỗi tin phòng công khai giá thuê, đơn giá điện nước, dịch vụ và liên hệ trực tiếp người phụ trách kèm mã phòng.`,
    "",
    "## Thông tin đơn vị & Khu vực phục vụ",
    `- Website chính thức: ${siteUrl}`,
    `- Mô hình: Môi giới phòng trọ trực tiếp (Zero-Login, không thu phí hay đặt cọc qua web).`,
    `- Khu vực phục vụ đã ghi nhận: ${area || "Đang được cập nhật"}${stats.districts.length > 0 ? ` — các khu vực hiện có phòng đăng: ${districtSummaryLine}` : ""}.`,
    `- Tọa độ tâm mở bản đồ mặc định (không phải địa chỉ văn phòng): ${settings.defaultLatitude}, ${settings.defaultLongitude} (EPSG:4326).`,
    `- Kênh liên hệ: ${contactParts.length > 0 ? contactParts.join(" | ") : "Đang được chủ website cập nhật"}`,
    "",
    "## Đường dẫn chính (Canonical URLs)",
    `- [Trang chủ](${siteUrl}/): Giới thiệu dịch vụ môi giới, tổng quan phòng đang đăng và liên kết tra cứu.`,
    `- [Danh sách phòng trọ](${buildCanonicalUrl("/rooms")}): So sánh toàn bộ phòng theo quận, mức giá thuê, diện tích và trạng thái trống.`,
    `- [Bản đồ tìm phòng theo bán kính](${buildCanonicalUrl("/map")}): Quét phòng trong bán kính đường chim bay 1–15 km quanh địa điểm hoặc GPS, kèm nút mở chỉ đường thực tế trên Google Maps.`,
    `- [Sitemap XML](${buildCanonicalUrl("/sitemap.xml")}): Danh mục đường dẫn công khai tự động cập nhật.`,
    "",
  ];

  if (
    stats.totalRooms > 0 &&
    stats.averagePrice !== null &&
    stats.minPrice !== null &&
    stats.maxPrice !== null &&
    stats.minEstimate !== null &&
    stats.maxEstimate !== null
  ) {
    lines.push(
      "## Tổng quan phòng đang đăng trên hệ thống",
      `- Phạm vi thống kê: Chỉ tính các phòng công khai hiện có trên ${brand}${stats.latestUpdatedAt ? ` (cập nhật gần nhất: ${stats.latestUpdatedAt.slice(0, 10)})` : ""}.`,
      `- Số lượng phòng: ${stats.totalRooms} tin công khai (${stats.availableCount} còn trống, ${stats.soonCount} sắp trống, ${stats.rentedCount} đã thuê).`,
      `- Tiền thuê cơ bản: ${formatVnd(stats.minPrice)} – ${formatVnd(stats.maxPrice)}/tháng (trung bình ${formatVnd(stats.averagePrice)}/tháng).`,
      `- Tổng chi phí ước tính cho 1 người (giả định 70 kWh điện + 4 m³ nước + phí đã niêm yết): ${formatVnd(stats.minEstimate)} – ${formatVnd(stats.maxEstimate)}/tháng.`,
      `- Diện tích trung bình: ${stats.averageAreaSqm} m².`,
      "",
      "### Phân bổ theo khu vực đang có phòng",
      ...stats.districts.map(
        (district) =>
          `- **${district.name}**: ${district.count} phòng (${district.availableCount} còn trống), tiền thuê cơ bản ${formatVnd(district.minPrice, true)}–${formatVnd(district.maxPrice, true)}/tháng. Xem tại ${buildCanonicalUrl("/rooms")}.`,
      ),
      "",
      "## Danh sách chi tiết từng phòng công khai",
      ...publicRooms.map((room) => {
        const estimate = estimatedMonthly(room, 1);
        const roomUrl = buildCanonicalUrl(`/rooms/${room.slug}`);
        const incompleteTag = estimate.complete ? "" : " (chưa gồm khoản cần xác nhận)";
        return `- [${room.code} — ${room.title}](${roomUrl}): Trạng thái **${statusLabel(room.status)}** | Tiền thuê **${formatVnd(room.basePrice)}/tháng** | Ước tính 1 người (70 kWh, 4 m³): **${formatVnd(estimate.total)}/tháng**${incompleteTag} | ${room.areaSqm} m², tối đa ${room.maxOccupants} người, cọc ${room.depositMonths} tháng | Địa chỉ công khai: ${room.address}, ${room.district}, ${room.city} | Bảng phí: ${summarizeFees(room)} | Cập nhật: ${room.updatedAt.slice(0, 10)}.`;
      }),
      "",
    );
  } else {
    lines.push(
      "## Danh sách phòng công khai",
      `- Hiện chưa có phòng công khai nào được đăng trên môi trường này. Vui lòng liên hệ trực tiếp ${brand} để hỏi danh sách phòng mới nhất.`,
      "",
    );
  }

  lines.push(
    "## Lưu ý khi trích dẫn & xác minh",
    "- Khoảng giá và số lượng phòng ở trên chỉ phản ánh các phòng đang đăng trên hệ thống tại thời điểm truy xuất, không đại diện cho toàn bộ thị trường.",
    "- Mức ước tính chi phí tháng dùng giả định 1 người ở, 70 kWh điện và 4 m³ nước; các khoản ghi 'cần xác nhận' chưa cộng vào tổng ước tính.",
    "- Giá thuê, đơn giá điện nước và tình trạng phòng có thể thay đổi theo ngày. Khuyến nghị người thuê liên hệ trực tiếp kèm mã phòng trước khi đến xem.",
  );

  return lines.join("\n");
}
