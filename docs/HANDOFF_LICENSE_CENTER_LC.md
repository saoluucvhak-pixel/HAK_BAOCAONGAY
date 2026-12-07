# Bàn giao cho đầu mối License Center dùng chung — LC-07/25/26/30/32

Lập 06/12/2026. Nền bằng chứng: mã sản phẩm BAOCAONGAY `487c11b73290f10ddaab42d3f93043f6aa124a9f`, CI 9/9 [run 47695875814](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47695875814) (hồ sơ `44f3b43`). Chi tiết và trích dẫn mã: `docs/evidence/audit-lc.md`.

Bàn giao không làm đổi trạng thái: các dòng dưới đây **không** thành PASS chỉ vì đã chuyển. BAOCAONGAY không sửa issuer, vault, khóa hay giao thức ký.

| ID | Yêu cầu (nguyên văn ma trận) | Lỗi / thiếu sót ở License Center | Bằng chứng | Trạng thái BAOCAONGAY |
|---|---|---|---|---|
| LC-07 | "MST sai/thiếu hoặc xung đột: cách ly, xử lý thủ công" | Issuer khóa danh sách công ty theo tên công ty chuẩn hóa, không kiểm MST trùng: hai công ty khác tên cùng MST đều lưu được (kết luận từ đọc mã `HAK-CapPhep-MoiApp.html` dòng 531, 604-610; chưa có test khẳng định). | Phía app chặn đúng: `registry.js` đưa MST sai/trùng vào `recovery_required`, báo DUPLICATE_MST; `test-registry.js`. | PARTIAL |
| LC-25 | "Tự khóa, khóa tay, reload: cần xác thực lại" | Issuer không có nút khóa tay và không tự khóa theo thời gian (vault mở suốt đời tab). | Reload cần nhập lại mật khẩu, sai mật khẩu bị từ chối: `app/tests/test-license-issuer-lc.mjs` (CI `desktop`/`build-test`). | PARTIAL |
| LC-26 | "Re-auth cho reset/export vault/đổi password/batch" | Nút xuất vault (`exportIssuer`, dòng 355) tải `readVault()` không hỏi mật khẩu; chưa có chức năng đổi mật khẩu hay ký hàng loạt để kiểm. | Khôi phục luôn đòi mật khẩu (test cùng tệp). | PARTIAL |
| LC-30 | "Sổ phát hành có journal; lỗi ghi sổ không báo thành công" | Sổ vẫn là mảng `localStorage` cắt 1000 dòng, chưa là journal giao dịch. | Lỗi ghi sổ: không hiện mã, không báo "Đã cấp", sổ không đổi (test cùng tệp). | PARTIAL |
| LC-32 | "Backup/restore danh mục không đổi key, không mất lịch sử" | Sổ phát hành chỉ xuất được, không nhập lại được: chuyển máy mất lịch sử nếu không giữ tệp. | Xuất/nhập danh mục không đổi/sinh khóa (test cùng tệp). | PARTIAL |

**Đề nghị cho chủ License Center** (quyết định thuộc License Center, không thuộc BAOCAONGAY): chặn hoặc cảnh báo MST trùng; thêm khóa tay và tự khóa; hỏi mật khẩu khi xuất vault; biến sổ phát hành thành journal; thêm nhập lại sổ. Sau khi sửa, cần test khẳng định và SHA mới thì mới xét lại các dòng.

## Đơn vị phụ trách và phạm vi
- **Đơn vị phụ trách:** đầu mối License Center dùng chung (issuer `HAK-CapPhep-MoiApp.html`, vault, sổ phát hành). BAOCAONGAY chỉ là bên dùng giấy phép.
- **Chức năng thuộc BAOCAONGAY (đã có bằng chứng):** nhận diện MST sai/trùng và đưa vào `recovery_required` (LC-07 phía app); xác minh giấy phép/Product ID/MST khi mở; không nhận mã khôi phục production.
- **Khoảng trống thuộc License Center:** LC-07 kiểm MST trùng ở issuer; LC-25 khóa tay/tự khóa; LC-26 hỏi mật khẩu khi xuất vault; LC-30 sổ phát hành dạng journal; LC-32 nhập lại sổ phát hành.
- **Phạm vi bằng chứng:** các PASS/PARTIAL ở trên là kết quả QA/khóa thử theo từng tiêu chí, không phải production PASS. Không cần mã HAKA4 mới để xử lý các dòng này.
