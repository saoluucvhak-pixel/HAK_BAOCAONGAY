import { parseTon, MAX_TON_PER_ROW } from './number-utils.js';

/**
 * Kiểm tra khóa trùng mà không thay đổi dữ liệu đầu vào hoặc âm thầm gộp dòng.
 * count là số khóa khác nhau bị trùng, extraRows là số dòng lặp ngoài dòng đầu.
 */
export function summarizeDuplicateKeys(rows, field, sampleLimit = 5) {
  const seen = new Set();
  const duplicates = new Set();
  let extraRows = 0;
  for (const row of rows || []) {
    const key = String(row?.[field] ?? '').trim();
    if (!key) continue;
    if (seen.has(key)) {
      duplicates.add(key);
      extraRows++;
    } else {
      seen.add(key);
    }
  }
  return {
    count: duplicates.size,
    extraRows,
    samples: Array.from(duplicates).slice(0, sampleLimit)
  };
}

/** Các dòng có khối lượng (tấn) vượt mức hợp lý của một dòng: thường do sheet ghi KG hoặc sai dấu phân cách. Chỉ để cảnh báo. */
export function summarizeOversizeTons(rows, field, keyField, sampleLimit = 5) {
  const over = (rows || []).filter((row) => Math.abs(parseTon(row?.[field])) > MAX_TON_PER_ROW);
  return { count: over.length, samples: over.slice(0, sampleLimit).map((row) => String(row[keyField] ?? '') + ' (' + row[field] + ')') };
}
