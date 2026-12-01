# LICENSE_PROTOCOL_COMPATIBILITY — Tương thích giao thức cấp phép

## 1. Bất biến được giữ nguyên (đã kiểm bằng test)

| Thành phần | Giá trị | Bằng chứng |
|---|---|---|
| Product ID / App ID | `com.hakgroup.baocaongay` | `LicenseProtocol.Product`; test cấp phép |
| Yêu cầu kích hoạt | `HAK4.<base64url JSON>` với `product`, `machine`, `nonce`, `key` (X25519) | `test-license-admin-moiapp.mjs`, `test-license-admin.mjs`; định dạng không đổi |
| Mã trả lời | `HAKA4.` + chữ ký Ed25519 trên `hak-unlock-v4\n` + yêu cầu | Test Chromium issuer + C# |
| Tệp cấp phép | `.haksetup`, định dạng `haksetup-ed25519-v4`, ký trên `hak-setup-v4\n` + body | Như trên |
| Mã hóa nội dung | X25519 + HKDF-SHA256 (`hak-company-v4`) + AES-256-GCM, AAD = chuỗi yêu cầu | `ed25519-fixtures.mjs` (bên Node) giải mã đúng tệp do issuer tạo |
| Khóa công khai Ed25519 | `x = aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E` (`desktop-app/licensing/HAK-PublicKey.jwk`) | Bộ cài nhúng khóa này; giấy phép ký bằng khóa khác bị từ chối |
| Bảo vệ giấy phép trên máy | DPAPI | Không đổi |

Không thay khóa, Product ID hay giao thức. Giấy phép đang dùng hợp lệ vẫn đọc được.

## 2. Mở rộng tương thích ngược: yêu cầu có mục đích

Chỉ **yêu cầu khôi phục mật khẩu** có thêm trường (nằm trong chuỗi `HAK4` nên được chữ ký phản hồi bao phủ):

| Trường | Ý nghĩa |
|---|---|
| `purpose` | `COMPANY_ADMIN_RESET` hoặc `INSTALL_ADMIN_RESET` |
| `id` | 22 ký tự base64url ngẫu nhiên, mỗi yêu cầu một mã |
| `createdAt` | thời điểm tạo (giây Unix) |
| `scope` | tên tài khoản quản trị cần đặt lại |

- Yêu cầu **kích hoạt** giữ nguyên định dạng cũ, **không có** các trường này. Bộ cài/ứng dụng cũ bỏ qua trường lạ khi giải mã (JSON), nên không bị vỡ.
- Verifier C# (`OpenSetup`) so khớp `purpose` và `scope` với giá trị bên gọi **kỳ vọng** (không đọc từ yêu cầu): phản hồi của khôi phục thường không dùng được cho quản trị cài đặt, và ngược lại; yêu cầu kích hoạt không dùng để khôi phục.
- Hạn 15 phút kể từ `createdAt` (cho phép đồng hồ lệch 2 phút); mỗi yêu cầu gắn với một phiên trong ứng dụng và issuer từ chối `id` đã cấp. (Đường kiểm thử QA của CI xóa yêu cầu chờ trước khi kiểm tra để chứng minh dùng một lần.)
- Issuer `HAK-CapPhep-MoiApp.html`: chỉ nhận hai mục đích trên cho `com.hakgroup.baocaongay`; bắt nhập lại mật khẩu khóa; từ chối `id` đã cấp (sổ phát hành `hak-issue-ledger-v1`); chỉ ký cho app trong danh mục (`baocaongay`, `xuathang`).

**Chú ý:** từ nay đặc tả chính thức hóa nằm ở `HAK_RECOVERY_PROTOCOL_DRAFT_V1.0.md` (bản nháp HAKR1, chờ phê duyệt); mục này mô tả **thiết kế tạm** đang chạy. Đây là mở rộng do chủ dự án mô tả (phục hồi mật khẩu quản trị, có phê duyệt HAK) nhưng **chưa có đặc tả HAKR1 chính thức**. Trường `purpose/id/createdAt/scope` là thiết kế của phiên triển khai này, cần chủ dự án phê duyệt chính thức trước khi coi là chuẩn nhóm.

## 3. Ma trận tương thích

| Tình huống | Kết quả mong đợi | Kiểm chứng |
|---|---|---|
| Giấy phép/bộ cài cũ + issuer MoiApp | Kích hoạt như trước | `test-license-admin-moiapp.mjs` |
| Yêu cầu kích hoạt dán vào màn khôi phục | Từ chối | `test-password-recovery.mjs` (Windows CI) |
| Phản hồi khôi phục thường dùng cho quản trị cài đặt (và ngược lại) | Từ chối | `test-password-recovery.mjs` |
| Yêu cầu khôi phục quá 15 phút / tạo từ tương lai | Từ chối | `test-password-recovery.mjs`, `test-license-admin-moiapp.mjs` |
| Dùng lại cùng mã yêu cầu | Từ chối | Cả hai test trên |
| Giấy phép ký bằng khóa khác | Từ chối | `test-license-admin-moiapp.mjs` (khóa lạ), bộ cài QA |
| Issuer cấp cho app ngoài danh mục | Từ chối | `test-license-admin-moiapp.mjs` |
| Hai bên (issuer cũ `HAK-CapPhep.html` và MoiApp) | Cùng giao thức; issuer chính thức là MoiApp | Chưa thay trong quy trình phát hành (xem `HAK_PROGRESS.md`) |

## 4. Việc chưa kiểm
- File `.haksetup` do chính `HAK-CapPhep-MoiApp.html` tạo chưa được nạp vào `HAK-License.exe` ở bước E2E tự động (test hiện dùng bộ giải mã cùng giao thức bằng Node); cần thử tay hoặc cầu nối CI.
- Khóa HAK sản xuất không có trong CI; mọi test dùng khóa thử.
