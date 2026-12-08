// Hồi quy tĩnh: installer.nsh phải nhả hàng rào Setup↔APP ở MỌI đường thoát (thành công, giấy phép bị từ chối, người dùng hủy, cài lỗi).
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const nsh = fs.readFileSync(path.join(__dirname, '..', 'build', 'installer.nsh'), 'utf8');
const acquires = (nsh.match(/setup-fence acquire/g) || []).length;
assert.strictEqual(acquires, 1, 'giữ khóa đúng một nơi (customInit)');
assert(/!macro customInstall[\s\S]*setup-fence release \$2[\s\S]*!macroend/.test(nsh), 'nhả khi cài xong');
assert(/hakLicenseFailed:[\s\S]*setup-fence release \$2[\s\S]*SetErrorLevel 31/.test(nsh), 'nhả khi giấy phép bị từ chối');
const abort = nsh.match(/Function \.onUserAbort[\s\S]*?FunctionEnd/);
assert(abort && /hakReleaseFenceOnAbort/.test(abort[0]), '.onUserAbort nhả khóa khi người dùng hủy giữa wizard');
const failed = nsh.match(/Function \.onInstFailed[\s\S]*?FunctionEnd/);
assert(failed && /hakReleaseFenceOnAbort/.test(failed[0]), '.onInstFailed nhả khóa khi cài lỗi');
const macro = nsh.match(/!macro hakReleaseFenceOnAbort[\s\S]*?!macroend/)[0];
assert(/setup-fence release \$2/.test(macro) && /GetCurrentProcessId/.test(macro), 'macro nhả đúng pid hiện tại');
assert.strictEqual((nsh.match(/Function \.onUserAbort/g) || []).length, 1, 'chỉ định nghĩa .onUserAbort một lần');
console.log('PASS: installer.nsh nhả setup-fence ở mọi đường thoát.');
