# Rà soát phụ thuộc `npm audit` (08/12/2026)

## app/ (đi vào bản dựng báo cáo/xuất Excel) — ĐÃ KHẮC PHỤC TOÀN BỘ
| Advisory | Đường vào | Xử lý |
|---|---|---|
| unzipper ≤0.12.3 Zip Slip (GHSA-2756-j7rr-9464, High) | exceljs 4.4.0 → unzipper ^0.10.11 | `overrides.unzipper=0.12.5` |
| glob ≤14.0.5 (GHSA-c6wh-w8c3-cv3g, Moderate) → archiver-utils → archiver/zip-stream → exceljs; rimraf | exceljs 4.4.0 → archiver ^5 | `overrides.glob=15.0.2` (rimraf không còn trong cây) |
| uuid <11.1.1 | exceljs | đã ghim 11.1.1 từ trước |

Kết quả: `npm audit` ở `app/` = **0 lỗ hổng**. `npm audit fix --force` KHÔNG dùng: nó đề xuất hạ exceljs xuống 1.7.0.
Tương thích: `app/tests/test-dependency-security.mjs` (trong CI) — khóa phiên bản unzipper/glob, `glob.sync` và `archiver-utils` nạp được, exceljs ghi/đọc bộ đệm-tệp-luồng với nhiều sheet, ngày, số, công thức, Unicode (cả tiếng Việt, CJK, emoji), ô gộp, từ chối tệp hỏng. Các bài hồi quy xuất Excel/PDF/golden của CI vẫn chạy trên cây phụ thuộc mới.
Phạm vi khai thác thực tế trước khi sửa: glob chỉ bị gọi qua `archiver.glob()` (không dùng bởi exceljs); unzipper chỉ qua đọc xlsx (không giải nén ra đĩa). Vẫn vá vì yêu cầu bảo mật.

## desktop-app/ (công cụ dựng, devDependencies — KHÔNG đóng gói vào EXE) — ĐÃ KHẮC PHỤC (cập nhật cuối ngày 08/12/2026; phần dưới là lịch sử các thử nghiệm trước đó)
11 Moderate: glob ≤14.0.5, minimatch 7.0.0–11.0.7 (GHSA-g3hv-75wg-m249), và chuỗi `@electron/asar → app-builder-lib → electron-builder`, `rimraf → temp/electron-winstaller`.
- electron-builder đang ở bản mới nhất (26.18.0) và ghim `@electron/asar 3.4.1`; npm chỉ đề xuất "fix" bằng cách HẠ electron-builder xuống 24.13.3 (không chấp nhận).
- Thử `overrides.glob=15.0.2`: `@electron/asar 3.4.1` `createPackage` không hoàn tất (API glob đổi sang Promise, mã dùng `promisify`) ⇒ gãy bước dựng EXE. Không áp dụng.
- Thử `overrides.@electron/asar=4.3.4`: audit chỉ giảm 11 → 10 (glob ≤14.0.5 vẫn còn qua `rimraf`/`temp`); đổi bộ đóng gói asar của EXE mà chưa có lợi ích bảo mật tương xứng ⇒ không áp dụng.
- Khả năng khai thác: các thư viện này chỉ chạy trên máy/runner dựng với dữ liệu do chính kho mã cung cấp, không chạy trong ứng dụng đã cài và không xử lý dữ liệu người dùng; advisory glob cần `ignore` tuyệt đối + `root` có dấu ngoặc nhọn; minimatch DoS cần mẫu glob do kẻ tấn công điều khiển — đều không có trong chuỗi dựng.
- Kiểm soát thay thế: cổng `npm audit --audit-level=high` giữ nguyên cho cả hai gói (đạt); bộ dựng chạy trên runner tạm của CI; EXE có attestation và quét RC-58.
- Đề xuất: theo dõi bản electron-builder kế tiếp dùng `@electron/asar ≥4`; xem xét lại khi có.

## Đối chiếu yêu cầu rà soát 11 Moderate (08/12/2026)
1. **Có đi vào EXE/runtime không:** KHÔNG. Cả 11 gói là `devDependencies` của công cụ dựng (`electron-builder`, `@electron/asar`, `app-builder-lib`, `rimraf`, `temp`, `glob`, `minimatch`…). `package.json > build.files` là danh sách trắng (18 tệp mã + `app/**/*`); kiểm chứng trên chính EXE ứng viên `df7af46a…7067c9` (dry-run 48059111462): `app.asar` **không có `node_modules`** và không có tệp `.js` lạ.
2. **Runner dựng cách ly:** dựng chỉ trên GitHub-hosted `windows-latest` (VM tạm, hủy sau mỗi lượt), `publish=false`, quyền workflow tối thiểu; đầu vào dựng là mã nguồn của PR/nhánh đã review + lockfile; EXE có attestation Sigstore gắn source SHA.
3. **Đầu vào quy trình dựng:** từ kho đáng tin cậy; không nhận mẫu glob/đường dẫn từ người dùng cuối hay dữ liệu khách hàng (điều kiện khai thác của cả hai advisory).
4. **Cổng giữ nguyên:** `npm audit --audit-level=high` cho `app/` và `desktop-app/` (đạt).
5. **Theo dõi bản vá:** khi `electron-builder` phát hành bản dùng `@electron/asar ≥4` (glob ^14.0.6+/minimatch ^11.0.8+) thì nâng và chạy lại bộ dựng + `verify-candidate-installed.mjs`.
6. **Trạng thái:** CHƯA được duyệt. Chủ sở hữu/người có thẩm quyền quyết định chấp nhận ngoại lệ có điều kiện (các mục 1–5) hoặc yêu cầu nghiên cứu thay thế công cụ đóng gói. Nếu không duyệt: tiếp tục thử nâng `@electron/asar`/`electron-builder` ở nhánh riêng với kiểm thử dựng đầy đủ.

## Cập nhật cuối 08/12/2026 — 11 Moderate của desktop-app ĐÃ KHẮC PHỤC, không cần ngoại lệ
Chủ sở hữu yêu cầu không duyệt ngoại lệ chung; xử lý từng advisory: glob ≤14.0.5 (GHSA-c6wh-w8c3-cv3g) và minimatch ≤11.0.7 (GHSA-g3hv-75wg-m249, GHSA-… escape) là gốc của cả 11 gói. Nâng đúng chuỗi tương thích: `overrides` `@electron/asar 4.3.4` (thiết kế cho glob ^14, trước đó 3.4.1 không chạy với glob ≥15), `glob 14.0.8`, `minimatch 11.0.11`, `rimraf 6.1.3` → `npm audit` = **0 lỗ hổng** ở cả `app/` và `desktop-app/`.
Hồi quy sau sửa: CI 9/9 xanh trên `244a17a` (run 48027788106: dựng bộ cài QA, E2E đóng gói, nâng cấp tập dượt, bảo mật); EXE dựng lại run 48058652297 (`df7af46a…7067c9`) và kiểm lại mã trong gói (dry-run 48059111462): app.asar giống nguồn, không có node_modules, TC-41 119 ca, IPC đúng danh sách. Không còn ngoại lệ nào.
