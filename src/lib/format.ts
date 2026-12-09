import type { Room, RoomFee } from "./types";

export function formatVnd(value: number, compact = false) {
  if (compact) {
    const millions = value / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1).replace(".", ",")} triệu`;
  }
  return `${new Intl.NumberFormat("vi-VN").format(value)} đ`;
}

export function feeUnit(fee: RoomFee) {
  return {
    kwh: "/kWh",
    m3: "/m³",
    person_month: "/người/tháng",
    room_month: "/phòng/tháng",
    vehicle_month: "/xe/tháng",
  }[fee.unit];
}

export function estimatedMonthly(room: Pick<Room, "basePrice" | "fees">, people = 1) {
  let total = room.basePrice;
  let complete = room.fees.length > 0;
  for (const fee of room.fees) {
    if (fee.included) continue;
    if (fee.amount === null) {
      complete = false;
      continue;
    }
    if (fee.unit === "room_month") total += fee.amount;
    if (fee.unit === "person_month") total += fee.amount * people;
    if (fee.unit === "vehicle_month") total += fee.amount;
    if (fee.unit === "kwh") total += fee.amount * 70;
    if (fee.unit === "m3") total += fee.amount * 4 * people;
  }
  return { total, complete };
}

export function contactMessage(
  room: Pick<Room, "code" | "title"> & { status?: Room["status"] },
  brandName = "HT Apartment",
) {
  if (room.status === "RENTED") {
    return `Chào ${brandName}, mình thấy phòng ${room.code} — ${room.title} đang báo đã thuê. Nhờ bạn báo giúp khi phòng sắp trống hoặc gợi ý phòng tương tự ạ.`;
  }
  if (room.status === "SOON") {
    return `Chào ${brandName}, mình muốn hỏi phòng ${room.code} — ${room.title}. Bao giờ phòng trống và có thể hẹn xem trước không ạ?`;
  }
  return `Chào ${brandName}, mình muốn hỏi phòng ${room.code} — ${room.title}. Phòng còn trống không ạ?`;
}
