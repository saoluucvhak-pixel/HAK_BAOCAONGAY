const storageKey = 'baocaongay_display_format';
const defaults = { number: 'vi-VN', date: 'dd/mm/yyyy' };
const dates = ['dd/mm/yyyy', 'dd-mm-yyyy', 'yyyy-mm-dd'];

function normalize(value) {
  return {
    number: value?.number === 'en-US' ? 'en-US' : defaults.number,
    date: dates.includes(value?.date) ? value.date : defaults.date,
  };
}

let preferences = defaults;
try { preferences = normalize(JSON.parse(globalThis.localStorage?.getItem(storageKey) ?? 'null')); } catch { /* dùng mặc định */ }

export function getDisplayFormat() { return { ...preferences }; }

export function setDisplayFormat(value) {
  preferences = normalize(value);
  try { globalThis.localStorage?.setItem(storageKey, JSON.stringify(preferences)); } catch { /* dùng trong phiên */ }
}

export function displayGroupedNumber(value) {
  return preferences.number === 'vi-VN' ? value : value.replace(/[.,]/g, mark => mark === '.' ? ',' : '.');
}

const numberFormats = new Map();
export function displayDecimal(value, maximumFractionDigits = 0, minimumFractionDigits = 0) {
  const key = [preferences.number, maximumFractionDigits, minimumFractionDigits].join(':');
  if (!numberFormats.has(key)) {
    numberFormats.set(key, new Intl.NumberFormat(preferences.number, { maximumFractionDigits, minimumFractionDigits }));
  }
  return numberFormats.get(key).format(value);
}

export function displayDateParts(year, month, day) {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  if (preferences.date === 'yyyy-mm-dd') return [y, m, d].join('-');
  return [d, m, y].join(preferences.date === 'dd-mm-yyyy' ? '-' : '/');
}

/** Ngày theo giờ máy (đối tượng Date) → chuỗi theo định dạng ngày đã chọn. */
export function displayLocalDate(date) {
  // Mặc định giữ đúng chữ cũ của app (toLocaleDateString('vi-VN'), vd "6/10/2026") để file/bản in cũ không đổi.
  if (preferences.date === defaults.date) return date.toLocaleDateString('vi-VN');
  return displayDateParts(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** "YYYY-MM-DD" (ngày có thật) → chuỗi theo định dạng ngày đã chọn; sai dạng hoặc ngày không tồn tại → ''. */
export function displayIsoDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!match) return '';
  const [year, month, day] = match.slice(1).map(Number);
  const real = new Date(Date.UTC(year, month - 1, day));
  if (real.getUTCFullYear() !== year || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== day) return '';
  return displayDateParts(year, month, day);
}

const vnDate = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const vnTime = new Intl.DateTimeFormat('vi-VN', { timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
export function displayVietnamDateTime(date) {
  return vnTime.format(date) + ' ' + displayDateParts(...vnDate.format(date).split('-'));
}

export function excelDateFormat() { return preferences.date; }

export function initDisplayFormat(onChange) {
  const number = document.getElementById('settingsNumberFormat');
  const date = document.getElementById('settingsDateFormat');
  const preview = document.getElementById('settingsFormatPreview');
  function render() {
    number.value = preferences.number;
    date.value = preferences.date;
    preview.textContent = displayDecimal(1234.56, 2, 2) + ' · ' + displayDateParts(2026, 11, 27);
  }
  function update() {
    setDisplayFormat({ number: number.value, date: date.value });
    render();
    onChange();
    document.dispatchEvent(new Event('displayformatchange'));
  }
  render();
  number.addEventListener('change', update);
  date.addEventListener('change', update);
}
