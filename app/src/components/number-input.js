/**
 * [2026-10-05] Ô nhập số kiểu Việt Nam cho Danh mục — theo yêu cầu người dùng: "ô nhập tiền có ngăn
 * cách đơn vị, nhập khối lượng có ngăn cách đơn vị và thập phân 2 số".
 *  - Tiền:      10.000 · 1.250.000            (dấu chấm ngăn hàng nghìn, không có phần lẻ)
 *  - Khối lượng: 100.000 · 1.234,56            (dấu phẩy thập phân, tối đa `decimals` chữ số lẻ; Sản lượng tấn: 3)
 * Định dạng NGAY KHI GÕ (giữ đúng vị trí con trỏ). Trên ô khối lượng, gõ phím "." (kể cả "." ở bàn
 * phím số) được hiểu là dấu thập phân "," — vì dấu chấm ngăn hàng nghìn do app tự thêm.
 *
 * Vì sao dùng <input type="text"> thay vì type="number": ô type="number" của trình duyệt KHÔNG cho
 * hiển thị dấu ngăn cách hàng nghìn. Giá trị lưu vào Danh mục vẫn là SỐ (parseVNNumber) như trước —
 * không đổi cấu trúc dữ liệu đã lưu, không đổi cách tính báo cáo.
 * @module components/number-input
 */

/** Nhóm hàng nghìn bằng dấu chấm cho 1 chuỗi chỉ gồm chữ số. @param {string} digits */
function groupThousands(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Hiển thị 1 số đã lưu theo kiểu VN. Rỗng/không phải số → ''.
 * @param {number|string|null} n @param {number} decimals 0 = tiền, 2 hoặc 3 = khối lượng
 */
export function formatVNNumber(n, decimals) {
  if (n == null || n === '' || typeof n === 'boolean') return '';
  const x = typeof n === 'number' ? n : Number(n);
  if (!isFinite(x)) return '';
  const neg = x < 0;
  const fixed = Math.abs(x).toFixed(decimals);
  let [intPart, decPart] = fixed.split('.');
  if (decPart) decPart = decPart.replace(/0+$/, ''); // 1234,50 → 1234,5 ; 100,00 → 100
  return (neg ? '-' : '') + groupThousands(intPart) + (decPart ? ',' + decPart : '');
}

/**
 * Đọc chuỗi đang hiển thị trong ô ("1.234,56") thành số. Rỗng → NaN (giống ô type="number" cũ
 * để trống — không đổi hành vi tính toán khi để trống).
 * @param {string} s @returns {number}
 */
export function parseVNNumber(s) {
  const t = String(s == null ? '' : s).trim();
  if (!t) return NaN;
  const neg = t.charAt(0) === '-';
  const body = t.replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, '');
  if (!body || body === '.') return NaN;
  const v = parseFloat(body);
  return isNaN(v) ? NaN : (neg ? -v : v);
}

// Ký hiệu tiền tệ hay đi kèm số tiền chép từ Excel/Google Sheets/hóa đơn: ₫, đ/Đ, VND/VNĐ, USD, $.
const CUR = '(?:₫|đ|vn[dđ]|usd|\\$)';
// Phần đầu: khoảng trắng (kể cả khoảng trắng không ngắt), dấu âm, ký hiệu tiền (dấu âm có thể đứng trước hoặc sau ký hiệu).
const CURRENCY_WRAP = new RegExp('^(\\s*(-?)\\s*(?:' + CUR + '\\s*(-?)\\s*)?)(.*?)\\s*(?:' + CUR + '\\s*)?$', 'iu');

/**
 * Bỏ ký hiệu tiền tệ và khoảng trắng ở hai đầu chuỗi vừa DÁN ("₫12,500", "12.500,5 đ", "12,500 VND"),
 * để các quy tắc nhận dạng dấu ngăn cách bên dưới đọc đúng như khi dán số trơn. Giữ dấu âm.
 * @param {string} raw @param {number} caret @returns {{raw: string, caret: number}}
 */
function stripCurrency(raw, caret) {
  const m = CURRENCY_WRAP.exec(raw);
  if (!m) return { raw, caret };
  const sign = (m[2] || m[3]) ? '-' : '';
  const out = sign + m[4];
  // Phần bị bỏ không có chữ số nên chỉ cần dời con trỏ theo độ dài phần đầu bị bỏ.
  return { raw: out, caret: Math.min(out.length, Math.max(0, caret - m[1].length) + sign.length) };
}

/**
 * Định dạng lại chuỗi đang gõ + tính vị trí con trỏ mới (hàm thuần, để kiểm thử được).
 * @param {string} raw @param {number} caret @param {number} decimals
 * @param {boolean} [pasted] chuỗi vừa được DÁN vào ô (không phải gõ từng phím)
 * @returns {{value: string, caret: number}}
 */
export function reformatTyping(raw, caret, decimals, pasted = false) {
  // Dán số có ký hiệu tiền ("₫12,500", "12.500,5 đ"): bỏ ký hiệu trước, rồi đọc như số trơn.
  if (pasted) ({ raw, caret } = stripCurrency(String(raw), caret));
  // Dán số kiểu en-US ("1,234,567" / "1,234.56"): đổi dấu sang kiểu VN trước, tránh đọc sai x100/x1000.
  const t = String(raw).trim();
  if (pasted && (/^-?\d{1,3}(,\d{3}){2,}(\.\d+)?$/.test(t) || /^-?\d{1,3}(,\d{3})+\.\d+$/.test(t))) {
    raw = raw.replace(/[.,]/g, (c) => (c === ',' ? '.' : ','));
  } else if (pasted && /^-?\d+\.\d+$/.test(t) && !/^-?\d{1,3}\.\d{3}$/.test(t)) {
    // Số thập phân không có dấu nhóm (12500.50). Giữ 12.500 là 12.500 theo kiểu VN.
    raw = raw.replace('.', ',');
  }
  const isSig = (ch) => (ch >= '0' && ch <= '9') || (decimals > 0 && ch === ',');
  let sigBefore = 0;
  for (let i = 0; i < Math.min(caret, raw.length); i++) if (isSig(raw[i])) sigBefore++;

  const neg = raw.trim().charAt(0) === '-';
  let intDigits = '', decDigits = '', seenComma = false;
  // Khi DÁN vào ô tiền, "," ở đuôi số là dấu thập phân ("1.234,56") → bỏ phần lẻ. Khi gõ từng phím thì
  // giữ hành vi cũ (bỏ qua dấu phẩy), để lỡ gõ "," giữa số không làm mất các chữ số phía sau.
  // Ngoại lệ: "12,500" / "1,250" (1 dấu phẩy, đúng 3 chữ số sau, không có dấu chấm) là số en-US có ngăn
  // hàng nghìn (chép từ Excel/Google Sheets) → giữ nguyên 12.500, không cắt còn 12.
  const commaIsThousands = pasted && decimals === 0 && /^\s*-?\d{1,3},\d{3}\s*$/.test(raw);
  const commaIsTailDecimal = pasted && decimals === 0 && !commaIsThousands && /,\d*\s*$/.test(raw) && raw.indexOf(',') === raw.lastIndexOf(',');
  let dropFraction = false;
  for (const ch of raw) {
    if (ch >= '0' && ch <= '9') {
      if (dropFraction) continue;
      if (seenComma) { if (decDigits.length < decimals) decDigits += ch; } else intDigits += ch;
    }
    else if (ch === ',' && decimals > 0 && !seenComma) seenComma = true;
    // Ô tiền (không có phần lẻ): phần sau dấu thập phân "," bị bỏ, không ghép vào phần nguyên
    // ("1.234,56" dán vào → 1.234, không thành 123.456).
    else if (ch === ',' && commaIsTailDecimal && intDigits) dropFraction = true;
  }
  const stripped = intDigits.replace(/^0+(?=\d)/, '');
  sigBefore = Math.max(0, sigBefore - (intDigits.length - stripped.length));
  const value = (neg ? '-' : '') + groupThousands(stripped) + (seenComma ? ',' + decDigits : '');

  let pos = neg ? 1 : 0, count = 0;
  while (pos < value.length && count < sigBefore) { if (isSig(value[pos])) count++; pos++; }
  return { value, caret: pos };
}

/**
 * DÁN 1 đoạn chữ vào ô đang có sẵn giá trị (hàm thuần, để kiểm thử được). Quy tắc nhận dạng ký hiệu tiền
 * và dấu phân cách chỉ chạy trên ĐOẠN VỪA DÁN, không chạy trên cả ô sau khi dán: dán "₫25,000" sau số "0"
 * của dòng Danh mục mới không thành "0₫25,000" (đọc sai còn 25). Phần còn lại của ô (ngoài vùng đang
 * chọn) chỉ là "0"/"-0"/"-"/trống thì đoạn dán THAY cả ô, nên dán "12,500" trước số "0" ra 12.500, không
 * thành 125.000.
 * @param {string} value giá trị đang hiện trong ô @param {number} selStart @param {number} selEnd
 * @param {string} text chữ trong bộ nhớ tạm @param {number} decimals
 * @returns {{value: string, caret: number}}
 */
export function pasteVNNumber(value, selStart, selEnd, text, decimals) {
  value = String(value == null ? '' : value);
  const s = Math.max(0, Math.min(selStart == null ? value.length : selStart, value.length));
  const e = Math.max(s, Math.min(selEnd == null ? s : selEnd, value.length));
  const clip = String(text == null ? '' : text);
  const clean = reformatTyping(clip, clip.length, decimals, true).value;
  if (!/\d/.test(clean)) return { value, caret: s };
  const before = value.slice(0, s), after = value.slice(e);
  const rest = (before + after).replace(/\s/g, '');
  if (rest === '' || rest === '0' || rest === '-' || rest === '-0') {
    const v = rest.charAt(0) === '-' && clean.charAt(0) !== '-' ? '-' + clean : clean;
    return { value: v, caret: v.length };
  }
  return reformatTyping(before + clean + after, before.length + clean.length, decimals, false);
}

/**
 * Biến 1 <input> thành ô nhập số kiểu VN.
 * @param {HTMLInputElement} inp @param {number|null} initial giá trị đang lưu @param {number} decimals
 */
export function makeVNNumberInput(inp, initial, decimals) {
  inp.type = 'text';
  inp.inputMode = decimals > 0 ? 'decimal' : 'numeric';
  inp.autocomplete = 'off';
  inp.classList.add('numInput');
  inp.value = formatVNNumber(initial, decimals);
  if (decimals > 0) {
    inp.addEventListener('keydown', function (e) {
      if (e.key === '.' || e.key === 'Decimal' || e.code === 'NumpadDecimal') {
        e.preventDefault();
        if (inp.value.indexOf(',') >= 0) return;
        const s = inp.selectionStart, en = inp.selectionEnd;
        inp.value = inp.value.slice(0, s) + ',' + inp.value.slice(en);
        inp.setSelectionRange(s + 1, s + 1);
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
  }
  // Dán: chỉ nhận dạng đoạn vừa dán rồi chèn vào vùng đang chọn (xem pasteVNNumber).
  inp.addEventListener('paste', function (e) {
    const text = e.clipboardData ? e.clipboardData.getData('text') : '';
    if (!text) return;
    e.preventDefault();
    const r = pasteVNNumber(inp.value, inp.selectionStart, inp.selectionEnd, text, decimals);
    inp.value = r.value;
    try { inp.setSelectionRange(r.caret, r.caret); } catch { /* ô không còn focus */ }
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    // Giá trị đặt bằng mã không làm trình duyệt bắn 'change' khi rời ô, nên bắn ngay để nơi lưu (Danh mục, Sổ vay) nhận số vừa dán.
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  });
  inp.addEventListener('input', function (e) {
    const pasted = !!(e && (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop'));
    const r = reformatTyping(inp.value, inp.selectionStart == null ? inp.value.length : inp.selectionStart, decimals, pasted);
    if (r.value !== inp.value) { inp.value = r.value; try { inp.setSelectionRange(r.caret, r.caret); } catch { /* ô không còn focus */ } }
  });
  // Rời ô: chuẩn hoá hiển thị (vd "1.234," → "1.234", "0,50" → "0,5").
  inp.addEventListener('blur', function () { inp.value = formatVNNumber(parseVNNumber(inp.value), decimals); });
}
