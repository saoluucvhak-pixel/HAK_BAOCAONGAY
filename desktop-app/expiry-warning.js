// Cảnh báo giấy phép sắp hết hạn (HAK Group V3.3 §07.1): trước 30/15/7/3/1 ngày, tối đa MỘT lần mỗi ngày cho mỗi hồ sơ. Không phụ thuộc Electron.
// Quy tắc: ngày còn lại = ceil((hạn − bây giờ)/86400). Ngưỡng hiện tại = ngưỡng nhỏ nhất ≥ ngày còn lại trong {1,3,7,15,30}. Chỉ báo khi
// đi vào một ngưỡng MỚI của đúng giấy phép này (không nhắc lặp mỗi ngày trong cùng ngưỡng) và chưa báo trong ngày hôm nay (giờ Việt Nam).
// Đã hết hạn thì không báo ở đây: kiểm tra giấy phép sẽ chặn mở nghiệp vụ và dẫn tới gia hạn.
const fs = require('node:fs');
const { atomicWrite } = require('./registry');

const THRESHOLDS = [1, 3, 7, 15, 30];
const DAY = 86400;
const vietnamDay = (seconds) => new Date((seconds + 7 * 3600) * 1000).toISOString().slice(0, 10);

function decide({ nowSeconds, expiresAtSeconds, state }) {
  if (!Number.isFinite(nowSeconds) || !Number.isFinite(expiresAtSeconds) || expiresAtSeconds <= 0) return { warn: false };
  const days = Math.ceil((expiresAtSeconds - nowSeconds) / DAY);
  if (days <= 0) return { warn: false, expired: true };
  const bucket = THRESHOLDS.find((threshold) => days <= threshold);
  if (!bucket) return { warn: false };
  const today = vietnamDay(nowSeconds);
  if (state && state.date === today) return { warn: false };
  if (state && state.bucket === bucket && state.expiresAt === expiresAtSeconds) return { warn: false };
  return { warn: true, days, bucket, next: { date: today, bucket, expiresAt: expiresAtSeconds } };
}

/** Bộ nhớ trạng thái cảnh báo của MỘT hồ sơ (file nằm trong thư mục dữ liệu của hồ sơ). File hỏng/thiếu = chưa báo lần nào. */
function createExpiryWarner({ file, now = () => Date.now() / 1000 }) {
  const read = () => {
    try {
      const value = JSON.parse(fs.readFileSync(file, 'utf8'));
      return value && typeof value.date === 'string' && Number.isInteger(value.bucket) && Number.isFinite(value.expiresAt) ? value : null;
    } catch { return null; }
  };
  return {
    check(expiresAtSeconds) { return decide({ nowSeconds: now(), expiresAtSeconds, state: read() }); },
    record(next) { atomicWrite(file, JSON.stringify(next)); },
    read,
  };
}

module.exports = { decide, createExpiryWarner, THRESHOLDS, vietnamDay };
