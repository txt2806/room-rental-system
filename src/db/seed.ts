import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import type { Room, SiteSettings } from "../lib/types";

interface SeedPayload {
  settings?: SiteSettings;
  rooms?: Room[];
}

// Nạp .env.local / .env khi chạy độc lập từ CLI mà không cần thêm dependency dotenv
function loadLocalEnv() {
  for (const filename of [".env.local", ".env"]) {
    const filePath = path.join(process.cwd(), filename);
    if (!existsSync(filePath)) continue;
    const raw = readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIndex = trimmed.indexOf("=");
      if (eqIndex <= 0) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      const val = trimmed.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, "");
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

async function seed() {
  loadLocalEnv();

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("Thiếu biến môi trường DATABASE_URL. Vui lòng cấu hình trong .env.local trước khi chạy seed.");
  }

  const dataFile = process.argv[2]?.trim() || process.env.SEED_DATA_FILE?.trim();
  const sql = postgres(databaseUrl, { max: 1, connect_timeout: 10 });

  try {
    console.log("Connecting to PostgreSQL + PostGIS...");
    await sql`CREATE EXTENSION IF NOT EXISTS postgis`;

    if (!dataFile) {
      console.log(
        "PostGIS extension ready. Không có tệp dữ liệu nào được truyền (dùng `pnpm db:seed path/to/data.json` hoặc đặt SEED_DATA_FILE, hoặc nhập dữ liệu trực tiếp qua /admin).",
      );
      return;
    }

    const resolvedPath = path.resolve(process.cwd(), dataFile);
    if (!existsSync(resolvedPath)) {
      throw new Error(`Không tìm thấy tệp dữ liệu seed: ${resolvedPath}`);
    }

    const payload = JSON.parse(readFileSync(resolvedPath, "utf8")) as SeedPayload;
    const seedRooms = payload.rooms ?? [];

    await sql.begin(async (tx) => {
      if (payload.settings) {
        const s = payload.settings;
        await tx`
          INSERT INTO site_settings (
            id, brand_name, broker_name, phone, zalo, messenger,
            service_area, default_latitude, default_longitude, updated_at
          )
          VALUES (
            'default',
            ${s.brandName},
            ${s.brokerName},
            ${s.phone},
            ${s.zalo},
            ${s.messenger},
            ${s.serviceArea},
            ${s.defaultLatitude},
            ${s.defaultLongitude},
            NOW()
          )
          ON CONFLICT (id) DO UPDATE SET
            brand_name = EXCLUDED.brand_name,
            broker_name = EXCLUDED.broker_name,
            phone = EXCLUDED.phone,
            zalo = EXCLUDED.zalo,
            messenger = EXCLUDED.messenger,
            service_area = EXCLUDED.service_area,
            default_latitude = EXCLUDED.default_latitude,
            default_longitude = EXCLUDED.default_longitude,
            updated_at = NOW()
        `;
      }

      for (const room of seedRooms) {
        const [upserted] = await tx<{ id: string }[]>`
          INSERT INTO rooms (
            id, code, slug, title, short_description, description,
            status, publish_status, area_sqm, max_occupants, base_price,
            deposit_months, address, district, city, latitude, longitude,
            location, amenities, nearby, video_url, updated_at
          )
          VALUES (
            ${room.id}::uuid,
            ${room.code},
            ${room.slug},
            ${room.title},
            ${room.shortDescription},
            ${room.description},
            ${room.status},
            ${room.publishStatus},
            ${room.areaSqm},
            ${room.maxOccupants},
            ${room.basePrice},
            ${room.depositMonths},
            ${room.address},
            ${room.district},
            ${room.city},
            ${room.latitude},
            ${room.longitude},
            ST_SetSRID(ST_MakePoint(${room.longitude}, ${room.latitude}), 4326),
            ${JSON.stringify(room.amenities)}::jsonb,
            ${JSON.stringify(room.nearby)}::jsonb,
            ${room.videoUrl ?? null},
            NOW()
          )
          ON CONFLICT (code) DO UPDATE SET
            slug = EXCLUDED.slug,
            title = EXCLUDED.title,
            short_description = EXCLUDED.short_description,
            description = EXCLUDED.description,
            status = EXCLUDED.status,
            publish_status = EXCLUDED.publish_status,
            area_sqm = EXCLUDED.area_sqm,
            max_occupants = EXCLUDED.max_occupants,
            base_price = EXCLUDED.base_price,
            deposit_months = EXCLUDED.deposit_months,
            address = EXCLUDED.address,
            district = EXCLUDED.district,
            city = EXCLUDED.city,
            latitude = EXCLUDED.latitude,
            longitude = EXCLUDED.longitude,
            location = ST_SetSRID(ST_MakePoint(${room.longitude}, ${room.latitude}), 4326),
            amenities = EXCLUDED.amenities,
            nearby = EXCLUDED.nearby,
            video_url = EXCLUDED.video_url,
            updated_at = NOW()
          RETURNING id
        `;

        const roomId = upserted.id;
        await tx`DELETE FROM room_fees WHERE room_id = ${roomId}::uuid`;
        if (room.fees.length > 0) {
          const feeRows = room.fees.map((fee, idx) => ({
            room_id: roomId,
            label: fee.label,
            amount: fee.amount,
            unit: fee.unit,
            note: fee.note ?? null,
            included: Boolean(fee.included),
            sort_order: idx,
          }));
          await tx`INSERT INTO room_fees ${tx(feeRows, "room_id", "label", "amount", "unit", "note", "included", "sort_order")}`;
        }

        await tx`DELETE FROM room_media WHERE room_id = ${roomId}::uuid`;
        if (room.images.length > 0) {
          const mediaRows = room.images.map((url, index) => ({
            room_id: roomId,
            url,
            alt: `${room.title} — ảnh ${index + 1}`,
            kind: "IMAGE",
            sort_order: index,
            is_cover: index === 0,
          }));
          await tx`INSERT INTO room_media ${tx(mediaRows, "room_id", "url", "alt", "kind", "sort_order", "is_cover")}`;
        }
      }
    });

    console.log(
      `Imported ${seedRooms.length} rooms${payload.settings ? " + site_settings" : ""} from ${path.basename(resolvedPath)}.`,
    );
  } finally {
    await sql.end({ timeout: 5 });
  }
}

seed().catch((error) => {
  console.error("Database seed failed:", error);
  process.exit(1);
});
