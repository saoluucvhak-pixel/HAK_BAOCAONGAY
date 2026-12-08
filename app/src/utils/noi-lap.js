// Nơi lập chứng từ (đầu dòng "…, ngày dd tháng mm năm yyyy") cho mẫu 02/TNDN — cấu hình được, mặc định "Đà Nẵng".
export const DEFAULT_NOI_LAP = 'Đà Nẵng';
export function normalizeNoiLap(value) {
  const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 60);
  return text || DEFAULT_NOI_LAP;
}
export function ngayLapLabel(noiLap, date) {
  const d = date instanceof Date ? date : new Date();
  const p2 = (n) => (n < 10 ? '0' : '') + n;
  return normalizeNoiLap(noiLap) + ', ngày ' + p2(d.getDate()) + ' tháng ' + p2(d.getMonth() + 1) + ' năm ' + d.getFullYear();
}
