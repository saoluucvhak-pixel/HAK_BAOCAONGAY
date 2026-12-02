# HAK_BAOCAONGAY_IMPLEMENTATION_STANDARD V1.0 — Quy chuẩn triển khai Báo cáo ngày HAK

Áp dụng cho `saoluucvhak-pixel/HAK_BAOCAONGAY` theo HAK Group Master V3.3, License Master V1.1, Development Master V1.0. Tài liệu này ghi **quyết định và quy tắc riêng của app**; không thay các chuẩn Group. Trạng thái thực tế của từng yêu cầu nằm ở `HAK_ACCEPTANCE_MATRIX.md`.

## 1. Định danh và bất biến
- Product ID = App ID = `com.hakgroup.baocaongay`. Không đổi.
- Nền tảng: Electron + Vite + JavaScript + helper C# (.NET Framework 4.8). Phiên bản đích 2.7.0; production hiện hành 2.6.1.
- Giao thức HAK4 / HAKA4 / `.haksetup` v4, khóa công khai Ed25519 hiện hành, X25519 + HKDF-SHA256 + AES-256-GCM, DPAPI: **giữ nguyên** (`LICENSE_PROTOCOL_COMPATIBILITY.md`).
- Nghiệp vụ (`app/src/**`): không sửa công thức, làm tròn, biểu mẫu để đáp ứng kiến trúc (`BUSINESS_REGRESSION_REPORT.md`).

## 2. Quyết định kiến trúc đã thống nhất
1. Giữ Electron + Vite + C#. Không bắt buộc chuyển IndexedDB sang SQLite; dữ liệu nằm trong Local Storage/IndexedDB của trình duyệt nhúng, cô lập bằng thư mục `userData` riêng theo hồ sơ.
2. Mỗi công ty có workspace, dữ liệu, giấy phép, tài khoản, sao lưu, nhật ký riêng.
3. Install Admin xác thực bằng tài khoản Windows đang chạy ứng dụng (CredUI + `LogonUser` + so khớp SID), không có mật khẩu riêng của app.
4. Giấy phép khác MST: chỉ tạo hồ sơ mới (cần xác thực quản trị bản cài) hoặc hủy; không có "Dùng dữ liệu hiện tại".
5. Registry hỏng: báo lỗi và dừng an toàn; không tự tạo registry rỗng hoặc mở hồ sơ mặc định.
6. Công cụ cấp phép chính thức: `desktop-app/licensing/HAK-CapPhep-MoiApp.html` (quyết định của chủ dự án). `HAK-CapPhep.html` giữ trong repo đến khi chuyển quy trình phát hành (chưa thay vì quyền release chưa được giao).
7. Chính sách khi hết hạn giữ nguyên: chặn thêm/sửa, giữ xem/in/xuất báo cáo, cho gia hạn hoặc đổi công ty.
8. Không áp dụng nguyên tên file hay module của FSC, Lương, Xuất hàng vào Báo cáo ngày.

## 3. Kiến trúc tin cậy
- **Main process** tạo và giữ ngữ cảnh phiên (công ty, vai trò, đường dẫn). Renderer không tự khai vai trò/MST.
- **Phân quyền** (`authz.js`): mặc định từ chối; Admin cần step-up cho thao tác nhạy cảm; Entry không đổi cấu hình/khôi phục/giấy phép; View không ghi dữ liệu (khóa thêm ở lớp lưu trữ của cửa sổ, `readonly-guard.js`); Install Admin không mặc nhiên vào nghiệp vụ.
- **Tài khoản** (`AccountStore.cs`): scrypt, khóa tạm bền, quản trị viên cuối được bảo vệ, nâng cấp từ v1 có `.v1.bak`.
- **Giấy phép**: kiểm trong phiên (5 phút), cảnh báo 30/15/7/3/1 ngày, đồng hồ chung chống lùi, journal gia hạn có rollback.
- **Dữ liệu**: registry v2 + journal giao dịch + ghi nguyên tử; sao lưu có manifest SHA-256; khôi phục có kiểm định danh (sản phẩm, MST, databaseId).
- **Khôi phục mật khẩu**: `COMPANY_ADMIN_RESET` (quên mật khẩu) và `INSTALL_ADMIN_RESET` (quản trị cài đặt xác thực Windows), mỗi mục đích có phạm vi, id, hạn 15 phút, một lần.

## 4. Quy tắc phát triển
- Kế thừa module hiện có; không tạo hệ thống thứ hai trùng chức năng.
- Mỗi thay đổi có test chứng minh được **đỏ khi bỏ sửa** (kiểm đột biến) và nằm trong CI.
- Test Windows dùng bản QA (`HAK_LICENSE_QA=1`); bản QA không phát hành, lệnh QA trả mã 2 ở bản production (kiểm trong CI).
- Không dùng khóa/giấy phép/dữ liệu thật trong CI, fixture, Git, nhật ký.
- Không bỏ test, giảm assertion, `continue-on-error` cho cổng bắt buộc, hay chạy lại CI để lấy kết quả xanh; lỗi chập chờn phải tìm nguyên nhân gốc (ví dụ `test-report-upgrade.mjs`: toast tự biến mất sau 3,5 giây).
- Nhật ký không chứa mật khẩu, mã bí mật, nội dung sao lưu; chỉ ghi sự kiện và dấu vân tay yêu cầu.

## 5. Phát hành
Merge, tag, ký số và publish là quyền riêng, chỉ làm khi chủ dự án giao rõ. Điều kiện kỹ thuật: cổng G0–G4 trong `HAK_BAOCAONGAY_ACCEPTANCE_CHECKLIST.md`, đúng SHA đã kiểm thử, không còn blocker bắt buộc.
