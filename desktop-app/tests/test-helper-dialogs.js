'use strict';
// Hồi quy: các lệnh helper có hộp thoại (prompt-text, choose-removed...) phải chạy tương tác (không ẩn cửa sổ, không bị kill sau 45 giây),
// có giới hạn trần hữu hạn và bị dừng khi app thoát (không treo vô hạn, không mồ côi tiến trình).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
const program = fs.readFileSync(path.join(__dirname, '..', 'licensing', 'Program.cs'), 'utf8');

const re = main.match(/const INTERACTIVE_COMMAND = (\/.*\/);/);
assert(re, 'thiếu INTERACTIVE_COMMAND');
const interactive = eval(re[1]);
for (const command of ['enroll', 'enroll-change', 'login', 'step-up', 'manage-users', 'install-auth', 'configure-account', 'choose-workspace', 'new-workspace', 'choose-removed', 'prompt-text']) {
  assert(interactive.test(command), command + ' phải là lệnh tương tác');
}
for (const command of ['check', 'license-status', 'session-check', 'account-mode', 'expiry', 'commit-change', 'discard-change']) {
  assert(!interactive.test(command), command + ' không được là lệnh tương tác');
}
// Mọi lệnh main.js gọi mà helper mở hộp thoại (WorkspaceDialogs.*) đều phải là tương tác.
for (const block of program.split(/\n\s*if \(args\.Length/).slice(1)) {
  const name = block.match(/args\[0\] == "([a-z-]+)"/);
  const dialog = block.match(/WorkspaceDialogs\.(\w+)\(/);
  if (name && dialog) assert(interactive.test(name[1]), name[1] + ' mở hộp thoại ' + dialog[1] + ' nhưng không nằm trong danh sách tương tác');
}
assert(/CAPPED_DIALOG_COMMAND = \/\^\(choose-removed\|prompt-text\)\$\//.test(main), 'hai lệnh hộp thoại phải có giới hạn trần');
const cap = Number(main.match(/HELPER_DIALOG_CAP_MS = (\d+) \* (\d+) \* (\d+)/).slice(1).reduce((a, b) => a * Number(b), 1));
assert(cap > 45000 && cap <= 30 * 60 * 1000, 'giới hạn trần phải dài hơn 45 giây và hữu hạn');
assert(/app\.on\('will-quit', stopLiveHelpers\)/.test(main), 'thiếu dừng helper khi thoát');
assert(/liveHelpers\.add\(child\)/.test(main), 'thiếu theo dõi tiến trình helper');
assert(/process\.on\('exit'/.test(main), 'thiếu dừng helper ở móc exit (app.exit() bỏ qua will-quit)');
assert(!/password|mật khẩu/i.test(main.match(/function runLicense[\s\S]*?\n}\n/)[0].replace(/\/\/.*$/gm, '')), 'runLicense không được nhắc/ghi mật khẩu');
console.log('PASS test-helper-dialogs: hộp thoại helper tương tác, có giới hạn trần, bị dừng khi thoát');
