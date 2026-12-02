'use strict';
// Theo dõi tác vụ bất đồng bộ CỦA TRANG (không đi qua IPC) để đổi công ty chờ chúng xong (UX-01 §11, BC-R02/R03).
// Hàm tự chứa (chuyển bằng toString, chạy ở main world TRƯỚC script của app). Không chặn, không đổi kết quả của API gốc.
//
// Quy tắc vòng đời:
//  - HẾT HẠN KHÔNG PHẢI HOÀN THÀNH: quá OVERDUE_MS tác vụ chuyển sang QUÁ HẠN (main vẫn tính là đang chạy và báo cho người dùng đợi tiếp hoặc hủy đổi công ty).
//    Chỉ fetch GET/HEAD (đọc, không ghi dữ liệu) được hủy (AbortController); khi hủy được xác nhận (fetch bị từ chối) mới kết thúc. Giao dịch IndexedDB, Worker và tác vụ
//    nghiệp vụ không bị ép dừng.
//  - fetch: kết thúc khi ĐỌC XONG body (text/json/blob/arrayBuffer/formData), hủy, hoặc không có body; không phải khi nhận header.
//  - IndexedDB: giao dịch readwrite/versionchange kết thúc ở complete/abort (event error của request không phải kết thúc); gồm cả nâng cấp schema (open → upgradeneeded) và deleteDatabase.
//  - Worker: tin nhắn có id/taskId chỉ kết thúc khi phản hồi cùng id và không phải tiến độ (progress/partial/done=false); không có id thì ghép theo thứ tự; terminate/lỗi kết thúc.
//  - window.hakTrack(tên, hàm): đăng ký ở cấp tác vụ NGHIỆP VỤ (đồng bộ Google Sheets, xuất file, nhập Excel, sao lưu, khôi phục) cho đến khi cả chuỗi xử lý xong.
function installTaskGuard(win) {
  'use strict';
  if (win.__hakTaskGuard) return;
  try { Object.defineProperty(win, '__hakTaskGuard', { value: true, configurable: false }); } catch (ignored) { return; }
  var OVERDUE_MS = 120000;
  function noop() {}
  function begin(name, onOverdue) {
    try {
      var bridge = win.hakTask;
      if (!bridge) return noop;
      var id = bridge.begin(name), done = false;
      var timer = win.setTimeout(function () {
        if (done) return;
        try { if (bridge.overdue) bridge.overdue(id); } catch (ignored) { /* không đổi kết quả */ }
        if (onOverdue) { try { onOverdue(); } catch (ignored) { /* không đổi kết quả */ } }
      }, OVERDUE_MS);
      return function finish() {
        if (done) return;
        done = true;
        win.clearTimeout(timer);
        try { bridge.end(id); } catch (ignored) { /* không đổi kết quả */ }
      };
    } catch (ignored) { return noop; }
  }
  // Khi đóng/đổi công ty, main yêu cầu hủy các tác vụ ĐỌC (fetch GET/HEAD): hủy được xác nhận (fetch bị từ chối) thì tác vụ kết thúc; trong lúc đang đóng, fetch đọc mới bị từ chối ngay
  // (không để vòng thử lại tạo tác vụ mới). Giao dịch ghi/Worker/tác vụ nghiệp vụ KHÔNG bị ép dừng. Hủy việc đóng thì main gọi __hakResumeReads.
  var closing = false, readControllers = [];
  Object.defineProperty(win, '__hakAbortReads', { value: function () { closing = true; readControllers.slice().forEach(function (controller) { controller.abort(); }); }, enumerable: false });
  Object.defineProperty(win, '__hakResumeReads', { value: function () { closing = false; }, enumerable: false });
  win.hakTrack = function (name, fn) {
    var finish = begin(String(name).slice(0, 30));
    var result;
    try { result = fn(); } catch (error) { finish(); throw error; }
    return Promise.resolve(result).then(function (value) { finish(); return value; }, function (error) { finish(); throw error; });
  };
  if (typeof win.fetch === 'function') {
    var nativeFetch = win.fetch;
    win.fetch = function (input, init) {
      var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      var readOnly = method === 'GET' || method === 'HEAD';
      if (readOnly && closing) return Promise.reject(new win.DOMException('Đang đóng công ty: không bắt đầu tải mới.', 'AbortError'));
      var controller = readOnly && typeof win.AbortController === 'function' ? new win.AbortController() : null;
      var finish = begin('fetch', controller ? function () { controller.abort(); } : null);
      if (controller) {
        readControllers.push(controller);
        controller.signal.addEventListener('abort', function () { var at = readControllers.indexOf(controller); if (at >= 0) readControllers.splice(at, 1); }, { once: true });
      }
      var args = arguments;
      if (controller) {
        var outer = (init && init.signal) || (input && input.signal);
        if (outer) { if (outer.aborted) controller.abort(); else outer.addEventListener('abort', function () { controller.abort(); }, { once: true }); }
        controller.signal.addEventListener('abort', finish, { once: true });   // hủy được xác nhận → kết thúc
        args = [input, Object.assign({}, init || {}, { signal: controller.signal })];
        if (input && typeof input === 'object' && typeof input.url === 'string' && !init) args = [new win.Request(input, { signal: controller.signal })];
      }
      var result;
      var release = function () { if (controller) { var at = readControllers.indexOf(controller); if (at >= 0) readControllers.splice(at, 1); } finish(); };
      try { result = nativeFetch.apply(this, args); } catch (error) { release(); throw error; }
      return result.then(function (response) {
        if (!response || !response.body || response.bodyUsed) { release(); return response; }
        Object.defineProperty(response, '__hakFinish', { value: release, enumerable: false });
        return response;
      }, function (error) { release(); throw error; });
    };
    var proto = win.Response && win.Response.prototype;
    ['text', 'json', 'arrayBuffer', 'blob', 'formData'].forEach(function (method) {
      if (!proto || typeof proto[method] !== 'function') return;
      var native = proto[method];
      proto[method] = function () {
        var finish = this.__hakFinish;
        var promise = native.apply(this, arguments);
        if (finish) promise.then(finish, finish);
        return promise;
      };
    });
  }
  if (win.IDBDatabase && win.IDBDatabase.prototype.transaction) {
    var nativeTransaction = win.IDBDatabase.prototype.transaction;
    win.IDBDatabase.prototype.transaction = function (stores, mode) {
      var tx = nativeTransaction.apply(this, arguments);
      if (mode === 'readwrite' || mode === 'versionchange') {
        var finish = begin('indexeddb');
        ['complete', 'abort'].forEach(function (name) { tx.addEventListener(name, finish, { once: true }); });
      }
      return tx;
    };
  }
  if (win.IDBFactory && win.IDBFactory.prototype.open) {
    var nativeOpen = win.IDBFactory.prototype.open;
    win.IDBFactory.prototype.open = function () {
      var request = nativeOpen.apply(this, arguments);
      request.addEventListener('upgradeneeded', function () {
        var finish = begin('indexeddb-schema');
        var tx = request.transaction;
        if (tx) ['complete', 'abort'].forEach(function (name) { tx.addEventListener(name, finish, { once: true }); }); else finish();
      });
      return request;
    };
    var nativeDelete = win.IDBFactory.prototype.deleteDatabase;
    win.IDBFactory.prototype.deleteDatabase = function () {
      var request = nativeDelete.apply(this, arguments);
      var finish = begin('indexeddb-delete');
      ['success', 'error'].forEach(function (name) { request.addEventListener(name, finish, { once: true }); });
      return request;
    };
  }
  if (win.Worker && win.Worker.prototype.postMessage) {
    var nativePost = win.Worker.prototype.postMessage;
    var nativeTerminate = win.Worker.prototype.terminate;
    var pending = new WeakMap();   // worker -> [{ key, finish }]
    var keyOf = function (data) { return data && typeof data === 'object' ? (data.taskId !== undefined ? data.taskId : data.id) : undefined; };
    var isProgress = function (data) { return !!data && typeof data === 'object' && (data.progress !== undefined || data.partial === true || data.done === false); };
    var release = function (worker, data) {
      var queue = pending.get(worker);
      if (!queue || !queue.length || isProgress(data)) return;
      var key = keyOf(data);
      var index = key === undefined ? queue.findIndex(function (item) { return item.key === undefined; }) : queue.findIndex(function (item) { return item.key === key; });
      if (index < 0 && key === undefined) index = 0;
      if (index >= 0) queue.splice(index, 1)[0].finish();
    };
    win.Worker.prototype.postMessage = function (message) {
      var worker = this, queue = pending.get(worker);
      if (!queue) {
        queue = [];
        pending.set(worker, queue);
        worker.addEventListener('message', function (event) { release(worker, event.data); });
        worker.addEventListener('messageerror', function () { release(worker, undefined); });
        worker.addEventListener('error', function () { while (queue.length) queue.shift().finish(); });
      }
      var item = { key: keyOf(message), finish: begin('worker') };
      queue.push(item);
      try { return nativePost.apply(this, arguments); }
      catch (error) { queue.splice(queue.indexOf(item), 1); item.finish(); throw error; }
    };
    win.Worker.prototype.terminate = function () {
      var queue = pending.get(this);
      while (queue && queue.length) queue.shift().finish();
      return nativeTerminate.apply(this, arguments);
    };
  }
}
module.exports = { installTaskGuard };
