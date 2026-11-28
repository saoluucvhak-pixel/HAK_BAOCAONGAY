const DAY_MS = 86400000;
const MODELS = new Set(['M04_14', 'M04', 'M14', 'M', 'Q', '6T', 'Y', 'CUSTOM']);

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function isForestryHistoryEntry(entry) {
  return !!entry && typeof entry.source === 'string' && typeof entry.createdAt === 'string' &&
    Number.isFinite(Date.parse(entry.createdAt)) && isDate(entry.from) && isDate(entry.to) && entry.from <= entry.to &&
    Array.isArray(entry.selected) && entry.selected.length > 0 && entry.selected.every(model => MODELS.has(model)) &&
    Number.isFinite(entry.opening) && (entry.closing === null || Number.isFinite(entry.closing));
}

export function closingStock(reports) {
  const daily = reports.find(report => report.name === 'RP_MAU04');
  if (daily?.rows.length) return daily.rows.at(-1)[15];
  const periodic = reports.find(report => report.name.startsWith('RP_MAU29_'));
  return periodic?.rows.at(-1)?.[8] ?? reports.find(report => report.name === 'RP_MAU14')?.closing ?? null;
}

export function latestForestryClosing(history, from, { source, company, intake }) {
  if (!isDate(from) || !source || !company || !intake) return undefined;
  const previousDay = new Date(Date.parse(from) - DAY_MS).toISOString().slice(0, 10);
  return history.filter(entry => entry.source === source && entry.company === company &&
    entry.intake === intake && entry.to === previousDay && Number.isFinite(entry.closing))
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))[0];
}

/**
 * Dòng ghi chú dưới nút "Lấy tồn cuối kỳ trước": nói rõ nút đang mở hay khóa, vì sao, và số lấy từ đâu.
 * Không đổi điều kiện mở/khóa nút (do `latestForestryClosing` và số tồn đã lưu quyết định).
 * @param {{prior?: {closing: number, to: string}, legacy?: Record<string, number>, from?: string, hasHistory: boolean}} state
 * @param {{dateLabel: (iso: string) => string, displayStock: (value: number) => string}} format
 */
export function openingNote({ prior, legacy, from, hasHistory }, { dateLabel, displayStock }) {
  const onThisMachine = ' Lịch sử báo cáo chỉ lưu trên máy này.';
  if (prior) {
    return 'Tồn cuối ngày ' + dateLabel(prior.to) + ' là ' + displayStock(prior.closing) + ' tấn. Bấm "Lấy tồn cuối kỳ trước" để điền số này.' +
      ' Số lấy từ báo cáo đã lập trước đây.' + onThisMachine;
  }
  if (legacy) {
    return 'Có số tồn đã lưu trước đây cho ngày ' + dateLabel(from) + ': ' + displayStock(legacy['Tồn đầu ngày']) +
      ' tấn. Hãy đối chiếu trước khi dùng.' + onThisMachine;
  }
  if (!hasHistory) {
    return 'Máy này chưa có báo cáo kiểm lâm nào được lập, nên nút "Lấy tồn cuối kỳ trước" đang khóa.' + onThisMachine +
      ' Hãy nhập tay tồn đầu kỳ.';
  }
  const previousDay = from ? new Date(Date.parse(from) - DAY_MS).toISOString().slice(0, 10) : '';
  return 'Chưa có báo cáo nào kết thúc đúng ngày ' + (previousDay ? dateLabel(previousDay) + ' (ngày liền trước kỳ này)' : 'liền trước kỳ này') +
    ' cho cùng nguồn dữ liệu và cùng công ty, nên nút "Lấy tồn cuối kỳ trước" đang khóa. Muốn dùng nút này, hãy lập báo cáo của kỳ liền trước.' +
    onThisMachine + ' Hoặc nhập tay tồn đầu kỳ.';
}
