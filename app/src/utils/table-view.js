/**
 * Hàm thuần cho bảng báo cáo (không phụ thuộc DOM nên kiểm thử được bằng Node).
 * @module utils/table-view
 */

/** Số trang (≥ 1) của `total` dòng. */
export function pageCount(total, pageSize) {
  var size = Math.max(1, Math.trunc(Number(pageSize)) || 1);
  return Math.max(1, Math.ceil((Number(total) || 0) / size));
}

/** Chặn chỉ số trang vào [0, pageCount-1]; giá trị không phải số hữu hạn coi như 0. */
export function clampPage(page, total, pageSize) {
  var n = Number.isFinite(Number(page)) ? Math.trunc(Number(page)) : 0;
  return Math.min(Math.max(0, n), pageCount(total, pageSize) - 1);
}

/** Dòng "Số dư đầu kỳ" (`_opening === true`) luôn đứng đầu, giữ nguyên thứ tự của chúng; phần còn lại giữ thứ tự đã sắp xếp. */
export function splitOpening(rows) {
  var pinned = [], data = [];
  (rows || []).forEach(function (r) { (r && r._opening === true ? pinned : data).push(r); });
  return { pinned: pinned, data: data };
}
