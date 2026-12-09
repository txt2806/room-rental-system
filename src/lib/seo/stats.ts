import { estimatedMonthly } from "@/lib/format";
import type { Room } from "@/lib/types";

export type MarketStatsRoomInput = Pick<
  Room,
  "status" | "basePrice" | "areaSqm" | "depositMonths" | "district" | "city" | "updatedAt" | "fees"
>;

export interface DistrictSummary {
  name: string;
  count: number;
  availableCount: number;
  minPrice: number;
  maxPrice: number;
  averagePrice: number;
}

export interface FeeRangeSummary {
  electricityMin: number | null;
  electricityMax: number | null;
  hasIncludedElectricity: boolean;
  waterPerPersonMin: number | null;
  waterPerPersonMax: number | null;
  waterPerM3Min: number | null;
  waterPerM3Max: number | null;
  hasIncludedWater: boolean;
  hasUnpricedFees: boolean;
  depositMonths: number[];
}

export interface MarketStats {
  totalRooms: number;
  availableCount: number;
  soonCount: number;
  rentedCount: number;
  averagePrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  minEstimate: number | null;
  maxEstimate: number | null;
  averageAreaSqm: number | null;
  districts: DistrictSummary[];
  latestUpdatedAt: string | null;
  feeSummary: FeeRangeSummary;
}

const EMPTY_FEE_SUMMARY: FeeRangeSummary = {
  electricityMin: null,
  electricityMax: null,
  hasIncludedElectricity: false,
  waterPerPersonMin: null,
  waterPerPersonMax: null,
  waterPerM3Min: null,
  waterPerM3Max: null,
  hasIncludedWater: false,
  hasUnpricedFees: false,
  depositMonths: [],
};

export function computeMarketStats(rooms: MarketStatsRoomInput[]): MarketStats {
  if (rooms.length === 0) {
    return {
      totalRooms: 0,
      availableCount: 0,
      soonCount: 0,
      rentedCount: 0,
      averagePrice: null,
      minPrice: null,
      maxPrice: null,
      minEstimate: null,
      maxEstimate: null,
      averageAreaSqm: null,
      districts: [],
      latestUpdatedAt: null,
      feeSummary: { ...EMPTY_FEE_SUMMARY },
    };
  }

  let availableCount = 0;
  let soonCount = 0;
  let rentedCount = 0;
  let totalArea = 0;
  let latestMs = 0;

  let electricityMin = Number.POSITIVE_INFINITY;
  let electricityMax = 0;
  let hasIncludedElectricity = false;
  let waterPerPersonMin = Number.POSITIVE_INFINITY;
  let waterPerPersonMax = 0;
  let waterPerM3Min = Number.POSITIVE_INFINITY;
  let waterPerM3Max = 0;
  let hasIncludedWater = false;
  let hasUnpricedFees = false;
  const depositSet = new Set<number>();

  const districtMap = new Map<
    string,
    {
      count: number;
      availableCount: number;
      activeCount: number;
      activeTotalPrice: number;
      activeMinPrice: number;
      activeMaxPrice: number;
      allTotalPrice: number;
      allMinPrice: number;
      allMaxPrice: number;
    }
  >();

  // Khoảng giá quảng bá ưu tiên tính trên phòng đang mở thuê (AVAILABLE + SOON), chỉ fallback toàn bộ khi tất cả đã thuê
  const activeRooms = rooms.filter((room) => room.status !== "RENTED");
  const pricingRooms = activeRooms.length > 0 ? activeRooms : rooms;

  let totalPrice = 0;
  let minPrice = Number.POSITIVE_INFINITY;
  let maxPrice = Number.NEGATIVE_INFINITY;
  let minEstimate = Number.POSITIVE_INFINITY;
  let maxEstimate = Number.NEGATIVE_INFINITY;

  for (const room of pricingRooms) {
    totalPrice += room.basePrice;
    if (room.basePrice < minPrice) minPrice = room.basePrice;
    if (room.basePrice > maxPrice) maxPrice = room.basePrice;

    const est = estimatedMonthly(room);
    if (est.total < minEstimate) minEstimate = est.total;
    if (est.total > maxEstimate) maxEstimate = est.total;
  }

  for (const room of rooms) {
    if (room.status === "AVAILABLE") availableCount += 1;
    else if (room.status === "SOON") soonCount += 1;
    else rentedCount += 1;

    totalArea += room.areaSqm;

    const est = estimatedMonthly(room);
    if (!est.complete) hasUnpricedFees = true;

    if (Number.isFinite(room.depositMonths) && room.depositMonths >= 0) {
      depositSet.add(room.depositMonths);
    }

    for (const fee of room.fees) {
      const label = fee.label.toLocaleLowerCase("vi");
      if (fee.amount === null && !fee.included) {
        hasUnpricedFees = true;
      }
      if (label.includes("điện")) {
        if (fee.included) {
          hasIncludedElectricity = true;
        } else if (fee.amount !== null && fee.unit === "kwh") {
          if (fee.amount < electricityMin) electricityMin = fee.amount;
          if (fee.amount > electricityMax) electricityMax = fee.amount;
        }
      }
      if (label.includes("nước")) {
        if (fee.included) {
          hasIncludedWater = true;
        } else if (fee.amount !== null && fee.unit === "person_month") {
          if (fee.amount < waterPerPersonMin) waterPerPersonMin = fee.amount;
          if (fee.amount > waterPerPersonMax) waterPerPersonMax = fee.amount;
        } else if (fee.amount !== null && fee.unit === "m3") {
          if (fee.amount < waterPerM3Min) waterPerM3Min = fee.amount;
          if (fee.amount > waterPerM3Max) waterPerM3Max = fee.amount;
        }
      }
    }

    const updatedMs = Date.parse(room.updatedAt);
    if (Number.isFinite(updatedMs) && updatedMs > latestMs) {
      latestMs = updatedMs;
    }

    const districtKey = room.district.trim() || room.city.trim() || "Khu vực khác";
    const entry = districtMap.get(districtKey) ?? {
      count: 0,
      availableCount: 0,
      activeCount: 0,
      activeTotalPrice: 0,
      activeMinPrice: Number.POSITIVE_INFINITY,
      activeMaxPrice: Number.NEGATIVE_INFINITY,
      allTotalPrice: 0,
      allMinPrice: Number.POSITIVE_INFINITY,
      allMaxPrice: Number.NEGATIVE_INFINITY,
    };
    entry.count += 1;
    if (room.status === "AVAILABLE") entry.availableCount += 1;
    entry.allTotalPrice += room.basePrice;
    if (room.basePrice < entry.allMinPrice) entry.allMinPrice = room.basePrice;
    if (room.basePrice > entry.allMaxPrice) entry.allMaxPrice = room.basePrice;
    if (room.status !== "RENTED") {
      entry.activeCount += 1;
      entry.activeTotalPrice += room.basePrice;
      if (room.basePrice < entry.activeMinPrice) entry.activeMinPrice = room.basePrice;
      if (room.basePrice > entry.activeMaxPrice) entry.activeMaxPrice = room.basePrice;
    }
    districtMap.set(districtKey, entry);
  }

  const districts: DistrictSummary[] = Array.from(districtMap.entries())
    .map(([name, entry]) => {
      const useActive = entry.activeCount > 0;
      const denom = useActive ? entry.activeCount : entry.count;
      return {
        name,
        count: entry.count,
        availableCount: entry.availableCount,
        minPrice: useActive ? entry.activeMinPrice : entry.allMinPrice,
        maxPrice: useActive ? entry.activeMaxPrice : entry.allMaxPrice,
        averagePrice: Math.round((useActive ? entry.activeTotalPrice : entry.allTotalPrice) / denom),
      };
    })
    .sort((a, b) => b.count - a.count || a.minPrice - b.minPrice);

  return {
    totalRooms: rooms.length,
    availableCount,
    soonCount,
    rentedCount,
    averagePrice: pricingRooms.length > 0 ? Math.round(totalPrice / pricingRooms.length) : null,
    minPrice: Number.isFinite(minPrice) ? minPrice : null,
    maxPrice: Number.isFinite(maxPrice) ? maxPrice : null,
    minEstimate: Number.isFinite(minEstimate) ? minEstimate : null,
    maxEstimate: Number.isFinite(maxEstimate) ? maxEstimate : null,
    averageAreaSqm: Math.round(totalArea / rooms.length),
    districts,
    latestUpdatedAt: latestMs > 0 ? new Date(latestMs).toISOString() : null,
    feeSummary: {
      electricityMin: Number.isFinite(electricityMin) ? electricityMin : null,
      electricityMax: electricityMax > 0 ? electricityMax : null,
      hasIncludedElectricity,
      waterPerPersonMin: Number.isFinite(waterPerPersonMin) ? waterPerPersonMin : null,
      waterPerPersonMax: waterPerPersonMax > 0 ? waterPerPersonMax : null,
      waterPerM3Min: Number.isFinite(waterPerM3Min) ? waterPerM3Min : null,
      waterPerM3Max: waterPerM3Max > 0 ? waterPerM3Max : null,
      hasIncludedWater,
      hasUnpricedFees,
      depositMonths: Array.from(depositSet).sort((a, b) => a - b),
    },
  };
}
