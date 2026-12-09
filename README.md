# HT Apartment — Room Rental System

Nền tảng website môi giới thuê trọ fullstack **Mobile-First**, tối ưu tìm kiếm theo bán kính bản đồ **PostGIS**, minh bạch toàn bộ chi phí điện/nước/dịch vụ, tách biệt hoàn toàn giao diện khách công khai (**Zero-Login**) và cổng quản trị **Admin Portal (`/admin`)**.

---

## Mục tiêu & Đặc điểm nổi bật

### 1. Giao diện Khách thuê (Công khai — Không cần đăng nhập)
- **Zero-Login & Không thanh toán trực tuyến:** Khách xem phòng, so sánh chi phí, lưu danh sách yêu thích ngay trên trình duyệt (`localStorage`) và liên hệ trực tiếp qua **Gọi điện (`tel:`)**, **Zalo**, hoặc **Facebook Messenger** kèm mã phòng & tin nhắn mẫu sao chép sẵn.
- **Trang chủ (`/`):** Hero, thanh tìm kiếm & lọc nhanh nổi, lưới phòng phân trang ở tầng PostgreSQL (`8` phòng/trang), khối tổng quan thị trường tính từ dữ liệu thật (`SeoBentoStats`), FAQ ngữ nghĩa và liên hệ nhanh.
- **Danh sách phòng (`/rooms`):** Lọc kết hợp theo từ khóa, quận/huyện, khoảng tiền thuê, trạng thái (`AVAILABLE` / `SOON` / `RENTED`), sắp xếp ổn định (tie-breaker `id DESC`) và phân trang PostgreSQL (`12` phòng/trang, chỉ hydrate ảnh bìa + phí của đúng trang hiện tại).
- **Bản đồ tìm phòng theo bán kính (`/map`):** Bản đồ **Leaflet** tương tác 3 giai đoạn, tìm kiếm địa điểm autocomplete (hỗ trợ dữ liệu nội bộ, OSM Photon/Nominatim và tùy chọn Google Places), định vị GPS, đổi lớp bản đồ **Đường phố / Vệ tinh / Tối giản**, và quét bán kính đường chim bay `1–15 km` bằng **PostGIS `ST_DWithin` + KNN `<->`**.
- **Chi tiết phòng (`/rooms/[slug]`):** Thư viện ảnh + lightbox, bảng đơn giá tách riêng 5 đơn vị (`đ/kWh`, `đ/m³`, `đ/người/tháng`, `đ/phòng/tháng`, `đ/xe/tháng`), ước tính tổng chi phí tháng cho 1 người và thanh CTA liên hệ cố định trên di động.

### 2. Cổng Quản trị (`/admin` — Cô lập hoàn toàn)
- **Bảo mật đăng nhập:** Tài khoản `SUPER_ADMIN` băm mật khẩu bằng **`scrypt`**, phiên làm việc ký **HMAC-SHA256 `HttpOnly` Cookie** (`__Host-ht_admin_session`), bảo vệ 2 tầng rate limit (Nginx + App) và tùy chọn **Cloudflare Turnstile**.
- **Quản lý kho phòng phân trang DB (`/admin`):** `20` phòng/trang, lọc theo từ khóa/trạng thái trống/trạng thái xuất bản, sửa giá nhanh tại chỗ (Server Action) và thống kê lượt bấm liên hệ thực tế 7 ngày / 30 ngày.
- **Chọn vị trí phòng trực quan trên bản đồ:** Không cần nhập vĩ độ/kinh độ thủ công — Admin tìm địa chỉ (autocomplete), bấm **"Tìm từ địa chỉ đã nhập"**, lấy **Vị trí hiện tại (GPS)** hoặc **bấm/kéo ghim trực tiếp trên bản đồ Leaflet** (tự reverse-geocode điền đường/quận/thành phố, tích hợp gợi ý EXIF GPS & cảnh báo lệch `> 50m`).
- **Tải ảnh lên an toàn:** Hỗ trợ chọn nhiều ảnh, tự chia batch `≤ 12 MiB`, tự động xoay đúng chiều & **xóa sạch metadata EXIF/GPS** bằng `sharp` trước khi lưu vào `storage/uploads/rooms` và phục vụ trực tiếp bằng Nginx `sendfile`.
- **Làm mới cache tức thì sau commit:** Mọi đường ghi phòng/giá/trạng thái/ẩn/xóa đều bọc trong transaction PostgreSQL; sau khi commit thành công tự động gọi `revalidateTag` / `revalidatePath`, xóa spatial cache kèm snapshot chống ghi đè dữ liệu cũ và hỗ trợ Cloudflare Cache Purge API (có nút thử lại nếu purge lỗi).

### 3. Tối ưu SEO, GEO / AEO & Hiệu năng
- **100% Server Components** cho các trang công khai (`/`, `/rooms`, `/rooms/[slug]`); chuyển động (`motion/react`) tách riêng thành wrapper nhận `{children}`, chỉ animate thuộc tính GPU (`transform`, `opacity`) và tôn trọng `prefers-reduced-motion`.
- **Metadata & JSON-LD đầy đủ:** Dynamic OpenGraph, `canonical` tự tham chiếu cho phân trang `/rooms?page=N`, `noindex, follow` cho trang lọc tìm kiếm, Schema.org tách thực thể (`RealEstateAgent`, `WebSite`, `CollectionPage`, `ItemList`, `RealEstateListing`, `Apartment`, `Offer`, `FAQPage`).
- **Hỗ trợ Search & AI Crawlers:** `/sitemap.xml` động siêu nhẹ (chỉ đọc `slug`, `status`, `updatedAt`), `/robots.txt` và `/llms.txt`.

---

## Kiến trúc hệ thống

```mermaid
flowchart LR
  User["Khách thuê & Admin"] --> CF["Cloudflare CDN / WAF (Mây cam, tùy chọn)"]
  CF --> Nginx["Nginx Reverse Proxy (Rate Limit, sendfile /uploads)"]
  Nginx --> Next["Next.js 15 App Router (SSR, API, Admin)"]
  Next --> PG["PostgreSQL 15 + PostGIS 3.3 (GiST, data_net nội bộ)"]
  Next --> Uploads["Volume storage/uploads (sharp EXIF-stripped)"]
  Nginx -. "Read-only :ro" .-> Uploads
```

---

## Công nghệ sử dụng

| Lớp | Công nghệ |
|---|---|
| **Framework** | Next.js 15 (App Router), React 19, TypeScript 5 (`strict`) |
| **Giao diện & Motion** | Tailwind CSS 3.4, `motion` (`motion/react`), Lucide React, Sonner |
| **Cơ sở dữ liệu & GIS** | PostgreSQL 15 + PostGIS 3.3 (`SRID 4326`), Drizzle ORM, `postgres` |
| **Bản đồ & Geocoding** | Leaflet 1.9, OpenStreetMap / Esri Satellite, Photon / Nominatim, tùy chọn Google Places |
| **Xử lý ảnh & Bảo mật** | `sharp`, `zod`, `scrypt` + HMAC Cookie, Nginx rate limit, tùy chọn Cloudflare CDN/Turnstile |
| **Hạ tầng** | Docker Compose (local & VPS production), Nginx 1.27 Alpine |

---

## Cấu trúc thư mục chính

```text
├── drizzle/                    # File SQL migration (khởi tạo PostGIS, index, bảng)
├── nginx/                      # Cấu hình Nginx reverse proxy, rate limit, Cloudflare real-IP
├── scripts/
│   ├── db-migrate.mjs          # Runner migration kiểm soát phiên bản (PostgreSQL advisory lock)
│   └── cloudflare-harden-zone.mjs  # Tùy chọn cấu hình WAF / Cache Rules trên Cloudflare
├── src/
│   ├── app/
│   │   ├── (public)/           # Trang công khai: /, /rooms, /map, /rooms/[slug]
│   │   ├── admin/              # Cổng quản trị: /admin/login, /admin, /admin/rooms/*, /admin/settings
│   │   ├── api/                # Public API (/api/rooms, /api/rooms/nearby, /api/places/*) & Admin API (/api/admin/*)
│   │   ├── llms.txt/           # Endpoint tóm tắt dữ liệu cho AI Search
│   │   ├── robots.ts           # Quy tắc crawler (Search & AI bots)
│   │   └── sitemap.ts          # Sitemap động từ PostgreSQL
│   ├── components/
│   │   ├── public/             # RoomCard, PaginationNav, HomeSearchBar, RoomsCatalogFilter, ContactLinks...
│   │   ├── map/                # MapExperience, LeafletCanvas, PlaceSearchBox, useMapRadiusSearch...
│   │   ├── admin/              # PropertiesManager, RoomForm, AdminLocationPicker, AdminLeafletMap...
│   │   └── motion/             # Wrapper animation {children} tách biệt Client/Server
│   ├── db/                     # Drizzle schema, kết nối PostgreSQL, seed dữ liệu mẫu
│   ├── lib/                    # repository.ts, admin-room-service.ts, auth.ts, places.ts, security/, seo/
│   └── middleware.ts           # Chống probe lỗ hổng, CSRF Fetch Metadata, CORS, optional Origin-Lock
├── docker-compose.yml          # PostGIS + Redis cho phát triển cục bộ
├── docker-compose.prod.yml     # Production stack cho VPS (Nginx + Next.js + Migrate + PostGIS)
└── Dockerfile                  # Multi-stage build Next.js standalone
```

---

## Cài đặt & chạy cục bộ (Local Development)

### Yêu cầu
- Node.js `>= 20` và `pnpm`
- Docker Desktop (để chạy PostgreSQL + PostGIS cục bộ)

### Các bước chạy nhanh

1. **Cài đặt dependencies:**
   ```bash
   pnpm install
   ```

2. **Tạo file môi trường `.env.local` từ mẫu:**
   ```bash
   cp .env.example .env.local
   ```
   Cập nhật `DATABASE_URL` khớp cổng `5433` trong `docker-compose.yml`:
   ```env
   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/ht_apartment
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   ADMIN_EMAIL=admin@htapartment.vn
   ADMIN_PASSWORD_HASH=scrypt$<salt-hex>$<hash-hex>
   SESSION_SECRET=<chuỗi-ngẫu-nhiên-tối-thiểu-32-ký-tự>
   ```
   > Mẹo tạo `ADMIN_PASSWORD_HASH` nhanh bằng Node.js:
   > ```bash
   > node -e "const c=require('crypto'),s=c.randomBytes(16).toString('hex'),h=c.scryptSync('MatKhauManh@123',s,64).toString('hex');console.log('scrypt$'+s+'$'+h)"
   > ```

3. **Khởi động PostgreSQL + PostGIS, chạy migration & seed dữ liệu mẫu:**
   ```bash
   pnpm db:up
   pnpm db:migrate
   pnpm db:seed
   ```

4. **Chạy dev server:**
   ```bash
   pnpm dev
   ```
   Mở trình duyệt tại:
   - Trang công khai: `http://localhost:3000`
   - Danh sách phòng: `http://localhost:3000/rooms`
   - Bản đồ bán kính: `http://localhost:3000/map`
   - Quản trị Admin: `http://localhost:3000/admin`

---

## Lệnh kiểm tra chất lượng

```bash
pnpm typecheck   # Kiểm tra TypeScript (strict)
pnpm lint        # Kiểm tra ESLint
pnpm build       # Build bản production Next.js
```

---

## Triển khai Production trên VPS

Dự án đi kèm stack Docker Production ([`docker-compose.prod.yml`](docker-compose.prod.yml)) gồm **Nginx + Next.js + Migrate (one-shot) + PostGIS**, hỗ trợ chạy trực tiếp trên VPS kết hợp **Cloudflare CDN (mây cam)** để tăng tốc truy cập mà không cần Cloudflare Tunnel.

```bash
# 1. Mở tường lửa cơ bản trên VPS
sudo ufw allow 22/tcp && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw --force enable

# 2. Tạo file biến môi trường production (điền mật khẩu DB, ADMIN_PASSWORD_HASH, SESSION_SECRET...)
cp .env.production.example .env.production
nano .env.production

# 3. Chạy migration & khởi động production stack
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

- **Cloudflare CDN (mây cam):** Trỏ DNS `A` record về IP VPS ở trạng thái **Proxied**; Nginx đã cấu hình sẵn dải IPv4/IPv6 chính thức của Cloudflare (`CF-Connecting-IP`).
- **Bật HTTPS:** Đặt `NGINX_HTTP_BIND=127.0.0.1:8080` trong `.env.production` và đặt Caddy hoặc Nginx+Certbot / Cloudflare Origin Certificate đứng trước `127.0.0.1:8080`.
- **Sao lưu DB trước khi nâng cấp:**
  ```bash
  docker exec ht-postgis-prod pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB" > "backup-$(date +%Y%m%d-%H%M%S).dump"
  ```
