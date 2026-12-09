import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  geometry,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const rooms = pgTable(
  "rooms",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: varchar("code", { length: 24 }).notNull().unique(),
    slug: varchar("slug", { length: 255 }).notNull().unique(),
    title: varchar("title", { length: 180 }).notNull(),
    shortDescription: varchar("short_description", { length: 320 }).notNull(),
    description: text("description").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("AVAILABLE"),
    publishStatus: varchar("publish_status", { length: 20 }).notNull().default("DRAFT"),
    areaSqm: real("area_sqm").notNull(),
    maxOccupants: integer("max_occupants").notNull().default(1),
    basePrice: integer("base_price").notNull(),
    depositMonths: integer("deposit_months").notNull().default(1),
    address: text("address").notNull(),
    district: varchar("district", { length: 100 }).notNull(),
    city: varchar("city", { length: 100 }).notNull(),
    // 64-bit double precision khớp chính xác 1:1 với PostGIS geometry(Point, 4326) (không làm tròn lệch ~2m như float4)
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    location: geometry("location", { type: "point", mode: "xy", srid: 4326 }).notNull(),
    amenities: jsonb("amenities").$type<string[]>().notNull().default([]),
    nearby: jsonb("nearby").$type<{ label: string; distance: string }[]>().notNull().default([]),
    videoUrl: text("video_url"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("rooms_location_geography_gist").using("gist", sql`(${table.location}::geography)`),
    index("rooms_pub_geography_gist")
      .using("gist", sql`(${table.location}::geography)`)
      .where(sql`${table.publishStatus} = 'PUBLISHED'`),
    index("rooms_status_price_idx").on(table.status, table.basePrice),
    index("rooms_publish_updated_idx").on(table.publishStatus, table.updatedAt),
    index("rooms_pub_active_updated_idx")
      .on(table.updatedAt)
      .where(sql`${table.publishStatus} = 'PUBLISHED' AND ${table.status} <> 'RENTED'`),
    index("rooms_district_price_idx").on(table.district, table.basePrice),
    check("rooms_status_check", sql`${table.status} IN ('AVAILABLE','SOON','RENTED')`),
    check("rooms_publish_status_check", sql`${table.publishStatus} IN ('DRAFT','PUBLISHED','ARCHIVED')`),
    check("rooms_area_sqm_check", sql`${table.areaSqm} > 0`),
    check("rooms_max_occupants_check", sql`${table.maxOccupants} > 0`),
    check("rooms_base_price_check", sql`${table.basePrice} >= 0`),
    check("rooms_deposit_months_check", sql`${table.depositMonths} >= 0`),
    check("rooms_latitude_check", sql`${table.latitude} BETWEEN -90 AND 90`),
    check("rooms_longitude_check", sql`${table.longitude} BETWEEN -180 AND 180`),
  ],
);

export const roomFees = pgTable(
  "room_fees",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 80 }).notNull(),
    amount: integer("amount"),
    unit: varchar("unit", { length: 30 }).notNull(),
    note: text("note"),
    included: boolean("included").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    index("room_fees_room_idx").on(table.roomId),
    index("room_fees_room_order_idx").on(table.roomId, table.sortOrder),
    check("room_fees_amount_check", sql`${table.amount} IS NULL OR ${table.amount} >= 0`),
    check("room_fees_unit_check", sql`${table.unit} IN ('kwh','m3','person_month','room_month','vehicle_month')`),
  ],
);

export const roomMedia = pgTable(
  "room_media",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    alt: varchar("alt", { length: 220 }).notNull(),
    kind: varchar("kind", { length: 20 }).notNull().default("IMAGE"),
    sortOrder: integer("sort_order").notNull().default(0),
    isCover: boolean("is_cover").notNull().default(false),
  },
  (table) => [
    index("room_media_room_order_idx").on(table.roomId, table.sortOrder),
    check("room_media_kind_check", sql`${table.kind} IN ('IMAGE','VIDEO')`),
  ],
);

export const siteSettings = pgTable(
  "site_settings",
  {
    id: varchar("id", { length: 32 }).primaryKey().default("default"),
    brandName: varchar("brand_name", { length: 100 }).notNull(),
    brokerName: varchar("broker_name", { length: 100 }).notNull(),
    phone: varchar("phone", { length: 20 }).notNull(),
    zalo: varchar("zalo", { length: 20 }).notNull(),
    messenger: text("messenger").notNull(),
    serviceArea: varchar("service_area", { length: 180 }).notNull(),
    defaultLatitude: doublePrecision("default_latitude").notNull(),
    defaultLongitude: doublePrecision("default_longitude").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("site_settings_lat_check", sql`${table.defaultLatitude} BETWEEN -90 AND 90`),
    check("site_settings_lng_check", sql`${table.defaultLongitude} BETWEEN -180 AND 180`),
  ],
);

export const contactDailyStats = pgTable(
  "contact_daily_stats",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roomId: uuid("room_id").references(() => rooms.id, { onDelete: "set null" }),
    channel: varchar("channel", { length: 20 }).notNull(),
    day: varchar("day", { length: 10 }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [
    index("contact_stats_room_day_idx").on(table.roomId, table.day),
    index("contact_stats_day_channel_idx").on(table.day, table.channel),
    uniqueIndex("contact_stats_room_channel_day_uidx")
      .on(table.roomId, table.channel, table.day)
      .where(sql`${table.roomId} IS NOT NULL`),
    uniqueIndex("contact_stats_global_channel_day_uidx")
      .on(table.channel, table.day)
      .where(sql`${table.roomId} IS NULL`),
    check("contact_stats_channel_check", sql`${table.channel} IN ('phone','zalo','messenger')`),
    check("contact_stats_count_check", sql`${table.count} >= 0`),
  ],
);
