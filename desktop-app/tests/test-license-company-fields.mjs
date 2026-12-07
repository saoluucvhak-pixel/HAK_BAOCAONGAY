// TC-41 (phía C#): helper HAK-License.exe THẬT (bản QA) kiểm trường bắt buộc/tùy chọn của thông tin công ty khi nhận giấy phép (Program.ValidateCompany).
//  - tùy chọn rỗng (HDNCC, Hosokeo, XuatHang, MST, SDT, DiaChi...) → nhận giấy phép, có license.haklic;
//  - bắt buộc thiếu (TenCty, PhieuCan, DNTT) → từ chối, nêu đúng trường, KHÔNG ghi license.haklic;
//  - tùy chọn có giá trị nhưng sai (HDNCC http, Hosokeo ngoài docs.google.com, XuatHang không phải cả file) → từ chối.
// Mỗi ca dùng một thư mục hồ sơ riêng (HAK_WORKSPACE_DIR) và một yêu cầu cài mới (phiên chờ bị tiêu thụ sau mỗi lần nhận).
// Chỉ chạy trên runner Windows của CI (cần HAK_QA_LICENSE_DIR có khóa cấp phép thử). Bản đối chiếu phía main (Node): test-company-config-matrix.js.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createPrivateKey } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packSetup, response } from './ed25519-fixtures.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const qaDir = process.env.HAK_QA_LICENSE_DIR;
if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32' || !qaDir) throw new Error('Chỉ dùng để thử trên runner Windows của CI.');
const helper = path.join(root, 'build', 'license-bin', 'HAK-License.exe');
const issuer = createPrivateKey(readFileSync(path.join(qaDir, 'issuer-qa.pem')));
const work = mkdtempSync(path.join(tmpdir(), 'hak-company-fields-'));
const baseEnv = { ...process.env };
for (const name of ['HAK_QA_CRASH_AT', 'HAK_QA_APPLY_DELAY_S', 'HAK_WORKSPACE_DIR']) delete baseEnv[name];
const run = (args, ws) => spawnSync(helper, args, { encoding: 'utf8', timeout: 60_000, env: { ...baseEnv, HAK_WORKSPACE_DIR: ws } });

const sheet = (name) => 'https://docs.google.com/spreadsheets/d/e/' + name + '/pub?output=csv';
const required = { TenCty: 'Công ty thử trường', PhieuCan: sheet('FIELDS-PC'), DNTT: sheet('FIELDS-DN') };
const wholeSheet = 'https://docs.google.com/spreadsheets/d/1AbCdEf_-123/edit?usp=sharing';
let counter = 0;
function accept(company) {
  const ws = path.join(work, 'ws-' + (++counter));
  mkdirSync(ws, { recursive: true });
  const request = path.join(ws, 'device.json');
  const prepared = run(['prepare-install-qa', request], ws);
  assert.equal(prepared.status, 0, 'prepare-install-qa: ' + prepared.stderr + prepared.stdout);
  const { device } = JSON.parse(readFileSync(request, 'utf8'));
  const now = Math.floor(Date.now() / 1000);
  const setup = path.join(ws, 'a.haksetup'), reply = path.join(ws, 'a.txt');
  writeFileSync(setup, JSON.stringify(packSetup(issuer, device, company, { issuedAt: now - 60, expiresAt: now + 86400 })));
  writeFileSync(reply, response(issuer, device));
  const result = run(['accept-install-qa', setup, reply], ws);
  return { result, licensed: existsSync(path.join(ws, 'license.haklic')), text: (result.stderr || '') + (result.stdout || '') };
}
const accepted = (company, label) => {
  const out = accept(company);
  assert.equal(out.result.status, 0, label + ' phải được nhận: ' + out.text);
  assert.equal(out.licensed, true, label + ': có license.haklic');
};
const rejected = (company, label, message) => {
  const out = accept(company);
  assert.notEqual(out.result.status, 0, label + ' phải bị từ chối');
  assert.equal(out.licensed, false, label + ': KHÔNG được ghi license.haklic');
  assert.match(out.text, message, label + ': nêu đúng trường: ' + out.text);
};

try {
  accepted(required, 'chỉ ba trường bắt buộc (mọi trường tùy chọn thiếu)');
  accepted({ ...required, HDNCC: '', Hosokeo: '', XuatHang: '', MST: '', SDT: '', DiaChi: '', DiaChiThuMua: '', MaHS: '', NhaMay: '' }, 'mọi trường tùy chọn rỗng');
  accepted({ ...required, HDNCC: sheet('FIELDS-HD'), Hosokeo: sheet('FIELDS-HS'), XuatHang: wholeSheet, MST: '0401000001' }, 'tùy chọn có giá trị hợp lệ');

  rejected({ ...required, TenCty: '' }, 'TenCty rỗng', /Tên công ty/);
  rejected({ ...required, TenCty: '   ' }, 'TenCty khoảng trắng', /Tên công ty/);
  const noName = { ...required }; delete noName.TenCty;
  rejected(noName, 'TenCty thiếu', /Tên công ty/);
  for (const [key, label] of [['PhieuCan', 'Phiếu cân'], ['DNTT', 'Đề nghị thanh toán']]) {
    rejected({ ...required, [key]: '' }, key + ' rỗng', new RegExp(label));
    const missing = { ...required }; delete missing[key];
    rejected(missing, key + ' thiếu', new RegExp(label));
    rejected({ ...required, [key]: 'http://docs.google.com/spreadsheets/d/e/X/pub?output=csv' }, key + ' dùng http', new RegExp(label));
  }
  rejected({ ...required, HDNCC: 'http://docs.google.com/spreadsheets/d/e/X/pub?output=csv' }, 'HDNCC dùng http', /Hợp đồng NCC/);
  rejected({ ...required, Hosokeo: 'https://evil.example/spreadsheets/d/e/X/pub?output=csv' }, 'Hosokeo ngoài docs.google.com', /Hồ sơ keo/);
  rejected({ ...required, XuatHang: sheet('FIELDS-XH') }, 'XuatHang không phải liên kết cả file', /Xuất hàng/);
  // TC-02: phản hồi HAKA4 + .haksetup cấp cho yêu cầu của A bị nạp vào yêu cầu của B: bị từ chối và giấy phép đang có của B còn nguyên từng byte.
  {
    const mk = (name) => { const ws = path.join(work, name); mkdirSync(ws, { recursive: true }); return ws; };
    const prepareDevice = (ws) => {
      const request = path.join(ws, 'device.json');
      const prepared = run(['prepare-install-qa', request], ws);
      assert.equal(prepared.status, 0, 'prepare-install-qa: ' + prepared.stderr + prepared.stdout);
      return JSON.parse(readFileSync(request, 'utf8')).device;
    };
    const issueFor = (ws, device, company, tag) => {
      const now = Math.floor(Date.now() / 1000);
      const setup = path.join(ws, tag + '.haksetup'), reply = path.join(ws, tag + '.txt');
      writeFileSync(setup, JSON.stringify(packSetup(issuer, device, company, { issuedAt: now - 60, expiresAt: now + 86400 })));
      writeFileSync(reply, response(issuer, device));
      return [setup, reply];
    };
    const wsA = mk('ws-tc02-a'), wsB = mk('ws-tc02-b');
    const deviceB1 = prepareDevice(wsB);
    const [setupB1, replyB1] = issueFor(wsB, deviceB1, { ...required, TenCty: 'Công ty B' }, 'b1');
    assert.equal(run(['accept-install-qa', setupB1, replyB1], wsB).status, 0, 'TC-02: B nhận giấy phép của chính mình');
    const licenseB = readFileSync(path.join(wsB, 'license.haklic'));
    const deviceA = prepareDevice(wsA);
    const [setupA, replyA] = issueFor(wsA, deviceA, { ...required, TenCty: 'Công ty A' }, 'a');
    prepareDevice(wsB);   // B mở yêu cầu mới (nonce mới) rồi bị nạp phản hồi của A
    const crossed = run(['accept-install-qa', setupA, replyA], wsB);
    assert.notEqual(crossed.status, 0, 'TC-02: phản hồi của A nạp vào yêu cầu của B phải bị từ chối: ' + crossed.stdout);
    assert.deepEqual(readFileSync(path.join(wsB, 'license.haklic')), licenseB, 'TC-02: giấy phép cũ của B còn nguyên từng byte');
    const crossedSetupOnly = run(['accept-install-qa', setupA, path.join(wsB, 'b1.txt')], wsB);
    assert.notEqual(crossedSetupOnly.status, 0, 'TC-02: .haksetup của A với phản hồi cũ của B bị từ chối');
    assert.deepEqual(readFileSync(path.join(wsB, 'license.haklic')), licenseB, 'TC-02: giấy phép của B vẫn nguyên');
  }
  // TC-06 (phía helper C#): gia hạn bằng phản hồi do issuer KÝ ĐÚNG nhưng ràng buộc sai (Product ID khác, thiết bị khác, yêu cầu cũ, đã hết hạn) → từ chối trước khi ghi, giấy phép đang dùng nguyên từng byte, không sinh file gia hạn.
  {
    const wsR = path.join(work, 'ws-tc06'); mkdirSync(wsR, { recursive: true });
    const prepare = () => { const f = path.join(wsR, 'device.json'); const r = run(['prepare-install-qa', f], wsR); assert.equal(r.status, 0, 'prepare: ' + r.stderr + r.stdout); return JSON.parse(readFileSync(f, 'utf8')).device; };
    const issue = (wire, company, tag, times = {}) => {
      const now = Math.floor(Date.now() / 1000);
      const setup = path.join(wsR, tag + '.haksetup'), reply = path.join(wsR, tag + '.txt');
      writeFileSync(setup, JSON.stringify(packSetup(issuer, wire, company, { issuedAt: now - 60, expiresAt: now + 86400, ...times })));
      writeFileSync(reply, response(issuer, wire));
      return [setup, reply];
    };
    const files = () => readdirSync(wsR).filter((name) => !/\.(haksetup|txt|json)$/.test(name)).sort();
    const first = prepare();
    const [s0, r0] = issue(first, { ...required, TenCty: 'Công ty gia hạn' }, 'g0');
    assert.equal(run(['accept-install-qa', s0, r0], wsR).status, 0, 'TC-06: giấy phép gốc được nhận');
    const licensePath = path.join(wsR, 'license.haklic');
    const original = readFileSync(licensePath);
    const alter = (wire, change) => { const request = JSON.parse(Buffer.from(wire.slice(5), 'base64url')); Object.assign(request, change); return 'HAK4.' + Buffer.from(JSON.stringify(request)).toString('base64url'); };
    const fileSetBefore = () => files().filter((name) => !name.startsWith('license.haklic.pending'));
    const baseline = fileSetBefore();
    const expectRejected = (label, build) => {
      const wire = prepare();
      const [setup, reply] = build(wire);
      const out = run(['accept-install-qa', setup, reply], wsR);
      const text = (out.stderr || '') + (out.stdout || '');
      assert.notEqual(out.status, 0, 'TC-06 ' + label + ' phải bị từ chối: ' + text);
      assert.deepEqual(readFileSync(licensePath), original, 'TC-06 ' + label + ': giấy phép cũ nguyên từng byte');
      assert.deepEqual(fileSetBefore(), baseline, 'TC-06 ' + label + ': không sinh file giấy phép/gia hạn mới');
      assert.equal(/HAKA4\.[A-Za-z0-9_-]{20,}/.test(text), false, 'TC-06 ' + label + ': thông báo từ chối không lộ mã phản hồi');
      return text;
    };
    // Chữ ký issuer hợp lệ, nhưng setup/phản hồi gắn với yêu cầu khác với yêu cầu mà máy này đang chờ.
    expectRejected('Product ID khác', (wire) => issue(alter(wire, { product: 'com.hakgroup.khac' }), required, 'prod'));
    expectRejected('thiết bị khác', (wire) => issue(alter(wire, { machine: Buffer.from('thiet-bi-khac-0000').toString('base64url') }), required, 'mach'));
    expectRejected('yêu cầu cũ (phiên khác của cùng máy)', () => issue(first, required, 'stale'));
    expectRejected('đã hết hạn', (wire) => issue(wire, required, 'exp', { issuedAt: Math.floor(Date.now() / 1000) - 7200, expiresAt: Math.floor(Date.now() / 1000) - 3600 }));
    expectRejected('hiệu lực ngược (hết hạn trước ngày cấp)', (wire) => issue(wire, required, 'inv', { issuedAt: Math.floor(Date.now() / 1000) + 300, expiresAt: Math.floor(Date.now() / 1000) + 200 }));
    // Đối chứng dương: phản hồi đúng cho yêu cầu hiện tại thì THAY giấy phép (chứng minh các ca trên bị từ chối vì ràng buộc, không phải vì quy trình hỏng).
    const [sOk, rOk] = issue(prepare(), { ...required, TenCty: 'Công ty gia hạn (bản mới)' }, 'ok');
    assert.equal(run(['accept-install-qa', sOk, rOk], wsR).status, 0, 'TC-06: gia hạn đúng ràng buộc được nhận');
    assert.notDeepEqual(readFileSync(licensePath), original, 'TC-06: gia hạn đúng đã thay giấy phép');
  }
  // LC-12: ma trận URL Google Sheets sai origin/path/gid cho từng trường liên kết CSV (PhieuCan, DNTT bắt buộc; HDNCC, Hosokeo tùy chọn).
  const fields = [['PhieuCan', /Phiếu cân/], ['DNTT', /Đề nghị thanh toán/], ['HDNCC', /Hợp đồng NCC/], ['Hosokeo', /Hồ sơ keo/]];
  const bad = {
    'host giả có hậu tố': 'https://docs.google.com.evil.example/spreadsheets/d/e/X/pub?output=csv',
    'userinfo đánh lừa host': 'https://docs.google.com@evil.example/spreadsheets/d/e/X/pub?output=csv',
    'cổng không mặc định': 'https://docs.google.com:8443/spreadsheets/d/e/X/pub?output=csv',
    'tên miền Google khác': 'https://drive.google.com/spreadsheets/d/e/X/pub?output=csv',
    'sai đường dẫn (document)': 'https://docs.google.com/document/d/e/X/pub?output=csv',
    'thiếu output=csv': 'https://docs.google.com/spreadsheets/d/e/X/pub',
    'output=html': 'https://docs.google.com/spreadsheets/d/e/X/pub?output=html',
    'đường dẫn thừa sau pub': 'https://docs.google.com/spreadsheets/d/e/X/pub/extra?output=csv',
    'export sai định dạng': 'https://docs.google.com/spreadsheets/d/X/export?format=pdf',
    'gid chữ': 'https://docs.google.com/spreadsheets/d/e/X/pub?gid=abc&single=true&output=csv',
    'gid rỗng': 'https://docs.google.com/spreadsheets/d/e/X/pub?gid=&single=true&output=csv',
    'gid lặp': 'https://docs.google.com/spreadsheets/d/e/X/pub?gid=1&gid=2&output=csv',
    'gid âm': 'https://docs.google.com/spreadsheets/d/e/X/pub?gid=-1&output=csv',
    'gid chèn ký tự': 'https://docs.google.com/spreadsheets/d/e/X/pub?gid=1%27&output=csv'
  };
  for (const [key, pattern] of fields) {
    for (const [name, url] of Object.entries(bad)) rejected({ ...required, [key]: url }, 'LC-12 ' + key + ' ' + name, pattern);
  }
  const good = {
    'pub gid số': 'https://docs.google.com/spreadsheets/d/e/OK-1/pub?gid=1612289204&single=true&output=csv',
    'pub gid 0': 'https://docs.google.com/spreadsheets/d/e/OK-2/pub?gid=0&single=true&output=csv',
    'export csv có gid': 'https://docs.google.com/spreadsheets/d/OK3/export?format=csv&gid=123'
  };
  for (const [key] of fields) {
    for (const [name, url] of Object.entries(good)) accepted({ ...required, [key]: url }, 'LC-12 ' + key + ' ' + name);
  }
  console.log('PASS: trường công ty ở helper C# thật — tùy chọn rỗng được nhận, bắt buộc thiếu/rỗng bị từ chối và không ghi giấy phép, tùy chọn sai URL bị từ chối.');
} finally { rmSync(work, { recursive: true, force: true }); }
