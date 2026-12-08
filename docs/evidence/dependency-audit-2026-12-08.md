# Rà soát phụ thuộc `npm audit` (08/12/2026)

## app/ (đi vào bản dựng báo cáo/xuất Excel) — ĐÃ KHẮC PHỤC TOÀN BỘ
| Advisory | Đường vào | Xử lý |
|---|---|---|
| unzipper ≤0.12.3 Zip Slip (GHSA-2756-j7rr-9464, High) | exceljs 4.4.0 → unzipper ^0.10.11 | `overrides.unzipper=0.12.5` |
| glob ≤14.0.5 (GHSA-c6wh-w8c3-cv3g, Moderate) → archiver-utils → archiver/zip-stream → exceljs; rimraf | exceljs 4.4.0 → archiver ^5 | `overrides.glob=15.0.2` (rimraf không còn trong cây) |
| uuid <11.1.1 | exceljs | đã ghim 11.1.1 từ trước |

Kết quả: `npm audit` ở `app/` = **0 lỗ hổng**. `npm npm audit fix --force` KHÔNG dùng: nó đề xuất hạ exceljs xuống 1.7.0.
Tương thích: `app/tests/test-dependency-security.mjs` (trong CI) — khóa phiên bản unzipper/glob, `glob.sync` và `archiver-utils` nạp được, exceljs ghi/đọc bộ đệm-tệp-luồng với nhiều sheet, ngày, số, công thức, Unicode (cả tiếng Việt, CJK, emoji), ô gộp, từ chối tệp hỏng. Các bài hồi quy xuất Excel/PDF/golden của CI vẫn chạy trên cây phụ thuộc mới.
Phạm vi khai thác thực tế trước khi sửa: glob chỉ bị gọi qua `archiver.glob()` (không dùng bởi exceljs); unzipper chỉ qua đọc xlsx (không giải nén ra đĩa). Vẫn vá vì yêu cầu bảo mật.

## desktop-app/ (công cụ dựng, devDependencies — KHÔNG đóng gói vào EXE) — NGOẠI LỆ RỦI RO, đề nghị chủ sở hữu duyệt
11 Moderate: glob ≤14.0.5, minimatch 7.0.0–11.0.7 (GHSA-g3hv-75wg-m249), và chuỗi `@electron/asar → app-builder-lib → electron-builder`, `rimraf → temp/electron-winstaller`.
- electron-builder đang ở bản mới nhất (26.18.0) và ghim `@electron/asar 3.4.1`; npm chỉ đề xuất "fix" bằng cách HẠ electron-builder xuống 24.13.3 (không chấp nhận).
- Thử `overrides.glob=15.0.2`: `@electron/asar 3.4.1` `createPackage` không hoàn tất (API glob đổi sang Promise, mã dùng `promisify`) ⇒ gãy bước dựng EXE. Không áp dụng.
- Thử `overrides.@electron/asar=4.3.4`: audit chỉ giảm 11 → 10 (glob ≤14.0.5 vẫn còn qua `rimraf`/`temp`); đổi bộ đóng gói asar của EXE mà chưa có lợi ích bảo mật tương xứng ⇒ không áp dụng.
- Khả năng khai thác: các thư viện này chỉ chạy trên máy/runner dựng với dữ liệu do chính kho mã cung cấp, không chạy trong ứng dụng đã cài và không xử lý dữ liệu người dùng; advisory glob cần `ignore` tuyệt đối + `root` có dấu ngoặc nhọn; minimatch DoS cần mẫu glob do kẻ tấn công điều khiển — đều không có trong chuỗi dựng.
- Kiểm soát thay thế: cổng `npm audit --audit-level=high` giữ nguyên cho cả hai gói (đạt); bộ dựng chạy trên runner tạm của CI; EXE có attestation và quét RC-58.
- Đề xuất: theo dõi bản electron-builder kế tiếp dùng `@electron/asar ≥4`; xem xét lại khi có.
