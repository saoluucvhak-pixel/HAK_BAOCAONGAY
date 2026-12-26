/**
 * [UTILS] Hàm thuần xử lý số — parse số từ chuỗi CSV (nhiều định dạng VN/quốc tế),
 * format hiển thị tiền/khối lượng (theo chuẩn HAK — xem utils/hak-format.js).
 * @module utils/number-utils
 */

import { formatMoney, formatQuantity } from './hak-format.js';

/** Cache kết quả parseNum theo chuỗi gốc (PERF-04). @type {Map<string, number>} */
const _numCache = new Map();

/**
 * Parse 1 giá trị (chuỗi CSV hoặc number) thành số, hỗ trợ dấu phân cách nghìn/thập phân
 * kiểu VN (1.234,56) lẫn quốc tế (1,234.56), số âm dạng ngoặc đơn "(123)", ký hiệu tiền tệ.
 * @param {string|number|null} v
 * @returns {number} NaN nếu không parse được
 */
export function parseNum(v) {
  if (v == null) return NaN;
  if (typeof v === 'number') return v;
  // [PERF-04] Cache theo chuỗi gốc: dữ liệu CSV giữ nguyên dạng chuỗi trong STATE, nên MỖI lần
  // LẬP BÁO CÁO, cùng 1 ô số bị parse lại (5-6 regex) ở nhiều báo cáo khác nhau. Kết quả là số
  // (bất biến) nên cache an toàn tuyệt đối; chỉ cache khi đầu vào là chuỗi.
  if (typeof v === 'string') {
    const cached = _numCache.get(v);
    if (cached !== undefined) return cached;
    const n = _parseNumUncached(v);
    if (_numCache.size > 300000) _numCache.clear(); // chặn phình bộ nhớ khi phiên làm việc rất dài
    _numCache.set(v, n);
    return n;
  }
  return _parseNumUncached(v);
}

function _parseNumUncached(v) {
  let s = String(v).trim();
  if (!s) return NaN;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[\s ₫đ$€£%]|VND|VNĐ/gi, '');
  if (!/^[-+]?[\d.,]+$/.test(s)) return NaN;
  const hasDot = s.indexOf('.') >= 0, hasComma = s.indexOf(',') >= 0;
  if (hasDot && hasComma) {
    if (s.lastIndexOf('.') > s.lastIndexOf(',')) {
      // 1,234.56 (US): dấu phẩy chỉ được dùng làm nhóm nghìn hợp lệ.
      if (!/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return NaN;
      s = s.replace(/,/g, '');
    } else {
      // 1.234,56 (VN): dấu chấm chỉ được dùng làm nhóm nghìn hợp lệ.
      if (!/^[-+]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return NaN;
      s = s.replace(/\./g, '').replace(',', '.');
    }
  } else if (hasComma) {
    if (/^[-+]?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
  } else if (hasDot) {
    if (/^[-+]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  }
  // parseFloat('12.3,4') trả 12.3 dù số liệu sai. Không bao giờ lấy một phần
  // của chuỗi tiền/khối lượng: hoặc đọc được toàn bộ, hoặc báo NaN.
  if (!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) return NaN;
  const n = Number(s);
  if (!Number.isFinite(n)) return NaN;
  return neg ? -n : n;
}

/** Một dòng thanh toán/BKLS là một hay vài chuyến xe; quá mức này gần như chắc chắn sai đơn vị hoặc sai dấu phân cách. */
export const MAX_TON_PER_ROW = 1000;

/**
 * Đọc KHỐI LƯỢNG TÍNH BẰNG TẤN. Khác parseNum ở đúng một dạng mơ hồ: một dấu phân cách + đúng 3 chữ số ("17,475", "17.475")
 * là 17,475 tấn (cân tới kg), không phải 17.475 tấn. Mọi dạng khác đọc như parseNum. KHÔNG dùng cho tiền hay cột KG.
 * @param {string|number|null} v @returns {number} NaN nếu không đọc được
 */
export function parseTon(v) {
  if (typeof v === 'string') {
    const m = /^([-+]?\d{1,3})[.,](\d{3})$/.exec(v.trim());
    if (m) return Number(m[1] + '.' + m[2]);
  }
  return parseNum(v);
}

/**
 * [CHUẨN HAK — 2026-10-29] Hiển thị tiền/khối lượng theo HAK_ACCOUNTING_REPORT_STANDARD (xem
 * utils/hak-format.js): tiền là số nguyên KHÔNG kèm "đ" (đơn vị ghi ở tiêu đề báo cáo); khối lượng
 * luôn đủ 2 chữ số lẻ để cột thẳng hàng. Chỉ đổi cách HIỂN THỊ — số liệu tính toán giữ nguyên.
 */
/** @param {number} n @returns {string} vd "1.234.567" */
export function fmtMoney(n) {
  if (n == null || isNaN(n)) return '';
  return formatMoney(Number(n));
}

/** @param {number} n @returns {string} vd "1.234,50" (đúng 2 chữ số thập phân) */
export function fmtKL(n) {
  if (n == null || isNaN(n)) return '';
  if (typeof n === 'number') return formatQuantity(n);
  return String(n); // giữ hành vi cũ với giá trị không phải số (chuỗi giữ nguyên)
}

/** Làm tròn xuống hàng nghìn gần nhất (dùng cho tính tiền hỗ trợ/hoa hồng). @param {number} x */
// +1e-9: sai số số thực của phép nhân (vd 4999999.999999999 thay vì 5000000) không được làm mất 1.000đ.
export function roundDown3(x) { return Math.floor(x / 1000 + 1e-9) * 1000; }
