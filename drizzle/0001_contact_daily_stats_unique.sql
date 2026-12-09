-- Migration 0001: Gộp dòng trùng contact_daily_stats, thêm 2 partial unique index chống race condition
-- và tạo trigger cộng dồn thống kê vào dòng toàn cục (room_id IS NULL) trước khi xóa phòng để không vướng 23505.

WITH aggregated AS (
  SELECT
    MIN(id::text)::uuid AS keep_id,
    room_id,
    channel,
    day,
    SUM(count)::int AS total_count
  FROM contact_daily_stats
  GROUP BY room_id, channel, day
  HAVING COUNT(*) > 1
),
updated AS (
  UPDATE contact_daily_stats AS c
  SET count = a.total_count
  FROM aggregated AS a
  WHERE c.id = a.keep_id
)
DELETE FROM contact_daily_stats AS c
USING aggregated AS a
WHERE c.id <> a.keep_id
  AND c.room_id IS NOT DISTINCT FROM a.room_id
  AND c.channel = a.channel
  AND c.day = a.day;

CREATE UNIQUE INDEX IF NOT EXISTS contact_stats_room_channel_day_uidx
  ON contact_daily_stats (room_id, channel, day)
  WHERE room_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS contact_stats_global_channel_day_uidx
  ON contact_daily_stats (channel, day)
  WHERE room_id IS NULL;

CREATE OR REPLACE FUNCTION merge_contact_stats_before_room_delete()
RETURNS trigger AS $$
BEGIN
  INSERT INTO contact_daily_stats (room_id, channel, day, count)
  SELECT NULL, channel, day, SUM(count)::int
  FROM contact_daily_stats
  WHERE room_id = OLD.id
  GROUP BY channel, day
  ON CONFLICT (channel, day) WHERE room_id IS NULL
  DO UPDATE SET count = contact_daily_stats.count + EXCLUDED.count;

  DELETE FROM contact_daily_stats WHERE room_id = OLD.id;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_merge_contact_stats_before_room_delete ON rooms;
CREATE TRIGGER trg_merge_contact_stats_before_room_delete
  BEFORE DELETE ON rooms
  FOR EACH ROW
  EXECUTE FUNCTION merge_contact_stats_before_room_delete();
