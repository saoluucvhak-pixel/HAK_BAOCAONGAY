// BC-30 / hồi quy nghiệp vụ trước–sau: chạy CÙNG bộ dữ liệu cố định qua mã nguồn của bản production liền trước (tag installer-v2.7.0-44.1)
// và qua mã nguồn hiện tại, rồi so sánh TỪNG DÒNG, từng đối tượng và tổng cộng của mọi báo cáo (nhập keo, xe chờ, thanh toán, công nợ,
// hỗ trợ/trợ giá, hoa hồng, tổng hợp ngày, BKLS chi tiết/tổng hợp, tàu, sổ tiền vay, tổng hợp thanh toán, TNDN, phiếu nhập kho) và mô hình khoản vay.
// Không sửa công thức/làm tròn để vượt kiểm thử: lệch bất kỳ là thất bại, in ra đường dẫn lệch đầu tiên.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const appDir = fileURLToPath(new URL('..', import.meta.url));
const TAG = 'installer-v2.7.0-44.1';
const BASE_SHA = '2715777a03c978ce644d3c7bd82a0412f8ecffa0';
const cache = path.join(appDir, 'node_modules', '.cache', 'hak-baseline-prod');
rmSync(cache, { recursive: true, force: true });
mkdirSync(cache, { recursive: true });
const repoRoot = path.join(appDir, '..');
const git = (args, options = {}) => execFileSync('git', args, { cwd: repoRoot, encoding: 'buffer', maxBuffer: 256 * 1024 * 1024, ...options });
try { git(['cat-file', '-e', BASE_SHA + '^{commit}']); } catch {
  git(['fetch', '--depth=1', 'origin', 'tag', TAG, '--no-tags']);
}
assert.equal(git(['rev-parse', BASE_SHA + '^{commit}']).toString().trim(), BASE_SHA, 'mã nguồn baseline đúng commit của release production');
const archive = git(['archive', '--format=tar', BASE_SHA + ':app/src']);
mkdirSync(path.join(cache, 'src'), { recursive: true });
execFileSync('tar', ['-x', '-C', path.join(cache, 'src')], { input: archive });
assert.ok(existsSync(path.join(cache, 'src', 'services', 'report-service.js')));

// Dữ liệu cố định: Math.random có hạt giống (bộ sinh của fixtures.mjs dùng Math.random).
let seed = 20260702;
Math.random = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const { genPhieuCan, genDNTT, genHDNCC, genHosokeo } = await import('./fixtures.mjs');

const load = async (root) => ({
  batch: await import(pathToFileURL(path.join(root, 'src/services/report-batch.js')).href),
  loan: await import(pathToFileURL(path.join(root, 'src/services/loan-model.js')).href),
  config: (await import(pathToFileURL(path.join(root, 'src/config/config.js')).href)).CONFIG,
  dates: await import(pathToFileURL(path.join(root, 'src/utils/date-utils.js')).href),
});
const before = await load(cache);
const after = await load(appDir);

const phieucan = genPhieuCan(1500).map((row, index) => ({
  ...row,
  'Ngày cân 1': ['2026-06-0' + (1 + (index % 9)), '15/6/2026', '6/20/2026', '2026-07-03', '2026-05-30'][index % 5],
  'Ngày cân 2': '2026-06-10',
  ...(index % 97 === 0 ? { 'KL hàng (KG)': '1234.567', 'Thành tiền': '-1234.50' } : {}),
  ...(index % 131 === 0 ? { 'KL hàng (KG)': 'abc', 'Đơn giá_TC': '' } : {}),
}));
const dntt = genDNTT(phieucan, 400).map((row, index) => ({ ...row, 'Ngày thanh toán': ['2026-06-12', '6/21/2026', '', '2026-07-01'][index % 4] }));
const hdncc = genHDNCC(dntt);
const hosokeo = genHosokeo(120).map((row, index) => ({ ...row, 'Ngày nhập': ['2026-06-03', '2026-06-18', '2026-07-02'][index % 3] }));
const dmht = [
  { 'Nguồn gốc': 'NG01', 'Hình thức': 'Cuối tháng', 'Hỗ trợ': '20000', 'Ngày bắt đầu': '2026-06-01', 'Ngày kết thúc': '2026-06-15' },
  { 'Nguồn gốc': 'NG01', 'Hình thức': 'Cuối tháng', 'Hỗ trợ': '30000', 'Ngày bắt đầu': '2026-06-16', 'Ngày kết thúc': '' },
  { 'Nguồn gốc': 'NG02', 'Hình thức': 'Khi thanh toán', 'Hỗ trợ': '12000', 'Ngày bắt đầu': '', 'Ngày kết thúc': '' },
];
const dmdl = [
  { 'Đại lý': 'DL01', 'Tên Đại lý': 'Đại lý 1', 'Sản lượng Min': '10', 'Sản lượng max': '100', 'Hoa hồng': '5000' },
  { 'Đại lý': 'DL02', 'Tên Đại lý': 'Đại lý 2', 'Sản lượng Min': '50', 'Sản lượng max': '100', 'Hoa hồng': '4000' },
  { 'Đại lý': 'DL03', 'Tên Đại lý': 'Đại lý 3', 'Sản lượng Min': '', 'Sản lượng max': '', 'Hoa hồng': '1000' },
];
const tauAssignments = { BKLS1: { tau: 'TÀU A', khachHang: 'KH1', ngayGan: '2026-06-02T00:00:00.000Z' }, BKLS2: { tau: 'TÀU B', khachHang: 'KH2', ngayGan: '2026-06-05T00:00:00.000Z' } };
const loanRows = [];
for (let i = 0; i < 90; i++) loanRows.push({ 'Ngày hạch toán': '2026-06-' + String(1 + (i % 28)).padStart(2, '0'), 'Diễn giải': i % 3 === 0 ? before.config.DIEN_GIAI_TIEN_VAY[i % 3] : 'Thanh toán tiền mua gỗ keo', 'Thu': Math.round(Math.random() * 1e9), 'Chi': Math.round(Math.random() * 1e7) });

const phrases = before.config.DIEN_GIAI_TIEN_VAY;
const loansOld = before.loan.parseImportRows(loanRows, 'sophu', phrases).values;
const loansNew = after.loan.parseImportRows(loanRows, 'sophu', phrases).values;
assert.deepEqual(JSON.parse(JSON.stringify(loansNew)), JSON.parse(JSON.stringify(loansOld)), 'nhập sổ phụ: dữ liệu khoản vay giống bản production');
assert.deepEqual(after.loan.summarizeLoans(loansNew), before.loan.summarizeLoans(loansOld), 'tổng hợp khoản vay giống bản production');
assert.equal(after.loan.loanFingerprint(loansNew[0]), before.loan.loanFingerprint(loansOld[0]), 'vân tay khoản vay giống bản production');

const buildContext = (mod, vay) => {
  const dnttBySoCT = {};
  dntt.forEach((r) => { const k = r['Số CT']; if (!k) return; const cur = dnttBySoCT[k]; if (!cur || (mod.dates.dateKey(r['Ngày thanh toán']) || 0) >= (mod.dates.dateKey(cur['Ngày thanh toán']) || 0)) dnttBySoCT[k] = r; });
  const phieucanBySoCT = {}; phieucan.forEach((r) => { if (r['So_CT']) phieucanBySoCT[r['So_CT']] = r; });
  const hdmbByKey = {}; hdncc.forEach((r) => { hdmbByKey[(r['Số hợp đồng'] || '') + '||' + (r['Họ tên Chủ rừng'] || '')] = r; });
  const hdnccBySoHopDong = {}; hdncc.forEach((r) => { if (r['Số hợp đồng']) hdnccBySoHopDong[r['Số hợp đồng']] = r; });
  return { ctx: { phieucan, dntt, phieucanBySoCT, dnttBySoCT }, hdmbByKey, hdnccBySoHopDong, vayRecords: vay };
};
const periods = [['2026-06-01', '2026-06-30'], ['2026-06-10', '2026-06-20'], ['2026-06-15', '2026-06-15'], ['2026-01-01', '2026-12-31'], [null, null]];
const modes = [[null, null], [{ ngay: '2026-06-01', soTien: 1_000_000_000 }, 'dauSo'], [null, 'dauSo']];
const clone = (value) => JSON.parse(JSON.stringify(value));
let compared = 0;
for (const [from, to] of periods) for (const [opening, mode] of modes) {
  const run = (mod, vay) => {
    const base = buildContext(mod, vay);
    const fromKey = from ? mod.dates.dateKey(from) : null, toKey = to ? mod.dates.dateKey(to) : null;
    return mod.batch.computeReports({ ...base, fromKey, toKey, reportKey: toKey ?? fromKey ?? 20260630, tauAssignments, dmht, dmdl, hosokeo,
      soDuDauSo: opening, tienVayLuyKe: mode, plantCode: before.config.NHA_MAY, hsCode: before.config.MA_HS, dntt });
  };
  const oldResult = clone(run(before, loansOld)), newResult = clone(run(after, loansNew));
  if (from === '2026-01-01') for (const key of ['nhap', 'tt', 'tonghop', 'tienvay', 'bklsct', 'tndn', 'pnk']) assert.ok(JSON.stringify(oldResult[key]).length > 1000, `dữ liệu thử có nội dung thật ở báo cáo ${key} (không đối chiếu rỗng với rỗng)`);
  for (const key of Object.keys(oldResult)) {
    assert.deepEqual(newResult[key], oldResult[key], `Báo cáo "${key}" lệch bản production (kỳ ${from}→${to}, số dư ${opening ? 'có' : 'không'}, chế độ ${mode})`);
    compared += JSON.stringify(oldResult[key]).length;
  }
  assert.deepEqual(Object.keys(newResult), Object.keys(oldResult), 'cùng tập báo cáo');
}
rmSync(cache, { recursive: true, force: true });
console.log(`PASS: hồi quy trước–sau so với production ${TAG} (${BASE_SHA.slice(0, 7)}) — ${periods.length * modes.length} tổ hợp kỳ × số dư, mọi báo cáo giống từng đối tượng (${compared} ký tự JSON đối chiếu), mô hình khoản vay giống.`);
