# CHANGELOG — Báo cáo ngày HAK (bản desktop)

Định dạng theo từng nhóm thay đổi. Bản này **chưa phát hành, chưa gắn số phiên bản** (quyền phát hành/ký/gắn thẻ chưa được giao). Nội dung nằm trên nhánh `claude/admiring-newton-5fwfib`, PR #35 (draft). Chi tiết và giới hạn: HAK_PROGRESS.md, HAK_ACCEPTANCE_MATRIX.md.

## [2.7.11] — chuẩn bị phát hành, 30/12/2026
- Ô số trong Danh mục, Sổ tiền vay: khi dán, chỉ đoạn vừa dán được nhận dạng ký hiệu tiền và dấu phân cách, rồi chèn vào chỗ con trỏ. Ô đang hiện `0` (dòng mới) thì đoạn dán thay số 0: dán `₫25,000` sau số 0 lưu `25000` (trước đây `25`), dán `12,500` trước số 0 lưu `12500` (trước đây `12`), dán `25000` trước số 0 lưu `25000` (trước đây `250000`).
- Hoa hồng đại lý: dòng đầu của đại lý cũng xét Ngày bắt đầu/Ngày kết thúc như các dòng sau và như báo cáo Hỗ trợ/Trợ giá. Mức đã hết hạn ở dòng đầu không còn được dùng khi dòng sau cùng khoảng sản lượng còn hiệu lực. Dòng không ghi ngày vẫn luôn có hiệu lực.
- Hoa hồng đại lý: tổng khối lượng của đại lý làm tròn về 3 chữ số lẻ (cân tới kg) trước khi so bậc và tính tiền, nên đủ đúng 100 tấn (ví dụ 17,475 + 18,32 + 16,905 + 20,1 + 27,2) thuộc bậc "0–100", không còn ra 0 đồng hay áp nhầm bậc sau. Ô Sản lượng Min/max nhận 3 chữ số lẻ (trước đây 2), để khai được bậc `100,001–500` không có khe.
- Hoa hồng đại lý: ô "Sản lượng max" để trống nghĩa là không giới hạn trên (chủ repo quyết 30/12/2026), ví dụ bậc `500,001–(trống)` áp cho mọi sản lượng từ 500,001 tấn trở lên. Trước đây bậc có ô max trống ra 0 đồng. Ô max để trống trong Danh mục hiện gợi ý "Không giới hạn". Ô Min trống vẫn không khớp bậc nào như cũ.
- desktop-app: nâng `tar` lên 8.2.3 (vá các lỗ hổng node-tar mức high; `npm audit` 0 lỗ hổng).
- Số phiên bản tăng 2.7.10 lên 2.7.11 (`desktop-app/package.json`, `package-lock.json`). Không đổi giấy phép, Product ID/App ID hay giao diện.

## [2.7.10] — chuẩn bị phát hành, 27/12/2026
- Ô chọn file ẩn (`.sr-only`, ví dụ ô "Khôi phục dữ liệu") ghim `left:0` để không làm trang tràn ngang 41px ở cửa sổ hẹp/phóng 150% (test-theme-picker frost 853×480 đỏ cả trên bản gốc `fcd630e` khi chạy lại).
- Ô tiền đọc đúng khi dán số tiền có ký hiệu tiền tệ hoặc khoảng trắng ở hai đầu, ví dụ `₫12,500`, `$12,500`, `12,500 VND` lưu thành `12500` (trước đây thành `12`), `12.500,5 đ` lưu thành `12500` (trước đây thành `125005`). Số âm như `-₫12,500` được giữ dấu âm.
- Khối lượng tính bằng **tấn** có 3 chữ số lẻ (ví dụ `17,475`) đọc đúng là 17,475 tấn, không còn thành 17.475 tấn. Áp dụng cho thanh toán, tổng hợp ngày, hoa hồng, 02/TNDN, sổ tiền vay, bảng kê lâm sản và báo cáo kiểm lâm. Cách đọc tiền và cột KG không đổi.
- Cảnh báo khi một dòng DNTT_CT hoặc HOSOKEO có khối lượng trên 1.000 tấn (có thể ghi nhầm KG).
- Hoa hồng đại lý: đại lý khai nhiều dòng (nhiều bậc sản lượng) dùng dòng có khoảng Min–max chứa sản lượng. Trước đây chỉ xét dòng đầu nên sản lượng thuộc bậc sau ra 0 đồng. Toàn bộ sản lượng tính theo đơn giá của bậc đạt được, không lũy tiến từng phần (chủ sở hữu xác nhận 26/12/2026).
- Số phiên bản tăng 2.7.9 lên 2.7.10 (`desktop-app/package.json`, `package-lock.json`). Không đổi giấy phép, Product ID/App ID hay giao diện.

## [2.7.9] — ứng viên
- Ô tiền đọc đúng khi dán số thập phân từ Excel hoặc Google Sheets không có dấu nhóm hàng nghìn. Ví dụ `12500.50` lưu thành `12500`. Cách đọc dấu nhóm kiểu Việt Nam như `12.500` được giữ nguyên.
- Đóng gói Windows ghim bản vá cho `plist` và `semver`. Quy trình nghiệm thu dùng bộ cài 2.7.8 chính thức và yêu cầu khai báo đúng lượt dựng, SHA nguồn và SHA-256 của ứng viên.

## [2.7.8] — chuẩn bị phát hành, 20/12/2026
- Nội dung (PR #70):
  - **Electron 45.7.0 lên 45.8.2** (bản vá mới nhất của dòng 45, ghim cố định một số).
  - **Công cụ cấp phép quản trị** (`HAK-CapPhep-MoiApp.html`, đi kèm bản nháp HTML quản trị của lần phát hành): cấp được thêm 5 app của HAK — Kho dăm keo, Lương, Đơn giá vận chuyển (VC_NB), Chi phí vận chuyển (VC_HHH), FSC HAKQN — ngoài Báo cáo ngày và Quản lý xuất hàng. Các app này dùng bản sao ghim của chính công cụ này.
- Số phiên bản tăng 2.7.7 lên 2.7.8 (`desktop-app/package.json`, `package-lock.json`). Không đổi giấy phép của app Báo cáo ngày, Product ID/App ID hay giao diện.

## [2.7.7] — chuẩn bị phát hành, 16/12/2026
- Nội dung (PR #68):
  - **Ô tiền**: dán "12,500" (số chép từ Excel hoặc Google Sheets) giờ giữ đúng 12.500, không còn bị cắt thành 12. "12,5", "12,50", "1.234,56" vẫn bỏ phần lẻ như cũ; ô khối lượng không đổi.
  - **Thư mục hồ sơ**: khi kiểm tra trùng thư mục, thư mục con có tên bắt đầu bằng ".." (ví dụ "..abc") được nhận đúng là nằm bên trong.
  - **Kiểm thử**: thêm 4 ca cho cách đổi số khi dán vào ô tiền.
- Số phiên bản tăng 2.7.6 lên 2.7.7 (`desktop-app/package.json`, `package-lock.json`). Không đổi giấy phép, Product ID/App ID hay giao diện.

## [2.7.6] — chuẩn bị phát hành, 15/12/2026
- Nội dung (PR #66):
  - **Electron 45.5.0 lên 45.7.0** (bản vá bảo mật cùng dòng 45); npm audit 0 lỗ hổng.
  - **CI**: bước diễn tập nâng cấp đọc phiên bản ứng viên từ `desktop-app/package.json`, không còn ghi cứng.
  - **Kiểm thử**: dữ liệu thử Xe chờ cố định hạt giống và giờ cân; `xecho.pdf` luôn có dung sai ngang 5 điểm (chữ và tọa độ dọc vẫn khớp tuyệt đối). Hết lỗi CI đỏ ngẫu nhiên ở cổng so tệp xuất (lượt 13/12).
- Số phiên bản tăng 2.7.5 lên 2.7.6 (`desktop-app/package.json`, `package-lock.json`). Không đổi giấy phép, Product ID/App ID, giao diện hay cách tính.

## [2.7.5] — chuẩn bị phát hành, 13/12/2026
- Nội dung (PR #64): rà soát toàn bộ repo, sửa lỗi và đồng bộ giao diện, kèm 5 điểm chủ sở hữu duyệt ngày 13/12/2026.
  - **Xe chờ**: thời gian chờ tính từ tổng số giây nguyên (hết "… 60 giây").
  - **Tổng hợp nhập xuất thanh toán**: gộp theo ngày thật, cùng một ngày không còn tách 2 dòng.
  - **Hoa hồng đại lý**: tiêu đề cột "Khối lượng (tấn)" (giá trị vốn là tấn).
  - **Nhập khoản vay từ Excel**: ngày dạng chữ đọc theo dd/MM/yyyy; ô Date thật giữ nguyên.
  - **TNCN**: khấu trừ 10% khi tổng tiền từ 2.000.000 (Thông tư 111/2013/TT-BTC).
  - Sửa lỗi khác: dán số vào ô tiền, lưu khoản vay hai lần, Ctrl+Z ngoài tab Danh mục, Esc/Tab trong hộp thoại, chế độ tối, bấm X trên bản desktop đi qua cổng thoát, đường dẫn chữ thường trên Windows, ghi tệp khi bị khóa tạm.
  - Giữ nguyên theo chủ sở hữu: `parseNum()` dùng chung, ngày áp dụng hoa hồng, cảnh báo HD_NCC.
- Số phiên bản tăng 2.7.4 lên 2.7.5 (`desktop-app/package.json`, `package-lock.json`, `-ExpectedCandidateVersion` của CI rehearsal). Không đổi giấy phép, Product ID/App ID, `pdf-export.js`.

## [2.7.4] — bản phát hành installer-v2.7.4-91.1, 13/12/2026
- [installer-v2.7.4-91.1](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/releases/tag/installer-v2.7.4-91.1): commit `a7ded337e8dcba179032535c089d2da7aace0241` (CI 9/9, [run 49045853420](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/49045853420)), [run phát hành 49047461627](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/49047461627), SHA-256 `959a32302ff9afb1709cb069bfa43ebf1ebc2758be8ccc49c08f7c1485ebbfdd`, [attestation 80426154](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/attestations/80426154), chưa ký Authenticode. Chủ sở hữu cấp quyền gộp/gắn thẻ/phát hành riêng cho đợt 2.7.4.
- Nội dung (PR #60, #61):
  - **Định dạng số**: không còn hiển thị `-0`, `-0,00`, `(0,00)`; NaN/Infinity/null hiển thị rỗng thay vì chuỗi lỗi. Số âm nhỏ làm tròn về 0 hiển thị `0`.
  - **In ấn**: bảng in dùng `tabular-nums` để cột số thẳng hàng. Không đổi `pdf-export.js`, không nới cổng so sánh PDF.
  - **Xem trước định dạng + nhãn số âm** đồng bộ theo vi-VN/en-US ở mục "Định dạng số trên báo cáo".
  - **WinForms HAK Luxe**: đồng bộ màu, `BrandLabel` đúng ở DPI cao, các hộp thoại phụ (người dùng, khôi phục, kích hoạt, chọn công ty, nhập tên) đồng bộ bố cục nút. Không đổi chữ nút/AccessibleName.
  - **Ứng dụng web**: hộp thoại độ chính xác (`precisionDialog`) đồng bộ giao diện; thêm ARIA modal cho các hộp thoại.
  - Số phiên bản tăng 2.7.3 lên 2.7.4. Không đổi công thức kế toán, giấy phép, Product ID/App ID.

## [2.7.3] — bản phát hành installer-v2.7.3-90.1, 10/12/2026
- [installer-v2.7.3-90.1](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/releases/tag/installer-v2.7.3-90.1): commit `002bf8112539ad16232d5f3972c523139bfa51b1` (CI 9/9, run 48474071188), SHA-256 `574561ae61b2d36146c6ec5b1c466791b9eedb3d93976b19fae8138c5a28938e`, chưa ký Authenticode. Số phiên bản do chủ sở hữu chốt.
- **Cổng thoát không còn treo vì tác vụ trang mồ côi** (PR #55): sổ tác vụ trang tách thành `renderer-task-ledger.js`, dọn thêm khi điều hướng được xác nhận (`did-navigate`). Nguyên nhân rút ra từ mã và log của lần treo `trang:indexeddb`, **chưa tái hiện trực tiếp**; test hồi quy mô phỏng đúng trình tự.
- **Giao diện đúng ở DPI 125–150%** (PR #56): kích thước lấy từ đo chữ quy về đơn vị thiết kế 96 DPI (`UiKit.Dip`), nút tự nới đủ chữ. **Chưa chạy thật ở 125–150%** (runner chỉ có 96 DPI).
- Số phiên bản tăng 2.7.2 lên 2.7.3 (`desktop-app/package.json`, `package-lock.json`, `-ExpectedCandidateVersion` của CI rehearsal). Không đổi công thức, giấy phép, Product ID/App ID.

## [2.7.2] — bản phát hành installer-v2.7.2-88.1, 10/12/2026
- [installer-v2.7.2-88.1](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/releases/tag/installer-v2.7.2-88.1): commit `77a9e652a025861c649b5d9a31f1e6cfad9990ac`, SHA-256 `c648665f739e3d6da48fe220a5f403c7164dd3947bcc4e8b5ff69db2653241de`, chưa ký Authenticode. Số phiên bản 2.7.2 do chủ sở hữu chốt (tăng từ 2.7.1: `desktop-app/package.json`, `package-lock.json`, `-ExpectedCandidateVersion` của CI rehearsal).
- Ngoài giao diện hộp thoại mới và số phiên bản, không có thay đổi chức năng so với `installer-v2.7.1-83.1`.

### Giao diện hộp thoại WinForms (PR #53)
- **Sửa đồ họa:** `RoundButton`/`RoundedCard`/ô nhập/badge/banner tô kín nền thật của vùng chứa trước khi vẽ hình bo góc (hết 4 góc đen), `PixelOffsetMode.HighQuality`, chữ vẽ bằng `TextRenderer`; khai báo nhận biết DPI (`app.manifest`) để chữ sắc nét ở 100–150%.
- **`UiKit`:** 4 kiểu nút (Primary/Secondary/Ghost/Danger) và trạng thái khóa rõ ràng; placeholder chuẩn Win32 (`EM_SETCUEBANNER`); `Badge` trạng thái; dải tiêu đề thương hiệu "HAK GROUP · BÁO CÁO NGÀY"; icon ứng dụng nhúng vào `HAK-License.exe` và gán cho mọi cửa sổ; chân trang hai cụm (`CreateSplit`).
- **Chọn công ty:** thẻ có thanh nhấn xanh khi chọn, badge giấy phép (còn hạn / sắp hết hạn ≤ 30 ngày / hết hạn / thiếu thư mục), đường dẫn rút gọn kèm tooltip đầy đủ, phím Lên/Xuống + Enter, chân trang hai cụm (thao tác phụ bên trái, `Thoát` + `Mở dữ liệu` bên phải), rộng 740.
- **Đăng nhập:** placeholder, "Hiện mật khẩu" ở cột riêng bên phải ô mật khẩu, chân trang `Hủy` + hành động chính căn phải.
- **Không đổi:** chữ/tên truy cập của mọi nút và ô nhập mà test UI Automation tìm, giao thức CLI/mã thoát của `HAK-License.exe`, logic bảo mật. Test mới `test-ui-contract.js`; test UIA được **bổ sung** (hàng nút dư ≥ 24 px và không đè nhau, "Hiện mật khẩu" không đè ô nhập, chữ badge); CI chụp ảnh hai hộp thoại (artifact `dialog-screenshots`, 7 ngày).
- Lưu ý: PR nháp #48 (`feature/company-picker-redesign`) đi hướng khác (đổi tên nút, gom vào menu "Quản lý") và xung đột với yêu cầu giữ nguyên tên nút; chưa đụng đến.

### CI sau khi gỡ release cũ (PR #50, #51)
- Các release `installer-v1.0.0-2`, `installer-v2.6.1-27.1`, `installer-v2.7.0-44.1` (và `-2.7.1-81.1`) đã bị gỡ khỏi GitHub, không còn bản sao. `ci.yml` không còn tải chúng: bỏ bước nâng cấp từ legacy 1.0.0 (`windows-installer-upgrade.mjs`, mã vẫn giữ trong repo) và hai bước xác minh nguồn 2.6.1/2.7.0; thay bằng xác minh bộ cài production hiện hành `installer-v2.7.1-83.1` (SHA-256 `f52612b0…e21c`, không có lệnh QA). Nâng cấp từ bản cũ vẫn được kiểm bằng `desktop-production-equivalent-upgrade` (dựng 2.6.1/2.7.0 từ mã nguồn bằng khóa thử) và `desktop-production-mode-install`.
- Mới: `test-release-dependencies.mjs` bảo vệ — CI chỉ được phụ thuộc release còn tồn tại; `installer-v2.7.1-83.1` KHÔNG được xóa.
- Bản nền mới cho nghiệm thu nâng cấp production thủ công (`production_upgrade`): `installer-v2.7.1-83.1` (SHA-256 `f52612b0…e21c`). Workflow nhận thêm input `base_tag`, `base_sha256`, `base_version`, `candidate_version` (mặc định 83.1 / 2.7.1 / 2.7.2); ứng viên PHẢI có phiên bản khác bản nền. Chưa chạy luồng này (cần giấy phép production và một ứng viên có phiên bản mới); CI rehearsal vẫn dùng bản nền 2.7.0 dựng từ mã nguồn.

## [2.7.1] — đợt vá P0–P2 và sửa hồi quy (PR #45, phát hành trong installer-v2.7.1-83.1)
Không đổi công thức kế toán, phiên bản, Product ID/App ID, chính sách giấy phép/recovery.
- **Bảo mật/quyền:** đổi vai trò (`Role`) làm mất hiệu lực phiên (EpochOf gồm Role); kiểm tra phiên fail-closed (`CREDENTIAL_CHANGED` ≠ `SESSION_CHECK_FAILED`); workflow không nội suy `inputs` trong `run:`, `permissions: {}` + quyền tối thiểu từng job, `concurrency` cho CI; `app/server.mjs` bind 127.0.0.1, chặn path traversal, `decodeURIComponent` lỗi → 400.
- **Chức năng/dữ liệu:** phân trang bảng báo cáo bị chặn trong biên + ghim dòng "Số dư đầu kỳ"; Phiếu nhập kho nhóm theo ngày chuẩn hóa (hết trùng Số CT); CSV kiểm lâm đọc số/ngày kiểu Việt Nam và ngày có giờ; menu "Đổi cấu hình công ty…" đi qua `tasks.begin` + hộp thoại lỗi; Setup nhả `setup.lock` khi người dùng hủy/cài lỗi; nhật ký khôi phục có timeout/onblocked và không chặn cứng khi thiếu Web Locks; `_dateCache` bị chặn và chỉ cache chuỗi.
- **Cấu hình:** "Nơi lập" mẫu 02/TNDN cấu hình được (mặc định Đà Nẵng).
- **Sửa hồi quy trong cùng đợt (PR #45):** nút phân trang chỉ qua một đường (`bindPager` → `changePage`), một lần bấm = một trang; `.onUserAbort` tự định nghĩa trùng với hàm MUI2 sinh ra khi bật `MUI_ABORTWARNING` → chỉ dùng hook `MUI_CUSTOMFUNCTION_ABORT` (NSIS vẫn `warningsAsErrors`); `navigator.locks.request` ném `SecurityError` (mở `file://`) → fallback không khóa ở cả `runRestore` và `recoverRestore`, cảnh báo qua `logger.warn`; `NoiLap` đồng bộ `bank-forms`/`wo-form` (dùng chung `utils/noi-lap.js`) và là trường tùy chọn của `validateCompanyConfig`; workflow tạm `rebuild-bundles.yml` đã xóa.
- Mốc `test-perf-equivalence`: mã băm tổng hợp 15 báo cáo đổi do Phiếu nhập kho (B6); 14 báo cáo còn lại ghim nguyên mã băm cũ và test khẳng định riêng.
- Lưu ý test: ca cũ trong `test-forestry-report.mjs` dùng `31/01/2026` làm ví dụ bị từ chối; theo yêu cầu mục 7 ngày này nay hợp lệ nên ca đó đổi sang `31/02/2026` (vẫn bị từ chối) và thêm ca khẳng định `31/01/2026` → `2026-01-31`.

## [Chưa phát hành] — nâng cấp theo Chuẩn Group V3.3 (đích: 2.7.1)

Version package đã nâng lên 2.7.1 theo chỉ đạo của chủ sở hữu (chưa tag, chưa phát hành). Production hiện hành: 2.7.0 (`installer-v2.7.0-44.1`).

## [2.7.1] — bản phát hành 83.1, 09/12/2026
- [installer-v2.7.1-83.1](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/releases/tag/installer-v2.7.1-83.1): commit `46f5e4280cc1095918f79b65fbd954f5dff46bac` (CI 9/9, run 48216020165), SHA-256 `f52612b021f65ef9798d739d06f93a66a844438cb7278cbbda7f060c2257e21c`, chưa ký Authenticode. Gồm đợt vá P0–P2 + sửa hồi quy (PR #45). Phiên bản giữ nguyên 2.7.1 theo quyết định của chủ sở hữu.

## [2.7.1] — Stable nội bộ, 08/12/2026
- Bản phát hành [installer-v2.7.1-81.1](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/releases/tag/installer-v2.7.1-81.1), commit `d6f912ad39937c5547d20c4fd93aed5a4878608a`, SHA-256 `d39b5049fa9cae9afe271ed8e62c3cfe2439b483c4eca5025cd15660b0a8d7ab`, CI 9/9 run 48079616167, run phát hành 48084013885. Chưa ký Authenticode.

### Chốt nghiệm thu Master V4.0 (08/12/2026)
- Áp dụng nghiệm thu tinh gọn V4.0 (`HAK_ACCEPTANCE.md`): bỏ yêu cầu Windows QA riêng, Code Signing, SmartScreen Desktop, Artifact Attestation, cấp mã giấy phép production; ma trận V3.3 chỉ còn làm lịch sử.
- CI 9/9 xanh trên `74784f2` (run 48070739960): 77/77 test ứng dụng, E2E Electron đóng gói, cài/nâng cấp/rollback trên Windows GitHub-hosted, `npm audit` 0.
- Kênh IssueSealed: runner chỉ đọc dòng gói (bỏ chân trang tự thêm); test có chân trang.

### Đợt 08/12/2026 (HEAD `3ba8409` trở đi)
- Bảo mật phụ thuộc: `app/` `npm audit` 0 lỗ hổng (overrides `unzipper 0.12.5`, `glob 15.0.2`); `desktop-app/` 11 Moderate ở công cụ dựng đã khắc phục bằng overrides (`@electron/asar 4.3.4`, `glob 14.0.8`, `minimatch 11.0.11`, `rimraf 6.1.3`): `npm audit` 0 ở cả hai gói; không còn ngoại lệ (`docs/evidence/dependency-audit-2026-12-08.md`).
- TC-63: thay `File.Replace` bằng `AtomicFile` (MoveFileEx một lệnh) cho tài khoản/đồng hồ/sổ khôi phục/giấy phép; `atomic-file.js` cho trạng thái thư mục sao lưu/xuất kiểm lâm; fail-before run 47971085601, pass-after run 48027788106.
- Kênh cấp giấy phép: cấm Issue công khai cho production thật; kênh riêng `Get-LocalApproval` + `private_machine`; test dương/âm `test-owner-exchange-local.ps1`.
- Gói nghiệm thu Windows Desktop `HAK_BAOCAONGAY_WINDOWS_QA` (`desktop-app/qa-package/`), dựng bằng `release-installer.yml qa_package=true`, tự kiểm dương/âm.
- Mã 31 (cài im lặng không giấy phép) có test; không bypass.

### Đợt đồng bộ HEAD `fa994c6` (07/12/2026)
- EXE ứng viên hiện hành `df7af46a…7067c9` (run 48058652297, nguồn `244a17a`, CI 9/9 run 48027788106); EXE `793806e6…` (nguồn `b63e086`) là lịch sử.
- Thêm ca phục hồi vào luồng nâng cấp tập dượt (cài lại 2.7.0 đè lên 2.7.1, kích hoạt lại, so snapshot: PASS trên QA/khóa thử). Ghi nhận bộ cài 2.7.0 đòi kích hoạt lại.
- Ma trận: TC-66, RC-59 BLOCKED (thiếu máy Windows đã kích hoạt 2.7.0 hợp lệ); RC-29, RC-34, RC-44 NOT_RUN→PARTIAL theo bằng chứng CI; PASS 67 / PARTIAL 119 / BLOCKED 2 / NOT_RUN 9 / N/A 13.
- Test mới: Setup bị dừng giữa lúc chép/thay tệp chương trình (`windows-installer-upgrade.mjs`): dữ liệu/giấy phép giữ nguyên, chương trình hỏng cho tới khi chạy lại Setup, sau đó phục hồi. Không đổi mã sản phẩm.

### Sửa (đợt này)
- **Hộp thoại helper bị che ("Gỡ công ty" chập chờn)**: `HAK-License.exe` tự tách khỏi console của nó (`DetachOwnConsole`, chỉ với lệnh hộp thoại, khi là tiến trình duy nhất trong console) để không sinh cửa sổ console/Windows Terminal phủ hộp thoại khi được ứng dụng GUI chạy bằng ống dẫn. Test: `test-helper-no-console-window.ps1`; robot `test-launcher-ui.ps1` viết lại (một cú nhấp có kiểm soát, kiểm vị trí/tiến trình, chờ trạng thái, không Sleep tùy ý). Kiểm thử: chạy 5 lần liên tiếp xanh trên CI.
- Test nâng cấp chờ trạng thái sẵn sàng của thẻ Cấu hình thay vì tăng thời gian chờ; so sánh xuất có guard nửa đêm UTC (không đổi công thức ngày nghiệp vụ).
- **TC-36**: khi dữ liệu cũ chưa xác minh được công ty (`recovery_required`), ứng dụng hiện hộp giải thích trước khi thoát (trước đó thông báo không bao giờ hiện). **`prompt-text`/`choose-removed`** của helper là lệnh tương tác (trần 10 phút, dừng khi app thoát); móc dọn helper đăng ký một lần.

### Thêm (đợt này)
- Cổng xuất báo cáo trong `production-upgrade-flow.ps1` (`export-gate.ps1`, test dương/âm `test-export-gate.ps1`): FAIL/NOT_RUN ở bước xuất làm lượt nâng cấp chưa đạt thay vì chỉ ghi vào JSON.
- Kiểm thử: `test-helper-lifecycle.js` (stopLiveHelpers/exit/timeout, BKX-29), `test-isolation-abca.js` (A→B→C→A), khối "cài đè bản nguyên vẹn" trong `windows-installer-upgrade.mjs`; hồ sơ `docs/evidence/audit-*.md`.
- **Kiểm thử xuất/nhập khóa sao lưu (BKX)**: robot UIA xử lý hộp thoại Lưu/Mở native, hộp xác nhận ghi đè và hộp lỗi đường dẫn (phân biệt hộp con theo window handle); 32/32 ca export và Q00–Q08 vai trò đạt trên CI #403.
- **Đổi công ty an toàn** (V3.3 §12): mỗi thao tác đang chạy ở main được ghi vào sổ tác vụ; "Chọn công ty khác…" chờ chúng xong (tối đa 15 giây mỗi lần), hết hạn thì hỏi *Chờ thêm* hoặc *Hủy đổi công ty* (không ép dừng); nếu còn biểu mẫu nhập dở (form/hộp thoại) thì hỏi *Ở lại để lưu* hoặc *Bỏ thay đổi và đổi công ty*.
- **HAKR1 không chạy trong production**: bản phát hành dùng lại đường khôi phục mật khẩu của 2.6.1 (HAK4/HAKA4); HAKR1 chỉ còn ở bản QA của CI; issuer mặc định từ chối `HAKR1 (yêu cầu)`. `install_admin` đã gỡ.
- NSIS: `warningsAsErrors` đặt tường minh.
- **Khôi phục mật khẩu HAKR1** (`company_admin`; Install Admin dùng Windows Authentication nên không có đường HAKR1, theo Recovery Master §05/D13): yêu cầu `HAKR1 (yêu cầu)`, phản hồi `HAKR1` do issuer ký trong miền `hak-recovery-v1`, ràng buộc sản phẩm/thiết bị/bản cài/MST/databaseId/tài khoản (và SID Windows cho `install_admin`), hạn 15 phút do issuer ký, dùng một lần, mã hóa chuẩn tắc, journal chịu mất điện. Thay thiết kế tạm dùng trường `purpose` trong HAK4 (đã gỡ; HAK4/HAKA4/.haksetup trở về nguyên bản). Đặc tả: `HAK_RECOVERY_PROTOCOL_DRAFT_V1.0.md` — đã chọn theo đề xuất, chưa ký duyệt chính thức.

### Sửa sau rà soát mã
- **Thêm công ty qua nhập giấy phép** (menu "Đổi cấu hình công ty…", và khởi động với giấy phép của công ty khác) giờ cũng cần xác thực tài khoản Windows (`company.add`), như "Thêm công ty mới".
- **Xác thực quản trị bản cài**: tách `MAY\\nguoidung` thành tên và domain trước khi gọi `LogonUser` (trước đây có thể từ chối mật khẩu Windows đúng). Chưa thử trên máy Windows tương tác thật.
- **Sao lưu**: manifest mồ côi cùng tên không còn làm hỏng mọi lần sao lưu trong ngày; dùng tên kế tiếp.
- **Kiểm tra giấy phép định kỳ**: lỗi đọc tạm thời được kiểm lại trước khi khóa phiên; khóa tự mở khi kiểm tra đạt; khóa "chỉ xem" vẫn xem, in và xuất báo cáo được.
- **Gia hạn giấy phép**: nếu trợ giúp lỗi sau khi đã thay giấy phép, ứng dụng để file giấy phép quyết định và coi là đã gia hạn.
- **Khôi phục sao lưu bằng chọn file**: kết quả xác minh của file cũ không còn áp cho file chọn sau.
- **Thư mục sao lưu**: chỉ ghi vào danh mục công ty sau khi các bước kiểm tra/ghi trạng thái thành công.
- **Khóa danh mục công ty**: mang mã riêng của tiến trình giữ khóa; chỉ nhả khóa của chính mình; chiếm khóa cũ bằng đổi tên.

### Thêm
- **Danh mục công ty v2** (`companies.json`): mã định danh dữ liệu (`databaseId`), tombstone khi gỡ hồ sơ, bản dự phòng last-known-good, ghi atomic, chuẩn hóa/chống trùng MST, chặn đường dẫn chồng lấn/symlink/UNC (cho dữ liệu).
- **Journal giao dịch** cho tạo, gỡ, đăng ký lại hồ sơ và **gia hạn giấy phép**; tự khôi phục khi khởi động (tiến/lùi theo trạng thái thật của giấy phép), journal hỏng thì dừng an toàn.
- **Phân quyền ở lớp tin cậy** (main process): ma trận quyền theo vai trò, mặc định từ chối, step-up, phiên bị thu hồi khi đổi công ty; **nhật ký audit** theo công ty và theo bản cài.
- **Tài khoản nhiều người dùng** với vai trò Quản trị/Nhập liệu/Chỉ xem, băm mật khẩu scrypt, khóa tạm bền sau 5 lần sai, bảo vệ quản trị viên cuối cùng, quản lý người dùng (menu **Quản lý người dùng…**).
- **Xác thực quản trị bản cài bằng tài khoản Windows** cho các thao tác cấp bản cài.
- **Khóa chỉ xem** ở lớp lưu trữ cửa sổ báo cáo cho vai trò Chỉ xem.
- **Sao lưu có manifest** (định danh công ty, SHA-256) và **khôi phục có kiểm tra** (sản phẩm, MST, databaseId, toàn vẹn, schema) cho cả khôi phục từ nhật ký và chọn file; kiểm tra chồng lấn thư mục sao lưu.
- Thư mục xuất báo cáo kiểm lâm cũng được kiểm chồng lấn dữ liệu công ty (khi chọn và trước mỗi lần ghi).
- **Mốc đồng hồ chung** phát hiện đồng hồ máy chạy lùi; **kiểm tra giấy phép/đồng hồ định kỳ 5 phút** trong phiên (hết hạn → ngừng ghi, chỉ còn gia hạn/chọn công ty).
- **Cảnh báo giấy phép sắp hết hạn** (30/15/7/3/1 ngày, tối đa một lần mỗi ngày).
- Tài liệu: HAK_PROGRESS.md, HAK_IMPLEMENTATION_MANIFEST.json, HAK_ACCEPTANCE_MATRIX.md, HAK_CONFORMANCE_REPORT.md, DATABASE_MIGRATION.md, USER_GUIDE.md.

### Thay đổi hành vi
- **Bỏ nút "Dùng dữ liệu hiện tại"** khi nhập giấy phép của công ty khác: chỉ còn tạo công ty mới hoặc Hủy. Giấy phép khác MST không áp được lên dữ liệu công ty đang mở (`MST_MISMATCH`).
- Danh mục công ty hỏng: ứng dụng báo lỗi và thoát, không còn tự mở công ty mặc định.
- Thao tác nhạy cảm ở chế độ một người sử dụng (đổi thư mục sao lưu, khôi phục, cập nhật giấy phép, quản lý tài khoản, thêm/gỡ công ty) yêu cầu xác thực Windows.
- Thư mục dữ liệu của công ty mới không được nằm trong thư mục dữ liệu của công ty cũ.
- Tên người dùng không phân biệt hoa/thường và chuẩn hóa Unicode; tắt đăng nhập giữ tài khoản cũ (không hoạt động), bật lại cần đúng mật khẩu quản trị cũ.
- Bản sao lưu cũ không có manifest: khôi phục từ nhật ký bị từ chối; chọn file cần xác nhận rõ ràng.
- Ô dữ liệu mất kết nối không còn được tạo thư mục trắng.

### Sửa
- Gia hạn giấy phép bị gián đoạn không còn để lại cấu hình công ty mới đi với giấy phép cũ hoặc file chờ mồ côi.
- Khôi phục mật khẩu bằng giấy phép nhắm đúng một quản trị viên đích, chỉ đổi tài khoản đó.

### Bảo mật
- Phiên đăng nhập/vai trò do main process cấp, renderer không gửi được vai trò; audit không ghi mật khẩu, token hay nội dung giấy phép.

### Đã biết / chưa làm
- Khôi phục mật khẩu: đã làm theo HAKR1 (xem phía trên); chưa ký duyệt chính thức.
- Chưa có drain tác vụ nền khi đổi công ty; chưa có journal di chuyển/restore (chức năng chưa tồn tại).
- Chưa thử tay các hộp thoại mới trên Windows; chưa E2E ≥3 công ty.
