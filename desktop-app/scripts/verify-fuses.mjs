// Kiểm tra cờ bảo mật (Electron fuses) của file chạy đã đóng gói.
//   node scripts/verify-fuses.mjs <file.exe | thư mục> [--qa]
// Bản phát hành (mặc định): RunAsNode, NODE_OPTIONS và --inspect phải TẮT; kiểm tra toàn vẹn asar phải BẬT.
// Bản kiểm thử QA (--qa): chỉ cho --inspect BẬT (Playwright cần để điều khiển app); các cờ còn lại vẫn như bản phát hành.
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const ON = 49, OFF = 48; // FuseState của @electron/fuses
const FUSE = { RunAsNode: 0, NodeOptions: 2, NodeCliInspect: 3, AsarIntegrity: 4, OnlyAsar: 5 };

/** @returns {string[]} danh sách lỗi (rỗng nếu đạt). `wire` là kết quả getCurrentFuseWire. */
export function check(wire, qa = false) {
  const problems = [];
  const expect = (name, index, want) => {
    if (wire[index] !== want) problems.push(`${name}: đang ${wire[index] === ON ? 'BẬT' : wire[index] === OFF ? 'TẮT' : 'không rõ (' + wire[index] + ')'}, cần ${want === ON ? 'BẬT' : 'TẮT'}`);
  };
  expect('RunAsNode', FUSE.RunAsNode, OFF);
  expect('NODE_OPTIONS', FUSE.NodeOptions, OFF);
  if (!qa) expect('--inspect', FUSE.NodeCliInspect, OFF);
  expect('Kiểm tra toàn vẹn asar', FUSE.AsarIntegrity, ON);
  expect('Chỉ nạp app từ asar', FUSE.OnlyAsar, ON);
  return problems;
}

function findExecutable(target) {
  if (!statSync(target).isDirectory()) return target;
  const exes = readdirSync(target).filter((n) => /\.exe$/i.test(n) && !/^(uninstall|hak-license)/i.test(n));
  if (exes.length !== 1) throw new Error('Cần đúng một file .exe chính trong ' + target + ', thấy ' + exes.length);
  return path.join(target, exes[0]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  const qa = args.includes('--qa');
  const target = args.find((a) => !a.startsWith('--'));
  if (!target) { console.error('Dùng: node scripts/verify-fuses.mjs <file.exe | thư mục> [--qa]'); process.exit(2); }
  const { getCurrentFuseWire } = createRequire(import.meta.url)('@electron/fuses');
  const exe = findExecutable(target);
  const problems = check(await getCurrentFuseWire(exe), qa);
  if (problems.length) {
    console.error('Cờ bảo mật không đạt (' + path.basename(exe) + (qa ? ', bản QA' : '') + '):\n - ' + problems.join('\n - '));
    process.exit(1);
  }
  console.log('Cờ bảo mật đạt: ' + path.basename(exe) + (qa ? ' (bản QA)' : ''));
}
