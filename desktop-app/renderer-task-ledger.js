'use strict';
// Sổ tác vụ của TRANG (giao dịch IndexedDB, fetch, tác vụ nghiệp vụ) ở main process: mỗi tác vụ do trang báo qua IPC (hak-task-begin/end).
// Cổng thoát/đổi công ty chờ các tác vụ này; một tác vụ của tài liệu ĐÃ BỊ BỎ (điều hướng/tải lại) không bao giờ kết thúc nên KHÔNG được tồn tại sau điều hướng.
//
// Lỗi gốc đã sửa (E2E "ba công ty" treo 60 giây ở cổng thoát với tác vụ "trang:indexeddb"): trang cũ vẫn chạy từ lúc điều hướng BẮT ĐẦU
// (did-start-navigation) tới lúc điều hướng được XÁC NHẬN (did-navigate). Giao dịch ghi IndexedDB mở trong khoảng đó được đăng ký sau lần dọn thứ nhất,
// rồi tài liệu bị hủy nên sự kiện complete/abort không bao giờ tới → tác vụ mồ côi chặn thoát mãi. Nay dọn lần nữa khi điều hướng được xác nhận
// (các tin nhắn IPC của tài liệu cũ luôn đến trước xác nhận, còn tác vụ của tài liệu mới chỉ bắt đầu sau xác nhận).
function createRendererTaskLedger({ tasks, onOverdue = () => {}, limit = 500 }) {
  const entries = new Map();   // `${webContentsId}:${id}` -> { end, overdue }
  const keyOf = (contentsId, id) => contentsId + ':' + id;
  function drop(contentsId) {
    let dropped = 0;
    for (const [key, entry] of [...entries]) {
      if (!key.startsWith(contentsId + ':')) continue;
      entries.delete(key);
      entry.end();
      dropped++;
    }
    return dropped;
  }
  return {
    begin(contentsId, id, name) {
      if (!Number.isInteger(id) || entries.size > limit) return false;
      const key = keyOf(contentsId, id);
      if (entries.has(key)) return false;
      entries.set(key, { overdue: false, end: tasks.begin('trang:' + String(name).slice(0, 30)) });
      return true;
    },
    end(contentsId, id) {
      const key = keyOf(contentsId, id);
      const entry = entries.get(key);
      if (!entry) return false;
      entries.delete(key);
      entry.end();
      return true;
    },
    overdue(contentsId, id) {
      const entry = entries.get(keyOf(contentsId, id));
      if (!entry || entry.overdue) return false;
      entry.overdue = true;
      try { onOverdue(); } catch { /* không đổi kết quả */ }
      return true;
    },
    drop,
    navigationStarted: drop,
    navigationCommitted: drop,
    size: () => entries.size,
  };
}
module.exports = { createRendererTaskLedger };
