# Kịch bản E2E thử tay với 3 công ty — Báo cáo ngày HAK (bản desktop)

Mục đích: tạo bằng chứng thật cho các mục ma trận nghiệm thu còn PARTIAL/NOT_RUN (TC-30, 33, 35, 36, 38, 40, 44, 47, 49, 51, 52, 55, 56; LC-18, 20, 25). CI đã chạy các phần tự động; kịch bản này kiểm các **hộp thoại Windows thật** và việc **nhiều công ty chạy cùng nhau**. Cách mô tả hộp thoại dựa trên `USER_GUIDE.md`, **chưa ai kiểm tay**: nếu màn hình khác mô tả, ghi lại đúng chữ trên màn hình vào cột "Ghi chú" (đó cũng là một kết quả có ích).

Không dùng dữ liệu công ty thật. Tất cả dữ liệu dưới đây là dữ liệu thử.

## 0. Chuẩn bị

**Máy:** Windows 10/11 sạch (hoặc máy ảo), tài khoản Windows có mật khẩu (xác thực quản trị bản cài dùng mật khẩu này), đồng hồ đúng, 1 USB hoặc ổ phụ (cho bước 4.3).

**Bộ cài:** bản dựng từ commit `3d76086` hoặc mới hơn của nhánh `claude/admiring-newton-5fwfib`, do HAK dựng theo quy trình phát hành thường lệ. Ghi lại tên file và SHA-256 vào bảng kết quả. Bản dựng QA của CI **không** dùng được để thử tay (nó bỏ qua hộp thoại mật khẩu Windows).

**Công cụ cấp phép:** `HAK-CapPhep-MoiApp.html` mở bằng Chrome/Edge trên máy quản trị HAK, đã khôi phục khóa HAK (`.hakkey`). Dùng đúng khóa HAK đã nhúng trong bộ cài.

**Ba công ty thử:**

| | Công ty A | Công ty B | Công ty C |
|---|---|---|---|
| Tên | Công ty Thử A | Công ty Thử B | Công ty Thử C |
| MST | 0401000001 | 0401000002 | 0401000003-001 |
| SDT | 0255 3 888 001 | 0255 3 888 002 | 0255 3 888 003 |
| Địa chỉ / thu mua | Đắk Lắk / Krông Pắc | Gia Lai / Pleiku | Quảng Ngãi / Sơn Tịnh |
| Mã HS | 4401220090 | 4401220090 | 4401220090 |
| Link phiếu cân, đề nghị thanh toán | link CSV thử (`…/pub?output=csv`) khác nhau mỗi công ty | như A, đổi mã | như A, đổi mã |
| Hạn giấy phép | 90 ngày | 90 ngày | **2 ngày** (để thử cảnh báo hết hạn) |

Mỗi công ty cần **file `.haksetup` riêng** cho **mã yêu cầu riêng** (mỗi lần cài/thêm công ty sinh một mã yêu cầu `HAK4.…` mới).

**Ghi bằng chứng:** chụp màn hình từng bước có dấu `[ẢNH]`. Sau mỗi phần, chép thư mục `%LOCALAPPDATA%\HAK\BaoCaoNgay` (có `auth-audit.log`, `companies.json`, `system\operations`) sang một thư mục riêng tên theo phần. Không chép file giấy phép hoặc `.hakkey` vào nơi chia sẻ.

## 1. Cài mới và công ty A (TC-30, TC-56)

| # | Việc làm | Kết quả mong đợi |
|---|---|---|
| 1.1 | Chạy Setup. Khi hỏi, copy mã yêu cầu `HAK4.…` | Setup hiện mã, **không** cài ngay [ẢNH] |
| 1.2 | Trên máy quản trị: dán mã vào công cụ, chọn công ty A (nhập thông tin theo bảng, **Lưu công ty**), hạn 90 ngày, **Tạo mã và file HAK** | Có file `HAK-CaiDat.haksetup` và mã trả lời `HAKA4.…`; thông báo "Đã cấp cho Công ty Thử A (MST 0401000001)" [ẢNH] |
| 1.3 | Dán mã trả lời và nạp file vào Setup | Cài thành công; app mở được; báo cáo hiện thông tin công ty A |
| 1.4 | Thử cố tình sai: lặp lại 1.1–1.3 trên **bản cài khác/lần cài khác** nhưng nạp file `.haksetup` của lần trước | Bị từ chối ("thuộc mã yêu cầu khác" hoặc tương đương) |

## 2. Thêm công ty B và C, MST trùng (TC-35, TC-36, TC-44)

| # | Việc làm | Kết quả mong đợi |
|---|---|---|
| 2.1 | Menu **Chọn công ty khác…** → "Thêm công ty mới…" | Hỏi **mật khẩu Windows** [ẢNH] |
| 2.2 | Nhập sai mật khẩu Windows 1 lần | Từ chối, không tạo gì |
| 2.3 | Nhập đúng, cấp phép công ty B (như 1.2) | Màn "Tạo dữ liệu cho công ty mới" hiện tên, MST, địa chỉ từ giấy phép; chọn thư mục dữ liệu **ngoài** thư mục A [ẢNH] |
| 2.4 | Lặp lại cho C (hạn 2 ngày) | Có 3 công ty ở màn "Chọn công ty" |
| 2.5 | Thêm công ty thứ 4 với **MST của A** (tạo giấy phép mới cho MST 0401000001) | Báo trùng MST (`DUPLICATE_MST`) hoặc hộp xác nhận thay thế với mặc định **Hủy**; không tạo bản trùng [ẢNH] |
| 2.6 | Thêm công ty với thư mục dữ liệu **nằm trong** thư mục của A | Từ chối vì chồng lấn |

## 3. Cô lập dữ liệu giữa 3 công ty (TC-40, TC-45)

| # | Việc làm | Kết quả mong đợi |
|---|---|---|
| 3.1 | Mở A, nhập 3 khoản vay có chữ nhận dạng "A-01..A-03", đóng | Dữ liệu lưu |
| 3.2 | Mở B, nhập "B-01..B-02"; mở C, nhập "C-01" | Không thấy dữ liệu công ty khác ở mỗi công ty [ẢNH] |
| 3.3 | Mở lại A | Thấy đúng A-01..A-03, không thấy B/C |
| 3.4 | Trong A, nhập phiếu cân của **đối tác có MST khác** (ví dụ 0999999999) | Nhập được; MST công ty A không bị đổi (TC-45) |
| 3.5 | Mở menu **Đổi cấu hình công ty…** ở A, chọn giấy phép của **B** | Bị từ chối (`MST_MISMATCH`), A không đổi [ẢNH] |

## 4. Tài khoản, vai trò, hai tiến trình (TC-31, 32, 38, 44, 55)

| # | Việc làm | Kết quả mong đợi |
|---|---|---|
| 4.1 | Ở A: **Quản lý người dùng…** → bật chế độ tài khoản; tạo Quản trị `qt_a`, Nhập liệu `nl_a`, Chỉ xem `cx_a` | Cần mật khẩu Windows; có 3 tài khoản [ẢNH] |
| 4.2 | Đăng nhập `cx_a`, thử thêm một khoản vay, rồi thử nhập Excel | Thanh "Chế độ chỉ xem"; thao tác ghi bị chặn, hiện thông báo; **xem, in, xuất báo cáo vẫn được** [ẢNH] |
| 4.3 | Đăng nhập `nl_a`: thử khôi phục sao lưu, đổi thư mục sao lưu, cập nhật giấy phép | Cả ba bị từ chối; nhập dữ liệu thường vẫn được |
| 4.4 | Đăng nhập `qt_a`: đổi vai trò `cx_a` thành Nhập liệu rồi lại Chỉ xem; thử vô hiệu hóa chính `qt_a` khi là quản trị duy nhất | Đổi được; vô hiệu quản trị cuối bị từ chối (`LAST_ADMIN_PROTECTED`) |
| 4.5 | Nhập sai mật khẩu `nl_a` 5 lần | Khóa tạm 15 phút; đóng và mở lại app vẫn bị khóa |
| 4.6 | Trong khi A đang mở, chạy app lần 2 | Không chạy được 2 bản cùng lúc (cửa sổ cũ được đưa lên) |
| 4.7 | B vẫn ở chế độ một người sử dụng: mở B, đổi thư mục sao lưu | Hỏi mật khẩu Windows |

## 5. Sao lưu và khôi phục (TC-34, 35, 46)

| # | Việc làm | Kết quả mong đợi |
|---|---|---|
| 5.1 | Ở mỗi công ty, chọn thư mục sao lưu (riêng từng công ty) rồi sao lưu | Mỗi lần ra 2 file: `BaoCaoNgay_Backup_….json` và `….manifest.json` [ẢNH] |
| 5.2 | Chọn thư mục sao lưu **bên trong** thư mục dữ liệu công ty | Từ chối (chồng lấn) |
| 5.3 | Ở A: khôi phục bằng bản sao lưu của **B** | Từ chối (`MST_MISMATCH`), dữ liệu A không đổi |
| 5.4 | Ở A: sửa 1 ký tự trong file sao lưu của A rồi khôi phục | Từ chối (`BACKUP_INVALID`) |
| 5.5 | Ở A: đổi tên file sao lưu của A rồi khôi phục | Từ chối (`BACKUP_UNVERIFIED`) |
| 5.6 | Ở A: xóa 1 khoản vay, rồi khôi phục bản sao lưu đúng của A | Khôi phục thành công, khoản vay trở lại; có hỏi xác nhận (mặc định **Hủy**) nếu cùng MST khác bộ dữ liệu |
| 5.7 | Ở A: sao lưu rồi mở file sao lưu bằng trình soạn thảo, tìm các từ `password`, `hash`, `license`, `clock` | Không có tài khoản, giấy phép hoặc đồng hồ trong gói nghiệp vụ |

## 6. Ổ dữ liệu bị rút (DATA_DIR_MISSING)

| # | Việc làm | Kết quả mong đợi |
|---|---|---|
| 6.1 | Thêm công ty D (giấy phép MST 0401000004) với dữ liệu trên USB, đóng app, **rút USB**, mở D | Báo "Không tìm thấy dữ liệu của công ty"; **không** tạo dữ liệu trắng [ẢNH] |
| 6.2 | Cắm lại USB, mở D | Mở được, dữ liệu còn nguyên |

## 7. Giấy phép: cảnh báo, hết hạn, đồng hồ (TC-47)

| # | Việc làm | Kết quả mong đợi |
|---|---|---|
| 7.1 | Mở C (hạn 2 ngày) | Cảnh báo sắp hết hạn; không nhắc lặp trong cùng ngày khi mở lại [ẢNH] |
| 7.2 | Gia hạn C: **Đổi cấu hình công ty…** với file giấy phép mới cùng MST | Thành công, hạn mới; ngắt điện/đóng app giữa chừng (nếu làm được) thì lần mở sau vẫn có giấy phép hợp lệ |
| 7.3 | Chỉnh đồng hồ Windows **lùi 1 ngày**, mở app | Báo "Đồng hồ máy không đúng", không cho làm việc [ẢNH] |
| 7.4 | Chỉnh đồng hồ về đúng | App mở lại bình thường |
| 7.5 | Dùng C **trước khi gia hạn ở 7.2** (hoặc cấp lại giấy phép C hạn 2 ngày): mở C, rồi chỉnh đồng hồ Windows **tiến 3 ngày** (không quá 14 ngày) khi app đang mở | Trong khoảng 5 phút app ngừng cho thêm/sửa, chỉ còn gia hạn hoặc chọn công ty khác; dữ liệu đã lưu còn. Chỉnh đồng hồ về đúng sau khi thử |
| 7.6 | Tìm file đồng hồ của app (tên `clock.json`, trong thư mục `license` dưới thư mục dữ liệu của app), đổi tên rồi mở lại app | Khởi tạo lại theo giờ hiện tại và có dòng ghi nhật ký. Ghi lại đường dẫn thật của file này vào cột ghi chú |

## 8. Quên mật khẩu quản trị bằng giấy phép HAK (TC-49, 51, 52; LC-18, 20, 43, 45)

| # | Việc làm | Kết quả mong đợi |
|---|---|---|
| 8.1 | Ở A (chế độ tài khoản): màn đăng nhập → nhập `qt_a` → "Quên mật khẩu quản trị?" | Hiện mã yêu cầu `HAK4.…` [ẢNH] |
| 8.2 | Dán mã vào công cụ cấp phép | Dòng tóm tắt in **hoa** "ĐẶT LẠI MẬT KHẨU QUẢN TRỊ · tài khoản qt_a" [ẢNH] |
| 8.3 | Bấm cấp **không nhập** mật khẩu khóa | Từ chối, yêu cầu nhập mật khẩu khóa |
| 8.4 | Nhập mật khẩu khóa, cấp | Có mã `HAKA4.…` và file; app đặt được mật khẩu mới; đăng nhập bằng mật khẩu mới OK, mật khẩu cũ hết hiệu lực; **tài khoản `nl_a`, `cx_a` không đổi**; giấy phép không đổi |
| 8.5 | Dán **lại cùng mã yêu cầu** vào công cụ | "đã được cấp một lần" |
| 8.6 | Tạo yêu cầu khôi phục mới, **chờ hơn 15 phút** rồi dán vào công cụ | "đã quá 15 phút" |
| 8.7 | Tạo yêu cầu khôi phục mới, nhưng dùng **mã trả lời/file của một yêu cầu khác** | Từ chối trong app, mật khẩu cũ giữ nguyên |
| 8.8 | Mở `auth-audit.log` | Có đúng 1 dòng `AUTH_RESET_BY_LICENSE` cho lần thành công; không có mật khẩu hay mã bí mật trong file |
| 8.9 | Lấy mã yêu cầu **kích hoạt thường** của Setup (hoặc lần thêm công ty) và dán vào màn khôi phục mật khẩu của app | Bị từ chối dù chữ ký đúng (không dùng chéo mục đích) |
| 8.10 | Ở màn đăng nhập A chọn "Quản trị cài đặt: đặt lại mật khẩu quản trị (cần tài khoản Windows)", nhập sai mật khẩu Windows | Từ chối, không tạo mã yêu cầu |
| 8.11 | Lặp lại với đúng mật khẩu Windows; dán mã vào công cụ cấp phép | Tóm tắt "QUẢN TRỊ CÀI ĐẶT ĐẶT LẠI MẬT KHẨU QUẢN TRỊ · tài khoản …"; phải nhập lại mật khẩu khóa; cấp được một lần |
| 8.12 | Nạp mã trả lời và file vào app, đặt mật khẩu mới | Đăng nhập được bằng mật khẩu mới; có dòng `AUTH_RESET_BY_INSTALL_ADMIN` trong `auth-audit.log`; tài khoản khác không đổi |
| 8.13 | Dùng phản hồi của bước 8.4 (khôi phục thường) cho yêu cầu ở 8.11, và ngược lại | Bị từ chối cả hai chiều |

## 9. Nâng cấp, gỡ cài đặt, cài lại (TC-30)

| # | Việc làm | Kết quả mong đợi |
|---|---|---|
| 9.1 | Nếu có bản production liền trước: cài bản đó, tạo dữ liệu, rồi chạy bộ cài mới (cùng thư mục) | Dữ liệu và công ty giữ nguyên; app mở được (cần phê duyệt mới nếu bộ cài yêu cầu) |
| 9.2 | Gỡ cài đặt bằng "Add or remove programs" | Chương trình bị gỡ; **thư mục dữ liệu, `companies.json`, giấy phép, sao lưu còn nguyên** |
| 9.3 | Chạy lại Setup (mã yêu cầu mới) | Cần phê duyệt mới (mã trả lời + file mới); sau đó thấy lại 3 công ty và dữ liệu cũ |
| 9.4 | Cài lại với file `.haksetup` của lần cài trước | Bị từ chối |

## 10. Ghi kết quả

Với mỗi dòng ghi **ĐẠT / KHÔNG ĐẠT / CHƯA LÀM** và ghi chú ngắn. Mỗi dòng KHÔNG ĐẠT gửi kèm: ảnh màn hình, chữ chính xác trên hộp thoại, và thư mục `BaoCaoNgay` sao chép của phần đó (đã xóa giấy phép và khóa).

| Mục | Kết quả | Ghi chú / ảnh | Ngày, người thử |
|---|---|---|---|
| 1 | | | |
| 2 | | | |
| 3 | | | |
| 4 | | | |
| 5 | | | |
| 6 | | | |
| 7 | | | |
| 8 | | | |
| 9 | | | |

**Thông tin máy:** phiên bản Windows ____ · tên file bộ cài ____ · SHA-256 ____ · commit nguồn ____.

## 11. Không nằm trong kịch bản này

- Gỡ hoặc đăng ký lại hồ sơ công ty: mã đã có test tự động (journal, registry) nhưng **chưa có nút trên giao diện**.
- Khôi phục có mục đích `INSTALL_ADMIN_RESET`: chưa làm.
- Ranh giới bảo mật của chế độ "Chỉ xem": đây là chặn ở lớp giao diện/lưu trữ của cửa sổ báo cáo, không chống người có toàn quyền trên máy (xem `USER_GUIDE.md`).


## 11. Bảng W01–W12 (kiểm tay tối thiểu) và phần CI đã chứng minh
Chỉ người kiểm Windows điền cột "Người kiểm". Bản dựng/hash: xem `BUILD_INFO.json` và `HUONG_DAN_CAI_THU.md`. Không ghi mật khẩu, mã yêu cầu hay dữ liệu thật.

| ID | Việc | CI đã tự động chứng minh (SHA xem ma trận) | Còn lại cho người kiểm | Người kiểm |
|---|---|---|---|---|
| W01 | Hash bộ cài khớp BUILD_INFO | SHA-256 in trong log workflow Release installer | So `Get-FileHash` với `BUILD_INFO.json` | |
| W02 | Cài mới, offline, kích hoạt | Cài mới, từ chối thiếu/sai phản hồi, cài đè (`windows-installer-upgrade.mjs`) | Kích hoạt bằng giấy phép được cấp thật | |
| W03 | Nâng cấp production | Nguồn production xác minh hash + không có lệnh QA | Mục 9 `HUONG_DAN_CAI_THU.md` (cần giấy phép thử, O01) | |
| W04 | A→B→C→A | `e2e-three-companies.mjs` (Electron thật, helper C# thật) | Xem bằng mắt tên/MST trên từng công ty | |
| W05 | Lưu/Bỏ/Hủy, tác vụ đang chạy | E2E D02/D06 (form nhập dở, tác vụ đang chạy), `test-template-refresh.js` | Thử Lưu/Bỏ/Hủy với dữ liệu thật của ứng dụng | |
| W06 | Vai trò, quyền cấm, đăng xuất | `test-authz.js`, UI Automation hộp thoại đăng nhập | Thử từng vai trò trên giao diện | |
| W07 | Install Admin/step-up | `test-install-auth-credentials.ps1` (tài khoản Windows tạm thật) | — | |
| W08 | Hộp thoại CredUI | CredUI thật điều khiển tự động (`test-credui.ps1`): đúng, sai, Hủy, nhiều lần sai, sai rồi đúng; đường xác thực với tài khoản Windows thật | Thử tay bàn phím/UX thật và "More choices"/tài khoản khác | |
| W09 | Sao lưu/khôi phục đúng hồ sơ | E2E: sao lưu A chặn ở B, khôi phục A được | Rút ổ/đầy đĩa | |
| W10 | Xuất báo cáo, đường dẫn Unicode | Golden export (`build-test`) | Mở file xuất, so mẫu in | |
| W11 | Gỡ/cài lại/sửa | Gỡ giữ dữ liệu và giấy phép, cài lại cần phê duyệt mới | Cài đè cùng phiên bản (sửa) trên máy thật | |
| W12 | Hết hạn/gia hạn, lỗi giờ | `test-renewal.js`, `ClockGuardTests`, test hết hạn | Gia hạn bằng giấy phép thật trên máy thử | |
