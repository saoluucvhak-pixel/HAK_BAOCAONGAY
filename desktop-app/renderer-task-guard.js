'use strict';
// Theo dõi tác vụ bất đồng bộ CỦA TRANG (không đi qua IPC): đồng bộ Google Sheets (fetch), ghi IndexedDB (backup/restore/lưu sổ vay/danh mục),
// tác vụ Web Worker (đọc Excel, tạo báo cáo/tổng hợp). Mỗi tác vụ đăng ký vào sổ tác vụ của main (hakTask.begin/end) để đổi công ty chờ drain (UX-01 §11).
// Hàm tự chứa (chuyển bằng toString, chạy ở main world TRƯỚC script của app). Không chặn, không đổi kết quả của API gốc; mọi tác vụ có hạn tối đa để không treo vô hạn.
function installTaskGuard(win) {
  'use strict';
  if (win.__hakTaskGuard) return;
  try { Object.defineProperty(win, '__hakTaskGuard', { value: true, configurable: false }); } catch (ignored) { return; }
  var MAX_MS = 120000;
  function begin(name) {
    try {
      var bridge = win.hakTask;
      if (!bridge) return function () {};
      var id = bridge.begin(name), done = false;
      var timer = win.setTimeout(finish, MAX_MS);
      function finish() { if (done) return; done = true; win.clearTimeout(timer); try { bridge.end(id); } catch (ignored) { /* không đổi kết quả */ } }
      return finish;
    } catch (ignored) { return function () {}; }
  }
  if (typeof win.fetch === 'function') {
    var nativeFetch = win.fetch;
    win.fetch = function () {
      var finish = begin('fetch');
      var result;
      try { result = nativeFetch.apply(this, arguments); } catch (error) { finish(); throw error; }
      return result.then(function (value) { finish(); return value; }, function (error) { finish(); throw error; });
    };
  }
  if (win.IDBDatabase && win.IDBDatabase.prototype.transaction) {
    var nativeTransaction = win.IDBDatabase.prototype.transaction;
    win.IDBDatabase.prototype.transaction = function (stores, mode) {
      var tx = nativeTransaction.apply(this, arguments);
      if (mode === 'readwrite' || mode === 'versionchange') {
        var finish = begin('indexeddb');
        ['complete', 'abort', 'error'].forEach(function (name) { tx.addEventListener(name, finish, { once: true }); });
      }
      return tx;
    };
  }
  if (win.Worker && win.Worker.prototype.postMessage) {
    var nativePost = win.Worker.prototype.postMessage;
    var pending = new WeakMap();
    win.Worker.prototype.postMessage = function () {
      var queue = pending.get(this);
      if (!queue) {
        queue = [];
        pending.set(this, queue);
        var release = function () { var finish = queue.shift(); if (finish) finish(); };
        this.addEventListener('message', release);
        this.addEventListener('error', function () { while (queue.length) queue.shift()(); });
        this.addEventListener('messageerror', release);
      }
      queue.push(begin('worker'));
      return nativePost.apply(this, arguments);
    };
  }
}
module.exports = { installTaskGuard };
