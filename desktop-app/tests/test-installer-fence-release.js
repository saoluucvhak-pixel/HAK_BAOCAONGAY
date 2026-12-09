// Hồi quy tĩnh: installer.nsh phải nhả hàng rào Setup↔APP ở MỌI đường thoát (thành công, giấy phép bị từ chối, người dùng hủy, cài lỗi).
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const nsh = fs.readFileSync(path.join(__dirname, '..', 'build', 'installer.nsh'), 'utf8');
const acquires = (nsh.match(/setup-fence acquire/g) || []).length;
assert.strictEqual(acquires, 1, 'giữ khóa đúng một nơi (customInit)');
assert(/!macro customInstall[\s\S]*setup-fence release \$2[\s\S]*!macroend/.test(nsh), 'nhả khi cài xong');
assert(/hakLicenseFailed:[\s\S]*setup-fence release \$2[\s\S]*SetErrorLevel 31/.test(nsh), 'nhả khi giấy phép bị từ chối');
const fn = nsh.match(/Function hakReleaseFenceOnAbort[\s\S]*?FunctionEnd/);
assert(fn && /setup-fence release \$2/.test(fn[0]) && /GetCurrentProcessId/.test(fn[0]), 'hàm nhả đúng pid hiện tại');
assert(/!define MUI_CUSTOMFUNCTION_ABORT hakReleaseFenceOnAbort/.test(nsh), 'dùng hook chuẩn MUI2 (MUI_CUSTOMFUNCTION_ABORT)');
assert(!/^Function \.onUserAbort/m.test(nsh), 'KHÔNG tự định nghĩa .onUserAbort: MUI2 (MUI_ABORTWARNING) đã sinh hàm này → trùng tên làm hỏng bản dựng NSIS');
const failed = nsh.match(/Function \.onInstFailed[\s\S]*?FunctionEnd/);
assert(failed && /Call hakReleaseFenceOnAbort/.test(failed[0]), '.onInstFailed nhả khóa khi cài lỗi');
assert(/!ifndef BUILD_UNINSTALLER\s+Function hakReleaseFenceOnAbort[\s\S]*!endif\s*$/.test(nsh), 'chỉ biên dịch ở lượt dựng bộ cài (không ở lượt uninstaller)');
// Không tắt cảnh báo NSIS: warningsAsErrors vẫn bật, installer.nsh không có !pragma warning disable.
assert(!/!pragma\s+warning\s+disable/i.test(nsh), 'không tắt cảnh báo NSIS');
assert.strictEqual(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).build.nsis.warningsAsErrors, true);
console.log('PASS: installer.nsh nhả setup-fence ở mọi đường thoát.');
