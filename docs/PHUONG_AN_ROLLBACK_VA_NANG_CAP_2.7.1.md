# Phương án Rollback và chuẩn bị nâng cấp production 2.7.0 → 2.7.1

Lập 06/12/2026. Chỉ trình phương án và giới hạn; **không tuyên bố PASS** cho Rollback hay nâng cấp trên EXE cuối.

## 1. Hiện trạng Rollback (đọc từ mã)
- `desktop-app/build/installer.nsh` chỉ có `customInit` và `customInstall` (install-guard, setup-fence, keep-license; kích hoạt chỉ khi keep-license thất bại). Không có `customUnInstall`; không có cơ chế tự khôi phục chương trình cũ khi Setup lỗi giữa chừng.
- Dữ liệu người dùng, giấy phép (`license.haklic`, DPAPI) và `clock.json` nằm ngoài thư mục cài (`%LOCALAPPDATA%\HAK\BaoCaoNgay`), không bị Setup/Repair/Uninstall xóa. Vì vậy một lần nâng cấp lỗi **không làm mất dữ liệu**, nhưng chương trình cũ **không tự quay lại**.
- Đã chứng minh trên CI: Setup bị kill trước khi chép tệp thì dữ liệu/chương trình cũ giữ nguyên và Setup thứ hai bị từ chối nếu hàng rào còn; có journal giao dịch dữ liệu thì Setup thoát 33/34 không đụng gì. Test ngắt Setup **giữa lúc chép tệp** đã có từ 07/12/2026 (xem mục 1b, run 47778895644); chưa điều khiển nút Hủy của wizard.

## 1b. Đối chiếu bằng chứng phục hồi (07/12/2026) — kết luận PARTIAL, không tự thêm rollback
| Yếu tố | Bằng chứng | Mức |
|---|---|---|
| Dữ liệu và giấy phép nằm ngoài thư mục cài | Mã + test cài/gỡ/Repair giữ nguyên (CI 9/9) | Đạt |
| Sao lưu | Có sao lưu dữ liệu và test sao lưu/khôi phục; luồng nâng cấp so sánh cây sao lưu trước/sau (`verify-production-upgrade.ps1`). **Không có bước tự sao lưu ép buộc ngay trước khi Setup chép tệp.** | Một phần |
| Cài lại 2.7.0 đè lên 2.7.1 | **Mới (CI run 47742914809, job 146378031013, `production-upgrade-flow.ps1` bước 5 `phucHoi`)**: sau hai ca nâng cấp, cài tương tác lại bộ 2.7.0 (bản dựng khóa thử/QA) đè lên 2.7.1, kích hoạt lại, kiểm giấy phép, mở lại app, so snapshot với trước nâng cấp: PASS. Phát hiện: bộ cài 2.7.0 đòi kích hoạt lại (cài im lặng thoát mã 31, cả khi đè lên 2.7.0) nên rollback cần giấy phép mới | Đạt trên QA/khóa thử; chưa trên EXE production 2.7.0 |
| Tương thích ngược dữ liệu sau 2.7.1 | Cùng ca trên: dữ liệu, tài khoản, khoản vay, báo cáo sau khi 2.7.0 mở lại khớp snapshot trước nâng cấp (không bao gồm dữ liệu do 2.7.1 tạo thêm sau nâng cấp, ví dụ nhiều công ty) | Một phần |
| Mở lại ứng dụng sau nâng cấp | Có (test nâng cấp, cài đè hai lần, mở lại khớp dữ liệu) — chỉ theo chiều 2.7.0→2.7.1 | Đạt (một chiều) |

**Setup bị dừng giữa lúc chép tệp (mới, 07/12/2026, [run 47778895644](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47778895644), job 146492766220, `app/tests/windows-installer-upgrade.mjs`):** Setup im lặng bị TerminateProcess ngay khi quan sát thấy `Báo cáo ngày.exe` đang được ghi. Kết quả: (1) mã băm giấy phép, tài khoản, cấu hình, dữ liệu trình duyệt và bản sao lưu **không đổi**; (2) chương trình **bị hỏng** (app.asar và tệp chạy chính khác bản trước; khởi động kiểm tra giấy phép thoát mã 3221225595 = 0xC000007B) — ứng dụng **không tự mở lại được** cho đến khi chạy lại Setup; (3) chạy lại cùng bộ cài bỏ qua hàng rào của tiến trình đã chết, nhả hàng rào, phục hồi đúng mã băm app.asar/tệp chính, giấy phép hợp lệ, ứng dụng mở lại đúng từng dòng/tổng nghiệp vụ. Giới hạn: không có tự quay lại chương trình cũ; khôi phục sau gián đoạn bắt buộc chạy lại Setup. Không thêm khả năng hạ phiên bản.

Kết luận: có bằng chứng cài lại 2.7.0 phục hồi được dữ liệu trên bản dựng khóa thử; **chưa** có trên EXE 2.7.0 production đã kích hoạt, chưa có ca dữ liệu do 2.7.1 tạo thêm, và không có rollback tự động/ép sao lưu trước Setup. Rollback vẫn PARTIAL; không đổi tiêu chí.

## 2. Phương án đề xuất cho bản sau (không thuộc 2.7.1)
1. **Giới hạn chấp nhận được (không đổi mã):** coi "khôi phục" = cài lại bộ cài 2.7.0 chính thức đè lên (dữ liệu và giấy phép giữ nguyên, đã có bằng chứng cài đè/Repair). Ghi vào hướng dẫn phát hành. Rủi ro: dữ liệu đã được 2.7.1 migrate có thể không đọc được bởi 2.7.0 — phải kiểm tính tương thích ngược của định dạng dữ liệu trước khi hứa hẹn.
2. **Nếu cần rollback tự động:** sao lưu thư mục chương trình cũ vào `<install>\.rollback` ở `customInit`, khôi phục khi `customInstall` thất bại hoặc Setup bị hủy; thêm test ngắt Setup giữa chừng trên Windows CI. Đây là thay đổi cơ chế cài nên cần chủ sở hữu phê duyệt.

## 3. Chuẩn bị nâng cấp production thật (chưa chạy)
Điều kiện chạy: workflow `release-installer.yml`, input `production_upgrade=true`, ghim **đúng EXE cuối**:
- `candidate_run` = `47967783938`
- `candidate_sha256` = `fa7640bc844acd0017ebfabcb7933fb2031cd22f85c9ccf317ee33c666dd0e64`
- `candidate_source_sha` = `19d898bbf31997a43548ef219363cd05d9b7df1f`
(mặc định input trong workflow có thể còn trỏ EXE cũ; khi chạy phải nhập đúng ba giá trị trên. Script `verify-production-upgrade.ps1` đã kiểm SHA-256, nguồn, attestation, bảo toàn giấy phép/tài khoản/databaseId/MST/thư mục/sao lưu và `--hak-check-license` sau nâng cấp; `compare-exports.mjs` kiểm mẫu xuất.)
Bước kích hoạt bản 2.7.0 cần giấy phép production do chủ sở hữu cấp qua **kênh riêng**; `allow_public_exchange` mặc định tắt vì Issue/Actions log công khai. Không dùng giấy phép giả hay khóa thử thay cho bằng chứng production. Chỉ khi có điều kiện này mới ghi TC-66/RC-59/BC-30 trên EXE cuối.

Việc có thể làm ngay không cần giấy phép production (đã có trên CI, EXE QA cùng mã): `desktop-production-equivalent-upgrade` (tập dượt khóa thử, cổng xuất nay bắt buộc), cài đè hai lần, Repair, hủy Setup bằng kill, A→B→C→A.

## 4. Điều kiện chạy ca nâng cấp
Máy Windows QA cách ly + hồ sơ 2.7.0 đã kích hoạt hợp lệ. Chưa có thì ca giữ NOT_RUN; không xin lặp, không dùng fixture thay thế.
