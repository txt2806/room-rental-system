import type { Room } from "@/lib/types";

export const INITIAL_REVEALED_COUNT = 5;

export const PRICE_OPTIONS = [
  { value: "all", label: "Mọi mức giá", min: undefined, max: undefined },
  { value: "under3", label: "Dưới 3 triệu", min: undefined, max: 2_999_999 },
  { value: "3to5", label: "3 – 5 triệu", min: 3_000_000, max: 5_000_000 },
  { value: "over5", label: "Trên 5 triệu", min: 5_000_001, max: undefined },
] as const;

export const STATUS_OPTIONS = [
  { value: "all", label: "Tất cả" },
  { value: "AVAILABLE", label: "Còn trống" },
  { value: "SOON", label: "Sắp trống" },
] as const;

export const AREA_OPTIONS = [
  { value: 0, label: "Mọi diện tích" },
  { value: 20, label: "Từ 20 m²" },
  { value: 25, label: "Từ 25 m²" },
  { value: 30, label: "Từ 30 m²" },
] as const;

export interface RelativeRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export type NearbyRoom = Room & { distanceMeters?: number };

export interface SwapTransitionState {
  animKey: string;
  incomingProp: NearbyRoom;
  outgoingProp: NearbyRoom;
  heroRel: RelativeRect;
  fromRel: RelativeRect;
  toRel: RelativeRect;
}

export function getStatusBadgeText(status: Room["status"]) {
  if (status === "AVAILABLE") return "Còn trống";
  if (status === "SOON") return "Sắp trống";
  return "Đã thuê";
}

export function getElectricityShort(room: Room) {
  const elec = room.fees.find((fee) => fee.label.toLocaleLowerCase("vi").includes("điện"));
  if (!elec) return "Điện cần xác nhận";
  if (elec.included) return "Điện đã gồm";
  if (elec.amount === null) return "Điện cần xác nhận";
  const shortAmount = `${Math.round(elec.amount / 100) / 10}k`;
  if (elec.unit === "kwh") return `${shortAmount}/kWh`;
  if (elec.unit === "person_month") return `${shortAmount}/người`;
  return `${shortAmount}/tháng`;
}
