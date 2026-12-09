#!/usr/bin/env bash
# ==============================================================================
# HT Apartment — VPS Origin-Lock Firewall (UFW)
# Khóa chặt cổng 80/443 của VPS CHỈ nhận lưu lượng từ dải IP chính thức của Cloudflare.
# Ngăn chặn tuyệt đối việc attacker quét IP gốc VPS để tấn công DDoS vượt qua Cloudflare WAF.
#
# Cách chạy trên Ubuntu/Debian VPS:
#   chmod +x scripts/vps-origin-lock-ufw.sh
#   sudo ./scripts/vps-origin-lock-ufw.sh
# ==============================================================================
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "[ERROR] Vui lòng chạy bằng quyền root: sudo $0"
  exit 1
fi

SSH_PORT="${SSH_PORT:-22}"
CF_IPV4_URL="https://www.cloudflare.com/ips-v4"
CF_IPV6_URL="https://www.cloudflare.com/ips-v6"

echo "[1/4] Tải danh sách IP chính thức từ Cloudflare..."
IPV4_LIST="$(curl -fsSL --max-time 15 "${CF_IPV4_URL}")"
IPV6_LIST="$(curl -fsSL --max-time 15 "${CF_IPV6_URL}")"

if [[ -z "${IPV4_LIST}" ]]; then
  echo "[ERROR] Không tải được danh sách Cloudflare IPv4. Hủy để tránh mất kết nối."
  exit 1
fi

echo "[2/4] Thiết lập chính sách mặc định UFW (giữ nguyên SSH port ${SSH_PORT})..."
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw allow "${SSH_PORT}/tcp" comment "SSH Admin"

echo "[3/4] Chỉ mở cổng 80, 443 (TCP) cho dải IP Cloudflare Edge..."
while IFS= read -r cidr; do
  [[ -z "${cidr}" ]] && continue
  ufw allow proto tcp from "${cidr}" to any port 80,443 comment "Cloudflare IPv4"
done <<< "${IPV4_LIST}"

while IFS= read -r cidr; do
  [[ -z "${cidr}" ]] && continue
  ufw allow proto tcp from "${cidr}" to any port 80,443 comment "Cloudflare IPv6"
done <<< "${IPV6_LIST}"

echo "[4/4] Kích hoạt UFW và kiểm tra trạng thái..."
ufw --force enable
ufw status verbose
echo "[DONE] VPS đã khóa chặt cổng 80/443 chỉ nhận lưu lượng đi qua Cloudflare!"
