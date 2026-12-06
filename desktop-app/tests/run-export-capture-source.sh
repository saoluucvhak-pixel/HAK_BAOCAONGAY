#!/usr/bin/env bash
# Chạy Electron TỪ MÃ NGUỒN (không đóng gói, Linux + xvfb) với dữ liệu giả, bấm mọi nút xuất và bắt tệp bằng CDP; thư mục ra: $1. Chạy từ gốc repo.
#   desktop-app/tests/run-export-capture-source.sh /tmp/xuat-truoc   rồi lần sau /tmp/xuat-sau; so: node desktop-app/tests/compare-exports.mjs /tmp/xuat-truoc /tmp/xuat-sau --dirs --ignore-print-time
set -euo pipefail
OUT="${1:?Thiếu thư mục ra}"; PORT="${PORT:-9334}"
export HOME="${HOME_DIR:-$(mktemp -d)}"
(cd desktop-app && xvfb-run -a node_modules/electron/dist/electron --no-sandbox --remote-debugging-port="$PORT" . >/dev/null 2>&1) &
trap 'pkill -f "remote-debugging-port=$PORT" || true' EXIT
for _ in $(seq 1 40); do curl -sf "http://127.0.0.1:$PORT/json" >/dev/null && break; sleep 1; done
node desktop-app/tests/production-upgrade-data.mjs xexp "$PORT" "$OUT" --source-fixtures --period 2024-01-01..2025-12-31
