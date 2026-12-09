"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ImagePlus, Plus, Star, Trash2, UploadCloud } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { PlaceDetails, PlaceSuggestion } from "@/lib/places";
import type { Room, RoomFee } from "@/lib/types";
import { haversineMeters } from "@/lib/geo";
import { AdminLocationPicker } from "./AdminLocationPicker";

type FeeFormRow = {
  label: string;
  amount: string;
  unit: RoomFee["unit"];
  included: boolean;
  note: string;
};

type RoomFormValues = {
  code: string;
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  status: "AVAILABLE" | "SOON" | "RENTED";
  publishStatus: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  areaSqm: number;
  maxOccupants: number;
  basePrice: number;
  depositMonths: number;
  address: string;
  district: string;
  city: string;
  latitude: number;
  longitude: number;
  amenities: string;
  nearby: string;
  videoUrl: string;
  imageItems: { url: string }[];
  fees: FeeFormRow[];
};

const FEE_UNIT_OPTIONS: Array<{ value: RoomFee["unit"]; label: string }> = [
  { value: "kwh", label: "đ / kWh (Điện)" },
  { value: "m3", label: "đ / m³ (Nước đồng hồ)" },
  { value: "person_month", label: "đ / người / tháng" },
  { value: "room_month", label: "đ / phòng / tháng" },
  { value: "vehicle_month", label: "đ / xe / tháng" },
];

const DEFAULT_FEES: FeeFormRow[] = [
  { label: "Điện", amount: "3800", unit: "kwh", included: false, note: "" },
  { label: "Nước", amount: "100000", unit: "person_month", included: false, note: "" },
  { label: "Dịch vụ chung", amount: "150000", unit: "room_month", included: false, note: "" },
];

// Đọc nhanh tọa độ GPS trong thẻ EXIF của ảnh JPEG gốc chụp từ điện thoại (0 KB dependency ngoài)
async function extractJpegExifGps(file: File): Promise<{ lat: number; lng: number } | null> {
  if (!file.type.includes("jpeg") && !file.name.toLowerCase().endsWith(".jpg")) return null;
  try {
    const buffer = await file.slice(0, 131_072).arrayBuffer();
    const view = new DataView(buffer);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) return null;

    let offset = 2;
    while (offset + 4 < view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;
      if (marker === 0xffe1) {
        const size = view.getUint16(offset, false);
        const exifStart = offset + 2;
        if (
          exifStart + 14 > view.byteLength ||
          view.getUint32(exifStart, false) !== 0x45786966 // "Exif"
        ) {
          offset += size;
          continue;
        }
        const tiffStart = exifStart + 6;
        const littleEndian = view.getUint16(tiffStart, false) === 0x4949;
        const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
        const ifd0 = tiffStart + firstIfdOffset;
        if (ifd0 + 2 > view.byteLength) return null;

        const entries = view.getUint16(ifd0, littleEndian);
        let gpsIfdPointer = 0;
        for (let i = 0; i < entries; i += 1) {
          const entryOffset = ifd0 + 2 + i * 12;
          if (entryOffset + 12 > view.byteLength) break;
          const tag = view.getUint16(entryOffset, littleEndian);
          if (tag === 0x8825) {
            gpsIfdPointer = view.getUint32(entryOffset + 8, littleEndian);
            break;
          }
        }
        if (!gpsIfdPointer) return null;

        const gpsIfd = tiffStart + gpsIfdPointer;
        if (gpsIfd + 2 > view.byteLength) return null;
        const gpsEntries = view.getUint16(gpsIfd, littleEndian);

        let latRef = "N";
        let lngRef = "E";
        let latVals: number[] | null = null;
        let lngVals: number[] | null = null;

        const readRationals = (valOffset: number) => {
          const pos = tiffStart + valOffset;
          if (pos + 24 > view.byteLength) return null;
          const vals: number[] = [];
          for (let k = 0; k < 3; k += 1) {
            const num = view.getUint32(pos + k * 8, littleEndian);
            const den = view.getUint32(pos + k * 8 + 4, littleEndian);
            if (!den) return null;
            vals.push(num / den);
          }
          return vals;
        };

        for (let i = 0; i < gpsEntries; i += 1) {
          const entryOffset = gpsIfd + 2 + i * 12;
          if (entryOffset + 12 > view.byteLength) break;
          const tag = view.getUint16(entryOffset, littleEndian);
          if (tag === 1) latRef = String.fromCharCode(view.getUint8(entryOffset + 8));
          if (tag === 2) latVals = readRationals(view.getUint32(entryOffset + 8, littleEndian));
          if (tag === 3) lngRef = String.fromCharCode(view.getUint8(entryOffset + 8));
          if (tag === 4) lngVals = readRationals(view.getUint32(entryOffset + 8, littleEndian));
        }

        if (!latVals || !lngVals) return null;
        let lat = latVals[0] + latVals[1] / 60 + latVals[2] / 3600;
        let lng = lngVals[0] + lngVals[1] / 60 + lngVals[2] / 3600;
        if (latRef === "S") lat = -lat;
        if (lngRef === "W") lng = -lng;
        if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
          return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
        }
        return null;
      }
      if ((marker & 0xff00) !== 0xff00) break;
      const segSize = view.getUint16(offset, false);
      offset += segSize;
    }
  } catch {
    return null;
  }
  return null;
}

export function RoomForm({
  room,
  defaultCenter,
}: {
  room?: Room;
  defaultCenter?: { latitude: number; longitude: number };
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [serverMsg, setServerMsg] = useState<{
    ok: boolean;
    warning?: boolean;
    text: string;
    retrySlugs?: string[];
  } | null>(null);
  const [retryingCache, setRetryingCache] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [hasConfirmedPin, setHasConfirmedPin] = useState(Boolean(room));
  const [exifSuggestion, setExifSuggestion] = useState<{ lat: number; lng: number; driftMeters: number | null } | null>(
    null,
  );

  const initialFees: FeeFormRow[] =
    room && room.fees.length > 0
      ? room.fees.map((item) => ({
        label: item.label,
        amount: item.amount === null ? "" : String(item.amount),
        unit: item.unit,
        included: Boolean(item.included),
        note: item.note ?? "",
      }))
      : DEFAULT_FEES;

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RoomFormValues>({
    defaultValues: {
      code: room?.code ?? "",
      slug: room?.slug ?? "",
      title: room?.title ?? "",
      shortDescription: room?.shortDescription ?? "",
      description: room?.description ?? "",
      status: room?.status ?? "AVAILABLE",
      publishStatus: room?.publishStatus ?? "DRAFT",
      areaSqm: room?.areaSqm,
      maxOccupants: room?.maxOccupants,
      basePrice: room?.basePrice,
      depositMonths: room?.depositMonths,
      address: room?.address ?? "",
      district: room?.district ?? "",
      city: room?.city ?? "",
      latitude: room?.latitude ?? defaultCenter?.latitude,
      longitude: room?.longitude ?? defaultCenter?.longitude,
      amenities: room?.amenities.join("\n") ?? "",
      nearby: room?.nearby.map((item) => `${item.label} | ${item.distance}`).join("\n") ?? "",
      videoUrl: room?.videoUrl ?? "",
      imageItems: room && room.images.length > 0 ? room.images.map((url) => ({ url })) : [],
      fees: initialFees,
    },
  });

  const {
    fields: imageFields,
    append: appendImage,
    remove: removeImage,
    move: moveImage,
  } = useFieldArray({
    control,
    name: "imageItems",
  });

  const {
    fields: feeFields,
    append: appendFee,
    remove: removeFee,
  } = useFieldArray({
    control,
    name: "fees",
  });

  const latVal = watch("latitude");
  const lngVal = watch("longitude");
  const addressVal = watch("address");
  const districtVal = watch("district");
  const cityVal = watch("city");
  const watchedImages = watch("imageItems");
  const watchedFees = watch("fees");

  useEffect(() => {
    register("latitude", {
      valueAsNumber: true,
      required: "Hãy tìm địa chỉ hoặc chọn vị trí phòng trên bản đồ.",
      min: { value: -90, message: "Vị trí bản đồ không hợp lệ." },
      max: { value: 90, message: "Vị trí bản đồ không hợp lệ." },
    });
    register("longitude", {
      valueAsNumber: true,
      required: "Hãy tìm địa chỉ hoặc chọn vị trí phòng trên bản đồ.",
      min: { value: -180, message: "Vị trí bản đồ không hợp lệ." },
      max: { value: 180, message: "Vị trí bản đồ không hợp lệ." },
    });
  }, [register]);

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const MAX_SINGLE_FILE_BYTES = 8 * 1024 * 1024; // 8 MiB / ảnh (khớp server & Nginx)
    const MAX_BATCH_BYTES = 12 * 1024 * 1024; // Chia batch <= 12 MiB để luôn an toàn dưới ngưỡng 15 MiB files / 16 MiB multipart
    const MAX_BATCH_FILES = 10;

    const files = Array.from(fileList).filter((f) => f.size > 0);
    if (files.length === 0) return;

    const oversized = files.find((f) => f.size > MAX_SINGLE_FILE_BYTES);
    if (oversized) {
      const sizeMb = (oversized.size / (1024 * 1024)).toFixed(1);
      const err = `Ảnh "${oversized.name}" (${sizeMb} MB) vượt quá giới hạn tối đa 8 MB/ảnh. Vui lòng nén ảnh trước khi tải lên.`;
      setServerMsg({ ok: false, text: err });
      toast.error(err);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setUploading(true);
    setServerMsg(null);

    try {
      // Đọc EXIF GPS trên trình duyệt trước khi upload (vì server sẽ tự động xóa sạch EXIF/GPS khi lưu ảnh công khai)
      for (const file of files) {
        const gps = await extractJpegExifGps(file);
        if (gps) {
          const drift =
            Number.isFinite(latVal) && Number.isFinite(lngVal) && (latVal !== 0 || lngVal !== 0)
              ? Math.round(haversineMeters(latVal, lngVal, gps.lat, gps.lng))
              : null;
          setExifSuggestion({ ...gps, driftMeters: drift });
          break;
        }
      }

      // Tự động chia thành các batch nhỏ (<= 10 ảnh & <= 12 MiB mỗi request) để chọn nhiều ảnh lớn không bị 413
      const batches: File[][] = [];
      let currentBatch: File[] = [];
      let currentBatchBytes = 0;
      for (const file of files) {
        if (
          currentBatch.length > 0 &&
          (currentBatch.length >= MAX_BATCH_FILES || currentBatchBytes + file.size > MAX_BATCH_BYTES)
        ) {
          batches.push(currentBatch);
          currentBatch = [];
          currentBatchBytes = 0;
        }
        currentBatch.push(file);
        currentBatchBytes += file.size;
      }
      if (currentBatch.length > 0) batches.push(currentBatch);

      let uploadedCount = 0;
      for (let i = 0; i < batches.length; i += 1) {
        const batch = batches[i];
        const formData = new FormData();
        for (const file of batch) {
          formData.append("files", file);
        }

        const response = await fetch("/api/admin/uploads", {
          method: "POST",
          credentials: "same-origin",
          body: formData,
        });
        const payload = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          urls?: string[];
          error?: string;
        };

        if (!response.ok || !payload.urls?.length) {
          const baseErr =
            response.status === 503
              ? payload.error || "Máy chủ đang bận xử lý lượt tải ảnh khác. Vui lòng bấm tải lại sau vài giây."
              : response.status === 413
                ? payload.error || "Dung lượng ảnh vượt quá giới hạn 8 MB/ảnh hoặc 15 MB/lượt."
                : payload.error || "Không thể tải ảnh lên máy chủ.";
          const err =
            uploadedCount > 0
              ? `Đã tải xong ${uploadedCount} ảnh trước đó, nhưng lô ${i + 1}/${batches.length} bị lỗi: ${baseErr} (dữ liệu form vẫn được giữ nguyên).`
              : baseErr;
          setServerMsg({ ok: false, text: err });
          toast.error(err);
          return;
        }

        for (const url of payload.urls) {
          appendImage({ url });
        }
        uploadedCount += payload.urls.length;
      }

      toast.success(
        batches.length > 1
          ? `Đã tự động chia ${batches.length} lượt và tải lên ${uploadedCount} ảnh (đã xóa metadata EXIF/GPS).`
          : `Đã tải lên ${uploadedCount} ảnh vào thư mục lưu trữ cục bộ (đã xóa metadata EXIF/GPS).`,
      );
    } catch {
      const err = "Lỗi kết nối khi tải ảnh lên /api/admin/uploads. Dữ liệu form vẫn được giữ nguyên.";
      setServerMsg({ ok: false, text: err });
      toast.error(err);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const onSubmit = async (values: RoomFormValues) => {
    setServerMsg(null);
    const images = values.imageItems.map((item) => item.url.trim()).filter(Boolean);
    if (images.length === 0) {
      setServerMsg({ ok: false, text: "Vui lòng tải lên ít nhất 1 ảnh phòng (hoặc nhập URL ảnh hợp lệ)." });
      return;
    }

    let finalLat = values.latitude;
    let finalLng = values.longitude;

    // Nếu tạo phòng mới và Admin chỉ nhập địa chỉ mà chưa bấm thả ghim -> tự động định vị theo địa chỉ trước khi lưu
    if (!room && !hasConfirmedPin) {
      const combinedAddr = [values.address.trim(), values.district.trim(), values.city.trim()]
        .filter(Boolean)
        .join(", ");
      if (combinedAddr.length >= 3) {
        try {
          const params = new URLSearchParams({ q: combinedAddr });
          if (Number.isFinite(finalLat) && Number.isFinite(finalLng) && (finalLat !== 0 || finalLng !== 0)) {
            params.set("lat", String(finalLat));
            params.set("lng", String(finalLng));
          }
          const geoRes = await fetch(`/api/places/autocomplete?${params.toString()}`);
          if (geoRes.ok) {
            const geoPayload = (await geoRes.json()) as { suggestions?: PlaceSuggestion[] };
            const best = geoPayload.suggestions?.[0];
            if (best) {
              let resolvedLat = best.lat;
              let resolvedLng = best.lng;
              if ((resolvedLat === null || resolvedLng === null) && best.placeId) {
                const detRes = await fetch(`/api/places/details?placeId=${encodeURIComponent(best.placeId)}`);
                if (detRes.ok) {
                  const detPayload = (await detRes.json()) as { data?: PlaceDetails };
                  resolvedLat = detPayload.data?.lat ?? null;
                  resolvedLng = detPayload.data?.lng ?? null;
                }
              }
              if (typeof resolvedLat === "number" && typeof resolvedLng === "number") {
                finalLat = Number(resolvedLat.toFixed(6));
                finalLng = Number(resolvedLng.toFixed(6));
                setValue("latitude", finalLat, { shouldDirty: true });
                setValue("longitude", finalLng, { shouldDirty: true });
                setHasConfirmedPin(true);
              }
            }
          }
        } catch {
          /* fallback to existing valid coords or show error below */
        }
      }
    }

    if (
      typeof finalLat !== "number" ||
      typeof finalLng !== "number" ||
      !Number.isFinite(finalLat) ||
      !Number.isFinite(finalLng) ||
      (finalLat === 0 && finalLng === 0)
    ) {
      const msg = "Chưa xác định được vị trí phòng. Hãy tìm địa chỉ hoặc bấm chọn trực tiếp trên bản đồ.";
      setServerMsg({ ok: false, text: msg });
      toast.error(msg);
      return;
    }

    const fees = values.fees
      .filter((row) => row.label.trim().length > 0)
      .map((row) => {
        const trimmedAmount = row.amount.trim();
        const parsedAmount = trimmedAmount === "" ? null : Number(trimmedAmount);
        return {
          label: row.label.trim(),
          amount: row.included ? (parsedAmount ?? 0) : parsedAmount,
          unit: row.unit,
          included: Boolean(row.included),
          note: row.note.trim(),
        };
      });

    const endpoint = room ? `/api/admin/rooms/${room.id}` : "/api/admin/rooms";
    const method = room ? "PUT" : "POST";

    try {
      const response = await fetch(endpoint, {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: values.code,
          slug: values.slug,
          title: values.title,
          shortDescription: values.shortDescription,
          description: values.description,
          status: values.status,
          publishStatus: values.publishStatus,
          areaSqm: values.areaSqm,
          maxOccupants: values.maxOccupants,
          basePrice: values.basePrice,
          depositMonths: values.depositMonths,
          address: values.address,
          district: values.district,
          city: values.city,
          latitude: finalLat,
          longitude: finalLng,
          amenities: values.amenities,
          nearby: values.nearby,
          videoUrl: values.videoUrl,
          images,
          fees,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        dbSaved?: boolean;
        cacheRefreshed?: boolean;
        retrySlugs?: string[];
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        const message = payload.error || "Không thể lưu phòng.";
        setServerMsg({ ok: false, text: message });
        toast.error(message);
        return;
      }

      const okMsg = payload.message || (room ? "Đã cập nhật phòng." : "Đã tạo phòng mới.");
      if (payload.dbSaved && payload.cacheRefreshed === false) {
        setServerMsg({
          ok: true,
          warning: true,
          text: okMsg,
          retrySlugs: payload.retrySlugs ?? [values.slug],
        });
        toast.warning(okMsg);
        if (room) {
          reset(values);
          router.refresh();
        }
        return;
      }

      setServerMsg({ ok: true, text: okMsg });
      toast.success(okMsg);
      if (room) {
        reset(values);
        router.refresh();
      } else {
        router.push("/admin");
        router.refresh();
      }
    } catch {
      const errMsg = "Lỗi mạng khi gửi yêu cầu đến /api/admin/rooms.";
      setServerMsg({ ok: false, text: errMsg });
      toast.error(errMsg);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="paper-card rounded-[28px] p-5 md:p-8" noValidate>
      <div className="grid gap-5 md:grid-cols-2">
        <FieldWrap label="Mã phòng" error={errors.code?.message}>
          <input
            {...register("code", { required: "Nhập mã phòng (VD: HT-105)", minLength: 2 })}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        <FieldWrap label="Slug URL" error={errors.slug?.message}>
          <input
            {...register("slug", {
              required: "Nhập slug URL",
              pattern: { value: /^[a-z0-9-]+$/, message: "Chỉ gồm chữ thường, số và dấu gạch ngang" },
            })}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        <FieldWrap label="Tên phòng" wide error={errors.title?.message}>
          <input
            {...register("title", { required: "Nhập tên phòng", minLength: { value: 5, message: "Tối thiểu 5 ký tự" } })}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        <FieldWrap label="Mô tả ngắn" wide error={errors.shortDescription?.message}>
          <input
            {...register("shortDescription", {
              required: "Nhập mô tả ngắn",
              minLength: { value: 10, message: "Tối thiểu 10 ký tự" },
            })}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        <FieldWrap label="Mô tả đầy đủ" wide error={errors.description?.message}>
          <textarea
            rows={4}
            {...register("description", {
              required: "Nhập mô tả đầy đủ",
              minLength: { value: 20, message: "Tối thiểu 20 ký tự" },
            })}
            className="mt-2 w-full resize-y rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        <FieldWrap label="Tình trạng">
          <select
            {...register("status")}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          >
            <option value="AVAILABLE">AVAILABLE (Còn trống)</option>
            <option value="SOON">SOON (Sắp trống)</option>
            <option value="RENTED">RENTED (Đã thuê)</option>
          </select>
        </FieldWrap>

        <FieldWrap label="Trạng thái xuất bản">
          <select
            {...register("publishStatus")}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          >
            <option value="PUBLISHED">PUBLISHED (Công khai)</option>
            <option value="DRAFT">DRAFT (Nháp)</option>
            <option value="ARCHIVED">ARCHIVED (Lưu trữ)</option>
          </select>
        </FieldWrap>

        <FieldWrap label="Diện tích (m²)" error={errors.areaSqm?.message}>
          <input
            type="number"
            step="0.1"
            {...register("areaSqm", {
              valueAsNumber: true,
              required: "Nhập diện tích phòng",
              min: { value: 5, message: "Diện tích >= 5 m²" },
            })}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        <FieldWrap label="Số người tối đa" error={errors.maxOccupants?.message}>
          <input
            type="number"
            {...register("maxOccupants", {
              valueAsNumber: true,
              required: "Nhập số người tối đa",
              min: { value: 1, message: "Tối thiểu 1 người" },
              max: { value: 20, message: "Tối đa 20 người" },
            })}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        <FieldWrap label="Giá thuê/tháng (VND)" error={errors.basePrice?.message}>
          <input
            type="number"
            step="50000"
            {...register("basePrice", {
              valueAsNumber: true,
              required: "Nhập giá thuê mỗi tháng",
              min: { value: 100000, message: "Giá tối thiểu 100.000 đ" },
            })}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        <FieldWrap label="Tiền cọc (tháng)" error={errors.depositMonths?.message}>
          <input
            type="number"
            {...register("depositMonths", {
              valueAsNumber: true,
              required: "Nhập số tháng cọc",
              min: { value: 0, message: "Tối thiểu 0 tháng" },
              max: { value: 12, message: "Tối đa 12 tháng" },
            })}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        <FieldWrap label="Địa chỉ chi tiết" wide error={errors.address?.message}>
          <input
            {...register("address", { required: "Nhập địa chỉ", minLength: 5 })}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        <FieldWrap label="Quận / Huyện" error={errors.district?.message}>
          <input
            {...register("district", { required: "Nhập quận/huyện" })}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        <FieldWrap label="Tỉnh / Thành phố" error={errors.city?.message}>
          <input
            {...register("city", { required: "Nhập tỉnh/thành phố" })}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        {/* Chọn vị trí bằng tìm địa chỉ hoặc bấm/kéo ghim trực tiếp trên bản đồ Leaflet */}
        <AdminLocationPicker
          latitude={latVal}
          longitude={lngVal}
          address={addressVal ?? ""}
          district={districtVal ?? ""}
          city={cityVal ?? ""}
          defaultCenter={defaultCenter}
          hasConfirmedPin={hasConfirmedPin}
          exifSuggestion={exifSuggestion}
          errorMessage={errors.latitude?.message || errors.longitude?.message}
          onCoordsChange={(lat, lng, meta) => {
            setValue("latitude", lat, { shouldDirty: true, shouldValidate: true });
            setValue("longitude", lng, { shouldDirty: true, shouldValidate: true });
            if (meta?.confirmed) setHasConfirmedPin(true);
          }}
          onApplyAddressFields={(fields) => {
            if (fields.address) setValue("address", fields.address, { shouldDirty: true, shouldValidate: true });
            if (fields.district) setValue("district", fields.district, { shouldDirty: true, shouldValidate: true });
            if (fields.city) setValue("city", fields.city, { shouldDirty: true, shouldValidate: true });
          }}
          onDismissExif={() => setExifSuggestion(null)}
        />

        {/* Upload file ảnh trực tiếp vào thư mục storage/uploads + Quản lý thứ tự ảnh */}
        <div className="rounded-2xl border border-[#E6E3DC] bg-[#F8F7F4]/70 p-4 md:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-sm font-bold text-[#161B19]">Ảnh phòng thực tế (Tải trực tiếp lên máy chủ)</span>
              <p className="mt-0.5 text-xs text-[#59635F]">
                Hỗ trợ JPEG, PNG, WebP, AVIF (tối đa 8 MB/ảnh, tự chia lượt ≤ 12 MB, tự động xóa EXIF/GPS và lưu bền vững vào{" "}
                <code>storage/uploads/rooms</code>). Ảnh đầu tiên là ảnh bìa.
              </p>
            </div>
            <button
              type="button"
              onClick={() => appendImage({ url: "" })}
              className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[#E6E3DC] bg-white px-3.5 text-xs font-semibold text-[#161B19] transition-colors hover:border-[#1B5E4B] hover:text-[#1B5E4B]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Thêm ô URL
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void handleUploadFiles(e.target.files);
            }}
          />

          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.length) {
                void handleUploadFiles(e.dataTransfer.files);
              }
            }}
            className={`mb-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors ${dragActive
              ? "border-[#1B5E4B] bg-[#EAF4F0]"
              : "border-[#D6D2C9] bg-white hover:border-[#1B5E4B] hover:bg-[#EAF4F0]/40"
              }`}
          >
            <UploadCloud className="h-7 w-7 text-[#1B5E4B]" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-[#161B19]">
              {uploading ? "Đang tải ảnh lên thư mục lưu trữ…" : "Bấm chọn hoặc kéo thả nhiều ảnh phòng vào đây"}
            </p>
            <p className="mt-0.5 text-xs text-[#59635F]">Tự động kiểm tra định dạng ảnh thực và khử trùng lặp file</p>
          </div>

          <div className="space-y-2.5">
            {imageFields.map((field, index) => {
              const previewUrl = watchedImages?.[index]?.url?.trim();
              const canPreview = Boolean(
                previewUrl && (previewUrl.startsWith("https://") || previewUrl.startsWith("/")),
              );
              return (
                <div key={field.id} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-[#E6E3DC] bg-white">
                    {canPreview && previewUrl ? (
                      <Image src={previewUrl} alt="" fill sizes="64px" unoptimized className="object-cover" />
                    ) : (
                      <span className="grid h-full w-full place-items-center text-[10px] font-bold text-[#59635F]">
                        <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      </span>
                    )}
                    {index === 0 && (
                      <span className="absolute bottom-0.5 left-0.5 rounded bg-[#1B5E4B]/90 px-1 text-[9px] font-bold text-white">
                        Bìa
                      </span>
                    )}
                  </div>
                  <input
                    {...register(`imageItems.${index}.url` as const)}
                    placeholder={`/uploads/rooms/... hoặc https://images.unsplash.com/...`}
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#E6E3DC] bg-white px-3.5 text-sm outline-none focus:border-[#1B5E4B]"
                  />
                  <div className="flex shrink-0 items-center gap-1">
                    {index > 0 && (
                      <button
                        type="button"
                        onClick={() => moveImage(index, 0)}
                        title="Đặt làm ảnh bìa"
                        aria-label={`Đặt ảnh ${index + 1} làm ảnh bìa`}
                        className="grid h-10 w-10 place-items-center rounded-xl border border-[#E6E3DC] bg-white text-[#1B5E4B] hover:bg-[#EAF4F0]"
                      >
                        <Star className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                    {index > 0 && (
                      <button
                        type="button"
                        onClick={() => moveImage(index, index - 1)}
                        title="Đưa lên trên"
                        aria-label={`Đưa ảnh ${index + 1} lên`}
                        className="grid h-10 w-10 place-items-center rounded-xl border border-[#E6E3DC] bg-white text-[#59635F] hover:bg-stone-100"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                    {index < imageFields.length - 1 && (
                      <button
                        type="button"
                        onClick={() => moveImage(index, index + 1)}
                        title="Đưa xuống dưới"
                        aria-label={`Đưa ảnh ${index + 1} xuống`}
                        className="grid h-10 w-10 place-items-center rounded-xl border border-[#E6E3DC] bg-white text-[#59635F] hover:bg-stone-100"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeImage(index)}
                      aria-label={`Xóa ảnh ${index + 1}`}
                      className="grid h-10 w-10 place-items-center rounded-xl border border-red-200 bg-white text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bảng Phí Động 5 Đơn vị (bảo toàn Internet, Gửi xe, Nước m³, Đã gồm, Cần xác nhận, Ghi chú) */}
        <div className="rounded-2xl border border-[#E6E3DC] bg-[#F8F7F4]/70 p-4 md:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-sm font-bold text-[#161B19]">Bảng chi phí điện, nước &amp; dịch vụ (5 đơn vị)</span>
              <p className="mt-0.5 text-xs text-[#59635F]">
                Để trống số tiền nếu &ldquo;Cần xác nhận&rdquo;, hoặc tick &ldquo;Đã gồm&rdquo; nếu đã nằm trong tiền thuê.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                appendFee({ label: "", amount: "", unit: "room_month", included: false, note: "" })
              }
              className="inline-flex min-h-9 items-center gap-1 rounded-full bg-[#1B5E4B] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#144B3B]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Thêm khoản phí
            </button>
          </div>

          <div className="space-y-3">
            {feeFields.map((field, index) => {
              const isIncluded = Boolean(watchedFees?.[index]?.included);
              return (
                <div
                  key={field.id}
                  className="grid gap-2.5 rounded-xl border border-[#E6E3DC] bg-white p-3 sm:grid-cols-12 sm:items-center"
                >
                  <div className="sm:col-span-3">
                    <input
                      aria-label={`Tên khoản phí ${index + 1}`}
                      {...register(`fees.${index}.label` as const, { required: true })}
                      placeholder="VD: Điện, Nước, Gửi xe, Internet"
                      className="min-h-10 w-full rounded-lg border border-[#E6E3DC] px-3 text-sm outline-none focus:border-[#1B5E4B]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      aria-label={`Số tiền khoản phí ${index + 1}`}
                      type="number"
                      min={0}
                      disabled={isIncluded}
                      {...register(`fees.${index}.amount` as const)}
                      placeholder={isIncluded ? "Đã gồm" : "Để trống = Cần XN"}
                      className="min-h-10 w-full rounded-lg border border-[#E6E3DC] px-3 text-sm outline-none focus:border-[#1B5E4B] disabled:bg-stone-100 disabled:text-stone-400"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <select
                      aria-label={`Đơn vị tính khoản phí ${index + 1}`}
                      {...register(`fees.${index}.unit` as const)}
                      className="min-h-10 w-full rounded-lg border border-[#E6E3DC] bg-white px-2.5 text-sm outline-none focus:border-[#1B5E4B]"
                    >
                      {FEE_UNIT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      aria-label={`Ghi chú khoản phí ${index + 1}`}
                      {...register(`fees.${index}.note` as const)}
                      placeholder="Ghi chú (tùy chọn)"
                      className="min-h-10 w-full rounded-lg border border-[#E6E3DC] px-3 text-xs outline-none focus:border-[#1B5E4B]"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 sm:col-span-2 sm:justify-end">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#161B19]">
                      <input
                        type="checkbox"
                        {...register(`fees.${index}.included` as const)}
                        className="h-4 w-4 accent-[#1B5E4B]"
                      />
                      Đã gồm
                    </label>
                    <button
                      type="button"
                      onClick={() => removeFee(index)}
                      aria-label={`Xóa khoản phí ${index + 1}`}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <FieldWrap label="Tiện ích (mỗi dòng một mục)">
          <textarea
            rows={4}
            {...register("amenities")}
            className="mt-2 w-full resize-y rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        <FieldWrap label="Địa điểm lân cận (Tên | Khoảng cách)">
          <textarea
            rows={4}
            {...register("nearby")}
            className="mt-2 w-full resize-y rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>

        <FieldWrap label="URL video thực tế (HTTPS, không bắt buộc)" wide>
          <input
            type="url"
            {...register("videoUrl")}
            className="mt-2 w-full rounded-xl border border-[#E6E3DC] bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#1B5E4B]"
          />
        </FieldWrap>
      </div>

      {serverMsg && (
        <div
          role="status"
          className={`mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5 text-sm font-semibold ${serverMsg.warning
            ? "border border-amber-300 bg-amber-50 text-amber-900"
            : serverMsg.ok
              ? "bg-[#EAF4F0] text-[#1B5E4B]"
              : "bg-red-50 text-red-800"
            }`}
        >
          <span>{serverMsg.text}</span>
          {serverMsg.warning && (
            <button
              type="button"
              disabled={retryingCache}
              onClick={async () => {
                setRetryingCache(true);
                try {
                  const res = await fetch("/api/admin/cache/revalidate", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ slugs: serverMsg.retrySlugs ?? [] }),
                  });
                  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
                  if (res.ok && data.ok) {
                    const msg = data.message || "Đã làm mới lại bản công khai thành công.";
                    setServerMsg({ ok: true, text: msg });
                    toast.success(msg);
                    router.refresh();
                  } else {
                    const err = data.error || "Thử làm mới cache vẫn chưa thành công.";
                    setServerMsg({ ...serverMsg, text: err });
                    toast.error(err);
                  }
                } catch {
                  toast.error("Lỗi kết nối khi thử làm mới cache.");
                } finally {
                  setRetryingCache(false);
                }
              }}
              className="shrink-0 rounded-full bg-amber-800 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-amber-900 disabled:opacity-50"
            >
              {retryingCache ? "Đang làm mới…" : "Thử làm mới cache"}
            </button>
          )}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={isSubmitting || uploading}
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#1B5E4B] px-7 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#144B3B] disabled:opacity-60"
        >
          {isSubmitting ? "Đang lưu vào PostGIS…" : room ? "Cập nhật phòng" : "Tạo phòng mới"}
        </button>
      </div>
    </form>
  );
}

function FieldWrap({
  label,
  wide,
  error,
  children,
}: {
  label: string;
  wide?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`block text-sm font-bold text-[#161B19] ${wide ? "md:col-span-2" : ""}`}>
      {label}
      {children}
      {error && <span className="mt-1 block text-xs font-semibold text-red-700">{error}</span>}
    </label>
  );
}
