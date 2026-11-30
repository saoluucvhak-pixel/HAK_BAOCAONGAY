/**
 * Thông tin chung in trên mọi báo cáo xuất ra: tên công ty, tiêu đề báo cáo, nhãn ngày.
 *
 * [Phase 4.2 — 2026-10-06] Tách NGUYÊN VĂN từ legacy-app.js (không đổi logic) để mỗi file < 800
 * dòng, dễ đọc/bảo trì. Kiểm chứng: `npm run test:export-golden` (36 file xuất khớp từng ô/chữ)
 * + toàn bộ bộ test. RESULTS/runReport lấy từ store/report-runtime.js (không còn import vòng với legacy-app.js) — chỉ dùng bên
 * trong hàm xử lý sự kiện, không dùng lúc nạp module (xem ARCHITECTURE.md).
 * @module services/export/report-meta
 */
import { CONFIG } from '../../config/config.js';
import { REPORT_TITLES } from '../../constants/columns.js';
import { $ } from '../../utils/dom-utils.js';
import { displayIsoDate } from '../../utils/display-format.js';

export function companyNameFor(){ return CONFIG.TEN_CONG_TY; }
/* Tiêu đề in đúng theo tên báo cáo trong file Excel mẫu (BaoCaoNgay_DH_*.xlsx) */
export function reportTitle(key){ return REPORT_TITLES[key] || ((document.querySelector('[data-rpanel="'+key+'"] h2')||{}).textContent) || key; }
export function ddmmyyyy(iso){ if (!iso) return ''; return displayIsoDate(iso) || iso; }
/** Kỳ của báo cáo ĐANG HIỂN THỊ (ghi lại lúc bấm LẬP BÁO CÁO). Đổi ô ngày mà chưa lập lại thì tiêu đề xuất vẫn đúng kỳ của số liệu. */
var renderedPeriod = null;
export function setRenderedPeriod(from, to){ renderedPeriod = { f: from || '', t: to || '' }; }
/** @param {boolean} [live] true = lấy đúng ô ngày hiện tại (báo cáo ngày tính lại theo ô ngày, không theo báo cáo tháng đang hiển thị) */
export function reportDateLabel(live){
  var f, t;
  if (renderedPeriod && !live){ f = renderedPeriod.f; t = renderedPeriod.t; }
  else { f = $('#fFrom') ? $('#fFrom').value : ''; t = $('#fTo') ? $('#fTo').value : ''; }
  if (f && t && f === t) return 'Ngày ' + ddmmyyyy(f);
  if (f && t) return 'Từ ngày ' + ddmmyyyy(f) + ' đến ngày ' + ddmmyyyy(t);
  return ddmmyyyy(t || f);
}
/**
 * [CHUẨN HAK] Tiền hiển thị không kèm "đ" nên đơn vị phải ghi ở đầu báo cáo (REPORT_FORMAT_SPEC:
 * "bảng dữ liệu với đơn vị tính"). Chỉ thêm khi báo cáo có cột tiền.
 * @param {Array} cols cột báo cáo [[khoá, nhãn, kiểu], ...]
 */
export function unitNote(cols, label){
  if (!(cols || []).some(function(c){ return c[2] === 'money'; })) return '';
  return (label ? ' · ' : '') + 'Đơn vị tiền: đồng'; // không có nhãn ngày thì không để dấu " · " đứng đầu
}
