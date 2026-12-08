'use strict';
// Rà soát nhóm A (docs/evidence/audit-A.md) — kiểm TĨNH trên mã nguồn thật (Node/Linux), bổ sung cho bằng chứng động trên CI Windows:
//  TC-28: không có đường nào đưa mật khẩu/credential qua tham số dòng lệnh (argv) của helper ở bản phát hành; mọi lệnh QA (-qa) của helper C# nằm sau `policy.qa`;
//         install-auth chỉ nhận mục đích có trong danh sách; bộ cài NSIS không bật nhật ký (không có tệp nhật ký cài đặt để lộ credential).
//  TC-24: mọi thư mục tạm do main.js tạo (hak-*) đều bị xóa trong `finally`; trong mã nguồn không có OAuth/token (không có phiên Google nào để lẫn giữa các công ty).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const desktop = path.join(__dirname, '..');
const repo = path.join(desktop, '..');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const main = read(desktop, 'main.js');
const program = read(desktop, 'licensing', 'Program.cs');

// ---- TC-28(1): mọi lời gọi helper từ main.js chỉ mang lệnh + tham số định danh/đường dẫn/quyền, không mang bí mật ----
const calls = [...main.matchAll(/runLicense\(\s*'([a-z0-9-]+)'\s*(?:,\s*\[([^\]]*)\])?/g)].map((m) => ({ command: m[1], args: (m[2] || '').split(',').map((s) => s.trim()).filter(Boolean) }));
assert.ok(calls.length >= 25, 'phải quét được các lời gọi runLicense: ' + calls.length);
const PROD_COMMANDS = new Set(['install-auth', 'account-mode', 'step-up', 'session-check', 'prompt-text', 'configure-account', 'new-workspace', 'expiry', 'check', 'manage-users',
  'enroll-change', 'discard-change', 'commit-change', 'enroll', 'login', 'choose-removed']);
const ALLOWED_ARG = /^(permission|action|session|file|input|authIdentity\.userId|identity\.userId|identity\.epoch)$/;
for (const call of calls) {
  assert.ok(PROD_COMMANDS.has(call.command), 'lệnh helper ngoài danh sách thường dùng: ' + call.command);
  assert.doesNotMatch(call.command, /-qa$/, 'main.js không được gọi lệnh QA: ' + call.command);
  for (const arg of call.args) {
    assert.match(arg, ALLOWED_ARG, call.command + ': tham số argv ngoài danh sách cho phép: ' + arg);
    assert.doesNotMatch(arg, /pass|secret|pwd|credential|token|matkhau/i, call.command + ': argv không được mang bí mật: ' + arg);
  }
}
// execFile/execFileSync trực tiếp tới helper: chỉ lệnh cố định + đường dẫn tệp tạm do app tạo.
for (const m of main.matchAll(/execFileSync\(verifiedHelper\(\),\s*\[([^\]]*)\]/g)) assert.match(m[1], /^'(license-status|choose-workspace)',\s*(statusInput|input)$/, 'execFileSync tới helper: ' + m[1]);
assert.match(main, /execLicense\(helper, \[command, \.\.\.args\]/, 'runLicense chỉ truyền [lệnh, ...tham số] cho helper');
// Lời nhắc nhập bí mật (mật khẩu khóa sao lưu) đi qua hộp thoại của helper: tệp tạm chỉ chứa tiêu đề/lời nhắc, bí mật quay về bằng stdout, không qua argv.
const promptSecret = main.slice(main.indexOf('async function promptSecret'), main.indexOf("guarded('backup-key-export'"));
assert.match(promptSecret, /JSON\.stringify\(\{ title, message, secret: true \}\)/, 'tệp tạm của hộp thoại bí mật chỉ có title/message');
assert.match(promptSecret, /runLicense\('prompt-text', \[file\]\)/);
// Biến môi trường QA mang mật khẩu không được main.js đọc hoặc chuyển tiếp.
assert.doesNotMatch(main, /HAK_QA_LOGIN_(USER|PASSWORD)|HAK_QA_INSTALL_AUTH/, 'main.js không đọc/chuyển tiếp biến QA đăng nhập');

// ---- TC-28(2): mọi lệnh -qa trong Program.cs nằm sau policy.qa; lệnh sản xuất không nhận mật khẩu qua argv ----
const commandLines = [...program.matchAll(/^\s*if \((.*args\[0\] == "([a-z0-9-]+)".*)\)\s*$/gm)];
assert.ok(commandLines.length >= 20, 'phải quét được các nhánh lệnh của helper: ' + commandLines.length);
for (const [, condition, name] of commandLines) if (/-qa$/.test(name)) assert.match(condition, /policy\.qa\s*&&/, 'lệnh QA phải nằm sau policy.qa: ' + name);
const qaNames = commandLines.map((m) => m[2]).filter((name) => /-qa$/.test(name));
assert.ok(qaNames.length >= 10, 'có các lệnh QA để kiểm: ' + qaNames.join(','));
for (const [, condition, name] of commandLines) {
  if (/-qa$/.test(name)) continue;
  assert.doesNotMatch(name, /pass|secret|credential|password/i, 'lệnh sản xuất mang bí mật qua argv: ' + name);
  const arity = condition.match(/args\.Length == (\d)/);
  if (name === 'install-auth') assert.equal(arity && arity[1], '2', 'install-auth chỉ nhận đúng 1 tham số (mục đích)');
}
const installBranch = program.slice(program.indexOf('args[0] == "install-auth")'), program.indexOf('install-auth-credential-qa'));
assert.match(installBranch, /return InstallAuth\.Verify\(args\[1\]\) \? 0 : 1;/, 'install-auth gọi Verify(mục đích)');
assert.match(installBranch, /policy\.qa \? Environment\.GetEnvironmentVariable\("HAK_QA_INSTALL_AUTH"\) : null/, 'đường QA của install-auth chỉ bật khi policy.qa');
const installAuth = read(desktop, 'licensing', 'InstallAuth.cs');
assert.match(installAuth, /if \(!IsKnownPurpose\(purpose\)\) throw new ArgumentException/, 'mục đích ngoài danh sách bị từ chối trước khi hỏi mật khẩu');
const purposes = [...installAuth.slice(installAuth.indexOf('Purposes ='), installAuth.indexOf('[StructLayout')).matchAll(/\{ "([a-z.-]+)",/g)].map((m) => m[1]).sort();
assert.deepEqual(purposes, ['company.add', 'company.remove', 'config.paths', 'data.restore', 'legacy.mst-bind', 'license.update', 'period.close', 'restore.untrusted-origin', 'account.manage'].sort());
// Các mục đích main.js xin đều có trong danh sách.
for (const m of main.matchAll(/authorizeInstall\('([a-z.-]+)'\)/g)) assert.ok(purposes.includes(m[1]), 'authorizeInstall dùng mục đích ngoài danh sách: ' + m[1]);

// ---- TC-28(3): bộ cài NSIS không ghi nhật ký cài đặt ----
const nsh = read(desktop, 'build', 'installer.nsh');
assert.doesNotMatch(nsh.replace(/;.*$/gm, ''), /\b(LogSet|LogText|FileOpen\s+\S+\s+\S*log)/i, 'installer.nsh không bật nhật ký/ghi tệp nhật ký');
const pkg = JSON.parse(read(desktop, 'package.json'));
assert.equal(Object.keys(pkg.build.nsis).some((key) => /log/i.test(key)), false, 'cấu hình NSIS không bật nhật ký');
assert.doesNotMatch(nsh.replace(/;.*$/gm, ''), /\/S\b[^\n]*(pass|credential)/i);

// ---- TC-24(1): thư mục tạm của main.js luôn được xóa trong finally ----
const temps = [...main.matchAll(/mkdtempSync\(path\.join\(app\.getPath\('temp'\), 'hak-([a-z]+)-'\)\)/g)];
assert.equal(temps.length, 5, 'số nơi tạo thư mục tạm của main.js đổi: ' + temps.map((m) => m[1]));
for (const match of temps) {
  const tail = main.slice(match.index, match.index + 3500);
  const finallyAt = tail.search(/\}\s*finally\s*\{[^}]*rmSync\(/);
  assert.ok(finallyAt > 0, 'thư mục tạm hak-' + match[1] + ' phải được rmSync trong finally');
}

// ---- TC-24(2): không có OAuth/token Google trong mã ứng dụng ----
const scan = [];
const walk = (dir) => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const full = path.join(dir, entry.name); if (entry.isDirectory()) { if (!/node_modules|release|build|tests/.test(entry.name)) walk(full); } else if (/\.(js|mjs|cs|html)$/.test(entry.name)) scan.push(full); } };
walk(path.join(repo, 'app', 'src')); walk(path.join(desktop, 'licensing'));
for (const file of ['main.js', 'preload.js', 'workspaces.js', 'registry.js', 'backup-folder.js', 'authz.js']) scan.push(path.join(desktop, file));
assert.ok(scan.length > 50);
for (const file of scan) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /oauth|accounts\.google\.com|gapi\.|access_token|refresh_token|id_token/i, path.relative(repo, file) + ' có dấu hiệu OAuth/token');

console.log('PASS: bề mặt bí mật — argv của helper không mang mật khẩu (' + calls.length + ' lời gọi), lệnh -qa (' + qaNames.length + ') đều sau policy.qa, install-auth chỉ nhận mục đích trong danh sách, NSIS không có nhật ký cài đặt, thư mục tạm luôn bị xóa, không có OAuth.');
