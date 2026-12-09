import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";

const ADVISORY_LOCK_KEY = "ht_apartment_schema_migrations";

function loadLocalEnv() {
  for (const filename of [".env.local", ".env"]) {
    const filePath = path.join(process.cwd(), filename);
    if (!existsSync(filePath)) continue;
    for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (!(key in process.env)) process.env[key] = val;
    }
  }
}

function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function quoteIdent(name) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(name)) {
    throw new Error(`Tên PostgreSQL role không hợp lệ: "${name}"`);
  }
  return `"${name}"`;
}

function quoteLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Kiểm tra trạng thái thực tế của DB cũ (đã chạy 0000-0002 trước khi có bảng schema_migrations)
 * để chỉ ghi mốc baseline khi toàn bộ bảng/cột/index/trigger của migration đó thực sự có mặt.
 */
async function inspectLegacyMigrationState(sql, filename) {
  if (filename === "0000_ht_apartment_foundation.sql") {
    const tables = await sql`
      SELECT tablename
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename IN ('rooms', 'room_fees', 'room_media', 'site_settings', 'contact_daily_stats')
    `;
    const names = new Set(tables.map((row) => row.tablename));
    const complete =
      names.has("rooms") &&
      names.has("room_fees") &&
      names.has("room_media") &&
      names.has("site_settings") &&
      names.has("contact_daily_stats");
    return { complete, partial: names.size > 0 && !complete };
  }

  if (filename === "0001_contact_daily_stats_unique.sql") {
    const [indexes, triggers] = await Promise.all([
      sql`
        SELECT indexname
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND indexname IN ('contact_stats_room_channel_day_uidx', 'contact_stats_global_channel_day_uidx')
      `,
      sql`
        SELECT tgname
        FROM pg_trigger
        WHERE NOT tgisinternal
          AND tgname = 'trg_contact_stats_before_room_delete'
      `,
    ]);
    const hasIdx = indexes.length === 2;
    const hasTrg = triggers.length === 1;
    return { complete: hasIdx && hasTrg, partial: (indexes.length > 0 || hasTrg) && !(hasIdx && hasTrg) };
  }

  if (filename === "0002_db_optimization_and_constraints.sql") {
    const [cols, indexes] = await Promise.all([
      sql`
        SELECT table_name, column_name, data_type
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND (
            (table_name = 'rooms' AND column_name IN ('latitude', 'longitude'))
            OR (table_name = 'room_fees' AND column_name = 'sort_order')
            OR (table_name = 'site_settings' AND column_name IN ('default_latitude', 'default_longitude'))
          )
      `,
      sql`
        SELECT indexname
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND indexname IN (
            'rooms_pub_geography_gist',
            'rooms_pub_active_updated_idx',
            'room_media_cover_idx',
            'room_fees_room_order_idx',
            'contact_stats_day_channel_idx',
            'rooms_location_gist',
            'rooms_created_at_idx'
          )
      `,
    ]);

    const colMap = new Map(cols.map((c) => [`${c.table_name}.${c.column_name}`, c.data_type]));
    const idxSet = new Set(indexes.map((i) => i.indexname));
    const coordsDouble =
      colMap.get("rooms.latitude") === "double precision" &&
      colMap.get("rooms.longitude") === "double precision" &&
      colMap.get("site_settings.default_latitude") === "double precision" &&
      colMap.get("site_settings.default_longitude") === "double precision";
    const hasSortOrder = colMap.has("room_fees.sort_order");
    const hasNewIdx =
      idxSet.has("rooms_pub_geography_gist") &&
      idxSet.has("rooms_pub_active_updated_idx") &&
      idxSet.has("room_media_cover_idx") &&
      idxSet.has("room_fees_room_order_idx") &&
      idxSet.has("contact_stats_day_channel_idx");
    const droppedOldIdx = !idxSet.has("rooms_location_gist") && !idxSet.has("rooms_created_at_idx");

    const complete = coordsDouble && hasSortOrder && hasNewIdx && droppedOldIdx;
    const partial = (coordsDouble || hasSortOrder || idxSet.size > 0) && !complete;
    return { complete, partial };
  }

  return { complete: false, partial: false };
}

/**
 * Cấp quyền tối thiểu (least-privilege) cho tài khoản ứng dụng (APP_DB_USER) tách khỏi quyền DDL/superuser.
 */
async function ensureApplicationRole(sql) {
  const appUser = process.env.APP_DB_USER?.trim();
  const appPassword = process.env.APP_DB_PASSWORD?.trim();
  if (!appUser || !appPassword) return;

  const [dbRow] = await sql`SELECT current_database() AS db_name, current_user AS admin_user`;
  if (!dbRow || appUser === dbRow.admin_user) {
    console.log(`[role] APP_DB_USER matches admin user (${appUser}); skipping separate role bootstrap.`);
    return;
  }

  const identUser = quoteIdent(appUser);
  const identDb = quoteIdent(dbRow.db_name);
  const litPassword = quoteLiteral(appPassword);

  const existing = await sql`SELECT 1 FROM pg_roles WHERE rolname = ${appUser} LIMIT 1`;
  if (existing.length === 0) {
    await sql.unsafe(
      `CREATE ROLE ${identUser} LOGIN PASSWORD ${litPassword} NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`,
    );
    console.log(`[role] Created least-privilege role ${appUser}.`);
  } else {
    await sql.unsafe(
      `ALTER ROLE ${identUser} WITH LOGIN PASSWORD ${litPassword} NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`,
    );
    console.log(`[role] Synchronized credentials & privileges for role ${appUser}.`);
  }

  await sql.unsafe(`GRANT CONNECT ON DATABASE ${identDb} TO ${identUser}`);
  await sql.unsafe(`GRANT USAGE ON SCHEMA public TO ${identUser}`);
  await sql.unsafe(`REVOKE CREATE ON SCHEMA public FROM ${identUser}`);
  await sql.unsafe(`
    GRANT SELECT, INSERT, UPDATE, DELETE
    ON TABLE rooms, room_fees, room_media, site_settings, contact_daily_stats
    TO ${identUser}
  `);
  await sql.unsafe(`GRANT SELECT ON TABLE spatial_ref_sys TO ${identUser}`);
  await sql.unsafe(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${identUser}`);
  await sql.unsafe(`REVOKE ALL ON TABLE schema_migrations FROM ${identUser}`);
  console.log(`[role] Granted least-privilege DML permissions on application tables to ${appUser}.`);
}

async function migrate() {
  loadLocalEnv();
  const databaseUrl = process.env.MIGRATION_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("Thiếu biến môi trường MIGRATION_DATABASE_URL hoặc DATABASE_URL.");
  }

  const allowChecksumDrift = process.argv.includes("--allow-checksum-drift");
  const drizzleDir = path.join(process.cwd(), "drizzle");
  const files = readdirSync(drizzleDir)
    .filter((file) => file.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));

  const sql = postgres(databaseUrl, {
    max: 1,
    connect_timeout: 15,
    onnotice: (notice) => {
      if (notice.code === "42P07" || notice.code === "42710") return;
      console.log(`[pg notice] ${notice.message}`);
    },
  });

  let lockAcquired = false;
  try {
    // Khóa advisory để chỉ 1 migration runner duy nhất được chạy cùng lúc trong quá trình deploy
    await sql`SELECT pg_advisory_lock(hashtext(${ADVISORY_LOCK_KEY}))`;
    lockAcquired = true;

    await sql`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        checksum TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        source TEXT NOT NULL DEFAULT 'runner'
      )
    `;

    const appliedRows = await sql`SELECT version, checksum FROM schema_migrations`;
    const appliedMap = new Map(appliedRows.map((row) => [row.version, row.checksum]));

    // Phát hiện DB cũ đã tồn tại trước khi có bảng schema_migrations
    const isFreshHistory = appliedMap.size === 0;
    const [{ hasRooms }] = await sql`
      SELECT EXISTS (
        SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'rooms'
      ) AS "hasRooms"
    `;

    let appliedCount = 0;
    let baselinedCount = 0;
    let skippedCount = 0;

    for (const file of files) {
      const content = readFileSync(path.join(drizzleDir, file), "utf8");
      const checksum = sha256(content);

      const recordedChecksum = appliedMap.get(file);
      if (recordedChecksum) {
        if (recordedChecksum !== checksum && !allowChecksumDrift) {
          throw new Error(
            `Checksum mismatch for already-applied migration "${file}" (recorded=${recordedChecksum.slice(0, 12)}, current=${checksum.slice(0, 12)}). Create a new forward migration instead of editing applied files.`,
          );
        }
        skippedCount += 1;
        console.log(`[skip] ${file} (already applied)`);
        continue;
      }

      if (isFreshHistory && hasRooms) {
        const legacy = await inspectLegacyMigrationState(sql, file);
        if (legacy.complete) {
          await sql`
            INSERT INTO schema_migrations (version, checksum, source)
            VALUES (${file}, ${checksum}, 'legacy-baseline')
            ON CONFLICT (version) DO NOTHING
          `;
          baselinedCount += 1;
          console.log(`[baseline] ${file} (verified existing schema objects)`);
          continue;
        }
        if (legacy.partial) {
          console.log(`[repair-partial] ${file} (detected partial legacy state — running idempotent migration)`);
        }
      }

      console.log(`[apply] ${file}...`);
      await sql.begin(async (tx) => {
        await tx.unsafe(content);
        await tx`
          INSERT INTO schema_migrations (version, checksum, source)
          VALUES (${file}, ${checksum}, 'runner')
        `;
      });
      appliedCount += 1;
      console.log(`[ok] ${file}`);
    }

    await ensureApplicationRole(sql);

    console.log(
      `Migration complete: applied=${appliedCount}, baselined=${baselinedCount}, skipped=${skippedCount}, total=${files.length}.`,
    );
  } finally {
    if (lockAcquired) {
      await sql`SELECT pg_advisory_unlock(hashtext(${ADVISORY_LOCK_KEY}))`.catch(() => undefined);
    }
    await sql.end({ timeout: 5 });
  }
}

migrate().catch((err) => {
  console.error("Database migration failed:", err);
  process.exit(1);
});
