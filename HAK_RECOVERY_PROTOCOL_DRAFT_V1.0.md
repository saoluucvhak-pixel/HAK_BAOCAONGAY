> **ĐÃ THAY THẾ** bởi `HAK_RECOVERY_PROTOCOL_SPEC_V1.0.md` (HAKR1/HAKRA1, RESET_ADMIN_PASSWORD, chỉ đạo Recovery V1.0). Nội dung dưới đây giữ làm lịch sử quyết định; riêng mục inventory M0 và cutover M1–M4 của V1.1 vẫn còn hiệu lực.

# HAK_RECOVERY_PROTOCOL_DRAFT V1.0 — Đặc tả nháp giao thức khôi phục mật khẩu (HAKR1)

**Trạng thái: ĐÃ ĐƯỢC CHỦ DỰ ÁN CHỌN THEO ĐỀ XUẤT (Q1–Q8); RECOVERY MASTER V1.0 YÊU CẦU PHÊ DUYỆT RIÊNG TỪNG HẠNG MỤC — XEM MỤC 15 (CÒN NHIỀU ĐIỂM LỆCH, TRONG ĐÓ `install_admin`)**. Ghi nhận:  (Q1–Q8) VÀ ĐÃ TÍCH HỢP VÀO NHÁNH `claude/admiring-newton-5fwfib`; CHƯA PHÁT HÀNH, CHƯA CÓ VĂN BẢN KÝ DUYỆT CHÍNH THỨC.** Phê duyệt được ghi nhận bằng xác nhận trong phiên làm việc ("làm theo đề xuất") — chưa phải chữ ký của chủ dự án. Vì vậy tài liệu này vẫn là *đặc tả nháp*: **không gọi là HAKR1 chính thức/ban hành**, không thay đổi giao thức cấp phép V4, khóa công khai Ed25519, Product ID hay bất kỳ bản production nào đã phát hành. Các tiêu chí recovery vẫn ở PARTIAL cho tới khi chủ dự án ký duyệt và kiểm thử trên máy thật (mục 14).

Prototype kiểm chứng thiết kế (khóa thử): `docs/recovery-protocol-draft/hakr1-prototype.mjs`; test: `desktop-app/tests/test-recovery-protocol-draft.mjs`; vector kiểm chéo Node↔C#: `docs/recovery-protocol-draft/vectors.json`. **Tích hợp trong mã:** `desktop-app/licensing/Hakr1.cs`, `RecoveryDialog.cs`, `AccountStore.cs` (credential idempotent), `HAK-CapPhep-MoiApp.html` (issuer HAKR1); test Windows: `test-password-recovery.mjs`, `test-dialogs-ui.ps1`.

---

## 1. Khảo sát giao thức hiện hành

### 1.1. Cấp phép V4 (không thay đổi)
| Thành phần | Mô tả (nguồn: `LicenseProtocol.cs`, `HAK-CapPhep-MoiApp.html`) |
|---|---|
| Yêu cầu `HAK4.<b64url JSON>` | `product`, `machine` (16 byte), `nonce` (16 byte), `key` (X25519 công khai, 32 byte) |
| Phản hồi `HAKA4.<b64url>` | Chữ ký Ed25519 (64 byte) trên `"hak-unlock-v4\n" + wire` |
| Tệp `.haksetup` | `{format:"haksetup-ed25519-v4", body, signature}`; chữ ký trên `"hak-setup-v4\n" + body`; `body` chứa `request`, `issuedAt`, `expiresAt`, khóa tạm X25519, IV, ciphertext AES-256-GCM (HKDF-SHA256 `hak-company-v4`, AAD = chuỗi yêu cầu) |
| Khóa công khai | Ed25519, `x = aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E` |

### 1.2. Khôi phục mật khẩu hiện hành (thiết kế tạm của đợt V3.3)
Dùng lại khung HAK4/HAKA4/.haksetup và thêm vào **yêu cầu HAK4** bốn trường `purpose` (`COMPANY_ADMIN_RESET`/`INSTALL_ADMIN_RESET`), `id`, `createdAt`, `scope` (tên tài khoản). Verifier so `purpose` và `scope` với giá trị kỳ vọng, yêu cầu hạn 15 phút tính từ `createdAt`. Đã có test Windows CI.

### 1.3. Hạn chế của thiết kế tạm (lý do cần HAKR1)
| # | Hạn chế | Hệ quả |
|---|---|---|
| H1 | Chữ ký dùng chung miền `hak-unlock-v4`/`hak-setup-v4` với kích hoạt | Một chữ ký cấp phép và một chữ ký khôi phục khác nhau chỉ ở nội dung yêu cầu; thiếu phân tách miền |
| H2 | Thời hạn 15 phút tính theo `createdAt` do **máy yêu cầu tự khai**; phản hồi của issuer không mang hạn riêng (hạn của `.haksetup` là ngày) | Hạn không do issuer quyết định |
| H3 | Phản hồi không chứa băm của yêu cầu và không lặp lại phạm vi; ràng buộc chỉ gián tiếp qua chuỗi yêu cầu | Khó kiểm tra rõ ràng từng trường |
| H4 | Không có `installId` | Chỉ ràng buộc thiết bị (`machine`), không ràng buộc bản cài |
| H5 | Phạm vi chỉ có tên tài khoản; yêu cầu không chứa MST và `databaseId` | Ràng buộc công ty chỉ gián tiếp qua phiên đang mở trong ứng dụng, không được ký rõ ràng trong phản hồi |
| H6 | Phản hồi cho `INSTALL_ADMIN_RESET` không gắn tài khoản Windows | Không chứng minh phản hồi dành cho đúng người dùng Windows đã yêu cầu |
| H7 | Dùng một lần dựa vào yêu cầu chờ trong bộ nhớ; đổi mật khẩu không có journal | Crash giữa chừng có thể vừa đổi mật khẩu vừa còn yêu cầu dùng lại được, hoặc ngược lại |
| H8 | Dùng lại tệp `.haksetup` (mã hóa dữ liệu công ty) chỉ để mang quyền reset | Không cần thiết: khôi phục không cần giữ bí mật hồ sơ công ty |
| H9 | Canonical encoding không được quy định | JSON do bên nào dựng cũng được; chữ ký phụ thuộc đúng từng byte chuỗi |

## 2. Mục tiêu và mô hình đe dọa

Mục tiêu: chỉ người có phê duyệt của HAK mới đặt lại được mật khẩu **đúng một** tài khoản quản trị, trên **đúng một** máy/bản cài/công ty, **một lần**, trong **15 phút**, mà không đụng giấy phép, dữ liệu, vai trò hay tài khoản khác.

| Mối đe dọa | Biện pháp |
|---|---|
| Dùng phản hồi kích hoạt (HAKA4) để reset | Miền chữ ký riêng `hak-recovery-v1\n`; định dạng phản hồi `HAKR1.` khác `HAKA4.` |
| Dùng phản hồi của mục đích này cho mục đích kia | `purpose` nằm trong payload được ký và so với giá trị bên gọi kỳ vọng |
| Dùng cho máy, bản cài, công ty, tài khoản khác | `machine`, `install`, `scope.mst`, `scope.database`, `scope.account` được ký và so với môi trường thật + yêu cầu đang chờ |
| Phát lại | Mã yêu cầu `request` dùng một lần: issuer có sổ; ứng dụng có trạng thái tiêu thụ trong journal |
| Phản hồi bị lưu rồi dùng muộn | `expiresAt` do **issuer** ký, ≤ `issuedAt` + 900 giây |
| Sửa trường (account, mst…) | Chữ ký Ed25519 trên dạng chuẩn tắc |
| Cùng nội dung nhưng mã hóa khác (khoảng trắng, khóa trùng, số thực, Unicode) | Mã hóa chuẩn tắc bắt buộc; payload không đúng dạng chuẩn tắc bị từ chối |
| Crash khi đổi mật khẩu | Journal (mục 9) |
| Người dùng Windows khác dùng phản hồi của `install_admin` | `scope.sidHash` so với tài khoản Windows đang chạy |

Ngoài phạm vi: kẻ có toàn quyền quản trị Windows và có thể sửa tệp tài khoản hoặc mã của ứng dụng; sao chép khóa bí mật issuer.

## 3. Mã hóa chuẩn tắc (canonical)

- Payload là JSON, **khóa sắp xếp theo thứ tự từ điển (so sánh điểm mã)**, không khoảng trắng, mã hóa UTF-8.
- Chỉ cho phép: object, array, chuỗi, **số nguyên an toàn** (|n| ≤ 2⁵³−1). **Cấm** số thực, `null`, boolean, khóa trùng.
- Chuỗi phải ở dạng **Unicode NFC**.
- Các trường nhị phân là **base64url không đệm**, mã hóa lại phải ra đúng chuỗi gốc (không chấp nhận biến thể).
- Bên nhận **đọc rồi dựng lại** dạng chuẩn tắc; nếu khác văn bản nhận được thì từ chối (`NOT_CANONICAL`). Cách này loại khóa trùng, khoảng trắng, sai thứ tự khóa và số thực mà không cần bộ phân tích JSON đặc biệt.

## 4. Yêu cầu `HAKR1Q`

Chuỗi truyền: `HAKR1Q.` + base64url(canonical JSON), tối đa 2048 ký tự.

| Trường | Kiểu | Mô tả |
|---|---|---|
| `v` | số nguyên | Luôn `1` |
| `type` | chuỗi | `recovery-request` |
| `product` | chuỗi | Product ID, ví dụ `com.hakgroup.baocaongay` |
| `purpose` | chuỗi | `company_admin` hoặc `install_admin` |
| `machine` | base64url 16 byte | Dấu vân tay thiết bị (như HAK4) |
| `install` | base64url 16 byte | **Mới.** Mã bản cài, sinh ngẫu nhiên lần chạy đầu, lưu bằng DPAPI |
| `request` | base64url 16 byte | Mã yêu cầu ngẫu nhiên, dùng một lần |
| `nonce` | base64url 16 byte | Ngẫu nhiên, chống đoán |
| `createdAt` | số nguyên | Giây Unix lúc tạo (chỉ để issuer kiểm yêu cầu còn mới) |
| `scope` | object | Xem mục 6 |

Không có trường nào khác (trường thừa → từ chối). Yêu cầu **không** chứa khóa X25519 vì phản hồi không mã hóa.

## 5. Phản hồi `HAKR1`

Chuỗi truyền: `HAKR1.` + base64url(canonical payload) + `.` + base64url(chữ ký 64 byte), tối đa 4096 ký tự. Có thể xuất thành tệp `.hakr1` chứa đúng chuỗi này.

Payload do **issuer** dựng và ký:

| Trường | Mô tả |
|---|---|
| `v`, `type` | `1`, `recovery-grant` |
| `kid` | Mã khóa issuer = 11 ký tự đầu của base64url(SHA-256(SPKI công khai)) |
| `requestHash` | base64url(SHA-256(dạng chuẩn tắc của yêu cầu)) |
| `product`, `purpose`, `machine`, `install`, `request` | Sao chép đúng từ yêu cầu |
| `scope` | Sao chép nguyên vẹn từ yêu cầu |
| `issuedAt` | Thời điểm cấp (giờ issuer) |
| `expiresAt` | `issuedAt + 900` (issuer không bao giờ ký dài hơn) |

**Miền chữ ký:** Ed25519 trên byte của `"hak-recovery-v1\n" + canonical payload`. Miền này khác `hak-unlock-v4\n` và `hak-setup-v4\n`; chữ ký tạo trong miền khác không được chấp nhận (có test).

Dùng **cùng khóa Ed25519 HAK hiện hành** (không đổi khóa). Quyết định có dùng khóa con/khóa riêng cho khôi phục nằm ở mục 12.

## 6. Hai phạm vi

Cả hai đều đặt lại mật khẩu **một** tài khoản quản trị công ty đang hoạt động trong **một** công ty (MST + `databaseId`).

| Trường `scope` | `company_admin` | `install_admin` |
|---|---|---|
| `account` | tên tài khoản quản trị đích | như bên trái |
| `mst` | MST công ty (`dddddddddd` hoặc `dddddddddd-ddd`) | như bên trái |
| `database` | `databaseId` UUID của hồ sơ | như bên trái |
| `sidHash` | không có | base64url(SHA-256(SID Windows của người yêu cầu)) |

- **`company_admin`**: khởi tạo từ màn đăng nhập "Quên mật khẩu quản trị?". Người dùng chưa đăng nhập.
- **`install_admin`**: khởi tạo sau khi người dùng chứng minh là tài khoản Windows quản trị bản cài (CredUI + `LogonUser` + so khớp SID). `sidHash` ràng buộc phản hồi với đúng tài khoản Windows đó; tại thời điểm tiêu thụ, ứng dụng so lại với SID đang chạy.

**Quyết định cần phê duyệt (mục 12, Q1):** định nghĩa "khôi phục quản trị bản cài". Bản nháp này và prototype hiểu theo mô tả hiện có của chủ dự án là *đặt lại mật khẩu tài khoản quản trị công ty từ ngữ cảnh quản trị bản cài*. Phương án thay thế: *gắn lại Install Admin sang tài khoản Windows mới khi tài khoản cũ mất* (khi đó `scope` đổi thành `{ sidHash cũ, sidHash mới }` và không có `account`).

## 7. Thuật toán

### 7.1. Ứng dụng tạo yêu cầu
1. Kiểm tra ngữ cảnh: chế độ tài khoản đang bật; tài khoản đích là quản trị viên hoạt động; (với `install_admin`) đã xác thực Windows.
2. Sinh `request`, `nonce` bằng nguồn ngẫu nhiên mật mã; lấy `machine`, `install`, `createdAt`.
3. Dựng payload chuẩn tắc; **lưu yêu cầu chờ** (bản chuẩn tắc, trạng thái `PENDING`, bằng DPAPI) *trước khi* hiển thị mã.
4. Hiển thị `HAKR1Q.…` để gửi HAK.

### 7.2. Issuer cấp phản hồi
1. Đọc yêu cầu, bắt buộc đúng dạng chuẩn tắc, đúng bộ trường (mục 4, 6), đúng định dạng từng trường.
2. `product` thuộc danh mục được cấp phép.
3. `createdAt ≤ now + 120` và `now − createdAt ≤ 900`.
4. `request` chưa có trong **sổ phát hành**; người vận hành xem **mục đích, tài khoản, MST, máy** hiển thị rõ rồi xác nhận; nhập lại mật khẩu khóa.
5. Dựng payload (mục 5), ký, **ghi `request` vào sổ phát hành** rồi trả `HAKR1.…`.

### 7.3. Ứng dụng kiểm tra phản hồi
Mọi bước phải đạt; một bước hỏng → từ chối, không đổi gì:
1. Tách `HAKR1.<payload>.<chữ ký>`; giải mã base64url chặt.
2. Kiểm chữ ký Ed25519 trên `hak-recovery-v1\n` + payload bằng khóa công khai hiện hành.
3. Payload ở dạng chuẩn tắc; đúng bộ trường; `kid` khớp khóa.
4. `purpose` bằng giá trị **bên gọi kỳ vọng** (không đọc từ phản hồi).
5. Tồn tại yêu cầu **đang chờ** có `request` đó, trạng thái `PENDING`; `SHA-256(canonical đã lưu) == requestHash`; các trường `product, purpose, machine, install, request` và toàn bộ `scope` bằng nhau.
6. So với môi trường thật: `product, machine, install`, `scope.mst`, `scope.database` bằng giá trị hiện tại; tài khoản đích còn là quản trị viên hoạt động; với `install_admin`, `scope.sidHash` bằng SHA-256 SID Windows đang chạy.
7. Thời hạn: `0 < expiresAt − issuedAt ≤ 900`; `issuedAt ≥ createdAt` và `issuedAt − createdAt ≤ 900`; `issuedAt ≤ now + 120` và `now ≤ expiresAt + 120` (đồng hồ qua `ClockGuard`; đồng hồ lùi → từ chối).
8. Đạt → chuyển sang giao dịch đổi mật khẩu (mục 9).

## 8. Chống phát lại

| Lớp | Cơ chế |
|---|---|
| Issuer | Sổ phát hành theo `request`: không cấp hai lần cùng mã |
| Ứng dụng (trước tiêu thụ) | Chỉ yêu cầu `PENDING` mới được chấp nhận; yêu cầu hết hạn (`createdAt + 900 + 120`) bị dọn |
| Ứng dụng (sau tiêu thụ) | Trạng thái `CONSUMED` ghi bền cùng với việc đổi mật khẩu trong **một giao dịch journal**; phản hồi cũ gặp `REQUEST_CONSUMED` |
| Khóa cứng | Phản hồi chứa `machine` + `install`: không dùng cho máy/bản cài khác |

## 9. Journal đổi mật khẩu và tiêu thụ yêu cầu

Dùng cơ chế journal giao dịch hiện có (`journal.js`, thêm loại `RESET_PASSWORD`). Không lưu mật khẩu rõ; lưu **băm scrypt mật khẩu mới** (cùng định dạng tài khoản).

| Pha | Việc | Nếu crash tại đây |
|---|---|---|
| PREPARED | Ghi journal: `request`, tài khoản đích, băm mới, dấu vân tay băm cũ | Chưa đổi gì → bỏ journal; yêu cầu vẫn `PENDING`, phản hồi còn dùng được trong hạn |
| COMMITTING | Đánh dấu bắt đầu ghi | Roll-forward: ghi băm mới (idempotent) rồi tiêu thụ |
| (ghi tệp tài khoản, nguyên tử) | Đổi băm của **đúng** tài khoản đích | Roll-forward như trên |
| COMMITTED | Ghi nhật ký kiểm toán `RECOVERY_APPLIED` (chỉ dấu vân tay `requestHash`), đánh dấu `CONSUMED` | Roll-forward hoàn tất |
| CLEANED | Xóa journal | — |

Bất biến sau mọi lần `recover()`: **mật khẩu đã đổi ⇔ yêu cầu đã `CONSUMED`**; không có trạng thái "đã đổi mà phản hồi còn dùng lại được" hay "đã tiêu thụ mà mật khẩu chưa đổi". Không bắt đầu giao dịch mới khi còn journal dở. Prototype kiểm chứng bất biến này tại 4 điểm crash.

## 10. Bảo toàn

Chỉ thay băm mật khẩu của tài khoản đích (và đặt lại bộ đếm khóa tạm của tài khoản đó). Không đổi: giấy phép (`license.haklic`, hash được kiểm trong test), dữ liệu nghiệp vụ, vai trò, tài khoản khác, chế độ đăng nhập, cấu hình công ty. Mọi thao tác ghi nhật ký kiểm toán, không ghi mật khẩu hay nội dung phản hồi.

## 11. Tương thích và lộ trình tích hợp

- HAK4/HAKA4/.haksetup v4 **giữ nguyên**; HAKR1 là một cặp định dạng riêng (`HAKR1Q`/`HAKR1`), không đụng đường kích hoạt.
- Bộ cài cũ không hiểu HAKR1: không ảnh hưởng (chỉ app bản mới có màn khôi phục HAKR1).
- Thiết kế tạm (trường `purpose` trong HAK4) **đã gỡ**: HAK4/HAKA4/.haksetup trở về nguyên bản; không giữ hai đường song song.
- Đã tích hợp: (a) `installId` (`install-id.hak`, DPAPI); (b) `Hakr1.cs` (canonical, kiểm tra, journal); (c) issuer MoiApp ký miền `hak-recovery-v1`; (d) test Windows CI; (e) cập nhật `LICENSE_PROTOCOL_COMPATIBILITY.md`.

## 12. Quyết định của chủ dự án (Q1–Q8)

Chủ dự án chọn **theo đề xuất** của bản nháp cho mọi câu hỏi (xác nhận trong phiên làm việc):

| # | Câu hỏi | Quyết định (đề xuất được chọn) |
|---|---|---|
| Q1 | Định nghĩa `install_admin` | Đặt lại mật khẩu quản trị công ty từ ngữ cảnh quản trị bản cài (xác thực Windows + `sidHash`). Gắn lại Install Admin sang SID khác là mục đích riêng, **chưa làm** |
| Q2 | `installId` | Sinh khi chạy lần đầu, lưu DPAPI ở thư mục gốc của bản cài (`install-id.hak`); cài lại bản mới thì mã mới |
| Q3 | Khóa ký khôi phục | Dùng chung khóa HAK hiện hành; phân tách bằng miền chữ ký `hak-recovery-v1` |
| Q4 | Hạn và dung sai | 900 giây / 120 giây |
| Q5 | Dạng phản hồi | Chuỗi dán và tệp `.hakr1`, cùng nội dung |
| Q6 | Sản phẩm dùng HAKR1 | Chỉ `com.hakgroup.baocaongay` |
| Q7 | Số lần xác minh sai trước khi hủy yêu cầu chờ | Đề xuất 5 lần — **chưa tích hợp** (hiện không giới hạn số lần dán thử trong hạn 15 phút; yêu cầu mới thay yêu cầu cũ) |
| Q8 | Chỉnh `HAK-CapPhep-MoiApp.html` trong repo | Có; đã chỉnh để cấp `HAKR1` |

## 13. Kiểm chứng bằng prototype

`desktop-app/tests/test-recovery-protocol-draft.mjs` (khóa thử sinh tại chỗ, không đụng khóa thật) kiểm:
- Mã hóa chuẩn tắc: thứ tự khóa, khóa trùng, khoảng trắng, số thực, `null`, Unicode không NFC.
- Đường thành công cho `company_admin` và `install_admin`; tài khoản khác và giấy phép không đổi.
- Không dùng chéo mục đích; chữ ký sai khóa, sai miền (`hak-unlock-v4`), payload sửa, payload không chuẩn tắc.
- Ràng buộc: máy, bản cài, sản phẩm, MST, cơ sở dữ liệu, tài khoản, SID Windows.
- Thời hạn: hết hạn, chưa có hiệu lực, yêu cầu cũ ở issuer, thời hạn dài hơn 900 giây.
- Issuer: danh mục sản phẩm, trường thừa/thiếu, mục đích lạ, cấp trùng mã.
- Phát lại sau tiêu thụ; journal chịu crash tại 4 điểm, bất biến "mật khẩu đổi ⇔ yêu cầu tiêu thụ".

Kiểm tra đột biến: bỏ lần lượt kiểm tra mục đích, kiểm tra đã tiêu thụ, kiểm tra MST, sổ phát hành issuer, hoàn tất roll-forward của journal → test đều đỏ.

Tích hợp C# trên Windows CI (`c5d0365`): `test-password-recovery.mjs` (helper `HAK-License.exe` bản QA thật, journal thật trên tệp, DPAPI thật, mất điện bằng cách thoát tiến trình ở 4 điểm, vector chéo Node↔C#), `test-dialogs-ui.ps1` (hộp thoại thật, mã `HAKR1Q`, hai mục đích, từ chối khi xác thực Windows không qua), `test-install-auth-credentials.ps1` (xác thực tài khoản Windows thật).

**Chưa kiểm:** giới hạn 5 lần xác minh sai (Q7, chưa làm); cửa sổ CredUI mật khẩu Windows hiện ra thật; nạp phản hồi do chính `HAK-CapPhep-MoiApp.html` tạo vào `HAK-License.exe` (test dùng prototype Node làm bên cấp cho bộ kiểm tra C#, và test Chromium kiểm phản hồi của issuer bằng bộ kiểm tra Node); `install_admin` theo nghĩa gắn lại SID; thử tay trên máy thật.

## 14. Phê duyệt

| Việc | Người | Quyết định | Ghi chú |
|---|---|---|---|
| Phê duyệt đặc tả (Q1–Q8) | Chủ dự án | ☑ Theo đề xuất (xác nhận trong phiên làm việc) | Chưa có văn bản/chữ ký; cần ký duyệt chính thức trước khi gọi là HAKR1 ban hành |
| Cho phép tích hợp vào nhánh phát triển | Chủ dự án | ☑ Đã tích hợp vào `claude/admiring-newton-5fwfib` | Không bao hàm merge, tag, ký số, phát hành |
| Cho phép phát hành bản có HAKR1 | Chủ dự án | ☐ Chưa giao | Quyền riêng |

Chưa làm so với đặc tả: giới hạn 5 lần xác minh sai (Q7); `install_admin` theo nghĩa gắn lại SID (Q1, phương án B); thử tay trên Windows thật.

## 15. Đối chiếu với HAK Recovery Master Standard V1.0 (bản nháp của chủ dự án)

Recovery Master V1.0 và Checklist RC-01–60 (đính kèm sau khi HAKR1 đã được viết) coi HAKR1/HAKRA1, `purpose/id/createdAt/scope` và các tham số thời gian là **đề xuất chờ phê duyệt riêng** (wire, domain, trust, binding, TTL/clock/replay, migration, rollout). Bảng dưới là chỗ **cài đặt hiện tại khác chuẩn nháp đó**. Chưa sửa mã cho các điểm này, để chủ dự án quyết định trước (tránh đổi wire nhiều lần):

| Mục (Recovery Master) | Chuẩn nháp | Cài đặt hiện tại | Đề xuất |
|---|---|---|---|
| §05, D13, RC-47 | Install Admin dùng Windows Authentication: **không reset bằng HAKR1**, ghi N/A có bằng chứng; hai phạm vi không thay thế nhau (Group Master §08.1) | `install_admin` = quản trị cài đặt (xác thực Windows) đặt lại mật khẩu **tài khoản quản trị công ty**, cùng đích với `company_admin` | **Gỡ `install_admin` khỏi Báo cáo ngày** (RC-47, TC-50, LC-19, LC-44 ghi N/A có bằng chứng). Đây là điểm lệch quan trọng nhất; cần chủ dự án quyết định |
| D01 | Tiền tố `HAKR1` (yêu cầu) / `HAKRA1` (phản hồi) | `HAKR1Q.` / `HAKR1.` | Đổi tên cho khớp |
| D05, §07 | Hai miền `hak-recovery-request-v1`, `hak-recovery-response-v1` | Một miền `hak-recovery-v1`, chỉ ký phản hồi | Dùng `hak-recovery-response-v1` cho phản hồi; yêu cầu không ký (Master không bắt buộc) |
| D06–D08, §09 | Pending 24 giờ; phản hồi 15 phút từ lúc cấp; **grant 5 phút** sau xác minh; skew tối đa 60 giây | Pending dọn sau ~34 phút; yêu cầu phải ≤15 phút khi cấp; phản hồi 15 phút; **chưa có giai đoạn grant**; skew 120 giây | Đổi skew 60 giây, thêm grant 5 phút (xác minh lại tại commit), pending 24 giờ |
| §06 | Định danh ổn định: `companyId`, `accountId`, `installationId` | `databaseId`, **tên tài khoản**, `install` | Thêm `companyId`, dùng `userId` của tài khoản |
| §06 | Phản hồi có `responseId`, `machineBinding`, `companyBinding`, capability | Chưa có `responseId`/capability | Bổ sung |
| §08 | Vòng đời CREATED→PENDING→VERIFIED→RESET_AUTHORIZED→COMMITTING→CONSUMED… | Chỉ PENDING/CONSUMED | Bổ sung trạng thái |
| §12 | Journal PREPARED→VERIFIED→STAGED→COMMITTING→COMMITTED→CLEANED | PREPARED→COMMITTING | Bổ sung các pha |
| §16–17 | Audit `RECOVERY_REQUEST_CREATED/…/RECOVERY_ROLLBACK`; mã lỗi tiền tố `RECOVERY_` | Audit `AUTH_RESET_BY_*`/`AUTH_RESET_ABORTED`; mã lỗi như `PURPOSE_MISMATCH` | Đổi tên theo chuẩn |
| §11, RC-52, RC-54 | Issuer: tab riêng, **xác minh quyền người yêu cầu qua kênh độc lập**, ghi lý do/phương thức xác minh, `responseId`, trạng thái giao | Issuer nhập lại mật khẩu khóa và ghi sổ, **chưa có bước xác minh và chưa ghi lý do** | Thêm khung xác nhận + lý do bắt buộc + trường sổ |
| §10, Group Master 08.1 | Nút khôi phục cũng ở **màn xác thực quản trị bản cài** | Chỉ ở màn đăng nhập | Phụ thuộc quyết định `install_admin` |
| §20 | Báo cáo ngày: `LicenseProtocol.cs/AccountStore.cs/Program.cs/Main`, Windows Install Admin không reset bằng HAKR1 | Đúng các tệp; Install Admin reset: lệch | Như dòng đầu |
| §26–31 | Bàn giao Threat Model, Protocol Spec, Test Vectors, Compatibility Matrix, Product Manifest | Có Protocol Spec (tài liệu này), vector, compat matrix một phần, manifest `HAK_RECOVERY_PRODUCT_MANIFEST.json`; **chưa có Threat Model riêng** (bảng mục 2 chỉ là phác thảo) | Viết Threat Model sau khi chốt các điểm trên |

Quyết định D01–D15 của chuẩn nháp được trả lời ở mục 12 của tài liệu này theo đề xuất ban đầu của agent; **chưa phải phê duyệt riêng cho từng hạng mục** như Recovery Master §22/§31 yêu cầu. Trạng thái giao thức: `protocolApproved = false`.
