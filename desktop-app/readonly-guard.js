// Khóa "Chỉ xem" ở lớp lưu trữ nguyên thủy của cửa sổ báo cáo (HAK Group V3.3 §08: View xuất báo cáo nhưng không sửa DB hoặc cấu hình).
//
// Dữ liệu nhập tay của app này nằm trong trình duyệt nhúng (localStorage, IndexedDB) nên main process không đứng giữa được. Hàm dưới đây
// được main gửi sang preload và chạy ở "main world" của trang TRƯỚC mọi script của app; nó chặn mọi thao tác GHI vào hai kho đó, dù app
// gọi đường nào (thêm/sửa/xóa khoản vay, danh mục, gán tàu, thông tin ngân hàng/WO, lịch sử kiểm lâm, nhập Excel, khôi phục...).
//
// Giới hạn cần hiểu đúng (không phải ranh giới bảo mật tuyệt đối):
//  - Chỉ chặn trong cửa sổ chính. Web Worker, hoặc người có quyền truy cập file/OS trên máy, không bị chặn bởi hàm này. CSP của app đã cấm iframe
//    (frame-src 'none') nên không có "iframe sạch" để lấy lại nguyên mẫu gốc; DevTools bị ẩn ở bản phát hành.
//  - Vai trò Nhập liệu (entry) KHÔNG bị hạn chế ở lớp này (entry được ghi dữ liệu nghiệp vụ). Hạn chế entry với khôi phục/cấu hình chỉ có
//    ở các chức năng đi qua IPC của main process.
//
// Hàm tự chứa (không tham chiếu biến ngoài) vì được chuyển bằng Function.prototype.toString(). Kiểm thử bằng Chromium thật.
function installReadOnlyGuard(win, cfg) {
  'use strict';
  // Cài đúng một lần cho mỗi cửa sổ (cài lần hai sẽ không thể định nghĩa lại các hàm đã khóa).
  if (win.__hakReadOnlyGuard) return;
  try { Object.defineProperty(win, '__hakReadOnlyGuard', { value: true, configurable: false }); } catch (ignored) { return; }
  var allowKeys = {};
  (cfg.allowLocalStorageKeys || []).forEach(function (key) { allowKeys[key] = true; });
  var allowDatabases = {};
  (cfg.allowDatabases || []).forEach(function (name) { allowDatabases[name] = true; });
  var message = cfg.message || 'Chế độ chỉ xem: không thể thay đổi dữ liệu.';
  var lastNotice = 0;

  function notify() {
    var now = Date.now();
    if (now - lastNotice < 2500) return;
    lastNotice = now;
    try {
      win.dispatchEvent(new win.CustomEvent('hak-read-only-denied', { detail: { message: message } }));
      var doc = win.document;
      var host = doc && (doc.body || doc.documentElement);
      if (!host) return;
      var toast = doc.createElement('div');
      toast.setAttribute('role', 'alert');
      toast.textContent = message;
      toast.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;max-width:90vw;' +
        'padding:10px 16px;border-radius:8px;background:#162433;color:#fff;font:14px/1.4 "Segoe UI",sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3)';
      host.appendChild(toast);
      win.setTimeout(function () { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 4000);
    } catch (ignored) { /* thông báo là phụ; việc chặn vẫn có hiệu lực */ }
  }

  function deny() {
    notify();
    var error;
    try { error = new win.DOMException(message, 'NotAllowedError'); } catch (ignored) { error = new Error(message); error.name = 'NotAllowedError'; }
    throw error;
  }

  function wrap(proto, name, decide, mapThis) {
    if (!proto || typeof proto[name] !== 'function') return;
    var original = proto[name];
    var guarded = function () {
      if (decide(this, arguments)) deny();
      return original.apply(mapThis ? mapThis(this) : this, arguments);
    };
    Object.defineProperty(proto, name, { value: guarded, writable: false, configurable: false, enumerable: false });
  }

  // ---- localStorage: chỉ cho ghi vài khóa giao diện/chẩn đoán (chủ đề màu, mức log) ----
  var realStorage = null;
  var proxy = null;
  var isStorage = function (self) { return self === realStorage || (proxy !== null && self === proxy); };
  var unwrapStorage = function (self) { return proxy !== null && self === proxy ? realStorage : self; };
  try { realStorage = win.localStorage; } catch (ignored) { /* không dùng được localStorage thì không có gì để chặn */ }
  var storageBlocked = function (key) { return !Object.prototype.hasOwnProperty.call(allowKeys, String(key)); };
  if (realStorage && win.Storage) {
    var sp = win.Storage.prototype;
    wrap(sp, 'setItem', function (self, args) { return isStorage(self) && storageBlocked(args[0]); }, unwrapStorage);
    wrap(sp, 'removeItem', function (self, args) { return isStorage(self) && storageBlocked(args[0]); }, unwrapStorage);
    wrap(sp, 'clear', function (self) { return isStorage(self); }, unwrapStorage);
    // Ghi kiểu thuộc tính (localStorage.khoa = ...) không đi qua setItem: bọc bằng Proxy.
    proxy = new Proxy(realStorage, {
      get: function (target, prop) { var value = Reflect.get(target, prop, target); return typeof value === 'function' ? value.bind(target) : value; },
      set: function (target, prop, value) { if (typeof prop === 'string' && storageBlocked(prop)) deny(); return Reflect.set(target, prop, value, target); },
      deleteProperty: function (target, prop) { if (typeof prop === 'string' && storageBlocked(prop)) deny(); return Reflect.deleteProperty(target, prop); },
      defineProperty: function (target, prop, descriptor) { if (typeof prop === 'string' && storageBlocked(prop)) deny(); return Reflect.defineProperty(target, prop, descriptor); }
    });
    try { Object.defineProperty(win, 'localStorage', { get: function () { return proxy; }, configurable: false }); } catch (ignored) { /* vẫn còn chặn ở nguyên mẫu */ }
  }

  // ---- IndexedDB: chặn ghi vào mọi cơ sở dữ liệu trừ bộ nhớ đệm offline; cho phép nâng cấp lược đồ (versionchange) của chính app ----
  function storeOf(target) {
    if (!target) return null;
    if (target.transaction && target.name !== undefined) return target;       // IDBObjectStore
    if (target.objectStore) return target.objectStore;                          // IDBIndex
    if (target.source) return storeOf(target.source);                           // IDBCursor
    return null;
  }
  function writeBlocked(target) {
    try {
      var store = storeOf(target);
      var tx = store && store.transaction;
      if (!tx) return true;                                   // không xác định được → chặn (an toàn)
      if (tx.mode === 'versionchange') return false;         // nâng cấp lược đồ/migration do app khởi tạo, không phải thao tác của người dùng
      return !Object.prototype.hasOwnProperty.call(allowDatabases, tx.db.name);
    } catch (ignored) { return true; }
  }
  if (win.IDBObjectStore) {
    ['add', 'put', 'delete', 'clear'].forEach(function (name) { wrap(win.IDBObjectStore.prototype, name, function (self) { return writeBlocked(self); }); });
  }
  if (win.IDBCursor) {
    ['update', 'delete'].forEach(function (name) { wrap(win.IDBCursor.prototype, name, function (self) { return writeBlocked(self); }); });
  }
  if (win.IDBFactory) {
    wrap(win.IDBFactory.prototype, 'deleteDatabase', function (self, args) { return !Object.prototype.hasOwnProperty.call(allowDatabases, String(args[0])); });
  }

  // ---- Dải thông báo cố định để người dùng biết vì sao không sửa được ----
  function ribbon() {
    try {
      var doc = win.document;
      if (!doc || !doc.body || doc.getElementById('hakReadOnlyRibbon')) return;
      var bar = doc.createElement('div');
      bar.id = 'hakReadOnlyRibbon';
      bar.textContent = 'Chế độ chỉ xem — bạn có thể xem, in và xuất báo cáo nhưng không thể thay đổi dữ liệu.';
      bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483646;padding:4px 12px;text-align:center;background:#175c9c;color:#fff;' +
        'font:12px/1.4 "Segoe UI",sans-serif;pointer-events:none';
      doc.body.appendChild(bar);
    } catch (ignored) { /* không bắt buộc */ }
  }
  if (win.document && win.document.readyState === 'loading') win.document.addEventListener('DOMContentLoaded', ribbon); else ribbon();
}

// Cấu hình vai trò chỉ xem. Khóa/CSDL lấy từ mã nguồn app (test-readonly-config.js kiểm tra không bị lệch):
//  - localStorage: chỉ chủ đề màu (theme-picker.js) và mức log (logger.js) là cài đặt giao diện cho phép ghi.
//  - IndexedDB: chỉ bộ nhớ đệm báo cáo offline (offline-cache.js) được ghi để xem được báo cáo khi mất mạng; CSDL khoản vay bị khóa.
const READ_ONLY_CONFIG = {
  allowLocalStorageKeys: ['baocaongay_ui_theme', 'baocaongay_log_level'],
  allowDatabases: ['baocaongay-offline'],
  message: 'Chế độ chỉ xem: tài khoản này không được thay đổi dữ liệu.'
};

if (typeof module !== 'undefined' && module.exports) module.exports = { installReadOnlyGuard, READ_ONLY_CONFIG };
