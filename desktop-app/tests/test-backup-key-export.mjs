// Ca BKX: "Xuất khóa sao lưu" THẬT trên ứng dụng ĐÃ CÀI (Windows CI). Chạy bởi test-backup-key-export.ps1 (cài, kích hoạt, robot UI Automation nền bk-robot.ps1).
// Điều khiển: nút/IPC của giao diện qua cổng gỡ lỗi Chromium (như production-upgrade-data.mjs), hộp thoại native (CredUI, Lưu, Mở, Chọn thư mục, hỏi mật khẩu) do robot UIA.
// Quy tắc: KHÔNG in/ghi khóa sao lưu, mật khẩu, băm khóa. Chỉ metadata (kích thước, mã lỗi, thông điệp của app, PASS/FAIL). Khóa và dữ liệu là ngẫu nhiên của lần chạy, xóa cuối job.
// Mỗi ca ghi checkpoint JSON ngay sau khi xong; một ca lỗi không làm mất ca đã chạy; ca phụ thuộc ca trước bị lỗi thì ghi NOT_RUN kèm lý do.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { craftEnvelope, decryptEnvelope, inspectEnvelope, keySignsManifest, leaks } from './backup-key-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback = '') => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : fallback; };
const EXE = arg('exe'), PORT = Number(arg('port', '9333')), OUT = arg('out'), WORK = arg('work'), CONTROL = arg('control'), EVENTS = arg('events');
const SOURCE_SHA = arg('source-sha'), EXE_SHA = arg('exe-sha'), LABEL = arg('label', 'EXE production-mode đóng gói, khóa phát hành THỬ của CI (không phải giấy phép production thật)');
if (!EXE || !OUT || !WORK || !CONTROL || !EVENTS || !fs.existsSync(EXE)) { console.error('Thiếu tham số --exe/--out/--work/--control/--events hoặc không thấy EXE.'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const INSTALL_DIR = path.dirname(EXE);
const DATA = path.join(here, 'production-upgrade-data.mjs');
const { chromium } = createRequire(path.resolve('app/package.json'))('playwright');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rand = (n) => crypto.randomBytes(n).toString('hex');
const PASSWORD = 'Bk' + rand(8) + '-Zq9';          // mật khẩu bảo vệ khóa: ngẫu nhiên, chỉ sống trong lần chạy này
const SECRETS = new Set([PASSWORD]);                // mọi chuỗi bí mật đã biết: dùng để quét rò rỉ và che khỏi thông báo lỗi
const scrub = (text) => { let out = String(text); for (const secret of SECRETS) if (secret) out = out.split(secret).join('«che»'); return out; };
const step = (message) => console.log('[bkx ' + new Date().toISOString().slice(11, 19) + '] ' + scrub(message));

// ---------- kết quả + checkpoint ----------
const results = { meta: { sourceSha: SOURCE_SHA, exeSha256: EXE_SHA, evidenceLabel: LABEL, startedAt: new Date().toISOString(), runner: process.env.RUNNER_OS || process.platform }, cases: [] };
const outFile = path.join(OUT, 'ket-qua-bkx.json');
const checkpoint = () => { results.meta.updatedAt = new Date().toISOString(); fs.writeFileSync(outFile + '.tmp', scrub(JSON.stringify(results, null, 2)), 'utf8'); fs.renameSync(outFile + '.tmp', outFile); };
const failed = new Set();
async function runCase(id, title, expected, run, { needs = [] } = {}) {
  const started = Date.now();
  const entry = { id, title, expected, actual: '', verdict: 'FAIL', seconds: 0 };
  const blocked = needs.find((dep) => failed.has(dep));
  if (blocked) { entry.verdict = 'NOT_RUN'; entry.actual = 'Không chạy: phụ thuộc ' + blocked + ' không đạt.'; failed.add(id); }
  else {
    step(id + ' bắt đầu: ' + title);
    try {
      const outcome = await run();
      entry.verdict = outcome.pass ? 'PASS' : 'FAIL';
      entry.actual = outcome.actual;
      if (outcome.note) entry.note = outcome.note;
      if (!outcome.pass) failed.add(id);
    } catch (error) { entry.actual = 'Lỗi khi chạy ca: ' + String(error && error.message || error).slice(0, 600); failed.add(id); }
  }
  entry.seconds = Math.round((Date.now() - started) / 100) / 10;
  results.cases.push(entry);
  checkpoint();
  step(id + ' ' + entry.verdict + ' (' + entry.seconds + 's): ' + entry.actual.slice(0, 300));
}

// ---------- robot: tệp điều khiển và sự kiện ----------
let gen = 0;
function control(spec) {
  gen++;
  fs.writeFileSync(CONTROL + '.tmp', JSON.stringify({ gen, overwrite: 'yes', cred: [], save: [], open: [], folder: [], prompt: [], msgbox: [], ...spec }), 'utf8');
  fs.renameSync(CONTROL + '.tmp', CONTROL);
}
const events = () => {
  try { return fs.readFileSync(EVENTS, 'utf8').split('\n').filter(Boolean).map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter((e) => e && e.gen === gen && e.kind !== 'robot'); }
  catch { return []; }
};
const count = (list, kind, action) => list.filter((e) => e.kind === kind && (!action || e.action === action)).length;
const unexpected = (list) => list.filter((e) => e.action === 'unexpected' || e.action === 'stuck' || e.action === 'error' || e.action === 'no-edit' || e.action === 'no-password-box').length;
async function waitUntil(test, ms, label) {
  const end = Date.now() + ms; let next = Date.now() + 15000;
  while (Date.now() < end) {
    const value = await test();
    if (value) return value;
    await sleep(250);
    if (Date.now() > next) { step('... đang chờ ' + label); next += 15000; }
  }
  throw new Error('Quá hạn chờ ' + label);
}
async function scenario(spec, run, settle = 1500) {
  control(spec);
  await sleep(900);
  const result = await run();
  await sleep(settle);
  return { result, ev: events() };
}

// ---------- ứng dụng ----------
let appProcess = null, page = null, browser = null;
const appLog = path.join(WORK, 'app-stdout-stderr.log');
const psQuote = (text) => text.replace(/'/g, "''");
function stopApp() {
  try { browser?.close().catch(() => {}); } catch { /* đã ngắt */ }
  browser = null; page = null;
  const script = "$d=$env:HAK_APPDIR; function L{@(Get-Process -ErrorAction SilentlyContinue|Where-Object{$_.Path -and $_.Path.StartsWith($d,[StringComparison]::OrdinalIgnoreCase)})}; " +
    "foreach($p in L){if($p.MainWindowHandle -ne 0){[void]$p.CloseMainWindow()}}; $end=(Get-Date).AddSeconds(40); while((Get-Date) -lt $end -and (L).Count){Start-Sleep 1}; " +
    "if((L).Count){L|Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 2}";
  spawnSync('pwsh', ['-NoProfile', '-Command', script], { env: { ...process.env, HAK_APPDIR: INSTALL_DIR }, stdio: 'inherit', timeout: 90_000 });
  appProcess = null;
}
async function startApp() {
  stopApp();
  const fd = fs.openSync(appLog, 'a');
  appProcess = spawn(EXE, ['--hak-workspace=last', '--remote-debugging-port=' + PORT], { stdio: ['ignore', fd, fd], detached: false });
  const deadline = Date.now() + 120_000; let last = null;
  while (Date.now() < deadline) {
    try {
      browser = await chromium.connectOverCDP('http://127.0.0.1:' + PORT, { timeout: 5_000 });
      let pages = browser.contexts().flatMap((context) => context.pages());
      for (let i = 0; i < 60 && !pages.length; i++) { await sleep(1000); pages = browser.contexts().flatMap((context) => context.pages()); }
      page = pages.find((candidate) => /report\.html|index\.html/.test(candidate.url())) || pages[0];
      if (!page) throw new Error('Không có trang nào.');
      page.setDefaultTimeout(30_000);
      await page.waitForLoadState('domcontentloaded');
      await page.waitForFunction(() => !!(window.api && window.api.exportBackupKey), null, { timeout: 60_000 });
      step('ứng dụng đã mở (cổng ' + PORT + ')');
      return;
    } catch (error) { last = error; try { await browser?.close(); } catch { /* bỏ qua */ } browser = null; await sleep(1500); }
  }
  throw new Error('Không gắn được vào ứng dụng: ' + (last && last.message));
}
const withTimeout = (promise, ms, label) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('Quá hạn ' + label)), ms))]);
const apiExport = () => withTimeout(page.evaluate(() => window.api.exportBackupKey()), 240_000, 'xuất khóa');
const apiImport = () => withTimeout(page.evaluate(() => window.api.importBackupKey()), 240_000, 'nhập khóa');
const apiRestore = (name) => withTimeout(page.evaluate(async (n) => { const r = await window.api.readBackupFile(n); return { ok: r.ok, code: r.code, error: r.error, verified: r.verified, textLength: (r.text || '').length }; }, name), 240_000, 'khôi phục');
/** Bấm nút thật của giao diện và đọc dòng trạng thái giao diện hiển thị (dòng này chỉ có khi kết quả không phải "hủy"). */
async function clickAndStatus(selector, ms = 240_000) {
  await page.evaluate((sel) => { document.querySelector('#backupRestoreStatus').textContent = ''; setTimeout(() => document.querySelector(sel).click(), 50); }, selector);
  return waitUntil(async () => (await page.locator('#backupRestoreStatus').innerText().catch(() => '')).trim() || null, ms, 'dòng trạng thái sau khi bấm ' + selector);
}
async function runData(command, ...rest) {
  return new Promise((resolve) => {
    const child = spawn('node', [DATA, command, String(PORT), ...rest, '--fixtures'], { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    let text = '';
    child.stdout.on('data', (d) => { text += d; process.stdout.write(d); }); child.stderr.on('data', (d) => { text += d; process.stderr.write(d); });
    const timer = setTimeout(() => { child.kill(); resolve({ code: -1, text: text + '\n(quá hạn)' }); }, 300_000);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, text }); });
  });
}

// ---------- tệp / thư mục ----------
const sha256File = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function walkFind(roots, name, depth = 7) {
  const hits = [];
  const walk = (dir, level) => {
    if (level > depth) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isFile() && entry.name === name) hits.push(full);
      else if (entry.isDirectory() && !/^(node_modules|Temp|Cache|Code Cache|GPUCache|Microsoft|Packages)$/i.test(entry.name)) walk(full, level + 1);
    }
  };
  for (const root of roots) if (root && fs.existsSync(root)) walk(root, 0);
  return hits;
}
const SEARCH_ROOTS = [path.join(process.env.LOCALAPPDATA || '', 'HAK'), process.env.APPDATA, path.join(process.env.USERPROFILE || '', 'Documents')];
let keyFile = '';
const readKeyMeta = () => { try { return JSON.parse(fs.readFileSync(keyFile, 'utf8')); } catch { return null; } };
const auditDir = () => path.join(path.dirname(keyFile), 'audit');
function auditLines() {
  const dir = auditDir(); const rows = [];
  try { for (const file of fs.readdirSync(dir).filter((n) => /^audit-.*\.jsonl$/.test(n))) for (const line of fs.readFileSync(path.join(dir, file), 'utf8').split('\n').filter(Boolean)) { try { rows.push(JSON.parse(line)); } catch { /* dòng hỏng */ } } } catch { /* chưa có audit */ }
  return rows;
}
const auditHas = (rows, predicate) => rows.filter(predicate).length;
const outDir = path.join(WORK, 'khoa-xuat'); fs.mkdirSync(outDir, { recursive: true });
const listDir = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };

// ---------- biến dùng chung giữa ca ----------
const DENIED = 'Cần xác thực quản trị bản cài.';
let backupDir = '', backupName = '', manifest = null, exportedKey = '', exportedKeyId = '', exportedHex = '';
const folderDialogPath = path.join(WORK, 'sao-luu'); fs.mkdirSync(folderDialogPath, { recursive: true });

try {
  // ===== Chuẩn bị: dữ liệu + bản sao lưu thử (tạo khóa nguồn gốc của kho) =====
  let prep = false;
  await runCase('BKX-00', 'Chuẩn bị: mở app đã cài, chọn thư mục sao lưu, tạo bản sao lưu thử (sinh khóa nguồn gốc của kho)',
    'App mở được; có một bản sao lưu + manifest v2 có provenance; có tệp backup-provenance.key của kho', async () => {
      await startApp();
      control({ cred: ['answer', 'answer'], folder: [{ action: 'path', path: folderDialogPath }] });
      const seeded = await runData('seed');
      if (seeded.code !== 0) return { pass: false, actual: 'seed lỗi mã ' + seeded.code };
      await waitUntil(() => count(events(), 'folder', 'path') >= 1, 120_000, 'robot chọn thư mục sao lưu');
      await sleep(4000);
      const made = await runData('backup');
      if (made.code !== 0) return { pass: false, actual: 'backup lỗi mã ' + made.code };
      const uiFolder = await page.locator('#backupFolderPath').innerText().catch(() => '');
      const files = listDir(folderDialogPath).filter((n) => /^BaoCaoNgay_Backup_.*\.json$/.test(n));
      if (files.length < 1) return { pass: false, actual: `Không thấy tệp sao lưu trong thư mục đã chọn (UI="${uiFolder}", target="${folderDialogPath}"): ` + listDir(folderDialogPath).join(',') };
      backupDir = folderDialogPath; backupName = files[0];
      manifest = JSON.parse(fs.readFileSync(path.join(backupDir, backupName + '.manifest.json'), 'utf8'));
      const keys = walkFind(SEARCH_ROOTS, 'backup-provenance.key');
      if (keys.length !== 1) return { pass: false, actual: 'Cần đúng 1 tệp backup-provenance.key, thấy ' + keys.length };
      keyFile = keys[0];
      const meta = readKeyMeta();
      const ok = manifest.backupFormatVersion === 2 && manifest.provenance && manifest.provenance.keyId === meta.keyId;
      prep = ok;
      return { pass: ok, actual: `backupFormatVersion=${manifest.backupFormatVersion}, provenance.alg=${manifest.provenance?.alg}, keyId manifest ${manifest.provenance?.keyId === meta?.keyId ? '=' : '≠'} keyId của kho; tệp khóa kho ${fs.statSync(keyFile).size} byte (bảo vệ DPAPI)` };
    });
  if (!prep) failed.add('BKX-00');

  // ===== Nhóm A: quyền và xác thực bổ sung (Owner Matrix: config.paths, chế độ Một người sử dụng = INSTALL_AUTH = mật khẩu Windows qua CredUI) =====
  if (!failed.has('BKX-00')) { stopApp(); await startApp(); }
  let sinceAudit = auditLines();
  const newAudit = () => { const all = auditLines(); const fresh = all.slice(sinceAudit.length); sinceAudit = all; return fresh; };
  const PK = path.join(outDir, 'khoa-1.hakbackupkey');

  await runCase('BKX-01', 'Xác thực bổ sung bị HỦY (hộp thoại Windows Security: Cancel) → xuất bị từ chối, không hiện hộp thoại Lưu',
    `{ok:false, error:"${DENIED}"}; 1 hộp thoại CredUI; 0 hộp thoại Lưu; không có tệp; audit PERMISSION_DENIED/INSTALL_AUTH_FAILED`, async () => {
      newAudit();
      const { result, ev } = await scenario({ cred: ['cancel'], save: [{ action: 'path', path: PK }] }, apiExport);
      const fresh = newAudit();
      const denied = auditHas(fresh, (r) => r.action === 'PERMISSION_DENIED' && r.errorCode === 'INSTALL_AUTH_FAILED' && r.permission === 'config.paths');
      const pass = result.ok === false && result.error === DENIED && count(ev, 'cred', 'cancel') === 1 && count(ev, 'save') === 0 && !fs.existsSync(PK) && denied === 1 && unexpected(ev) === 0;
      return { pass, actual: `ok=${result.ok}, error="${result.error}", CredUI=${count(ev, 'cred')}, hộp Lưu=${count(ev, 'save')}, tệp=${fs.existsSync(PK)}, audit từ chối=${denied}` };
    }, { needs: ['BKX-00'] });

  await runCase('BKX-02', 'Xác thực bổ sung SAI mật khẩu Windows → bị từ chối sau đúng 3 lần thử (giới hạn thử của InstallAuth)',
    `{ok:false, error:"${DENIED}"}; đúng 3 hộp thoại CredUI (mỗi lần "wrong"); 0 hộp thoại Lưu; không có tệp`, async () => {
      newAudit();
      const { result, ev } = await scenario({ cred: ['wrong', 'wrong', 'wrong', 'wrong'], save: [{ action: 'path', path: PK }] }, apiExport, 4000);
      const fresh = newAudit();
      const denied = auditHas(fresh, (r) => r.action === 'PERMISSION_DENIED' && r.errorCode === 'INSTALL_AUTH_FAILED');
      const pass = result.ok === false && result.error === DENIED && count(ev, 'cred', 'wrong') === 3 && count(ev, 'cred') === 3 && count(ev, 'save') === 0 && !fs.existsSync(PK) && denied === 1;
      return { pass, actual: `ok=${result.ok}, error="${result.error}", số lần CredUI=${count(ev, 'cred')} (sai=${count(ev, 'cred', 'wrong')}), hộp Lưu=${count(ev, 'save')}, tệp=${fs.existsSync(PK)}, audit từ chối=${denied}` };
    }, { needs: ['BKX-00'] });

  await runCase('BKX-03', 'Xác thực ĐÚNG (người có quyền) rồi HỦY hộp thoại Lưu native → {ok:true,canceled:true}, không hỏi mật khẩu, không tạo tệp',
    '{ok:true,canceled:true}; 1 CredUI answer; 1 hộp Lưu bị hủy; 0 hộp mật khẩu; không tệp; audit SENSITIVE_OPERATION_AUTHORIZED, không BACKUP_KEY_EXPORTED', async () => {
      newAudit();
      const { result, ev } = await scenario({ cred: ['answer'], save: [{ action: 'cancel' }] }, apiExport);
      const fresh = newAudit();
      const authorized = auditHas(fresh, (r) => r.action === 'SENSITIVE_OPERATION_AUTHORIZED' && r.permission === 'config.paths');
      const exported = auditHas(fresh, (r) => r.action === 'BACKUP_KEY_EXPORTED');
      const pass = result.ok === true && result.canceled === true && count(ev, 'cred', 'answer') === 1 && count(ev, 'save', 'cancel') === 1 && count(ev, 'prompt') === 0 && listDir(outDir).length === 0 && authorized === 1 && exported === 0 && unexpected(ev) === 0;
      return { pass, actual: `ok=${result.ok}, canceled=${result.canceled}, CredUI=${count(ev, 'cred')}, hộp Lưu hủy=${count(ev, 'save', 'cancel')}, hộp mật khẩu=${count(ev, 'prompt')}, tệp trong thư mục đích=${listDir(outDir).length}, audit đã cấp quyền=${authorized}, audit đã xuất=${exported}` };
    }, { needs: ['BKX-00'] });

  await runCase('BKX-04', 'Hủy ở hộp mật khẩu (sau khi đã chọn nơi lưu) → {ok:true,canceled:true}, không tạo tệp',
    '{ok:true,canceled:true}; 1 hộp Lưu (path); 1 hộp mật khẩu bị hủy; tệp đích không tồn tại; không BACKUP_KEY_EXPORTED', async () => {
      newAudit();
      const { result, ev } = await scenario({ cred: ['answer'], save: [{ action: 'path', path: PK }], prompt: [{ action: 'cancel' }] }, apiExport);
      const exported = auditHas(newAudit(), (r) => r.action === 'BACKUP_KEY_EXPORTED');
      const pass = result.ok === true && result.canceled === true && count(ev, 'save', 'path') === 1 && count(ev, 'prompt', 'cancel') === 1 && !fs.existsSync(PK) && listDir(outDir).length === 0 && exported === 0 && unexpected(ev) === 0;
      return { pass, actual: `ok=${result.ok}, canceled=${result.canceled}, hộp mật khẩu=${count(ev, 'prompt')}, tệp tồn tại=${fs.existsSync(PK)}, thư mục đích còn ${listDir(outDir).length} mục` };
    }, { needs: ['BKX-00'] });

  await runCase('BKX-05', 'Hai mật khẩu KHÔNG khớp → lỗi rõ, không tạo tệp',
    '{ok:false, error:"Hai mật khẩu không khớp."}; 2 hộp mật khẩu; tệp đích không tồn tại', async () => {
      const other = 'Kh' + rand(8) + '-Zq8'; SECRETS.add(other);
      const { result, ev } = await scenario({ cred: ['answer'], save: [{ action: 'path', path: PK }], prompt: [{ action: 'type', text: PASSWORD }, { action: 'type', text: other }] }, apiExport);
      const pass = result.ok === false && result.error === 'Hai mật khẩu không khớp.' && count(ev, 'prompt') === 2 && !fs.existsSync(PK) && listDir(outDir).length === 0 && unexpected(ev) === 0;
      return { pass, actual: `ok=${result.ok}, error="${result.error}", hộp mật khẩu=${count(ev, 'prompt')}, tệp tồn tại=${fs.existsSync(PK)}` };
    }, { needs: ['BKX-00'] });

  await runCase('BKX-06', 'Mật khẩu quá ngắn (11 ký tự, hai lần giống nhau) → INVALID_PASSWORD, không tạo tệp',
    '{ok:false, code:"INVALID_PASSWORD", error:"Mật khẩu bảo vệ khóa cần ít nhất 12 ký tự."}; tệp đích không tồn tại', async () => {
      const short = 'Ab1-' + rand(4).slice(0, 7); SECRETS.add(short);
      const { result, ev } = await scenario({ cred: ['answer'], save: [{ action: 'path', path: PK }], prompt: [{ action: 'type', text: short }, { action: 'type', text: short }] }, apiExport);
      const pass = short.length === 11 && result.ok === false && result.code === 'INVALID_PASSWORD' && result.error === 'Mật khẩu bảo vệ khóa cần ít nhất 12 ký tự.' && !fs.existsSync(PK) && listDir(outDir).length === 0 && unexpected(ev) === 0;
      return { pass, actual: `độ dài mật khẩu=${short.length}, ok=${result.ok}, code=${result.code}, error="${result.error}", tệp tồn tại=${fs.existsSync(PK)}` };
    }, { needs: ['BKX-00'] });

  await runCase('BKX-07', 'XUẤT THÀNH CÔNG bằng nút "Xuất khóa" thật: xác thực đúng → hộp Lưu native chọn đường dẫn → mật khẩu hai lần → tệp .hakbackupkey',
    'Dòng trạng thái giao diện "Đã lưu tệp khóa sao lưu (mã hóa bằng mật khẩu)."; tệp tồn tại; audit BACKUP_KEY_EXPORTED = 1', async () => {
      newAudit();
      control({ cred: ['answer'], save: [{ action: 'path', path: PK }], prompt: [{ action: 'type', text: PASSWORD }, { action: 'type', text: PASSWORD }] });
      await sleep(900);
      const status = await clickAndStatus('#btnExportBackupKey');
      await sleep(1000);
      const ev = events();
      const exported = auditHas(newAudit(), (r) => r.action === 'BACKUP_KEY_EXPORTED' && r.result === 'OK');
      const exists = fs.existsSync(PK);
      const pass = status === 'Đã lưu tệp khóa sao lưu (mã hóa bằng mật khẩu).' && exists && count(ev, 'save', 'path') === 1 && count(ev, 'prompt') === 2 && exported === 1 && unexpected(ev) === 0;
      return { pass, actual: `trạng thái giao diện="${status}", tệp tồn tại=${exists}${exists ? ' (' + fs.statSync(PK).size + ' byte)' : ''}, hộp mật khẩu=${count(ev, 'prompt')}, audit BACKUP_KEY_EXPORTED=${exported}`, note: 'Nút giao diện thật (click) + hộp thoại native thật qua UIA' };
    }, { needs: ['BKX-00'] });

  await runCase('BKX-08', 'Tệp khóa đúng định dạng: JSON hak-backup-provenance-key-v1 {format,keyId,salt16,iv12,tag16,data}; keyId khớp khóa của kho; không chứa khóa thô',
    'Không có vấn đề cấu trúc; keyId = keyId của kho = keyId của manifest; kích thước các trường đúng', async () => {
      const raw = fs.readFileSync(PK);
      const info = inspectEnvelope(raw);
      const meta = readKeyMeta();
      const sameKey = info.envelope && meta && info.envelope.keyId === meta.keyId && meta.keyId === manifest.provenance.keyId;
      exportedKeyId = info.envelope ? info.envelope.keyId : '';
      const pass = info.ok && sameKey;
      return { pass, actual: `vấn đề cấu trúc=[${info.problems.join('; ')}], kích thước byte=${JSON.stringify(info.sizes)}, keyId khớp kho/manifest=${!!sameKey}` };
    }, { needs: ['BKX-07'] });

  await runCase('BKX-09', 'Khóa xuất ra là KHÓA THẬT của kho: giải mã bằng mật khẩu → khóa ký đúng manifest của bản sao lưu thử (HMAC trùng); tệp không chứa mật khẩu/khóa thô',
    'Giải mã thành công; keySignsManifest = true; 0 chuỗi bí mật lộ trong tệp', async () => {
      const raw = fs.readFileSync(PK);
      const plain = decryptEnvelope(inspectEnvelope(raw).envelope, PASSWORD);
      exportedHex = plain.key; SECRETS.add(plain.key);
      const signs = keySignsManifest(plain.key, manifest);
      const leaked = leaks(raw.toString('utf8'), [plain.key, PASSWORD]);
      return { pass: plain.keyId === exportedKeyId && signs && leaked === 0, actual: `giải mã=OK, keyId khớp=${plain.keyId === exportedKeyId}, khóa ký đúng manifest bản sao lưu thử=${signs}, chuỗi bí mật lộ trong tệp=${leaked}` };
    }, { needs: ['BKX-08'] });

  await runCase('BKX-10', 'Khóa/tệp sai bị từ chối: sai mật khẩu, sửa tag, sửa data, sửa keyId (AAD), cắt cụt tệp đều KHÔNG giải mã được',
    'Cả 5 phép thử ném lỗi xác thực/định dạng', async () => {
      const raw = fs.readFileSync(PK);
      const env = inspectEnvelope(raw).envelope;
      const flip = (b64) => Buffer.from(b64, 'base64').map((b, i) => (i === 0 ? b ^ 1 : b)).toString('base64');
      const tries = {
        'sai mật khẩu': () => decryptEnvelope(env, PASSWORD + 'x'),
        'sửa tag': () => decryptEnvelope({ ...env, tag: flip(env.tag) }, PASSWORD),
        'sửa data': () => decryptEnvelope({ ...env, data: flip(env.data) }, PASSWORD),
        'sửa keyId': () => decryptEnvelope({ ...env, keyId: '0'.repeat(32) }, PASSWORD),
      };
      const rejected = Object.entries(tries).map(([name, fn]) => { try { fn(); return name + ': ĐƯỢC CHẤP NHẬN'; } catch { return name + ': từ chối'; } });
      const truncated = inspectEnvelope(raw.subarray(0, raw.length - 20));
      rejected.push('cắt cụt: ' + (truncated.ok ? 'ĐƯỢC CHẤP NHẬN' : 'từ chối'));
      return { pass: rejected.every((r) => /từ chối$/.test(r)), actual: rejected.join('; ') };
    }, { needs: ['BKX-08'] });

  await runCase('BKX-11', 'Chọn đúng tệp ĐÃ CÓ (hộp Lưu hỏi ghi đè → đồng ý) → app KHÔNG ghi đè, báo rõ, tệp cũ nguyên vẹn',
    '{ok:false, code:"WRITE_FAILED", error:"Tệp đích đã tồn tại, không ghi đè."}; nội dung tệp không đổi', async () => {
      const before = sha256File(PK);
      const { result, ev } = await scenario({ cred: ['answer'], overwrite: 'yes', save: [{ action: 'path', path: PK }], prompt: [{ action: 'type', text: PASSWORD }, { action: 'type', text: PASSWORD }] }, apiExport);
      const unchanged = sha256File(PK) === before;
      const pass = result.ok === false && result.code === 'WRITE_FAILED' && result.error === 'Tệp đích đã tồn tại, không ghi đè.' && unchanged && listDir(outDir).filter((n) => /\.tmp-/.test(n)).length === 0;
      return { pass, actual: `ok=${result.ok}, code=${result.code}, error="${result.error}", tệp cũ nguyên vẹn=${unchanged}, hộp xác nhận ghi đè của Windows=${count(ev, 'save', 'confirm-overwrite')}, tệp tạm còn lại=${listDir(outDir).filter((n) => /\.tmp-/.test(n)).length}` };
    }, { needs: ['BKX-07'] });

  const sabotageRun = async (label, subdir, sabotage, restore) => {
    const dir = path.join(WORK, subdir); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, 'khoa-loi.hakbackupkey');
    const gate = path.join(WORK, 'gate-' + subdir);
    fs.rmSync(gate, { force: true });
    control({ cred: ['answer'], save: [{ action: 'path', path: target }], prompt: [{ action: 'type', text: PASSWORD, gate }, { action: 'type', text: PASSWORD }] });
    await sleep(900);
    const pending = apiExport();
    try {
      await waitUntil(() => count(events(), 'prompt', 'type') >= 1, 120_000, 'hộp mật khẩu đầu tiên (' + label + ')');
      sabotage(dir);                  // hộp Lưu đã trả đường dẫn; phá thư mục đích TRƯỚC khi app ghi
      fs.writeFileSync(gate, '1');
    } catch (error) { fs.writeFileSync(gate, '1'); await pending.catch(() => {}); restore(dir); throw error; }
    const result = await pending;
    await sleep(1000);
    restore(dir);
    return { result, ev: events(), dir, target };
  };
  const denyAcl = (dir) => { const r = spawnSync('icacls', [dir, '/deny', (process.env.USERNAME || 'runneradmin') + ':(OI)(CI)(WD,AD)'], { encoding: 'utf8' }); if (r.status !== 0) throw new Error('icacls /deny lỗi: ' + r.stdout + r.stderr); };
  const allowAcl = (dir) => { spawnSync('icacls', [dir, '/remove:d', process.env.USERNAME || 'runneradmin'], { encoding: 'utf8' }); };

  await runCase('BKX-12', 'Lỗi ghi: thư mục đích bị CẤM GHI (ACL deny, mô phỏng ổ/thư mục chỉ đọc) sau khi chọn nơi lưu → báo rõ WRITE_FAILED, không để tệp cụt/tệp tạm',
    '{ok:false, code:"WRITE_FAILED", error bắt đầu "Không ghi được tệp khóa:"}; không có tệp đích; không có tệp *.tmp-*', async () => {
      const { result, dir, target } = await sabotageRun('ACL', 'ghi-loi-acl', denyAcl, allowAcl);
      const left = listDir(dir);
      const pass = result.ok === false && result.code === 'WRITE_FAILED' && /^Không ghi được tệp khóa: /.test(result.error || '') && !fs.existsSync(target) && left.length === 0;
      return { pass, actual: `ok=${result.ok}, code=${result.code}, error="${(result.error || '').slice(0, 160)}", tệp đích tồn tại=${fs.existsSync(target)}, mục còn lại trong thư mục=${left.length}` };
    }, { needs: ['BKX-07'] });

  await runCase('BKX-13', 'Lỗi ghi: đường dẫn KHÔNG CÒN TỒN TẠI (thư mục bị xóa/ổ rút giữa lúc nhập mật khẩu) → báo rõ WRITE_FAILED, không tệp cụt',
    '{ok:false, code:"WRITE_FAILED", error bắt đầu "Không ghi được tệp khóa:"}; không có tệp đích tại bất kỳ đâu', async () => {
      const { result, dir, target } = await sabotageRun('xóa thư mục', 'ghi-loi-xoa', (d) => fs.rmSync(d, { recursive: true, force: true }), () => {});
      const pass = result.ok === false && result.code === 'WRITE_FAILED' && /^Không ghi được tệp khóa: /.test(result.error || '') && !fs.existsSync(target) && !fs.existsSync(dir);
      return { pass, actual: `ok=${result.ok}, code=${result.code}, error="${(result.error || '').slice(0, 160)}", thư mục tồn tại lại=${fs.existsSync(dir)}, tệp đích tồn tại=${fs.existsSync(target)}` };
    }, { needs: ['BKX-07'] });

  await runCase('BKX-14', 'Gõ đường dẫn KHÔNG HỢP LỆ ngay trong hộp Lưu native (ổ/thư mục không có) → hộp thoại Windows chặn, không trả về đường dẫn; hủy → không có tệp',
    'Windows báo lỗi (hộp con) ≥1 lần; sau đó hủy → {ok:true,canceled:true}; không hộp mật khẩu; không có tệp', async () => {
      const { result, ev } = await scenario({ cred: ['answer'], save: [{ action: 'invalid' }] }, apiExport, 2500);
      const pass = result.ok === true && result.canceled === true && count(ev, 'save', 'nested-message') >= 1 && count(ev, 'prompt') === 0 && listDir(outDir).filter((n) => n !== 'khoa-1.hakbackupkey').length === 0;
      return { pass, actual: `ok=${result.ok}, canceled=${result.canceled}, hộp con báo lỗi của Windows=${count(ev, 'save', 'nested-message')}, hộp mật khẩu=${count(ev, 'prompt')}` };
    }, { needs: ['BKX-07'] });

  // ===== Nhóm B: khóa vừa xuất DÙNG ĐƯỢC để khôi phục; khóa sai/không có thì bị từ chối =====
  const restoreSpec = (cred) => ({ cred, msgbox: [{ action: 'confirm' }, { action: 'confirm' }] });
  const restartApp = async () => { stopApp(); await startApp(); sinceAudit = auditLines(); };

  await runCase('BKX-15', 'Đối chứng: khôi phục bản sao lưu thử khi kho CÒN khóa → được chấp nhận (verified), chỉ 1 lần xác thực (quyền khôi phục)',
    '{ok:true, verified:true}; 1 CredUI; audit RESTORE_VERIFIED', async () => {
      await restartApp();
      const { result, ev } = await scenario(restoreSpec(['answer', 'cancel']), () => apiRestore(backupName));
      const fresh = newAudit();
      const verified = auditHas(fresh, (r) => r.action === 'RESTORE_VERIFIED');
      const pass = result.ok === true && result.verified === true && count(ev, 'cred') === 1 && verified === 1;
      return { pass, actual: `ok=${result.ok}, verified=${result.verified}, CredUI=${count(ev, 'cred')}, audit RESTORE_VERIFIED=${verified}, hộp xác nhận thay thế=${count(ev, 'msgbox')}` };
    }, { needs: ['BKX-00'] });

  let keyMissing = false;
  await runCase('BKX-16', 'Mô phỏng MÁY KHÁC/mất khóa (xóa khóa của kho): xuất khóa khi kho chưa có khóa → KEY_UNAVAILABLE, không tạo tệp',
    '{ok:false, code:"KEY_UNAVAILABLE", error:"Kho dữ liệu này chưa có khóa nguồn gốc hợp lệ để xuất."}; không có tệp', async () => {
      await restartApp();
      fs.rmSync(keyFile, { force: true }); keyMissing = !fs.existsSync(keyFile);
      const target = path.join(outDir, 'khoa-thieu.hakbackupkey');
      const { result, ev } = await scenario({ cred: ['answer'], save: [{ action: 'path', path: target }], prompt: [{ action: 'type', text: PASSWORD }, { action: 'type', text: PASSWORD }] }, apiExport);
      const pass = keyMissing && result.ok === false && result.code === 'KEY_UNAVAILABLE' && result.error === 'Kho dữ liệu này chưa có khóa nguồn gốc hợp lệ để xuất.' && !fs.existsSync(target) && unexpected(ev) === 0;
      return { pass, actual: `khóa kho đã xóa=${keyMissing}, ok=${result.ok}, code=${result.code}, error="${result.error}", tệp tồn tại=${fs.existsSync(target)}` };
    }, { needs: ['BKX-07'] });

  await runCase('BKX-17', 'Không có khóa: khôi phục bản sao lưu thử bị TỪ CHỐI (không chứng minh được nguồn gốc; quyền khôi phục đã xác thực nhưng xác thực "nguồn ngoài" bị hủy)',
    '{ok:false}, code AUTH_REQUIRED (hoặc ORIGIN_UNVERIFIED nếu kho không có databaseId), không verified', async () => {
      await restartApp();
      const { result, ev } = await scenario(restoreSpec(['answer', 'cancel']), () => apiRestore(backupName));
      const fresh = newAudit();
      const rejected = auditHas(fresh, (r) => r.action === 'RESTORE_REJECTED');
      const pass = result.ok === false && ['AUTH_REQUIRED', 'ORIGIN_UNVERIFIED'].includes(result.code) && result.verified !== true && rejected >= 1;
      return { pass, actual: `ok=${result.ok}, code=${result.code}, error="${(result.error || '').slice(0, 140)}", CredUI=${count(ev, 'cred')}, audit RESTORE_REJECTED=${rejected}` };
    }, { needs: ['BKX-16'] });

  const importAndStatus = async (file, passwordUsed) => {
    control({ cred: ['answer'], open: [{ action: 'path', path: file }], prompt: [{ action: 'type', text: passwordUsed }] });
    await sleep(900);
    const status = await clickAndStatus('#btnImportBackupKey');
    await sleep(800);
    return { status, ev: events() };
  };

  await runCase('BKX-18', 'Nhập khóa với SAI MẬT KHẨU → từ chối, kho vẫn không có khóa',
    'Trạng thái "Mật khẩu sai hoặc tệp khóa đã bị sửa."; không có backup-provenance.key', async () => {
      await restartApp();
      const { status, ev } = await importAndStatus(PK, 'Sai' + rand(8) + '-Qq1');
      const pass = status === 'Mật khẩu sai hoặc tệp khóa đã bị sửa.' && !fs.existsSync(keyFile) && count(ev, 'open', 'path') === 1;
      return { pass, actual: `trạng thái="${status}", kho có khóa=${fs.existsSync(keyFile)}` };
    }, { needs: ['BKX-16'] });

  await runCase('BKX-19', 'Nhập tệp khóa BỊ SỬA (đúng mật khẩu) → từ chối, kho vẫn không có khóa',
    'Trạng thái "Mật khẩu sai hoặc tệp khóa đã bị sửa."; không có backup-provenance.key', async () => {
      const bad = path.join(outDir, 'khoa-sua.hakbackupkey');
      const env = inspectEnvelope(fs.readFileSync(PK)).envelope;
      env.data = Buffer.from(env.data, 'base64').map((b, i) => (i === 3 ? b ^ 1 : b)).toString('base64');
      fs.writeFileSync(bad, JSON.stringify(env));
      const { status } = await importAndStatus(bad, PASSWORD);
      const pass = status === 'Mật khẩu sai hoặc tệp khóa đã bị sửa.' && !fs.existsSync(keyFile);
      return { pass, actual: `trạng thái="${status}", kho có khóa=${fs.existsSync(keyFile)}` };
    }, { needs: ['BKX-16'] });

  await runCase('BKX-20', 'KHÓA SAI (khóa ngẫu nhiên khác, đóng vai khóa của công ty khác) được nhập rồi khôi phục bản sao lưu thử → bị TỪ CHỐI',
    'Nhập: "Đã nhập khóa sao lưu."; khôi phục: {ok:false}, code AUTH_REQUIRED/ORIGIN_UNVERIFIED, không verified', async () => {
      const foreign = craftEnvelope(PASSWORD);
      const file = path.join(outDir, 'khoa-cong-ty-khac.hakbackupkey'); fs.writeFileSync(file, foreign.buffer);
      const { status } = await importAndStatus(file, PASSWORD);
      const imported = status === 'Đã nhập khóa sao lưu.' && readKeyMeta()?.keyId === foreign.keyId;
      await restartApp();
      const { result, ev } = await scenario(restoreSpec(['answer', 'cancel']), () => apiRestore(backupName));
      fs.rmSync(keyFile, { force: true });   // trả kho về trạng thái "chưa có khóa" cho ca sau
      const pass = imported && result.ok === false && ['AUTH_REQUIRED', 'ORIGIN_UNVERIFIED'].includes(result.code) && result.verified !== true;
      return { pass, actual: `nhập="${status}", keyId kho = keyId khóa lạ=${imported}; khôi phục: ok=${result.ok}, code=${result.code}, CredUI=${count(ev, 'cred')}`, note: 'Ứng dụng KHÔNG gắn khóa với công ty trong tệp khóa (chỉ keyId): khóa lạ nhập được vào kho chưa có khóa; bản sao lưu cũ vẫn bị từ chối vì keyId không khớp.' };
    }, { needs: ['BKX-16'] });

  await runCase('BKX-21', 'Nhập ĐÚNG khóa vừa xuất (đúng mật khẩu) → kho có lại khóa với đúng keyId',
    'Trạng thái "Đã nhập khóa sao lưu."; keyId của kho = keyId của tệp khóa đã xuất', async () => {
      await restartApp();
      const { status } = await importAndStatus(PK, PASSWORD);
      const meta = readKeyMeta();
      const pass = status === 'Đã nhập khóa sao lưu.' && meta && meta.keyId === exportedKeyId;
      return { pass, actual: `trạng thái="${status}", kho có khóa=${!!meta}, keyId khớp khóa đã xuất=${!!meta && meta.keyId === exportedKeyId}` };
    }, { needs: ['BKX-16', 'BKX-08'] });

  await runCase('BKX-22', 'KHÓA VỪA XUẤT DÙNG ĐƯỢC: sau khi nhập, khôi phục bản sao lưu thử → được chấp nhận (verified), KHÔNG cần xác thực "nguồn ngoài", audit không có RESTORE_FOREIGN_ORIGIN_AUTHORIZED',
    '{ok:true, verified:true}; 1 CredUI; audit RESTORE_VERIFIED=1; RESTORE_FOREIGN_ORIGIN_AUTHORIZED=0', async () => {
      await restartApp();
      const { result, ev } = await scenario(restoreSpec(['answer', 'cancel']), () => apiRestore(backupName));
      const fresh = newAudit();
      const verified = auditHas(fresh, (r) => r.action === 'RESTORE_VERIFIED');
      const foreign = auditHas(fresh, (r) => r.action === 'RESTORE_FOREIGN_ORIGIN_AUTHORIZED');
      const pass = result.ok === true && result.verified === true && count(ev, 'cred') === 1 && verified === 1 && foreign === 0;
      return { pass, actual: `ok=${result.ok}, verified=${result.verified}, CredUI=${count(ev, 'cred')}, audit RESTORE_VERIFIED=${verified}, FOREIGN=${foreign}` };
    }, { needs: ['BKX-21', 'BKX-15'] });

  await runCase('BKX-23', 'Nhập khóa khi kho ĐÃ CÓ khóa → KEY_EXISTS (không bao giờ thay khóa đang có)',
    'Trạng thái giao diện chứa "đã có khóa nguồn gốc nên không nhập khóa khác"; keyId kho không đổi', async () => {
      const before = readKeyMeta()?.keyId;
      await restartApp();
      const { status } = await importAndStatus(PK, PASSWORD);
      const pass = /đã có khóa nguồn gốc nên không nhập khóa khác/.test(status) && readKeyMeta()?.keyId === before;
      return { pass, actual: `trạng thái="${status.slice(0, 140)}", keyId kho không đổi=${readKeyMeta()?.keyId === before}` };
    }, { needs: ['BKX-21'] });

  // ===== Nhóm C: không lộ khóa; không có đường tắt/hook QA trong EXE production =====
  await runCase('BKX-24', 'Không rò rỉ: khóa thô và mật khẩu không xuất hiện trong nhật ký app, audit, sự kiện robot, kết quả ca',
    '0 chuỗi bí mật trong app-stdout-stderr.log, audit/*.jsonl, events robot, ket-qua-bkx.json', async () => {
      const files = [appLog, EVENTS, ...listDir(auditDir()).filter((n) => /\.jsonl$/.test(n)).map((n) => path.join(auditDir(), n))];
      const per = files.filter((f) => fs.existsSync(f)).map((f) => ({ file: path.basename(f), leaked: leaks(fs.readFileSync(f, 'utf8'), [...SECRETS].filter((s) => s !== '«che»')) }));
      per.push({ file: 'ket-qua-bkx(bộ nhớ, trước khi che)', leaked: leaks(JSON.stringify(results), [...SECRETS]) });
      const total = per.reduce((n, r) => n + r.leaked, 0);
      return { pass: per.length >= 4 && total === 0, actual: `đã quét ${per.length} tệp: ${per.map((r) => r.file + '=' + r.leaked).join(', ')}` };
    }, { needs: ['BKX-09'] });

  await runCase('BKX-25', 'EXE đã cài là bản production-mode: helper không có lệnh QA (mã 2 = Usage); không có cổng/hook thử trong sản phẩm',
    'HAK-License.exe login-qa / prepare-install-qa / install-auth-credential-qa đều thoát mã 2', async () => {
      const helper = path.join(INSTALL_DIR, 'HAK-License.exe');
      if (!fs.existsSync(helper)) return { pass: false, actual: 'Không thấy HAK-License.exe ở ' + INSTALL_DIR };
      const codes = [['login-qa', 'u', 'p'], ['prepare-install-qa', 'x'], ['install-auth-credential-qa', 'a', 'b', 'c']].map((a) => ({ command: a[0], code: spawnSync(helper, a, { encoding: 'utf8', timeout: 30_000 }).status }));
      return { pass: codes.every((c) => c.code === 2), actual: codes.map((c) => c.command + '→' + c.code).join(', ') + '; robot UIA là công cụ ngoài, không nằm trong sản phẩm' };
    });
} catch (fatal) {
  results.fatal = scrub(String(fatal && fatal.stack || fatal)).slice(0, 2000);
  console.error('LỖI NGHIÊM TRỌNG: ' + results.fatal);
} finally {
  try { stopApp(); } catch { /* đã dừng */ }
  // Xóa mọi khóa/dữ liệu bí mật của lần chạy.
  fs.rmSync(outDir, { recursive: true, force: true });
  const done = results.cases.length;
  const pass = results.cases.filter((c) => c.verdict === 'PASS').length;
  results.summary = { total: done, pass, fail: results.cases.filter((c) => c.verdict === 'FAIL').length, notRun: results.cases.filter((c) => c.verdict === 'NOT_RUN').length };
  results.meta.finishedAt = new Date().toISOString();
  checkpoint();
  console.log('TỔNG KẾT BKX: ' + JSON.stringify(results.summary));
  process.exitCode = results.fatal || results.summary.fail || results.summary.notRun ? 1 : 0;
}
