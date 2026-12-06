# Báo cáo kiểm chứng BC-01…BC-30 (nghiệp vụ Báo cáo ngày HAK)

Nhóm BUSINESS+DOC. Tài liệu này **không phải chứng nhận nghiệm thu** và không thay `HAK_ACCEPTANCE_MATRIX.md`; nó ghi lại bằng chứng có thật cho từng tiêu chí để agent chính/KCS đối chiếu. Không đổi công thức hay chính sách nghiệp vụ.

## 1. Cách kiểm chứng và giới hạn

- Mọi tên test/tệp dưới đây đã được kiểm là **tồn tại trong repo** (`app/tests`, `desktop-app/tests`); các dòng `OK …` và `65/65 test đạt` lấy từ **nhật ký CI thật** tải bằng `gh api` (job `build-test` #144182592689 và `desktop-upgrade-tests` #144182593345 của [run 47086141735](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47086141735), SHA `4dc5968`, kết luận success; `.github/workflows/ci.yml` đúng SHA mã của PR).
- SHA bằng chứng chính: `4dc5968b0e2ad6886c338cd25607fcb2d30c30bc` (CI sáu job xanh). HEAD tài liệu khi viết: `1f78ca6`; từ `4dc5968` đến nay mã nghiệp vụ trong `app/src` có thể đã đổi (ví dụ `28106ed` sửa PDF kiểm lâm), nên các kết quả CI cũ **chỉ chứng minh cho SHA của chúng**. CI mới nhất trên nhánh khi viết: [47594277921](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47594277921) (SHA `d714e5c`, success); các run trên `28106ed`/`1f78ca6` đang chạy lúc kiểm tra, chưa dùng làm bằng chứng.
- Môi trường: CI GitHub Actions: ubuntu-latest (Chromium thật qua Playwright, dữ liệu giả cố định); Windows: CI GitHub Actions: windows (Electron thật, khóa giấy phép thử QA). Mọi dữ liệu là **giả lập có hạt giống cố định** trừ lượt nâng cấp thật ở BC-21/23/30 (một công ty, ẩn danh).
- Kiểm tra cục bộ khi viết tài liệu này (Linux, Node v22.23.5, `cd app && npm ci && npm run build && npm test`, worktree nhánh `biz-backlog` từ `1f78ca6` + test mới): lần chạy `npm test` đầy đủ trước khi thêm test mới ra `64/65 test đạt; hỏng: test-company-switch-ui.mjs` (lỗi `app desktop có nút Đổi công ty ở thanh bên`, mất 1,4 s); chạy riêng lại 3 lần thì 2 lần `PASS: nút Đổi công ty…` và 1 lần lại lỗi, nên đây là test **chập chờn** (kiểm `isVisible()` không chờ), có sẵn từ trước, không do thay đổi này; CI `4dc5968` ghi `OK test-company-switch-ui.mjs 1.3s`. `node tests/test-accounting-invariants.mjs` ra `44/44 kiểm tra đạt`
- Quy ước trạng thái ở đây: **Đã đạt (giả lập)** = có test tự động xanh ở mức mô tả, chưa kiểm dữ liệu/bản cài thật; **Một phần** = còn khoảng trống đã nêu. Không có tiêu chí nào ở đây là "chưa kiểm", "bị chặn" hay "N/A" toàn phần; BC-04 có phần "token" N/A vì app không dùng OAuth.
- Số liệu ma trận hiện tại (đếm bằng script từ bảng BC): PASS 26, PARTIAL 4 (BC-02, BC-21, BC-23, BC-30). Báo cáo này **không đề xuất đổi** trạng thái nào trong 30 dòng; chỉ đề xuất sửa lời văn ở BC-04, BC-18, BC-19 (mục 4).

## 2. Bảng tổng

| ID | Tiêu chí | Trạng thái (kết luận của báo cáo này) | Ma trận |
|---|---|---|---|
| BC-01 | Cách ly dữ liệu báo cáo giữa các công ty | Đã đạt (giả lập) | PASS |
| BC-02 | IndexedDB không đọc/ghi chéo công ty | Một phần | PARTIAL |
| BC-03 | LocalStorage và cấu hình độc lập | Đã đạt (giả lập) | PASS |
| BC-04 | Google Sheets và token độc lập theo hồ sơ | Đã đạt (phạm vi URL); phần token N/A có căn cứ | PASS |
| BC-05 | Đồng bộ đúng spreadsheet và context | Đã đạt (giả lập) | PASS |
| BC-06 | Không nhân đôi phiếu cân khi nhập lại | Đã đạt (giả lập) | PASS |
| BC-07 | Bảo toàn số liệu thu mua | Đã đạt (giả lập) | PASS |
| BC-08 | Quy đổi đơn vị khối lượng đúng quy tắc hiện hành | Đã đạt (giả lập) | PASS |
| BC-09 | Bảo toàn đơn giá thu mua | Đã đạt (giả lập) | PASS |
| BC-10 | Thành tiền và thanh toán khớp dữ liệu nguồn | Đã đạt (giả lập) | PASS |
| BC-11 | Bảo toàn đề nghị thanh toán | Đã đạt (giả lập) | PASS |
| BC-12 | Bảo toàn số liệu xuất hàng | Đã đạt (giả lập) | PASS |
| BC-13 | Phân bổ khối lượng theo tàu chính xác | Đã đạt (giả lập) | PASS |
| BC-14 | Không phân bổ trùng khối lượng | Đã đạt (giả lập) | PASS |
| BC-15 | Báo cáo tồn kho và cân đối khớp | Đã đạt (giả lập) | PASS |
| BC-16 | Sổ tiền vay không mất hoặc trùng giao dịch | Đã đạt (giả lập) | PASS |
| BC-17 | Dư nợ đầu kỳ giữ nguyên | Đã đạt (giả lập) | PASS |
| BC-18 | Gốc, lãi và dư nợ cuối kỳ khớp | Đã đạt cho gốc và dư nợ; lãi: app không tính (cần ghi rõ phạm vi) | PASS |
| BC-19 | Đối chiếu giao dịch ngân hàng chính xác | Đã đạt (giả lập; phạm vi báo cáo ngân hàng của app) | PASS |
| BC-20 | Bảo toàn số liệu hỗ trợ, hoa hồng | Đã đạt (giả lập) | PASS |
| BC-21 | Lịch sử hồ sơ lâm sản không mất | Một phần | PARTIAL |
| BC-22 | Bảng kê lâm sản khớp dữ liệu nguồn | Đã đạt (giả lập) | PASS |
| BC-23 | Không sửa ngầm mẫu và chứng từ lịch sử | Một phần | PARTIAL |
| BC-24 | Word, Excel, PDF khớp số liệu | Đã đạt (giả lập) | PASS |
| BC-25 | Bảo toàn độ chính xác và làm tròn | Đã đạt (giả lập) | PASS |
| BC-26 | Bộ lọc thời gian không làm sai số liệu | Đã đạt (giả lập) | PASS |
| BC-27 | Offline cache không trả nhầm dữ liệu công ty | Đã đạt (giả lập) | PASS |
| BC-28 | Mất kết nối không ghi đè dữ liệu mới | Đã đạt (giả lập) | PASS |
| BC-29 | Sao lưu và phục hồi theo năm đầy đủ | Đã đạt (giả lập) | PASS |
| BC-30 | Đối chiếu toàn bộ số liệu trước/sau nâng cấp | Một phần (đúng với ma trận) | PARTIAL |

## 3. Chi tiết từng tiêu chí

### BC-01 — Cách ly dữ liệu báo cáo giữa các công ty

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `app/tests/e2e-three-companies.mjs` (+ `e2e-business-workspaces.mjs`: ảnh chụp 8 báo cáo nhapkeo/thanhtoan/congno/tonghop/tienvay/thtt/tndn/pnk của từng công ty, so từng dòng và tổng khi quay lại A→B→C→A và khởi động lại). cùng run, job `desktop-upgrade-tests` #144182593345 (Windows): bước `node app/tests/e2e-three-companies.mjs` success, dòng `PASS: E2E 3 công ty trên Electron thật (A→B→C→A, relaunch)…`.
- **Phạm vi bằng chứng:** Ba công ty giả lập, bộ dữ liệu riêng, Electron thật trên Windows CI, khóa thử (`qa`).
- **Khoảng trống:** Chưa chạy bằng giấy phép production thật của nhiều công ty.
- **Việc cần làm:** KCS độc lập chạy lại; chủ sở hữu thử tay với 2–3 công ty thật nếu muốn.

### BC-02 — IndexedDB không đọc/ghi chéo công ty

- **Trạng thái:** Một phần (ma trận: PARTIAL)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `e2e-business-workspaces.mjs` đọc trực tiếp các object store của DB `baocaongay-khoanvay` (THVAY/meta/số dư) của từng công ty và so lại khi quay về; `e2e-three-companies.mjs` kiểm DB thử `hak-e2e` và DB offline `baocaongay-offline` (xem BC-27). cùng run, job `desktop-upgrade-tests` #144182593345 (Windows): bước `node app/tests/e2e-three-companies.mjs` success, dòng `PASS: E2E 3 công ty trên Electron thật (A→B→C→A, relaunch)…`.
- **Phạm vi bằng chứng:** Hai trong ba IndexedDB của app: `baocaongay-khoanvay` (từng dòng) và `baocaongay-offline` (BC-27).
- **Khoảng trống:** DB `baocaongay-restore-journal` (journal khôi phục, `app/src/services/restore-journal.js`) chưa được kiểm tách theo công ty sau đổi công ty; chưa liệt kê tự động mọi DB trong origin để bảo đảm không có DB nào ngoài danh sách.
- **Việc cần làm:** [Agent] Thêm bước vào E2E: sau mỗi lần đổi công ty gọi `indexedDB.databases()` và so tên + nội dung từng store với danh sách đã biết (có journal). Cần Windows CI để chạy.

### BC-03 — LocalStorage và cấu hình độc lập

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `e2e-three-companies.mjs`: Local Storage nghiệp vụ ngân hàng (`baocaongay_bank_info`) và cấu hình được ký của từng công ty; quay lại A còn nguyên. cùng run, job `desktop-upgrade-tests` #144182593345 (Windows): bước `node app/tests/e2e-three-companies.mjs` success, dòng `PASS: E2E 3 công ty trên Electron thật (A→B→C→A, relaunch)…`.
- **Phạm vi bằng chứng:** Ba công ty giả lập trên Electron thật.
- **Khoảng trống:** Không kiểm sessionStorage/Cache Storage/cookie (app không dùng, chưa có test khẳng định).
- **Việc cần làm:** [Agent] Thêm khẳng định trống cho sessionStorage/cookie ở E2E (tùy chọn).

### BC-04 — Google Sheets và token độc lập theo hồ sơ

- **Trạng thái:** Đã đạt (phạm vi URL); phần token N/A có căn cứ (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `e2e-three-companies.mjs`: URL Sheets lấy từ giấy phép của từng công ty (`https://docs.google.com/spreadsheets/d/e/e2e3-<công ty>-…`), kiểm yêu cầu mạng đúng nguồn; nhánh hủy tải khi rời công ty. cùng run, job `desktop-upgrade-tests` #144182593345 (Windows): bước `node app/tests/e2e-three-companies.mjs` success, dòng `PASS: E2E 3 công ty trên Electron thật (A→B→C→A, relaunch)…`. TC-25 trong ma trận: app không dùng OAuth, nên không có token.
- **Phạm vi bằng chứng:** Link "xuất bản CSV" công khai; mạng bị chặn bằng route giả (`page.route`) chứ không gọi Google thật.
- **Khoảng trống:** Chưa kiểm với Google Sheets thật (cố ý: dữ liệu thật). TC-25 vẫn PARTIAL "chưa E2E nhiều công ty" trong ma trận, lệch với BC-04 PASS: nên đối chiếu thống nhất.
- **Việc cần làm:** [Agent/DOC] Cập nhật lời văn TC-25 theo bằng chứng E2E hiện có hoặc hạ BC-04 xuống phạm vi hẹp; [Chủ sở hữu] thử với Sheets thật nếu cần.

### BC-05 — Đồng bộ đúng spreadsheet và context

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `e2e-three-companies.mjs` (dữ liệu + link khác nhau cho ba công ty, kết quả nghiệp vụ của workspace đang mở) và `test-offline-timeout.mjs`/`test-offline-cache.mjs` ở mức một app. cùng run, job `desktop-upgrade-tests` #144182593345 (Windows): bước `node app/tests/e2e-three-companies.mjs` success, dòng `PASS: E2E 3 công ty trên Electron thật (A→B→C→A, relaunch)…`.
- **Phạm vi bằng chứng:** Mạng giả (route), bốn nguồn CSV/công ty.
- **Khoảng trống:** Phản hồi đến muộn sau khi đổi công ty đã được TC-16 ghi PARTIAL (chưa đủ mọi tình huống drain).
- **Việc cần làm:** Xem TC-16 (nhóm STORAGE/TEST).

### BC-06 — Không nhân đôi phiếu cân khi nhập lại

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `app/tests/test-reload-no-duplicates.mjs` (Chromium thật, dữ liệu cố định; bấm CẬP NHẬT nhiều lần, kể cả nguồn có sẵn dòng trùng Số CT: cùng số dòng và tổng ở 13 báo cáo). CI [47086141735](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47086141735), SHA `4dc5968`, job `build-test` #144182592689 (ubuntu-latest): bước `npm test` ra `65/65 test đạt` (dòng `OK test-reload-no-duplicates.mjs 4.4s`). Bổ sung ở phiên này: `app/tests/test-accounting-invariants.mjs` mục 4 (nạp lại bản sao dữ liệu cho kết quả giống từng byte; không sửa mảng đầu vào).
- **Phạm vi bằng chứng:** Phiếu cân qua CSV giả; khoản vay: dấu vân tay (`loanFingerprint`) trùng khi nhập lại cùng file (test mới, mức hàm thuần).
- **Khoảng trống:** Dữ liệu thật có thể có Số CT trùng khác nội dung: chỉ cảnh báo, không gộp.
- **Việc cần làm:** Không.

### BC-07 — Bảo toàn số liệu thu mua

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-report-service.mjs`, `test-export-golden.mjs`, `test-report-upgrade.mjs` (10.001 phiếu cân), bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống. Tính chất bổ sung (test mới): tổng Nhập keo = tổng Tổng hợp ngày; tổng 3 tháng = tổng quý; kỳ rỗng = 0; đảo thứ tự không đổi tổng; có dòng KL 0 và thành tiền âm.
- **Phạm vi bằng chứng:** Báo cáo ngày/tháng/khoảng/cả năm (5 kỳ: 01–30/06, 10–20/06, 15/06, cả năm 2026, không lọc kỳ). Không có kiểm riêng "quý" cho 13 báo cáo thường (kiểm lâm có quý: BC-15/22).
- **Khoảng trống:** Chưa đối chiếu với báo cáo giấy do kế toán lập tay trên số liệu thật.
- **Việc cần làm:** [Chủ sở hữu] Nghiệm thu nghiệp vụ trên mẫu in/số thật (APP-01).

### BC-08 — Quy đổi đơn vị khối lượng đúng quy tắc hiện hành

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-unit-conversion.mjs` (kg→tấn, làm tròn theo công thức hiện hành; số kỳ vọng tính tay; `OK 0.1s` trong CI [47086141735](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47086141735), SHA `4dc5968`, job `build-test` #144182592689 (ubuntu-latest): bước `npm test` ra `65/65 test đạt`); `test-number-parse-strict.mjs`; bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống.
- **Phạm vi bằng chứng:** Công thức hiện hành giữ nguyên (không đổi quy tắc).
- **Khoảng trống:** "Quy tắc hiện hành" do chủ sở hữu định nghĩa; test kiểm đúng bản mã hiện tại và bản production 2.7.0, không kiểm tính đúng đắn pháp lý của quy tắc.
- **Việc cần làm:** Không.

### BC-09 — Bảo toàn đơn giá thu mua

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-dm-recalc.mjs` (đổi đơn giá, báo cáo tính lại), bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống.
- **Phạm vi bằng chứng:** Danh mục hỗ trợ/đại lý, đơn giá phiếu cân.
- **Khoảng trống:** Không có kiểm đơn giá âm/0 độc lập ngoài dữ liệu baseline (có dòng lỗi/âm); test mới kiểm phiếu đơn giá 0 không vào công nợ.
- **Việc cần làm:** Không.

### BC-10 — Thành tiền và thanh toán khớp dữ liệu nguồn

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-report-upgrade.mjs` (thành tiền âm, tổng cộng), `test-report-tonghop-bank.mjs`, bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống. Test mới: tổng Thanh toán chi tiết = Tổng hợp thanh toán = tổng độc lập (kể cả điều chỉnh âm).
- **Phạm vi bằng chứng:** DNTT_CT giả.
- **Khoảng trống:** Không đối chiếu với sao kê ngân hàng thật.
- **Việc cần làm:** Không.

### BC-11 — Bảo toàn đề nghị thanh toán

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-bank-kpi.mjs`, `test-bank-tabs.mjs`, `test-report-tonghop-bank.mjs`; baseline 400 đề nghị thanh toán (bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống).
- **Phạm vi bằng chứng:** Báo cáo Thanh toán, 02/TNDN, Tổng hợp thanh toán.
- **Khoảng trống:** Xuất Excel ngân hàng/02-TNDN trước/sau trên bản cài thật chưa so (BC-30).
- **Việc cần làm:** Xem BC-30.

### BC-12 — Bảo toàn số liệu xuất hàng

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-report-xuathang-tau.mjs` (BKLS chi tiết), bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống.
- **Phạm vi bằng chứng:** Xuất hàng 01/02 và tổng hợp tàu.
- **Khoảng trống:** Không.
- **Việc cần làm:** Không.

### BC-13 — Phân bổ khối lượng theo tàu chính xác

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-tau-assignment.mjs` (E2E trình duyệt), `test-report-xuathang-tau.mjs`, bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống.
- **Phạm vi bằng chứng:** Gán tàu giả.
- **Khoảng trống:** Không.
- **Việc cần làm:** Không.

### BC-14 — Không phân bổ trùng khối lượng

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-report-xuathang-tau.mjs`: từ chối phân bổ trùng, từng tàu và tổng 3 dòng, 19,5 tấn, 23.500.000 (`OK 0.1s` trong CI [47086141735](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47086141735), SHA `4dc5968`, job `build-test` #144182592689 (ubuntu-latest): bước `npm test` ra `65/65 test đạt`).
- **Phạm vi bằng chứng:** Mức hàm thuần.
- **Khoảng trống:** Chưa có E2E UI cho thao tác phân bổ trùng (test-tau-assignment kiểm luồng chung).
- **Việc cần làm:** Không bắt buộc.

### BC-15 — Báo cáo tồn kho và cân đối khớp

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống: tồn cuối kỳ so số tính tay độc lập cho 7 mẫu kiểm lâm (Mẫu 04/14/29…), lịch sử chuyển kỳ; `test-forestry-report.mjs` (quý, nửa năm, năm: `forestryPeriodRange`).
- **Phạm vi bằng chứng:** Báo cáo kiểm lâm tháng/quý/6 tháng/năm trên dữ liệu giả; tháng 12/2026 trên dữ liệu thật ở BC-30.
- **Khoảng trống:** Quý/năm trên bản đã cài thật chưa kiểm (BC-30).
- **Việc cần làm:** Xem BC-30.

### BC-16 — Sổ tiền vay không mất hoặc trùng giao dịch

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-tienvay-import.mjs` (dòng trống/Tổng cộng), `test-khoanvay.mjs`, `test-khoanvay-model.mjs`, `test-loan-db-timeout.mjs`, bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống. Test mới (mục 6): khoản vay 0/âm không vào sổ; nhập lại cùng file cho cùng dấu vân tay; cuối kỳ = đầu kỳ + vay − chi.
- **Phạm vi bằng chứng:** Mức hàm thuần + Chromium thật.
- **Khoảng trống:** Không.
- **Việc cần làm:** Không.

### BC-17 — Dư nợ đầu kỳ giữ nguyên

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-tienvay-opening.mjs` (Chromium thật: nhập sai bị báo, nhập đúng thì sổ bắt đầu từ ngày nhập, còn sau tải lại, có trong sao lưu, khôi phục, xóa về như cũ); `e2e-business-workspaces.mjs` (số dư đầu kỳ từng công ty). Test mới: số dư 250.000.000 / 0 / −75.000.000; số dư ngoài kỳ bị bỏ qua có cờ `boQuaSoDu`; nối kỳ cuối kỳ trước = đầu kỳ sau (chế độ lũy kế).
- **Phạm vi bằng chứng:** Hàm thuần + Chromium thật.
- **Khoảng trống:** Không.
- **Việc cần làm:** Không.

### BC-18 — Gốc, lãi và dư nợ cuối kỳ khớp

- **Trạng thái:** Đã đạt cho gốc và dư nợ; lãi: app không tính (cần ghi rõ phạm vi) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-khoanvay-model.mjs` (so với bản cài độc lập của các bước Power Query trên dữ liệu ngẫu nhiên; lũy kế), bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống. Tìm trong `app/src` không có hàm tính lãi (grep "lãi suất"/"interest" không có kết quả).
- **Phạm vi bằng chứng:** Sổ chi tiết tiền vay = vay − chi, lũy kế.
- **Khoảng trống:** Dòng ma trận BC-18 nói "Không đổi phương pháp tính lãi" nhưng app không có phương pháp tính lãi: lời văn dễ gây hiểu nhầm. Không hạ trạng thái vì tiêu chí lãi không áp dụng cho chức năng hiện có, nhưng cần ghi rõ.
- **Việc cần làm:** [DOC] Sửa lời văn ma trận: "app không tính lãi; chỉ gốc và dư nợ". [Chủ sở hữu] Xác nhận lãi tính ngoài app.

### BC-19 — Đối chiếu giao dịch ngân hàng chính xác

- **Trạng thái:** Đã đạt (giả lập; phạm vi báo cáo ngân hàng của app) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-report-tonghop-bank.mjs` (`computeBankTNDN`, phiếu nhập kho), `test-bank-kpi.mjs`, `test-bank-tabs.mjs`, bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống.
- **Phạm vi bằng chứng:** Các báo cáo ngân hàng (sổ tiền vay, 02/TNDN, tổng hợp thanh toán, phiếu nhập kho).
- **Khoảng trống:** App không nạp sao kê ngân hàng để đối chiếu tự động; nội dung "đối chiếu" là ghép DNTT_CT ↔ phiếu cân ↔ HĐ NCC. Nếu chủ sở hữu hiểu là đối chiếu sao kê thì chưa có.
- **Việc cần làm:** [Chủ sở hữu] Làm rõ phạm vi "đối chiếu giao dịch ngân hàng".

### BC-20 — Bảo toàn số liệu hỗ trợ, hoa hồng

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-report-hotro-hoahong.mjs` (`OK 0.1s`), `test-ng-codes.mjs`, bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống.
- **Phạm vi bằng chứng:** Danh mục hỗ trợ/đại lý giả.
- **Khoảng trống:** Không.
- **Việc cần làm:** Không.

### BC-21 — Lịch sử hồ sơ lâm sản không mất

- **Trạng thái:** Một phần (ma trận: PARTIAL)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống (lịch sử kiểm lâm và tồn cuối kỳ so với production 2.7.0); `test-forestry-report.mjs`, `test-forestry-save-ui.mjs`, `test-yearly-backup.mjs`; BC-30: báo cáo kiểm lâm 12/2026 xuất từ app đã cài trước/sau nâng cấp (run 47593677053, 0 khác biệt).
- **Phạm vi bằng chứng:** Fixture lịch sử + một lượt dữ liệu thật tháng 12/2026 (ẩn danh, chỉ còn số tổng và băm).
- **Khoảng trống:** Chưa kiểm toàn bộ lịch sử lưu từ bản production đã kích hoạt nhiều kỳ: bằng chứng thật chỉ có tháng 12/2026, và dữ liệu thô đã bị xóa (chỉ còn băm), nên KCS không tái kiểm được nếu không có giấy phép + dữ liệu.
- **Việc cần làm:** [Chủ sở hữu] Cho phép chạy lại lượt nâng cấp với dữ liệu lịch sử nhiều kỳ (có giấy phép production); [Agent] mở rộng `production-upgrade-flow` so mọi kỳ lịch sử khi có dữ liệu.

### BC-22 — Bảng kê lâm sản khớp dữ liệu nguồn

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống: 15 tổ hợp báo cáo, từng dòng và tổng, Bảng kê lâm sản bằng hai dòng Hồ sơ keo trong bộ QA; `test-forestry-*.mjs`.
- **Phạm vi bằng chứng:** Dữ liệu giả.
- **Khoảng trống:** Không.
- **Việc cần làm:** Không.

### BC-23 — Không sửa ngầm mẫu và chứng từ lịch sử

- **Trạng thái:** Một phần (ma trận: PARTIAL)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống (Excel/DOCX/PDF so với production 2.7.0 trên bộ dữ liệu cố định); `test-export-golden.mjs` (36 file, từng ô/định dạng/tọa độ chữ PDF); `desktop-app/tests/compare-exports.mjs` + `test-compare-exports.mjs`; BC-30 (kiểm lâm Mẫu 04, 14 trước/sau trên bản cài thật).
- **Phạm vi bằng chứng:** Mẫu Excel/Word/PDF của kiểm lâm và các nút xuất của web app, trên bản mã nguồn; kiểm lâm tháng 12/2026 trên bản cài thật.
- **Khoảng trống:** Chưa mở/so các chứng từ xuất (Excel ngân hàng, 02/TNDN, tổng hợp, WO…) từ bản cài production sau nâng cấp; TC-72 nêu thêm "chưa kiểm mẫu in/template theo từng kỳ".
- **Việc cần làm:** [Agent] Mở rộng `compare-exports` + `production-upgrade-flow.ps1` sang mọi nút xuất; [Chủ sở hữu] cấp giấy phép/máy Windows cho lượt chạy.

### BC-24 — Word, Excel, PDF khớp số liệu

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-export-golden.mjs` (mọi ô Excel, định dạng, ô gộp, độ rộng cột, PDF từng chữ kèm tọa độ), `test-export-filter-period.mjs`, bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống (document.xml của Word); `OK 23.0s` trong CI [47086141735](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47086141735), SHA `4dc5968`, job `build-test` #144182592689 (ubuntu-latest): bước `npm test` ra `65/65 test đạt`.
- **Phạm vi bằng chứng:** Hồi quy so với production 2.7.0 (mã nguồn) và golden đã lưu.
- **Khoảng trống:** Golden `export-golden.json` lưu từ bản trước khi sửa: nếu chủ ý đổi file xuất phải `--update` có phê duyệt. Excel/Word trên bản cài thật: BC-23/30.
- **Việc cần làm:** Không.

### BC-25 — Bảo toàn độ chính xác và làm tròn

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-export-golden.mjs`, bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống (giá trị và metadata độ chính xác từng ô), `test-rounding-escape.mjs`, `test-number-parse-strict.mjs`. Test mới: tổng không làm tròn ngầm (1234,567 kg; −1234,5 đồng); đảo thứ tự cho cùng tổng.
- **Phạm vi bằng chứng:** Công thức giữ nguyên.
- **Khoảng trống:** Không.
- **Việc cần làm:** Không.

### BC-26 — Bộ lọc thời gian không làm sai số liệu

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-export-filter-period.mjs`, `test-report-service.mjs` (lọc kỳ), `test-date-validity.mjs`, bước `node tests/regression-baseline-production.mjs` (cùng job build-test): 2 dòng PASS — 7 mẫu kiểm lâm so với production, và 15 tổ hợp kỳ × số dư, 19.628.918 ký tự JSON đối chiếu với `installer-v2.7.0-44.1` (`2715777`), mô hình khoản vay giống (5 kỳ). Test mới: tổng các kỳ liền kề = tổng kỳ gộp; kỳ rỗng = 0.
- **Phạm vi bằng chứng:** Báo cáo theo khoảng ngày; múi giờ: giờ Việt Nam trong `test-tienvay-opening`.
- **Khoảng trống:** Chưa có kiểm ranh giới kỳ khi đổi múi giờ máy (cố ý ngoài phạm vi).
- **Việc cần làm:** Không.

### BC-27 — Offline cache không trả nhầm dữ liệu công ty

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `e2e-three-companies.mjs` (IndexedDB `baocaongay-offline` khóa theo URL, A→B→C→A, kể cả hai công ty dùng chung URL: `SHARED_URL`), cùng run, job `desktop-upgrade-tests` #144182593345 (Windows): bước `node app/tests/e2e-three-companies.mjs` success, dòng `PASS: E2E 3 công ty trên Electron thật (A→B→C→A, relaunch)…`.
- **Phạm vi bằng chứng:** Electron thật, 3 công ty.
- **Khoảng trống:** Không.
- **Việc cần làm:** Không.

### BC-28 — Mất kết nối không ghi đè dữ liệu mới

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-offline-cache.mjs` (từng dòng và tổng 13 báo cáo giữa lần đồng bộ mới, lần offline và mở lại; `OK 14.1s`), `test-offline-timeout.mjs`.
- **Phạm vi bằng chứng:** Mạng giả (route abort).
- **Khoảng trống:** Mất mạng giữa chừng khi đang ghi (ngắt cắt dòng) chưa mô phỏng ở mức TCP.
- **Việc cần làm:** Không bắt buộc.

### BC-29 — Sao lưu và phục hồi theo năm đầy đủ

- **Trạng thái:** Đã đạt (giả lập) (ma trận: PASS)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** `test-yearly-backup.mjs` (từng bản ghi lịch sử và khoản vay, số tổng độc lập, dữ liệu ngoài năm không đổi, file lỗi/trùng mã bị từ chối; `OK 3.5s`), `test-restore-journal.mjs`, `test-storage-restore.mjs`, `test-restore-gate.mjs`.
- **Phạm vi bằng chứng:** Chromium thật; lỗi đĩa giả lập (27 ca ENOSPC/EIO/EACCES).
- **Khoảng trống:** Lỗi thiết bị Windows thật (TC-19).
- **Việc cần làm:** Xem TC-19.

### BC-30 — Đối chiếu toàn bộ số liệu trước/sau nâng cấp

- **Trạng thái:** Một phần (đúng với ma trận) (ma trận: PARTIAL)
- **Bằng chứng (SHA / Test ID / môi trường / log / run):** [Run 47593677053](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47593677053), nhánh `5209a70`, EXE `560f688` (SHA-256 `543041a7…2172`), từ 2.7.0 production kích hoạt bằng khóa HAK chính thức (`tapDuot=false`), hai ca (giao diện, `/S`): 16 bảng báo cáo, 521 dòng, khoản vay, số dư đầu kỳ: 0 khác biệt; kiểm lâm 12/2026 (Mẫu 04, 14) Excel/Word/PDF trước/sau: 0 khác biệt. Tệp trong repo: `docs/evidence/nang-cap-production-47593677053/` (`ket-qua.json` = PASS cả hai ca; `SHA256-DU-LIEU-THO.txt`). Cùng với baseline mã nguồn `regression-baseline-production.mjs` (vòng 4) và run 47569361624 (TC-66).
- **Phạm vi bằng chứng:** Dữ liệu thật của một công ty (HOÀNG ANH KHÔI), ẩn danh; máy Windows cách ly.
- **Khoảng trống:** Chưa so trước/sau trên bản đã cài: nút xuất Excel ngân hàng, WO, 02/TNDN, tổng hợp và các mẫu khác; báo cáo quý/năm; PDF cả năm từng vượt 50 MB (sửa ở `28106ed`, nhưng EXE `560f688` chưa chứa bản sửa nên lượt nâng cấp phải làm lại trên EXE mới). Dữ liệu thô đã xóa nên KCS không tái so được nếu thiếu giấy phép/dữ liệu.
- **Việc cần làm:** [Agent] Dựng EXE mới có `28106ed`, mở rộng kịch bản so mọi nút xuất + quý/năm; [Chủ sở hữu] cấp phản hồi giấy phép HAK4/HAKA4 cho lượt chạy mới và cho phép dùng dữ liệu thật; [KCS] kiểm lại artifact.

## 4. Đề xuất sửa lời văn ma trận (không đổi trạng thái)

- **BC-18:** bỏ câu "Không đổi phương pháp tính lãi" hoặc ghi "app không có chức năng tính lãi; kiểm gốc và dư nợ".
- **BC-19:** ghi rõ "đối chiếu" nghĩa là ghép DNTT_CT ↔ phiếu cân ↔ HĐ NCC trong báo cáo ngân hàng, không nạp sao kê.
- **BC-04 / TC-25:** thống nhất mức bằng chứng (TC-25 PARTIAL "chưa E2E nhiều công ty" mâu thuẫn với E2E 3 công ty nêu ở BC-04).
- **TC-29 / APP-01:** "60/60" lỗi thời: CI `4dc5968` ghi `65/65 test đạt`; ở HEAD có 65 tệp `test-*.mjs` + `test-accounting-invariants.mjs` mới = 66. "63/63" ở BC-R14/tổng kết cũng lỗi thời.
- **Mục "Tổng kết số liệu" đầu ma trận** lỗi thời so với bảng: đếm bằng script từ chính bảng cho TC PASS 30, RC PASS 10, không còn dòng BLOCKED (TC-66 và RC-59 đã PASS), tổng 210 tiêu chí: PASS 77, PARTIAL 104, NOT_RUN 16, N/A 13 (xem `docs/BAO_CAO_BACKLOG_210_TIEU_CHI.md`).

## 5. Bất biến kế toán đã thêm ở phiên này

`app/tests/test-accounting-invariants.mjs` (hàm thuần, không trình duyệt, 400 phiếu cân + ~280 đề nghị thanh toán giả có hạt giống cố định, gồm KL 0, thành tiền âm, thanh toán âm): chi tiết = tổng hợp (phiếu cân, thanh toán, theo ĐL/NG); phân hoạch kỳ (3 tháng = quý; kỳ rỗng); đảo thứ tự và nạp lại không đổi kết quả, không sửa đầu vào; làm tròn không ngầm; sổ tiền vay (cuối = đầu + vay − chi, nối kỳ, số dư đầu kỳ âm/0/dương, ngoài kỳ, khoản vay 0/âm, dấu vân tay chống nhân đôi); công nợ (mỗi phiếu đủ điều kiện nằm đúng một nơi, kể cả ngày thanh toán trùng ngày báo cáo). Đã thử đột biến: đổi `payKey > reportKey` thành `>=` trong `computeCongNo` làm 4 kiểm tra đỏ (đã hoàn nguyên mã sản phẩm). Test này **chưa chạy trên CI** (chỉ chạy cục bộ) cho đến khi được đẩy lên và `npm test` (tự nhặt `test-*.mjs`) chạy trong `build-test`.
