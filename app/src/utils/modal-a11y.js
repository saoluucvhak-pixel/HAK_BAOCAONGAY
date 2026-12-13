/**
 * [2026-12-13] Hành vi bàn phím thống nhất cho mọi hộp thoại `.modalOverlay` (WO, Tàu, Ngân hàng,
 * Khoản vay, Nhập Excel khoản vay) — trước đây chỉ hộp thoại "Định dạng số" (<dialog>) có đủ:
 *  - Mở: đưa tiêu điểm vào ô/nút đầu tiên trong hộp (trừ khi hộp đã tự đặt tiêu điểm), nhớ chỗ cũ.
 *  - Esc: bấm nút Đóng/Huỷ của hộp (nút có id kết thúc bằng "Cancel"), đúng như người dùng tự bấm.
 *  - Tab/Shift+Tab: vòng trong hộp thoại, không lọt ra trang phía sau.
 *  - Đóng: trả tiêu điểm về nút đã mở hộp.
 * Không đổi cách mở/đóng (vẫn bật/tắt lớp `.active`), không đổi chữ nút hay id mà các test dùng.
 * @module utils/modal-a11y
 */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function visibleFocusables(root) {
  return Array.from(root.querySelectorAll(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
}

/** Hộp thoại đang mở trên cùng (mở sau cùng trong DOM). */
function topOverlay() {
  const open = document.querySelectorAll('.modalOverlay.active');
  return open.length ? open[open.length - 1] : null;
}

let installed = false;

export function installModalA11y(doc = document) {
  if (installed || !doc || typeof MutationObserver === 'undefined') return;
  installed = true;
  const opener = new WeakMap();
  const observer = new MutationObserver((records) => {
    for (const rec of records) {
      const el = rec.target;
      if (!el.classList || !el.classList.contains('modalOverlay')) continue;
      const isOpen = el.classList.contains('active');
      const wasOpen = /(^|\s)active(\s|$)/.test(rec.oldValue || '');
      if (isOpen && !wasOpen) {
        const prev = doc.activeElement;
        if (prev && !el.contains(prev)) opener.set(el, prev);
        if (!el.contains(doc.activeElement)) {
          const first = visibleFocusables(el)[0];
          if (first) try { first.focus(); } catch { /* phần tử không nhận tiêu điểm */ }
        }
      } else if (!isOpen && wasOpen) {
        const back = opener.get(el);
        opener.delete(el);
        if (back && back.isConnected && (!doc.activeElement || doc.activeElement === doc.body || el.contains(doc.activeElement))) {
          try { back.focus(); } catch { /* nút đã bị ẩn */ }
        }
      }
    }
  });
  doc.querySelectorAll('.modalOverlay').forEach((el) => observer.observe(el, { attributes: true, attributeFilter: ['class'], attributeOldValue: true }));

  doc.addEventListener('keydown', (e) => {
    const box = topOverlay();
    if (!box) return;
    if (e.key === 'Escape') {
      const cancel = box.querySelector('button[id$="Cancel"]:not([disabled])');
      if (cancel) { e.preventDefault(); cancel.click(); }
      return;
    }
    if (e.key !== 'Tab') return;
    const items = visibleFocusables(box);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0], last = items[items.length - 1], cur = doc.activeElement;
    if (!box.contains(cur)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
  });
}
