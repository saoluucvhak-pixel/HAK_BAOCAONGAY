// Tự kiểm thư viện backup-key-lib.mjs với mã SẢN PHẨM thật (backup-folder.js): tệp khóa do sản phẩm xuất phải qua kiểm cấu trúc, giải mã được, và khóa phải ký đúng manifest.
// Chạy được trên mọi hệ điều hành (không cần Electron). Nếu thư viện kiểm sai, ca BKX trên EXE sẽ cho kết quả sai: nên tự kiểm trước.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { craftEnvelope, decryptEnvelope, inspectEnvelope, keySignsManifest, leaks } from './backup-key-lib.mjs';

const require = createRequire(import.meta.url);
const { createBackupFolder } = require('./../backup-folder.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-bkx-lib-'));
try {
  const userData = path.join(tmp, 'ud'), folder = path.join(tmp, 'sl');
  fs.mkdirSync(userData); fs.mkdirSync(folder);
  const api = createBackupFolder({
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [folder] }) }, getWindow: () => null, userDataDir: userData,
    identity: () => ({ productId: 'com.hakgroup.baocaongay', companyId: 'c', name: 'A', mst: '0100000001', databaseId: 'db', appVersion: '1' }),
  });
  await api.choose();
  const saved = await api.save({ name: 'BaoCaoNgay_Backup_2026-12-01.json', bytes: new TextEncoder().encode('{"x":1}') });
  assert.equal(saved.ok, true);
  const manifest = JSON.parse(fs.readFileSync(saved.destination + '.manifest.json', 'utf8'));
  const out = path.join(tmp, 'k.hakbackupkey');
  const password = 'Mat-khau-thu-12ky-tu';
  assert.equal(api.exportKey(out, password).ok, true);
  const raw = fs.readFileSync(out);
  const info = inspectEnvelope(raw);
  assert.deepEqual(info.problems, []);
  const plain = decryptEnvelope(info.envelope, password);
  assert.equal(plain.keyId, manifest.provenance.keyId, 'keyId của tệp khóa = keyId trong manifest');
  assert.equal(keySignsManifest(plain.key, manifest), true, 'khóa trong tệp ký đúng manifest');
  assert.equal(leaks(raw.toString('utf8'), [plain.key, password]), 0, 'tệp không chứa khóa thô hay mật khẩu');
  assert.throws(() => decryptEnvelope(info.envelope, password + 'x'), 'mật khẩu sai không giải mã được');
  for (const field of ['tag', 'data', 'iv', 'salt']) {
    const bad = { ...info.envelope, [field]: Buffer.from(info.envelope[field], 'base64').map((b, i) => (i === 0 ? b ^ 1 : b)).toString('base64') };
    assert.throws(() => decryptEnvelope(bad, password), field + ' bị sửa thì không giải mã được');
  }
  assert.throws(() => decryptEnvelope({ ...info.envelope, keyId: '0'.repeat(32) }, password), 'đổi keyId (AAD) thì không giải mã được');
  // Khóa tự tạo (đóng vai khóa công ty khác): cấu trúc hợp lệ nhưng KHÔNG ký manifest này.
  const other = craftEnvelope(password);
  const otherInfo = inspectEnvelope(other.buffer);
  assert.deepEqual(otherInfo.problems, []);
  assert.equal(keySignsManifest(decryptEnvelope(otherInfo.envelope, password).key, manifest), false, 'khóa khác không ký manifest');
  assert.equal(inspectEnvelope(Buffer.from('không phải json')).ok, false);
  assert.equal(inspectEnvelope(raw.subarray(0, raw.length - 10)).ok, false, 'tệp cụt bị phát hiện');
  // Sản phẩm nhập được tệp do thư viện tạo (cùng định dạng hai chiều).
  const other2 = createBackupFolder({ dialog: {}, getWindow: () => null, userDataDir: path.join(tmp, 'ud2') });
  const crafted = path.join(tmp, 'crafted.hakbackupkey'); fs.writeFileSync(crafted, other.buffer);
  assert.equal(other2.importKey(crafted, password).ok, true, 'sản phẩm nhập được tệp khóa do thư viện tạo');
  assert.equal(other2.importKey(crafted, 'sai-mat-khau-12ky').code, 'KEY_EXISTS');
  console.log('PASS test-backup-key-lib: thư viện kiểm khóa khớp mã sản phẩm (cấu trúc, giải mã, ký manifest, rò rỉ, tampering)');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
