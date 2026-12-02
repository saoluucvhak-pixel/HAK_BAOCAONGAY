/** Đăng ký tác vụ nghiệp vụ dài (đồng bộ Google Sheets, xuất file, nhập Excel, sao lưu, khôi phục) với app desktop để đổi công ty chờ xong.
 *  Bản web (không có app desktop) chạy thẳng. Không đổi kết quả/ngoại lệ của hàm gốc. */
export function trackTask(name, fn) {
  const track = globalThis.hakTrack;
  return typeof track === 'function' ? track(name, fn) : fn();
}
