# BUSINESS_REGRESSION_REPORT — Bảo toàn nghiệp vụ Báo cáo ngày HAK

Phạm vi: chứng minh việc nâng cấp V3.3 (đa công ty, tài khoản, giấy phép, sao lưu) **không đổi nghiệp vụ**: công thức, số liệu, làm tròn, biểu mẫu, cấu hình Google Sheets. Kết luận dựa trên bằng chứng dưới đây; phần chưa chứng minh được ghi rõ.

## 1. Bằng chứng không thay đổi mã nghiệp vụ

So nhánh `claude/admiring-newton-5fwfib` với `main` (base `4e994de`):

| Phạm vi | Kết quả |
|---|---|
| `app/src/**` (toàn bộ mã nghiệp vụ: báo cáo, khoản vay, kiểm lâm, xuất file, định dạng số) | **Không có tệp nào thay đổi** |
| `app/` ngoài `tests/` | Chỉ `app/package-lock.json` (nâng `cross-spawn` 7.1.2 để qua `npm audit`; không đổi `package.json`) |
| Mẫu báo cáo đã dựng `desktop-app/app/index.html` | Không đổi |
| `desktop-app/` mã sản phẩm | Đổi: registry, journal, workspaces, authz, audit, backup-folder, expiry-warning, forestry-export (chỉ chọn/kiểm tra thư mục), readonly-guard, preload, main, các tệp C# (giấy phép, tài khoản, xác thực), `package.json` (version) |

Kết luận: công thức, tính lãi, làm tròn, định dạng và biểu mẫu **không bị sửa**. Việc "Chỉ xem" (`readonly-guard.js`) chỉ chặn ghi ở lớp lưu trữ của cửa sổ cho vai trò View; không đổi cách tính.

## 2. Kiểm thử nghiệp vụ tự động (chạy trong job `build-test`, 61 test)

Mỗi test dưới đây đạt trên CI ở HEAD đã ghi trong `HAK_ACCEPTANCE_MATRIX.md`. Ánh xạ với tiêu chí BC:

| Nhóm | Test | Tiêu chí BC liên quan |
|---|---|---|
| Thu mua, báo cáo ngày | test-report-service, test-report-upgrade (10.001 phiếu), test-export-golden, test-dm-recalc, test-report-tonghop-bank | BC-07, 09, 10, 11, 15, 19 |
| Sổ tiền vay | test-khoanvay, test-khoanvay-model, test-tienvay-import, test-tienvay-opening, test-loan-db-timeout, test-bank-kpi, test-bank-tabs | BC-16, 17, 18, 19 |
| Xuất hàng, phân bổ tàu | test-report-xuathang-tau, test-tau-assignment | BC-12, 13, 14 |
| Hỗ trợ, hoa hồng | test-report-hotro-hoahong | BC-20 |
| Hồ sơ lâm sản | test-forestry-report, -format, -pdf, -save-ui, -folder-ui | BC-21, 22 |
| Xuất Excel/PDF, in | test-export-golden, test-export-filter-period, test-pdf-*, test-print-* | BC-24, 26 |
| Số, làm tròn, định dạng, ngày | test-rounding-escape, test-number-parse-strict, test-format-everywhere, test-date-validity | BC-25, 26 |
| Offline, lỗi lưu, sao lưu | test-offline-cache, test-offline-timeout, test-save-failure-ui, test-yearly-backup, test-backup-noidb, test-storage-restore | BC-27 (một phần), 28, 29 |

Ở tầng ứng dụng desktop: `test-multi-company.js` (3 công ty: cô lập thư mục/giấy phép, MST trùng, sao lưu riêng, chặn khôi phục chéo công ty) hỗ trợ BC-01.

## 3. Chưa chứng minh được (không tuyên bố đạt)

| Tiêu chí | Tình trạng | Lý do |
|---|---|---|
| BC-02, BC-03 | NOT_RUN | Chưa có test mở hai hồ sơ trong Electron thật và đối chiếu IndexedDB/LocalStorage |
| BC-06 | NOT_RUN | Chưa có test nhập lại phiếu cân (chống nhân đôi) |
| BC-08 | NOT_RUN | Chưa có test riêng quy đổi đơn vị |
| BC-27 | NOT_RUN | Chưa có test offline cache giữa hai công ty |
| BC-24 | PARTIAL | Chưa có kiểm tra xuất Word riêng |
| BC-30 | BLOCKED | Đối chiếu trước/sau nâng cấp cần chạy bản production 2.6.1 (`installer-v2.6.1-27.1`) trên cùng dữ liệu; bản đó đòi giấy phép ký bằng khóa HAK thật, không có trong CI |

Golden fixture riêng cho từng nghiệp vụ so với bản production chưa được lập: cần dữ liệu thật hoặc bộ dữ liệu thử được chủ dự án duyệt.

## 4. Khuyến nghị để đóng các mục còn lại
1. Chủ dự án chạy bản 2.6.1 production và bản 2.7.0 trên **cùng bộ dữ liệu thử** (không dùng dữ liệu thật trong CI), xuất cùng bộ báo cáo, so Excel/PDF (BC-30).
2. Bổ sung test chống nhập lại phiếu cân (BC-06) và test hai hồ sơ Electron (BC-02, 03, 27) khi có kịch bản nghiệp vụ được duyệt.
