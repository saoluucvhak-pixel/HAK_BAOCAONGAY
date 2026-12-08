// Kiểm tra công cụ HTML OFFLINE cho người cấp phép: tương thích chéo với CLI/thư viện Node và không gọi mạng.
// Chạy HTML THẬT bằng Playwright Chromium. Dữ liệu hoàn toàn GIẢ.
// Chạy: node desktop-app/tests/exchange/test-html-compat.mjs     (đặt HAK_REQUIRE_BROWSER=1 để coi thiếu trình duyệt là LỖI)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import * as X from './exchange.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.join(here, 'hak-owner-exchange.html');
const html = fs.readFileSync(htmlPath, 'utf8');
let pass = 0, failN = 0;
async function t(name, fn) { try { await fn(); pass++; console.log(`  ok   ${name}`); } catch (e) { failN++; console.log(`  FAIL ${name}: ${e.message}`); } }
console.log('Kiểm thử công cụ HTML offline cho người cấp phép');

// ---- Kiểm tĩnh: không tài nguyên ngoài, không API mạng ----
await t('HTML tĩnh: không URL ngoài, không fetch/XHR/WebSocket/import/script src, có CSP chặn kết nối', () => {
  assert.ok(!/https?:\/\//i.test(html.replace(/<!--[\s\S]*?-->/g, '')), 'không được có URL http(s)');
  for (const bad of [/\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /EventSource/, /sendBeacon/, /<script[^>]+\bsrc=/i, /<link[^>]+href=/i, /<img[^>]+src=["']?(?!data:)/i, /\bimport\s*\(/, /importScripts/, /localStorage|sessionStorage|indexedDB|document\.cookie/, /console\./, /<iframe/i]) {
    assert.ok(!bad.test(html), `không được chứa ${bad}`);
  }
  assert.match(html, /Content-Security-Policy[^>]*default-src 'none'[^>]*connect-src 'none'/);
});

await t('SHA256SUMS khớp các tệp công cụ (tệp HTML, thư viện, CLI, hướng dẫn)', async () => {
  const { createHash } = await import('node:crypto');
  const lines = fs.readFileSync(path.join(here, 'SHA256SUMS'), 'utf8').split('\n').filter(Boolean);
  const names = lines.map((l) => l.split(/\s+\*?/)[1]).sort();
  assert.deepEqual(names, ['HUONG_DAN_NGUOI_CAP_PHEP.md', 'README.md', 'exchange-cli.mjs', 'exchange.mjs', 'hak-owner-exchange.html']);
  for (const l of lines) { const [h, n] = l.split(/\s+\*?/); assert.equal(createHash('sha256').update(fs.readFileSync(path.join(here, n))).digest('hex'), h, `${n} đã đổi: chạy lại tạo SHA256SUMS`); }
});

const req0 = createRequire(import.meta.url);
let chromium;
for (const base of [path.join(here, '../../../app/package.json'), path.join(process.cwd(), 'package.json'), import.meta.url]) {
  try { chromium = (typeof base === 'string' && base.startsWith('file:') ? req0 : createRequire(base))('playwright').chromium; break; } catch {}
}
if (!chromium) {
  console.log('BỎ QUA phần chạy trình duyệt: không tìm thấy playwright.');
  if (process.env.HAK_REQUIRE_BROWSER) { console.log('THẤT BẠI: HAK_REQUIRE_BROWSER=1 nhưng thiếu playwright'); process.exit(1); }
  console.log(failN ? `THẤT BẠI: ${failN} lỗi` : `TỔNG KẾT HTML: ${pass} ca tĩnh đạt, phần trình duyệt BỎ QUA (không tính là đạt)`);
  process.exit(failN ? 1 : 0);
}

const browser = await chromium.launch();
const chromeVer = browser.version();
const ctx = await browser.newContext({ acceptDownloads: true });
const outside = [];
await ctx.route('**/*', (route) => { const u = route.request().url(); if (!u.startsWith('file:')) { outside.push(u); return route.abort(); } return route.continue(); });
const consoleMsgs = [];
const page = await ctx.newPage();
page.on('console', (m) => consoleMsgs.push(m.text()));
page.on('pageerror', (e) => consoleMsgs.push('PAGEERROR ' + e.message));
const url = pathToFileURL(htmlPath).href;
const B = { productId: 'fake-product', runId: 'run-html', attempt: 3, sessionId: 'sess-html', purpose: 'fake-purpose' };
const SECRET_REQ = 'FAKE-HAK4-REQUEST-CODE-123456', SECRET_RESP = 'FAKE-HAKA4-RESPONSE-CODE-abcdef\nFAKE-HAKSETUP-BASE64==';
const fill = async (id, v) => page.fill('#' + id, String(v));
const status = async () => page.textContent('#status');
async function fillBinding(b, senderFp) {
  await fill('inProduct', b.productId); await fill('inRun', b.runId); await fill('inAttempt', b.attempt); await fill('inSession', b.sessionId); await fill('inPurpose', b.purpose); await fill('inSenderFp', senderFp);
}
async function fresh() { await page.goto(url); await page.waitForSelector('#btnGen'); }
const runner = X.generateIdentity(), attacker = X.generateIdentity();
const runnerFp = X.fingerprint(runner.publicId), attackerFp = X.fingerprint(attacker.publicId);
const sealReq = (ownerId, ownerFp, over = {}) => X.seal({ kind: 'request', senderPrivateKey: runner.privateKey, recipientPublicId: ownerId, expectedRecipientFingerprint: ownerFp, ...B, plaintext: SECRET_REQ, ...over });

// ---- A: HTML tạo danh tính; Node gửi yêu cầu; HTML mở & trả lời; Node mở ----
await t('tương thích chéo A: danh tính tạo bởi HTML; yêu cầu Node -> HTML mở; phản hồi HTML -> Node mở', async () => {
  await fresh();
  await page.click('#btnGen');
  await page.waitForSelector('#myBox:not(.hidden)');
  const ownerId = (await page.inputValue('#myId')).trim();
  const ownerKey = (await page.inputValue('#keyIn')).trim();
  const shownFp = (await page.textContent('#myFp')).trim();
  const ownerFp = X.fingerprint(ownerId);
  assert.equal(shownFp.replace(/\s/g, ''), ownerFp, 'fingerprint HTML khớp thư viện Node');
  assert.equal(X.publicIdFromPrivate(ownerKey), ownerId, 'khóa riêng HTML tạo ra Node đọc được và cho cùng định danh công khai');
  const pkt = sealReq(ownerId, ownerFp);
  await fill('pkt', pkt);
  await page.click('#btnPreview');
  assert.match(await page.textContent('#preview'), /run-html/);
  await fillBinding(B, X.formatFingerprint(runnerFp));
  await page.click('#btnOpen');
  await page.waitForSelector('#reqInfo:not(.hidden)');
  assert.equal(await page.inputValue('#reqBody'), SECRET_REQ);
  assert.equal((await page.textContent('#rFp')).replace(/\s/g, ''), runnerFp);
  await fill('respIn', SECRET_RESP);
  await page.click('#btnSeal');
  await page.waitForFunction(() => document.getElementById('respOut').value.length > 50);
  const resp = await page.inputValue('#respOut');
  const nonce = JSON.parse(pkt).nonce;
  const opened = X.open({ packet: resp, recipientPrivateKey: runner.privateKey, expectedRecipientFingerprint: runnerFp, expectedSenderFingerprint: ownerFp, expectedKind: 'response', ...B, ref: nonce, ledgerPath: path.join(fs.mkdtempSync(path.join(X.createSessionDir('hak-html-'), 'l')), 'led') });
  assert.equal(opened.plaintext.toString('utf8'), SECRET_RESP);
  // người lạ không đọc/giả được: sai fingerprint người gửi bị từ chối
  assert.throws(() => X.open({ packet: resp, recipientPrivateKey: runner.privateKey, expectedRecipientFingerprint: runnerFp, expectedSenderFingerprint: attackerFp, expectedKind: 'response', ...B, ref: nonce, ledgerPath: path.join(X.createSessionDir('hak-html-'), 'led') }), (e) => e.code === 'SENDER_MISMATCH');
});

// ---- B: Node tạo danh tính (nạp khóa vào HTML); kiểm các từ chối trong HTML ----
const owner = X.generateIdentity(), ownerFp = X.fingerprint(owner.publicId);
async function loadOwner() { await fresh(); await fill('keyIn', owner.privateKey); await page.click('#btnLoadKey'); await page.waitForSelector('#myBox:not(.hidden)'); assert.equal((await page.textContent('#myFp')).replace(/\s/g, ''), ownerFp); }
const openUi = async (pkt, b = B, senderFp = runnerFp) => { await fill('pkt', pkt); await fillBinding(b, senderFp); await page.click('#btnOpen'); await page.waitForFunction(() => /LỖI|Đã mở/.test(document.getElementById('status').textContent)); return status(); };

await t('B: khóa riêng tạo bởi Node (PKCS8) nạp vào HTML; yêu cầu Node mở được; phản hồi trả lại đúng ref', async () => {
  await loadOwner();
  const pkt = sealReq(owner.publicId, ownerFp);
  assert.match(await openUi(pkt), /Đã mở yêu cầu/);
  assert.equal(await page.inputValue('#reqBody'), SECRET_REQ);
  await fill('respIn', SECRET_RESP); await fill('inRunnerFp2', runnerFp);
  await page.click('#btnSeal'); await page.waitForFunction(() => document.getElementById('respOut').value.length > 50);
  const resp = JSON.parse(await page.inputValue('#respOut'));
  assert.equal(resp.ref, JSON.parse(pkt).nonce); assert.equal(resp.rfp, runnerFp); assert.equal(resp.sid, owner.publicId); assert.equal(resp.v, 2);
  assert.ok(resp.exp - Math.floor(Date.now() / 1000) <= X.DEFAULT_TTL_SECONDS);
});
await t('HTML từ chối: sai fingerprint người gửi / người gửi giả / sai ràng buộc / sai người nhận', async () => {
  await loadOwner();
  const good = sealReq(owner.publicId, ownerFp);
  assert.match(await openUi(good, B, attackerFp), /NGƯỜI GỬI không khớp/);
  const forged = X.seal({ kind: 'request', senderPrivateKey: attacker.privateKey, recipientPublicId: owner.publicId, expectedRecipientFingerprint: ownerFp, ...B, plaintext: 'GIA-MAO' });
  assert.match(await openUi(forged, B, runnerFp), /NGƯỜI GỬI không khớp/);
  assert.equal(await page.isHidden('#reqInfo'), true);
  for (const [k, v, re] of [['productId', 'x', /KHÔNG KHỚP/], ['runId', 'x', /KHÔNG KHỚP/], ['attempt', 9, /KHÔNG KHỚP/], ['sessionId', 'x', /KHÔNG KHỚP/], ['purpose', 'x', /KHÔNG KHỚP purpose/]])
    assert.match(await openUi(good, { ...B, [k]: v }), re, `sai ${k}`);
  const other = X.generateIdentity();
  assert.match(await openUi(sealReq(other.publicId, X.fingerprint(other.publicId))), /không dành cho danh tính của bạn/);
});
await t('HTML từ chối gói bị sửa (chữ ký), hết hạn, v1 cũ; và chặn phát lại trong phiên trang', async () => {
  await loadOwner();
  const good = sealReq(owner.publicId, ownerFp);
  const t1 = JSON.parse(good); t1.ct = t1.ct.slice(0, -2) + (t1.ct.at(-2) === 'A' ? 'B' : 'A') + t1.ct.at(-1);
  assert.match(await openUi(JSON.stringify(t1)), /CHỮ KÝ/);
  const t2 = JSON.parse(good); t2.exp += 100; assert.match(await openUi(JSON.stringify(t2)), /CHỮ KÝ/);
  assert.match(await openUi(sealReq(owner.publicId, ownerFp, { now: Math.floor(Date.now() / 1000) - 400 })), /hết hạn/);
  assert.match(await openUi(JSON.stringify({ ...JSON.parse(good), v: 1 })), /phiên bản/);
  assert.match(await openUi(good), /Đã mở yêu cầu/);
  assert.match(await openUi(good), /đã được mở/);
});
await t('HTML: fingerprint nhập lại sai ở mục 3 bị chặn; chưa mở yêu cầu thì không đóng gói được; xóa bộ nhớ', async () => {
  await loadOwner();
  await fill('respIn', 'x'); await page.click('#btnSeal');
  assert.match(await status(), /chưa mở yêu cầu/);
  assert.match(await openUi(sealReq(owner.publicId, ownerFp)), /Đã mở yêu cầu/);
  await fill('respIn', 'x'); await fill('inRunnerFp2', attackerFp); await page.click('#btnSeal');
  assert.match(await status(), /KHÔNG khớp/);
  assert.equal(await page.inputValue('#respOut'), '');
  await page.click('#btnWipe');
  assert.equal(await page.inputValue('#keyIn'), ''); assert.equal(await page.inputValue('#reqBody'), '');
  assert.equal(await page.isHidden('#myBox'), true);
});
await t('HTML không gọi mạng, không ghi log/console, không lưu lên localStorage/cookie', async () => {
  assert.deepEqual(outside, [], 'không có yêu cầu mạng ra ngoài');
  assert.deepEqual(consoleMsgs.filter((m) => !/Failed to load resource/.test(m)), [], 'không có console/lỗi trang');
  const store = await page.evaluate(() => ({ ls: localStorage.length, ss: sessionStorage.length, ck: document.cookie }));
  assert.deepEqual(store, { ls: 0, ss: 0, ck: '' });
});
await t('HTML: tệp .key tải về chỉ khi người dùng bấm, và là đúng khóa riêng', async () => {
  await loadOwner();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnSaveKey')]);
  const f = await dl.path();
  assert.equal(fs.readFileSync(f, 'utf8').trim(), owner.privateKey);
});

await browser.close();
console.log(failN ? `THẤT BẠI: ${failN} lỗi, ${pass} đạt` : `TỔNG KẾT HTML: ${pass}/${pass} ca kiểm thử công cụ HTML offline đạt (Chromium ${chromeVer})`);
process.exit(failN ? 1 : 0);
