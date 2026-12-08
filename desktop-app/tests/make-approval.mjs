// Tạo phản hồi HAKA4 + tệp .haksetup từ yêu cầu HAK4 (khóa thử trong issuer-qa.pem) để chạy cài đặt production-mode trên CI.
// Dùng: node make-approval.mjs <issuer-qa.pem> <yêu cầu HAK4> <thư mục ra>   (chỉ khóa thử, không phải khóa HAK thật)
import { createPrivateKey } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { packSetup, response } from './ed25519-fixtures.mjs';

const [pem, wire, out] = process.argv.slice(2);
if (!pem || !wire?.startsWith('HAK4.') || !out) { console.error('Dùng: node make-approval.mjs <pem> <HAK4…> <thư mục>'); process.exit(2); }
const issuer = createPrivateKey(readFileSync(pem));
const company = {
  TenCty: 'Công ty HAK QA Production', DiaChi: 'Đắk Lắk', MST: '0401447476', SDT: '0255 3 888 888', DiaChiThuMua: 'Krông Pắc', MaHS: '4401220090',
  PhieuCan: 'https://docs.google.com/spreadsheets/d/e/hak-prodmode-PhieuCan/pub?output=csv',
  DNTT: 'https://docs.google.com/spreadsheets/d/e/hak-prodmode-DNTT/pub?output=csv',
  Hosokeo: 'https://docs.google.com/spreadsheets/d/e/hak-prodmode-Hosokeo/pub?output=csv',
  XuatHang: 'https://docs.google.com/spreadsheets/d/hakprodmodexh/edit'
};
const now = Math.floor(Date.now() / 1000);
writeFileSync(path.join(out, 'response.txt'), response(issuer, wire));
writeFileSync(path.join(out, 'approved.haksetup'), JSON.stringify(packSetup(issuer, wire, company, { issuedAt: now - 60, expiresAt: now + 365 * 86400 })));
console.log('ok');
