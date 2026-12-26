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

// ---- Sửa đọc khối lượng tấn (đợt 1, 26/12/2026): "12.250" ở cột tấn là 12,25 tấn; bản trước đọc thành 12.250 tấn ----
// CHỈ dùng cho bộ dữ liệu thử có đúng hai hồ sơ "12.250" và "7.125" tấn: giá trị kỳ vọng tính tay từ dữ liệu thô.
// Không đưa vào expectedAfterUpgrade: trên dữ liệu thật, chữ "12.250,00" không cho biết dữ liệu gốc là 12250 hay "12.250",
// nên mọi chênh lệch khối lượng vẫn phải hiện ra để người kiểm tra xem.
const FIXTURE_TONS = { rows: ['12.250,00', '7.125,00'], rowsAfter: ['12,25', '7,13'], total: '19.375,00', totalAfter: '19,38' };
export function expectedFixtureTons(key, table) {
  if (key !== 'bklsct' && key !== 'bklsth') return table;
  const t = JSON.parse(JSON.stringify(table));
  const col = t.head.at(-1).findIndex((cell) => /^Khối lượng \(tấn\)$/i.test(cell));
  const swap = (row, from, to) => {
    if (col < 0 || row?.[col] !== from) throw new Error(`${key}: bản trước phải có khối lượng ${from}, thực tế ${row?.[col]}`);
    row[col] = to;
  };
  FIXTURE_TONS.rows.forEach((from, i) => swap(t.rows[i], from, FIXTURE_TONS.rowsAfter[i]));
  swap(t.totals[0], FIXTURE_TONS.total, FIXTURE_TONS.totalAfter);
  return t;
}

// ---- Cổng so tệp xuất (Excel/PDF) trước/sau nâng cấp: chỉ đổi đúng các tệp, đúng sheet, đúng ô đã duyệt ----
// Excel: sheet Hoa hồng (hoahong.xlsx, sheet TH_HHDL của tonghop-ngay/tonghop-thang.xlsx): ô "Khối lượng (KG)" → "Khối lượng (tấn)".
//        Các sheet khác vẫn có cột "Khối lượng (KG)" thật (kg) nên KHÔNG đổi.
//        Sheet Xe chờ (xecho.xlsx, sheet BK_NHAPKEO_1H của hai tệp tổng hợp): ô dưới tiêu đề "Thời gian chờ" tách lại từ tổng số giây;
//        nếu chữ dài nhất của cột đổi thì độ rộng cột kỳ vọng tính lại theo đúng công thức xuất (max(12, min(32, dài nhất + 2))),
//        và chỉ khi công thức đó tái tạo đúng độ rộng của bản TRƯỚC.
// PDF hoahong.pdf ("(KG)" → "(tấn)") và xecho.pdf (cụm "h giờ m phút s giây" tách lại): bảng PDF tự căn lại cột nên chữ được dịch
//        NGANG tối đa APPROVED_PDF_X_TOL pt; số trang, số chữ, nội dung từng chữ và toạ độ dọc vẫn phải khớp tuyệt đối.
// Mọi tệp khác so nguyên vẹn như cũ.
export const APPROVED_PDF_X_TOL = 5;
const SUMMARY_FILES = new Set(['tonghop-ngay.xlsx', 'tonghop-thang.xlsx']);
const WAIT_HEADER = 'Thời gian chờ';
const textColWidth = (longest) => Math.max(12, Math.min(32, longest + 2));
function approveWaitSheet(sheet) {
  const head = (sheet.cells || []).find((cell) => cell[2] === WAIT_HEADER);
  if (!head) return;
  const [headRow, col] = head;
  // Vùng dữ liệu: từ dòng tiêu đề tới dòng cuối có chữ thời gian chờ (bỏ khối chữ ký/ghi chú bên dưới nếu có).
  const lastRow = Math.max(headRow, ...sheet.cells.filter((c) => c[1] === col && typeof c[2] === 'string' && WAIT_RE.test(c[2].trim())).map((c) => c[0]));
  const colLongest = () => Math.max(...sheet.cells.filter((c) => c[1] === col && c[0] >= headRow && c[0] <= lastRow).map((c) => String(c[2] ?? '').length));
  const before = colLongest();
  let changed = false;
  sheet.cells = sheet.cells.map((cell) => {
    if (cell[1] !== col || cell[0] <= headRow || typeof cell[2] !== 'string') return cell;
    const next = normalizeWaitText(cell[2]);
    if (next !== cell[2]) changed = true;
    return [cell[0], cell[1], next, ...cell.slice(3)];
  });
  const after = colLongest();
  if (changed && after !== before && Array.isArray(sheet.widths) && sheet.widths[col - 1] === textColWidth(before)) sheet.widths[col - 1] = textColWidth(after);
}
function approveHoaHongSheet(sheet) {
  sheet.cells = (sheet.cells || []).map((cell) => (cell[2] === HOAHONG_OLD_HEADER ? [cell[0], cell[1], HOAHONG_NEW_HEADER, ...cell.slice(3)] : cell));
}
function approvePdfWait(words) {
  let changed = 0;
  const out = words.map((w) => w.slice());
  for (let i = 0; i + 5 < out.length; i++) {
    const seq = out.slice(i, i + 6);
    if (!seq.every((w) => w[1] === seq[0][1])) continue;
    const text = seq.map((w) => w[2]).join(' ');
    if (!WAIT_RE.test(text)) continue;
    const next = normalizeWaitText(text).split(' ');
    if (next.join(' ') !== text) { changed++; next.forEach((t, k) => { out[i + k][2] = t; }); }
    i += 5;
  }
  return { words: out, changed };
}
/** Dấu vân tay tệp xuất TRƯỚC nâng cấp → dấu vân tay kỳ vọng SAU nâng cấp, kèm dung sai PDF (nếu có) cho riêng tệp đó. */
export function approveExportBefore(name, fingerprint) {
  const f = JSON.parse(JSON.stringify(fingerprint));
  let pdfXTol = 0;
  (f.xlsx?.sheets || []).forEach((sheet) => {
    if (name === 'hoahong.xlsx' || (SUMMARY_FILES.has(name) && sheet.name === 'TH_HHDL')) approveHoaHongSheet(sheet);
    if (name === 'xecho.xlsx' || (SUMMARY_FILES.has(name) && sheet.name === 'BK_NHAPKEO_1H')) approveWaitSheet(sheet);
  });
  if (name === 'hoahong.pdf' && f.pdf?.pages) {
    let changed = 0;
    f.pdf.pages.forEach((page) => { page.words = page.words.map((w) => (w[2] === '(KG)' ? (changed++, [w[0], w[1], '(tấn)']) : w)); });
    if (changed) pdfXTol = APPROVED_PDF_X_TOL;
  }
  if (name === 'xecho.pdf' && f.pdf?.pages) {
    f.pdf.pages.forEach((page) => { page.words = approvePdfWait(page.words).words; });
    // Bảng PDF Xe chờ của bản mới tự căn lại cột kể cả khi không dòng "Thời gian chờ" nào đổi chữ (chữ lệch ngang vài phần mười điểm):
    // luôn cho dung sai ngang với tệp này. Trước đây dung sai chỉ bật khi có chữ đổi, nên tùy dữ liệu thử mà cổng lúc đạt lúc trượt
    // (main d2655d2 ngày 13/12/2026: "TT" 31,8 → 31,9). Chữ, số chữ, số trang và toạ độ dọc vẫn phải khớp tuyệt đối.
    pdfXTol = APPROVED_PDF_X_TOL;
  }
  return { fingerprint: f, pdfXTol };
}
