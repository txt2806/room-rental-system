CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(24) NOT NULL UNIQUE,
  slug varchar(255) NOT NULL UNIQUE,
  title varchar(180) NOT NULL,
  short_description varchar(320) NOT NULL,
  description text NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE','SOON','RENTED')),
  publish_status varchar(20) NOT NULL DEFAULT 'DRAFT' CHECK (publish_status IN ('DRAFT','PUBLISHED','ARCHIVED')),
  area_sqm real NOT NULL CHECK (area_sqm > 0),
  max_occupants integer NOT NULL DEFAULT 1 CHECK (max_occupants > 0),
  base_price integer NOT NULL CHECK (base_price >= 0),
  deposit_months integer NOT NULL DEFAULT 1 CHECK (deposit_months >= 0),
  address text NOT NULL,
  district varchar(100) NOT NULL,
  city varchar(100) NOT NULL,
  latitude real NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude real NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  location geometry(Point, 4326) NOT NULL,
  amenities jsonb NOT NULL DEFAULT '[]'::jsonb,
  nearby jsonb NOT NULL DEFAULT '[]'::jsonb,
  video_url text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rooms_location_gist ON rooms USING gist (location);
CREATE INDEX IF NOT EXISTS rooms_location_geography_gist ON rooms USING gist ((location::geography));
CREATE INDEX IF NOT EXISTS rooms_status_price_idx ON rooms (status, base_price);
CREATE INDEX IF NOT EXISTS rooms_publish_updated_idx ON rooms (publish_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS rooms_district_price_idx ON rooms (district, base_price);
CREATE INDEX IF NOT EXISTS rooms_created_at_idx ON rooms (created_at DESC);

CREATE TABLE IF NOT EXISTS room_fees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  label varchar(80) NOT NULL,
  amount integer CHECK (amount IS NULL OR amount >= 0),
  unit varchar(30) NOT NULL,
  note text,
  included boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS room_fees_room_idx ON room_fees (room_id);

CREATE TABLE IF NOT EXISTS room_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  url text NOT NULL,
  alt varchar(220) NOT NULL,
  kind varchar(20) NOT NULL DEFAULT 'IMAGE',
  sort_order integer NOT NULL DEFAULT 0,
  is_cover boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS room_media_room_order_idx ON room_media (room_id, sort_order);

CREATE TABLE IF NOT EXISTS site_settings (
  id varchar(32) PRIMARY KEY DEFAULT 'default',
  brand_name varchar(100) NOT NULL,
  broker_name varchar(100) NOT NULL,
  phone varchar(20) NOT NULL,
  zalo varchar(20) NOT NULL,
  messenger text NOT NULL,
  service_area varchar(180) NOT NULL,
  default_latitude real NOT NULL,
  default_longitude real NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contact_daily_stats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid REFERENCES rooms(id) ON DELETE SET NULL,
  channel varchar(20) NOT NULL,
  day varchar(10) NOT NULL,
  count integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS contact_stats_room_day_idx ON contact_daily_stats (room_id, day);
