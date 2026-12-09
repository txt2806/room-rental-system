-- Migration 0002: Tối ưu sâu PostgreSQL + PostGIS (Phase 2)
-- 1. Nâng tọa độ từ real (float4) lên double precision (float8) khớp 1:1 với PostGIS SRID 4326
-- 2. Thêm room_fees.sort_order để thứ tự bảng phí luôn ổn định
-- 3. Bổ sung Partial GiST Index, Covering Index-Only Scan INCLUDE(url), Index thống kê theo ngày, CHECK constraints
-- 4. Gỡ 2 index thừa không được truy vấn sử dụng (rooms_location_gist phẳng & rooms_created_at_idx)

ALTER TABLE rooms
  ALTER COLUMN latitude TYPE double precision USING latitude::double precision,
  ALTER COLUMN longitude TYPE double precision USING longitude::double precision;

ALTER TABLE site_settings
  ALTER COLUMN default_latitude TYPE double precision USING default_latitude::double precision,
  ALTER COLUMN default_longitude TYPE double precision USING default_longitude::double precision;

ALTER TABLE room_fees
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

-- Bổ sung CHECK constraints bảo vệ toàn vẹn dữ liệu bảng con & thống kê (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'room_fees_unit_check') THEN
    ALTER TABLE room_fees
      ADD CONSTRAINT room_fees_unit_check
      CHECK (unit IN ('kwh','m3','person_month','room_month','vehicle_month'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'room_media_kind_check') THEN
    ALTER TABLE room_media
      ADD CONSTRAINT room_media_kind_check
      CHECK (kind IN ('IMAGE','VIDEO'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contact_stats_channel_check') THEN
    ALTER TABLE contact_daily_stats
      ADD CONSTRAINT contact_stats_channel_check
      CHECK (channel IN ('phone','zalo','messenger'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contact_stats_count_check') THEN
    ALTER TABLE contact_daily_stats
      ADD CONSTRAINT contact_stats_count_check
      CHECK (count >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'site_settings_lat_check') THEN
    ALTER TABLE site_settings
      ADD CONSTRAINT site_settings_lat_check
      CHECK (default_latitude BETWEEN -90 AND 90);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'site_settings_lng_check') THEN
    ALTER TABLE site_settings
      ADD CONSTRAINT site_settings_lng_check
      CHECK (default_longitude BETWEEN -180 AND 180);
  END IF;
END $$;

-- Partial GiST chỉ đánh chỉ mục phòng PUBLISHED (bỏ qua phòng DRAFT/ARCHIVED ngay trong cây GiST)
CREATE INDEX IF NOT EXISTS rooms_pub_geography_gist
  ON rooms USING gist ((location::geography))
  WHERE publish_status = 'PUBLISHED';

-- Partial B-Tree cho getRelatedRooms (phòng PUBLISHED chưa RENTED mới cập nhật nhất)
CREATE INDEX IF NOT EXISTS rooms_pub_active_updated_idx
  ON rooms (updated_at DESC)
  WHERE publish_status = 'PUBLISHED' AND status <> 'RENTED';

-- Covering Index cho hydrateRooms ảnh (Index-Only Scan -> 0 Heap Fetches)
CREATE INDEX IF NOT EXISTS room_media_cover_idx
  ON room_media (room_id, sort_order)
  INCLUDE (url)
  WHERE kind = 'IMAGE';

-- Index giữ đúng thứ tự hiển thị phí cho mỗi phòng
CREATE INDEX IF NOT EXISTS room_fees_room_order_idx
  ON room_fees (room_id, sort_order);

-- Index dẫn đầu bởi day cho thống kê lượt click 7/30 ngày của Admin
CREATE INDEX IF NOT EXISTS contact_stats_day_channel_idx
  ON contact_daily_stats (day DESC, channel);

-- Gỡ 2 index thừa làm chậm INSERT/UPDATE mà 0 truy vấn nào sử dụng
DROP INDEX IF EXISTS rooms_location_gist;
DROP INDEX IF EXISTS rooms_created_at_idx;

-- Cập nhật thống kê cho PostgreSQL Query Planner
ANALYZE rooms;
ANALYZE room_fees;
ANALYZE room_media;
ANALYZE site_settings;
ANALYZE contact_daily_stats;

