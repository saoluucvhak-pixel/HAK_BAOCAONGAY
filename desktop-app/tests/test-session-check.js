// P0-A2: kiểm tra phiên FAIL-CLOSED. Trước: lỗi helper/hết thời gian/mã lạ bị coi là "còn hiệu lực"; sau: chỉ mã thoát 0 hợp lệ.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { evaluateSessionCheck } = require('../session-check');

const exitError = (code) => Object.assign(new Error('Command failed'), { code });
const ok = async () => ({ stdout: '' });
const failWith = (error) => async () => { throw error; };

(async () => {
  const calls = [];
  const spy = async (command, args) => { calls.push([command, args]); return { stdout: '' }; };
  assert.deepEqual(await evaluateSessionCheck(spy, 'u1', 'e1'), { valid: true, reason: null }, 'mã thoát 0 = còn hiệu lực');
  assert.deepEqual(calls, [['session-check', ['u1', 'e1']]], 'gọi đúng lệnh và tham số');

  assert.deepEqual(await evaluateSessionCheck(failWith(exitError(1)), 'u', 'e'), { valid: false, reason: 'CREDENTIAL_CHANGED' }, 'mã 1 = phiên đã bị thu hồi');
  // Các lỗi còn lại TRƯỚC ĐÂY bị coi là hợp lệ (fail-open); nay phải không hợp lệ với lý do riêng.
  const failures = {
    'mã thoát lạ 2': exitError(2), 'mã thoát lạ 255': exitError(255), 'không thấy helper (ENOENT)': Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }),
    'hết thời gian': Object.assign(new Error('timed out'), { killed: true, code: null, signal: 'SIGTERM' }), 'bị chặn (EACCES)': Object.assign(new Error('EACCES'), { code: 'EACCES' }),
    'ném giá trị không phải Error': undefined, 'ném chuỗi': 'lỗi',
  };
  for (const [name, error] of Object.entries(failures)) {
    const result = await evaluateSessionCheck(failWith(error), 'u', 'e');
    assert.deepEqual(result, { valid: false, reason: 'SESSION_CHECK_FAILED' }, name + ': phải fail-closed');
  }

  // Nối vào main.js: dùng evaluateSessionCheck, không còn biểu thức fail-open cũ, phân biệt hai lý do và khóa ghi.
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert(/evaluateSessionCheck\(runLicense, identity\.userId, identity\.epoch\)/.test(main), 'main.js phải dùng evaluateSessionCheck');
  assert(!/error && error\.code === 1 \? false : true/.test(main), 'main.js không được còn nhánh fail-open');
  assert(/SESSION_CHECK_FAILED/.test(main) && /CREDENTIAL_CHANGED/.test(main), 'main.js phân biệt hai lý do thu hồi');
  assert(/closeAuthSession\(reason\)[\s\S]{0,200}lockRendererWrites\(/.test(main), 'thu hồi phiên rồi khóa ghi renderer');
  const files = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).build.files;
  assert(files.includes('session-check.js'), 'session-check.js phải nằm trong build.files (nếu không app.asar thiếu module và không khởi động)');
  console.log('PASS: kiểm tra phiên fail-closed — chỉ mã 0 hợp lệ; mã 1 = CREDENTIAL_CHANGED; lỗi khác = SESSION_CHECK_FAILED; main.js nối đúng, module có trong gói.');
})().catch((error) => { console.error(error); process.exit(1); });
