// Những thay đổi báo cáo CHỦ REPO ĐÃ DUYỆT ngày 13/12/2026 (PR #64), dùng cho các cổng so sánh trước/sau nâng cấp.
// Cổng không được nới: bản TRƯỚC nâng cấp được chuyển đổi đúng theo quy tắc mới (tính độc lập với mã nguồn app)
// rồi so sánh nguyên vẹn với bản SAU. Mọi khác biệt ngoài các quy tắc dưới đây vẫn làm cổng thất bại.
//   1. Xe chờ: "x giờ y phút z giây" tách lại từ tổng số giây nguyên (hết "… 60 giây", "… 60 phút").
//   2. Hoa hồng đại lý: tiêu đề cột "Khối lượng (KG)" → "Khối lượng (tấn)" (giá trị vốn là tấn).
//   3. Tổng hợp hỗ trợ tài xế: khấu trừ 10% TNCN khi tổng tiền TỪ 2.000.000 (trước: lớn hơn 2.000.000).
//   4. Tổng hợp nhập–xuất–thanh toán gộp theo ngày thật: nếu bản trước có hai dòng cùng một ngày hiển thị thì
//      quy tắc này chưa tự gộp được số đã làm tròn trên giao diện → báo rõ để người kiểm tra xem tay, không tự cho qua.
// Ngày dạng chữ khi nhập Excel khoản vay (dd/MM/yyyy) không đổi bảng báo cáo đã lưu.

const WAIT_RE = /^(\d+) giờ (\d+) phút (\d+) giây$/;
export function normalizeWaitText(text) {
  const m = WAIT_RE.exec(String(text).trim());
  if (!m) return text;
  const total = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]);
  return Math.floor(total / 3600) + ' giờ ' + Math.floor((total % 3600) / 60) + ' phút ' + (total % 60) + ' giây';
}
export const HOAHONG_OLD_HEADER = 'Khối lượng (KG)', HOAHONG_NEW_HEADER = 'Khối lượng (tấn)';

const vnInt = (s) => (/^-?[\d.]+$/.test(String(s).trim()) ? Number(String(s).trim().replace(/\./g, '')) : null);
const fmtVnInt = (n) => (n < 0 ? '-' : '') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Bảng giao diện {head, rows, totals} (mảng chữ từng ô) của bản TRƯỚC → bảng kỳ vọng SAU nâng cấp. */
export function expectedAfterUpgrade(key, table) {
  if (!table) return table;
  const t = JSON.parse(JSON.stringify(table));
  if (key === 'xecho') {
    t.rows = t.rows.map((row) => row.map(normalizeWaitText));
  } else if (key === 'hoahong') {
    t.head = t.head.map((row) => row.map((cell) => String(cell).replace(HOAHONG_OLD_HEADER, HOAHONG_NEW_HEADER)));
  } else if (key === 'tonghoptro') {
    const head = (t.head.at(-1) || []).map((c) => String(c));
    const col = (name) => head.findIndex((c) => c.startsWith(name));
    const iTien = col('Tiền hỗ trợ'), iKt = col('Khấu trừ thuế TNCN'), iCon = col('Còn thanh toán');
    if (iTien >= 0 && iKt >= 0 && iCon >= 0) {
      let dKt = 0;
      t.rows.forEach((row) => {
        if (vnInt(row[iTien]) === 2000000 && vnInt(row[iKt]) === 0) { row[iKt] = fmtVnInt(200000); row[iCon] = fmtVnInt(1800000); dKt += 200000; }
      });
      if (dKt) t.totals.forEach((row) => {
        const off = row.length - head.length; // dòng tổng có thể gộp ô đầu
        const kt = vnInt(row[iKt + off]), con = vnInt(row[iCon + off]);
        if (kt != null) row[iKt + off] = fmtVnInt(kt + dKt);
        if (con != null) row[iCon + off] = fmtVnInt(con - dKt);
      });
    }
  } else if (key === 'tonghop') {
    const days = t.rows.map((row) => row[0]);
    const dup = days.find((d, i) => d && days.indexOf(d) !== i);
    if (dup) throw new Error('Bảng tổng hợp ngày trước nâng cấp có 2 dòng cùng ngày ' + dup + ': sau nâng cấp sẽ gộp làm một (sửa đã duyệt 13/12/2026) — cần kiểm tra tay số đã làm tròn.');
  }
  return t;
}

// ---- Cổng so tệp xuất (Excel/PDF) trước/sau nâng cấp: chỉ đổi đúng các tệp và đúng chữ đã duyệt ----
// Excel: ô chữ "Khối lượng (KG)" của bảng Hoa hồng (hoahong.xlsx, và sheet Hoa hồng trong tonghop-ngay/tonghop-thang.xlsx)
//        đổi sang "Khối lượng (tấn)"; ô chữ thời gian chờ trong xecho.xlsx tách lại từ tổng số giây.
// PDF hoahong.pdf: chữ "(KG)" → "(tấn)". Vì chữ mới rộng hơn, bảng PDF tự căn lại cột nên các chữ có thể dịch NGANG
//        tối đa HOAHONG_PDF_X_TOL pt; số trang, số chữ, nội dung từng chữ và toạ độ dọc vẫn phải khớp tuyệt đối.
// Mọi tệp khác so nguyên vẹn như cũ.
export const HOAHONG_PDF_X_TOL = 5;
const HOAHONG_HEADER_FILES = new Set(['hoahong.xlsx', 'tonghop-ngay.xlsx', 'tonghop-thang.xlsx']);
/** Dấu vân tay tệp xuất TRƯỚC nâng cấp → dấu vân tay kỳ vọng SAU nâng cấp, kèm dung sai PDF (nếu có) cho riêng tệp đó. */
export function approveExportBefore(name, fingerprint) {
  const f = JSON.parse(JSON.stringify(fingerprint));
  let pdfXTol = 0;
  const mapCells = (fn) => (f.xlsx?.sheets || []).forEach((sheet) => {
    sheet.cells = (sheet.cells || []).map((cell) => (typeof cell[2] === 'string' ? [cell[0], cell[1], fn(cell[2]), ...cell.slice(3)] : cell));
    if (sheet.signatureCells) sheet.signatureCells = sheet.signatureCells.map((cell) => (typeof cell[2] === 'string' ? [cell[0], cell[1], fn(cell[2])] : cell));
  });
  if (HOAHONG_HEADER_FILES.has(name)) mapCells((text) => (text === HOAHONG_OLD_HEADER ? HOAHONG_NEW_HEADER : text));
  if (name === 'xecho.xlsx') mapCells(normalizeWaitText);
  if (name === 'hoahong.pdf' && f.pdf?.pages) {
    let changed = 0;
    f.pdf.pages.forEach((page) => { page.words = page.words.map((w) => (w[2] === '(KG)' ? (changed++, [w[0], w[1], '(tấn)']) : w)); });
    if (changed) pdfXTol = HOAHONG_PDF_X_TOL;
  }
  return { fingerprint: f, pdfXTol };
}
