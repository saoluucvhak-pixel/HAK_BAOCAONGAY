// Ký phản hồi HAKRA1 bằng khóa thử của CI cho một mã yêu cầu HAKR1 (dùng cho test-dialogs-ui.ps1: hộp thoại khôi phục thật).
// node sign-recovery-grant.mjs <tệp mã yêu cầu> <tệp ghi phản hồi>
import { createPrivateKey } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { issueGrant } from '../../docs/recovery-protocol-draft/hakr1-prototype.mjs';

const qaDir = process.env.HAK_QA_LICENSE_DIR;
if (process.env.GITHUB_ACTIONS !== 'true' || !qaDir) throw new Error('Chỉ dùng trên runner CI có khóa thử.');
const [requestFile, grantFile] = process.argv.slice(2);
if (!requestFile || !grantFile) throw new Error('Cần tệp yêu cầu và tệp phản hồi.');
const grant = issueGrant({
  privateKey: createPrivateKey(readFileSync(path.join(qaDir, 'issuer-qa.pem'))), now: Math.floor(Date.now() / 1000), ledger: new Map(),
  approvedProducts: ['com.hakgroup.baocaongay'], requester: { verified: true, reason: 'CI: đã xác minh người yêu cầu (kiểm thử)', channel: 'ci' }
}, readFileSync(requestFile, 'utf8').trim());
writeFileSync(grantFile, grant);
