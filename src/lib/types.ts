export type RoomStatus = "AVAILABLE" | "SOON" | "RENTED";
type PublishStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export interface RoomFee {
  id: string;
  label: string;
  amount: number | null;
  unit: "kwh" | "m3" | "person_month" | "room_month" | "vehicle_month";
  note?: string;
  included?: boolean;
}

export interface Room {
  id: string;
  code: string;
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  status: RoomStatus;
  publishStatus: PublishStatus;
  areaSqm: number;
  maxOccupants: number;
  basePrice: number;
  depositMonths: number;
  address: string;
  district: string;
  city: string;
  latitude: number;
  longitude: number;
  images: string[];
  videoUrl?: string;
  amenities: string[];
  fees: RoomFee[];
  nearby: { label: string; distance: string }[];
  updatedAt: string;
}

export interface SiteSettings {
  brandName: string;
  brokerName: string;
  phone: string;
  zalo: string;
  messenger: string;
  serviceArea: string;
  defaultLatitude: number;
  defaultLongitude: number;
}
