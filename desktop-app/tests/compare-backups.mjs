// So sánh HAI file sao lưu (trước và sau nâng cấp) theo nội dung, cho nghiệm thu production (HAK_PRODUCTION_UPGRADE_PROTOCOL §2, §5):
// từng khóa dữ liệu: số bản ghi, tập mã bản ghi, tổng các trường số, băm chuẩn tắc. Khác biệt không được giải trình = FAIL (mã thoát 1).
// Dùng: node compare-backups.mjs <truoc.json> <sau.json> [--allow khoa1,khoa2]    Không in nội dung bản ghi, chỉ số đếm và băm.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const canonical = (value) => {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return JSON.stringify(value);
};
const digest = (value) => createHash('sha256').update(canonical(value)).digest('hex').slice(0, 16);
function numericTotals(value, totals = {}, prefix = '') {
  if (typeof value === 'number' && Number.isFinite(value)) totals[prefix] = (totals[prefix] || 0) + value;
  else if (Array.isArray(value)) value.forEach((item) => numericTotals(item, totals, prefix));
  else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) numericTotals(item, totals, prefix ? prefix + '.' + key : key);
  return totals;
}
function describe(value) {
  const rows = Array.isArray(value) ? value : (value && typeof value === 'object' && Array.isArray(value.rows) ? value.rows : null);
  const ids = rows ? rows.map((row) => (row && typeof row === 'object' ? row.id ?? row.maPhieu ?? row.soPhieu ?? null : null)).filter((id) => id !== null).map(String).sort() : [];
  return { type: Array.isArray(value) ? 'array' : typeof value, count: rows ? rows.length : null, ids, idDigest: digest(ids), totals: numericTotals(value), hash: digest(value) };
}
/** Trả { identical, differences: [...] }. `allow`: các khóa ở mức cao nhất được phép khác (đã giải trình, ví dụ trường mới do migration). */
export function compareBackups(before, after, { allow = [] } = {}) {
  const differences = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (allow.includes(key)) continue;
    if (!(key in before)) { differences.push({ key, problem: 'khóa mới sau nâng cấp' }); continue; }
    if (!(key in after)) { differences.push({ key, problem: 'khóa bị mất sau nâng cấp' }); continue; }
    const a = describe(before[key]), b = describe(after[key]);
    if (a.hash === b.hash) continue;
    const reasons = [];
    if (a.count !== b.count) reasons.push(`số bản ghi ${a.count} → ${b.count}`);
    if (a.idDigest !== b.idDigest) reasons.push('tập mã bản ghi khác');
    for (const field of new Set([...Object.keys(a.totals), ...Object.keys(b.totals)])) {
      if ((a.totals[field] || 0) !== (b.totals[field] || 0)) reasons.push(`tổng "${field}" ${a.totals[field] || 0} → ${b.totals[field] || 0}`);
    }
    differences.push({ key, problem: reasons.length ? reasons.join('; ') : 'nội dung khác (cùng số đếm/tổng)' });
  }
  return { identical: differences.length === 0, differences };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [beforeFile, afterFile, flag, list] = process.argv.slice(2);
  if (!beforeFile || !afterFile) { console.error('Dùng: node compare-backups.mjs <truoc.json> <sau.json> [--allow khoa1,khoa2]'); process.exit(2); }
  const result = compareBackups(JSON.parse(readFileSync(beforeFile, 'utf8')), JSON.parse(readFileSync(afterFile, 'utf8')), { allow: flag === '--allow' && list ? list.split(',') : [] });
  if (result.identical) console.log('GIỐNG NHAU: mọi khóa dữ liệu trùng khớp (số bản ghi, mã, tổng, băm).');
  else { console.error('KHÁC BIỆT:'); for (const d of result.differences) console.error('- ' + d.key + ': ' + d.problem); process.exit(1); }
}
