// Ca BKX-Q: "Xuất khóa sao lưu" theo VAI TRÒ và theo CÔNG TY trên Electron THẬT (bản đóng gói QA, policy.qa=true) + helper C# thật + hộp thoại native thật (UIA, bk-robot.ps1).
// Nhãn bằng chứng: QA EXE đóng gói (win-unpacked) — KHÔNG phải EXE production; HAK_QA_LOGIN_* chỉ có ở bản QA (đăng nhập thay hộp thoại, vẫn qua Authenticate thật).
// Bổ sung cho test-backup-key-export.mjs (EXE production-mode, chế độ Một người sử dụng): ở đây kiểm admin (step-up bằng hộp thoại "Xác nhận quản trị" thật), entry/view (bị từ chối),
// và "không xuất nhầm khóa công ty khác" (A → B). KHÔNG in khóa/mật khẩu; khóa và dữ liệu là ngẫu nhiên/riêng của lần chạy.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { craftEnvelope, decryptEnvelope, inspectEnvelope, keySignsManifest, leaks } from './backup-key-lib.mjs';
import { packSetup, response } from './ed25519-fixtures.mjs';

const require = createRequire(path.resolve('app/package.json'));
const { _electron } = require('playwright');
const { createPrivateKey } = crypto;
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const arg = (name, fallback = '') => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : fallback; };
const OUT = arg('out'), CONTROL = arg('control'), EVENTS = arg('events'), SOURCE_SHA = arg('source-sha');
const qaDir = process.env.HAK_QA_LICENSE_DIR;
if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32' || !qaDir || !OUT || !CONTROL || !EVENTS) { console.error('Chỉ chạy trên runner Windows CI, với --out/--control/--events và HAK_QA_LICENSE_DIR.'); process.exit(2); }
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rand = (n) => crypto.randomBytes(n).toString('hex');
const PASSWORD = 'Bq' + rand(8) + '-Zq9';
const SECRETS = new Set([PASSWORD]);
const scrub = (text) => { let out = String(text); for (const secret of SECRETS) if (secret) out = out.split(secret).join('«che»'); return out; };
const step = (message) => console.log('[bkx-q ' + new Date().toISOString().slice(11, 19) + '] ' + scrub(message));
const helper = path.join(root, 'build', 'license-bin', 'HAK-License.exe');
const unpacked = path.join(root, 'release', 'win-unpacked');
const exe = path.join(unpacked, readdirSync(unpacked).find((name) => /\.exe$/i.test(name) && !/^(uninstall|hak-license)/i.test(name)));
const exeSha = crypto.createHash('sha256').update(readFileSync(exe)).digest('hex');
const issuer = createPrivateKey(readFileSync(path.join(qaDir, 'issuer-qa.pem')));
const { createWorkspaces } = require(path.join(root, 'workspaces.js'));

// ---------- kết quả + checkpoint ----------
const results = { meta: { sourceSha: SOURCE_SHA, exeSha256: exeSha, evidenceLabel: 'QA EXE đóng gói (win-unpacked, policy.qa=true, giấy phép khóa THỬ); KHÔNG phải EXE production', startedAt: new Date().toISOString() }, cases: [] };
const outFile = path.join(OUT, 'ket-qua-bkx-q.json');
const checkpoint = () => { results.meta.updatedAt = new Date().toISOString(); writeFileSync(outFile + '.tmp', scrub(JSON.stringify(results, null, 2)), 'utf8'); renameSync(outFile + '.tmp', outFile); };
const failed = new Set();
async function runCase(id, title, expected, run, needs = []) {
  const started = Date.now();
  const entry = { id, title, expected, actual: '', verdict: 'FAIL', seconds: 0 };
  const blocked = needs.find((dep) => failed.has(dep));
  if (blocked) { entry.verdict = 'NOT_RUN'; entry.actual = 'Không chạy: phụ thuộc ' + blocked + ' không đạt.'; failed.add(id); }
  else {
    step(id + ' bắt đầu: ' + title);
    try { const outcome = await run(); entry.verdict = outcome.pass ? 'PASS' : 'FAIL'; entry.actual = outcome.actual; if (outcome.note) entry.note = outcome.note; if (!outcome.pass) failed.add(id); }
    catch (error) { entry.actual = 'Lỗi khi chạy ca: ' + String(error && error.message || error).slice(0, 600); failed.add(id); }
  }
  entry.seconds = Math.round((Date.now() - started) / 100) / 10;
  results.cases.push(entry); checkpoint();
  step(id + ' ' + entry.verdict + ' (' + entry.seconds + 's): ' + entry.actual.slice(0, 300));
}

// ---------- robot ----------
let gen = 0;
function control(spec) {
  gen++;
  writeFileSync(CONTROL + '.tmp', JSON.stringify({ gen, overwrite: 'yes', cred: [], save: [], open: [], folder: [], prompt: [], msgbox: [], stepup: [], ...spec }), 'utf8');
  renameSync(CONTROL + '.tmp', CONTROL);
}
const events = () => { try { return readFileSync(EVENTS, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((e) => e && e.gen === gen && e.kind !== 'robot'); } catch { return []; } };
const count = (list, kind, action) => list.filter((e) => e.kind === kind && (!action || e.action === action)).length;
const unexpected = (list) => list.filter((e) => ['unexpected', 'stuck', 'error', 'no-edit', 'no-password-box'].includes(e.action)).length;
async function scenario(spec, run, settle = 1500) { control(spec); await sleep(900); const result = await Promise.race([run(), sleep(240_000).then(() => { throw new Error('Quá hạn 240 giây chờ thao tác'); })]); await sleep(settle); return { result, ev: events() }; }

// ---------- dựng hai công ty (cùng cách e2e-roles.mjs, chỉ bản QA) ----------
const tmp = mkdtempSync(path.join(tmpdir(), 'hak-bkxq-'));
const local = path.join(tmp, 'local'), roaming = path.join(tmp, 'roaming'), docs = path.join(tmp, 'docs'), rootDir = path.join(local, 'HAK', 'BaoCaoNgay'), outKeys = path.join(tmp, 'khoa-xuat');
for (const dir of [local, roaming, docs, rootDir, outKeys]) mkdirSync(dir, { recursive: true });
const baseEnv = { ...process.env, LOCALAPPDATA: local, APPDATA: roaming, HAK_QA_INSTALL_AUTH: 'allow', HAK_DRAIN_TIMEOUT_MS: '2000', HAK_SESSION_CHECK_MS: '5000' };
delete baseEnv.HAK_QA_LOGIN_USER; delete baseEnv.HAK_QA_LOGIN_PASSWORD;
const COMPANIES = [
  { key: 'A', TenCty: 'Công ty BKX A', MST: '0401000021', SDT: '0255 3 888 891', MaHS: '4401220191', adminPass: 'Quan-tri-pass-A1', users: [['nhaplieu', 'Nhap-lieu-pass-1', 'entry'], ['xemthoi', 'Xem-thoi-pass-1', 'view']] },
  { key: 'B', TenCty: 'Công ty BKX B', MST: '0401000022', SDT: '0255 3 888 892', MaHS: '4401220192', adminPass: 'Quan-tri-pass-B2', users: [] },
].map((c) => ({ ...c, DiaChi: 'Đắk Lắk', DiaChiThuMua: 'Krông Pắc', PhieuCan: 'https://docs.google.com/spreadsheets/d/e/bkxq-' + c.key + '-pc/pub?output=csv', DNTT: 'https://docs.google.com/spreadsheets/d/e/bkxq-' + c.key + '-dn/pub?output=csv' }));
const run = (args, env) => { const r = spawnSync(helper, args, { encoding: 'utf8', timeout: 60_000, env }); if (r.status !== 0) throw new Error(args[0] + ': mã ' + r.status + ' ' + scrub(r.stderr + r.stdout).slice(0, 300)); };
const ws = createWorkspaces({ rootDir, defaultDataDir: roaming, documentsDir: docs });
const ids = {};
function provision(company) {
  const staging = path.join(tmp, 'staging-' + company.key); mkdirSync(staging);
  const env = { ...baseEnv, HAK_WORKSPACE_DIR: staging };
  run(['prepare-install-qa', path.join(staging, 'device.json')], env);
  const { device } = JSON.parse(readFileSync(path.join(staging, 'device.json'), 'utf8'));
  const now = Math.floor(Date.now() / 1000);
  const { MST, TenCty, DiaChi, SDT, DiaChiThuMua, MaHS, PhieuCan, DNTT } = company;
  writeFileSync(path.join(staging, 'a.haksetup'), JSON.stringify(packSetup(issuer, device, { TenCty, DiaChi, MST, SDT, DiaChiThuMua, MaHS, PhieuCan, DNTT }, { issuedAt: now - 60, expiresAt: now + 365 * 86400 })));
  writeFileSync(path.join(staging, 'a.txt'), response(issuer, device));
  run(['accept-install-qa', path.join(staging, 'a.haksetup'), path.join(staging, 'a.txt')], env);
  run(['enable-account-qa', 'quantri', company.adminPass], env);
  for (const [user, password, role] of company.users) run(['add-user-qa', user, password, role], env);
  const made = ws.create({ folder: path.join(docs, company.key), licenseFile: path.join(staging, 'license.haklic'), company });
  if (!made.ok) throw new Error(company.key + ': ' + made.error);
  ws.confirmCreate(made.operationId);
  for (const extra of readdirSync(staging).filter((name) => /^account/i.test(name) || name === 'auth-audit.log')) cpSync(path.join(staging, extra), path.join(docs, company.key, extra));
  ids[company.key] = made.entry;
  // Thư mục sao lưu của công ty: ghi thẳng trạng thái (đường chọn bằng hộp thoại đã được kiểm ở test-backup-key-export.mjs), để ca này tập trung vào xuất khóa.
  const backups = path.join(tmp, 'sao-luu-' + company.key); mkdirSync(backups);
  writeFileSync(path.join(docs, company.key, 'backup-folder.json'), JSON.stringify({ folder: backups }), 'utf8');
}
const appLog = path.join(tmp, 'app-stdout-stderr.log');
async function open(key, { user, password, installAuth = 'allow' }) {
  step('mở ' + key + ' bằng ' + user);
  const env = { ...baseEnv, HAK_QA_LOGIN_USER: user, HAK_QA_LOGIN_PASSWORD: password, HAK_QA_INSTALL_AUTH: installAuth };
  const electron = await _electron.launch({ executablePath: exe, args: ['--hak-workspace=' + ids[key].id], env, timeout: 90_000 });
  electron.process().stderr?.on('data', (chunk) => writeFileSync(appLog, chunk, { flag: 'a' }));
  electron.process().stdout?.on('data', (chunk) => writeFileSync(appLog, chunk, { flag: 'a' }));
  const page = await electron.firstWindow();
  page.setDefaultTimeout(30_000);
  await page.context().route('https://docs.google.com/**', (route) => route.abort('internetdisconnected'));
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => !!(window.api && window.api.exportBackupKey), null, { timeout: 60_000 });
  return { electron, page };
}
async function close(electron) {
  const outcome = await Promise.race([electron.close().then(() => 'closed'), sleep(60_000).then(() => 'timeout')]);
  if (outcome === 'timeout') { spawnSync('taskkill', ['/F', '/IM', path.basename(exe)], { stdio: 'ignore' }); throw new Error('Không đóng được ứng dụng trong 60 giây.'); }
}
const withApp = async (key, who, fn) => { const { electron, page } = await open(key, who); try { return await fn(page); } finally { await close(electron); } };
const apiExport = (page) => page.evaluate(() => window.api.exportBackupKey());
const auditRows = (key) => { const dir = path.join(docs, key, 'audit'); const rows = []; try { for (const f of readdirSync(dir).filter((n) => /\.jsonl$/.test(n))) for (const l of readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean)) { try { rows.push(JSON.parse(l)); } catch { /* bỏ */ } } } catch { /* chưa có */ } return rows; };
const manifestOf = (key) => { const dir = path.join(tmp, 'sao-luu-' + key); const name = readdirSync(dir).find((n) => /^BaoCaoNgay_Backup_.*\.json$/.test(n)); return name ? JSON.parse(readFileSync(path.join(dir, name + '.manifest.json'), 'utf8')) : null; };
const keyMeta = (key) => { try { return JSON.parse(readFileSync(path.join(docs, key, 'backup-provenance.key'), 'utf8')); } catch { return null; } };
const ADMIN = (key) => ({ user: 'quantri', password: COMPANIES.find((c) => c.key === key).adminPass });
const exported = {};

try {
  for (const company of COMPANIES) provision(company);
  await runCase('BKX-Q00', 'Chuẩn bị: hai công ty A và B (giấy phép + tài khoản thật), mỗi công ty có một bản sao lưu thử và khóa nguồn gốc RIÊNG',
    'Mỗi công ty có manifest v2 và backup-provenance.key; keyId của A ≠ keyId của B', async () => {
      for (const key of ['A', 'B']) {
        await withApp(key, ADMIN(key), async (page) => {
          const saved = await page.evaluate(() => window.api.saveBackupFile({ name: 'BaoCaoNgay_Backup_2026-12-06.json', bytes: new TextEncoder().encode('{"du-lieu":"thu"}') }));
          if (!saved.ok) throw new Error(key + ': không sao lưu được: ' + saved.error);
        });
      }
      const [a, b] = ['A', 'B'].map((k) => ({ meta: keyMeta(k), manifest: manifestOf(k) }));
      const pass = !!(a.meta && b.meta && a.manifest && b.manifest && a.manifest.backupFormatVersion === 2 && a.meta.keyId === a.manifest.provenance.keyId && b.meta.keyId === b.manifest.provenance.keyId && a.meta.keyId !== b.meta.keyId);
      return { pass, actual: `A: manifest v${a.manifest?.backupFormatVersion}, khóa kho khớp manifest=${a.meta?.keyId === a.manifest?.provenance.keyId}; B: khớp manifest=${b.meta?.keyId === b.manifest?.provenance.keyId}; keyId A ≠ keyId B = ${a.meta?.keyId !== b.meta?.keyId}` };
    });

  const PA = path.join(outKeys, 'khoa-A.hakbackupkey'), PB = path.join(outKeys, 'khoa-B.hakbackupkey');
  const STEPUP_DENIED = 'Cần xác thực lại để thực hiện thao tác này.';

  await runCase('BKX-Q01', 'Admin (quyền config.paths = STEP_UP): HỦY hộp thoại "Xác nhận quản trị" → bị từ chối, không hiện hộp Lưu',
    `{ok:false, error:"${STEPUP_DENIED}"}; 1 hộp step-up bị hủy; 0 hộp Lưu; không có tệp; audit PERMISSION_DENIED/STEP_UP_FAILED`, async () => withApp('A', ADMIN('A'), async (page) => {
      const before = auditRows('A').length;
      const { result, ev } = await scenario({ stepup: [{ action: 'cancel' }], save: [{ action: 'path', path: PA }] }, () => apiExport(page));
      const fresh = auditRows('A').slice(before);
      const denied = fresh.filter((r) => r.action === 'PERMISSION_DENIED' && r.errorCode === 'STEP_UP_FAILED' && r.permission === 'config.paths').length;
      const pass = result.ok === false && result.error === STEPUP_DENIED && count(ev, 'stepup', 'cancel') === 1 && count(ev, 'save') === 0 && !existsSync(PA) && denied === 1;
      return { pass, actual: `ok=${result.ok}, error="${result.error}", step-up hủy=${count(ev, 'stepup', 'cancel')}, hộp Lưu=${count(ev, 'save')}, tệp=${existsSync(PA)}, audit từ chối=${denied}` };
    }), ['BKX-Q00']);

  await runCase('BKX-Q02', 'Admin: step-up SAI mật khẩu → hộp thoại giữ nguyên (báo lỗi), sau đó hủy → bị từ chối; không hộp Lưu',
    `{ok:false, error:"${STEPUP_DENIED}"}; 1 lần gõ sai + 1 hủy; 0 hộp Lưu; không có tệp`, async () => withApp('A', ADMIN('A'), async (page) => {
      const wrong = 'Sai-' + rand(6) + '-Z9'; SECRETS.add(wrong);
      const { result, ev } = await scenario({ stepup: [{ action: 'type', text: wrong }, { action: 'cancel' }], save: [{ action: 'path', path: PA }] }, () => apiExport(page), 3000);
      const pass = result.ok === false && result.error === STEPUP_DENIED && count(ev, 'stepup', 'type') === 1 && count(ev, 'stepup', 'cancel') === 1 && count(ev, 'save') === 0 && !existsSync(PA);
      return { pass, actual: `ok=${result.ok}, error="${result.error}", gõ sai=${count(ev, 'stepup', 'type')}, hủy=${count(ev, 'stepup', 'cancel')}, hộp Lưu=${count(ev, 'save')}, tệp=${existsSync(PA)}`, note: 'Hộp step-up KHÔNG giới hạn số lần thử (khác CredUI Install Admin: 3 lần); người dùng thử lại hoặc Hủy. Ghi nhận làm giới hạn của thiết kế hiện tại.' };
    }), ['BKX-Q00']);

  await runCase('BKX-Q03', 'Admin: step-up ĐÚNG → hộp Lưu native → mật khẩu hai lần → tệp khóa của công ty A',
    '{ok:true, keyId = keyId của kho A}; tệp tồn tại; khóa giải mã được và ký đúng manifest của A', async () => withApp('A', ADMIN('A'), async (page) => {
      const before = auditRows('A').length;
      const { result, ev } = await scenario({ stepup: [{ action: 'type', text: ADMIN('A').password }], save: [{ action: 'path', path: PA }], prompt: [{ action: 'type', text: PASSWORD }, { action: 'type', text: PASSWORD }] }, () => apiExport(page));
      const fresh = auditRows('A').slice(before);
      const info = existsSync(PA) ? inspectEnvelope(readFileSync(PA)) : { ok: false, problems: ['không có tệp'], envelope: null };
      let signs = false, same = false;
      if (info.ok) { const plain = decryptEnvelope(info.envelope, PASSWORD); SECRETS.add(plain.key); signs = keySignsManifest(plain.key, manifestOf('A')); same = plain.keyId === keyMeta('A').keyId; exported.A = { keyId: plain.keyId, key: plain.key }; }
      const logged = fresh.filter((r) => r.action === 'BACKUP_KEY_EXPORTED').length;
      const pass = result.ok === true && result.keyId === keyMeta('A').keyId && info.ok && signs && same && logged === 1 && unexpected(ev) === 0;
      return { pass, actual: `ok=${result.ok}, keyId trả về khớp kho A=${result.keyId === keyMeta('A').keyId}, cấu trúc tệp=${info.ok ? 'đạt' : info.problems.join(';')}, ký đúng manifest A=${signs}, audit BACKUP_KEY_EXPORTED=${logged}` };
    }), ['BKX-Q00']);

  for (const [id, user, password, role] of [['BKX-Q04', 'nhaplieu', 'Nhap-lieu-pass-1', 'entry'], ['BKX-Q05', 'xemthoi', 'Xem-thoi-pass-1', 'view']]) {
    await runCase(id, `Vai trò ${role} KHÔNG có quyền (config.paths = false): xuất khóa bị từ chối ngay ở trusted layer, không hiện hộp thoại nào, không tạo tệp`,
      '{ok:false, error:"Bạn không có quyền thực hiện thao tác này."}; 0 hộp thoại; audit PERMISSION_DENIED', async () => withApp('A', { user, password }, async (page) => {
        const target = path.join(outKeys, 'khoa-' + role + '.hakbackupkey');
        const before = auditRows('A').length;
        const { result, ev } = await scenario({ save: [{ action: 'path', path: target }], prompt: [{ action: 'type', text: PASSWORD }, { action: 'type', text: PASSWORD }], stepup: [{ action: 'cancel' }] }, () => apiExport(page), 2000);
        const denied = auditRows('A').slice(before).filter((r) => r.action === 'PERMISSION_DENIED' && r.permission === 'config.paths' && r.role === role).length;
        const pass = result.ok === false && result.error === 'Bạn không có quyền thực hiện thao tác này.' && ev.length === 0 && !existsSync(target) && denied === 1;
        return { pass, actual: `ok=${result.ok}, error="${result.error}", hộp thoại hiện ra=${ev.length}, tệp=${existsSync(target)}, audit từ chối (role=${role})=${denied}` };
      }), ['BKX-Q00']);
  }

  await runCase('BKX-Q06', 'A → B: xuất ở công ty B ra khóa của B, KHÔNG phải khóa của A (admin B, step-up thật)',
    'keyId tệp B = keyId kho B ≠ keyId A; khóa B ký manifest B và KHÔNG ký manifest A; khóa A không ký manifest B', async () => withApp('B', ADMIN('B'), async (page) => {
      const { result, ev } = await scenario({ stepup: [{ action: 'type', text: ADMIN('B').password }], save: [{ action: 'path', path: PB }], prompt: [{ action: 'type', text: PASSWORD }, { action: 'type', text: PASSWORD }] }, () => apiExport(page));
      const info = existsSync(PB) ? inspectEnvelope(readFileSync(PB)) : { ok: false, problems: ['không có tệp'], envelope: null };
      if (!info.ok) return { pass: false, actual: `ok=${result.ok}, error=${result.error}, tệp: ${info.problems.join(';')}` };
      const plain = decryptEnvelope(info.envelope, PASSWORD); SECRETS.add(plain.key);
      const [mA, mB] = [manifestOf('A'), manifestOf('B')];
      const checks = {
        'keyId tệp = kho B': plain.keyId === keyMeta('B').keyId,
        'keyId tệp ≠ keyId A': plain.keyId !== keyMeta('A').keyId,
        'khóa tệp ký manifest B': keySignsManifest(plain.key, mB),
        'khóa tệp KHÔNG ký manifest A': !keySignsManifest(plain.key, mA),
        'khóa A (đã xuất ở Q03) KHÔNG ký manifest B': exported.A ? !keySignsManifest(exported.A.key, mB) : false,
      };
      return { pass: result.ok === true && Object.values(checks).every(Boolean) && unexpected(ev) === 0, actual: 'ok=' + result.ok + '; ' + Object.entries(checks).map(([k, v]) => k + '=' + v).join('; '), note: 'A → B bằng mở lần lượt hai hồ sơ (--hak-workspace) trên cùng bản cài, không đổi công ty trong cùng tiến trình.' };
    }), ['BKX-Q00', 'BKX-Q03']);

  await runCase('BKX-Q07', 'Khóa công ty khác bị từ chối khi khôi phục: nhập khóa của A vào kho B (đã xóa khóa B) rồi khôi phục bản sao lưu của B → không được chấp nhận',
    'Khôi phục bản sao lưu của B với khóa A (xác thực quản trị bản cài bị từ chối): ok=false (không verified)', async () => {
      const keyFileB = path.join(docs, 'B', 'backup-provenance.key');
      rmSync(keyFileB, { force: true });
      const fileA = PA;
      return withApp('B', { ...ADMIN('B'), installAuth: 'deny' }, async (page) => {
        control({ stepup: [{ action: 'type', text: ADMIN('B').password }], open: [{ action: 'path', path: fileA }], prompt: [{ action: 'type', text: PASSWORD }] });
        await sleep(900);
        const imported = await page.evaluate(() => window.api.importBackupKey());
        await sleep(800);
        const name = readdirSync(path.join(tmp, 'sao-luu-B')).find((n) => /^BaoCaoNgay_Backup_.*\.json$/.test(n));
        control({ stepup: [{ action: 'type', text: ADMIN('B').password }], msgbox: [{ action: 'confirm' }, { action: 'confirm' }] });
        await sleep(900);
        const restored = await page.evaluate(async (n) => { const r = await window.api.readBackupFile(n); return { ok: r.ok, code: r.code, verified: r.verified }; }, name);
        const pass = imported.ok === true && keyMeta('B')?.keyId === exported.A.keyId && restored.ok === false && restored.verified !== true;
        return { pass, actual: `nhập khóa A vào kho B: ok=${imported.ok}; khôi phục bản sao lưu của B: ok=${restored.ok}, code=${restored.code}, verified=${restored.verified}`, note: 'Tệp khóa không gắn công ty (chỉ keyId): ứng dụng cho nhập khóa lạ vào kho chưa có khóa, nhưng bản sao lưu cũ của B (ký bằng khóa B) không được xác minh bằng khóa A.' };
      });
    }, ['BKX-Q03', 'BKX-Q06']);

  await runCase('BKX-Q08', 'Không rò rỉ: khóa thô và mật khẩu không có trong nhật ký app, audit của A/B, sự kiện robot',
    '0 chuỗi bí mật trong app-stdout-stderr.log, audit/*.jsonl của A và B, events robot', async () => {
      const files = [appLog, EVENTS];
      for (const k of ['A', 'B']) { const dir = path.join(docs, k, 'audit'); try { for (const f of readdirSync(dir)) files.push(path.join(dir, f)); } catch { /* chưa có */ } }
      const per = files.filter((f) => existsSync(f)).map((f) => ({ file: path.basename(f), leaked: leaks(readFileSync(f, 'utf8'), [...SECRETS]) }));
      per.push({ file: 'ket-qua(bộ nhớ)', leaked: leaks(JSON.stringify(results), [...SECRETS]) });
      return { pass: per.length >= 4 && per.every((r) => r.leaked === 0), actual: `đã quét ${per.length} tệp: ${per.map((r) => r.file + '=' + r.leaked).join(', ')}` };
    }, ['BKX-Q03']);
} catch (fatal) {
  results.fatal = scrub(String(fatal && fatal.stack || fatal)).slice(0, 2000);
  console.error('LỖI NGHIÊM TRỌNG: ' + results.fatal);
} finally {
  spawnSync('taskkill', ['/F', '/IM', path.basename(exe)], { stdio: 'ignore' });
  results.summary = { total: results.cases.length, pass: results.cases.filter((c) => c.verdict === 'PASS').length, fail: results.cases.filter((c) => c.verdict === 'FAIL').length, notRun: results.cases.filter((c) => c.verdict === 'NOT_RUN').length };
  results.meta.finishedAt = new Date().toISOString();
  checkpoint();
  rmSync(tmp, { recursive: true, force: true });   // xóa khóa/tệp thử
  console.log('TỔNG KẾT BKX-Q: ' + JSON.stringify(results.summary));
  process.exitCode = results.fatal || results.summary.fail || results.summary.notRun ? 1 : 0;
}
