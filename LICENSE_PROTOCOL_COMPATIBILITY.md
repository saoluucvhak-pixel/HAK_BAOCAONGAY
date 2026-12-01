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

## 2. Khôi phục mật khẩu: HAKR1 (cặp định dạng riêng, không đụng V4)

HAK4/HAKA4/`.haksetup` giữ **nguyên bản** (thiết kế tạm trước đây dùng trường `purpose` trong HAK4 đã được gỡ). Khôi phục mật khẩu dùng cặp định dạng riêng:

| | Yêu cầu `HAKR1Q.<b64url canonical JSON>` | Phản hồi `HAKR1.<payload>.<chữ ký>` |
|---|---|---|
| Nội dung | `product`, `purpose` (`company_admin`/`install_admin`), `machine`, `install`, `request`, `nonce`, `createdAt`, `scope` {`account`, `mst`, `database`, và `sidHash` cho `install_admin`} | `kid`, `requestHash`, các trường trên được ký lại, `issuedAt`, `expiresAt` (= +900 giây do issuer ký) |
| Mã hóa | JSON chuẩn tắc (khóa sắp xếp, không khoảng trắng, chỉ số nguyên, chuỗi NFC) | như bên trái |
| Chữ ký | — | Ed25519 trên `"hak-recovery-v1\n"` + payload; **cùng khóa HAK hiện hành**, miền khác `hak-unlock-v4` và `hak-setup-v4` |

Đặc tả đầy đủ, thuật toán kiểm tra, chống phát lại, journal: `HAK_RECOVERY_PROTOCOL_DRAFT_V1.0.md`. Cài đặt: `desktop-app/licensing/Hakr1.cs` (kiểm tra), `HAK-CapPhep-MoiApp.html` (cấp), prototype và vector kiểm chéo Node↔C# trong `docs/recovery-protocol-draft/`.

- Bộ cài/ứng dụng cũ không hiểu HAKR1 và không bị ảnh hưởng; chỉ bản mới có màn khôi phục HAKR1.
- Verifier so `purpose` với giá trị **bên gọi kỳ vọng**; so từng trường với yêu cầu đang chờ (DPAPI) và môi trường thật (sản phẩm, thiết bị, bản cài, MST lấy từ giấy phép đã xác minh, `databaseId` do ứng dụng truyền, tài khoản đích, SID Windows).
- Issuer: chỉ `com.hakgroup.baocaongay`; nhập lại mật khẩu khóa mỗi lần; từ chối mã `request` đã cấp (sổ phát hành `hak-issue-ledger-v1`); từ chối yêu cầu quá 15 phút.

**Trạng thái phê duyệt:** chủ dự án chọn theo đề xuất cho Q1–Q8 (xác nhận trong phiên làm việc). **Chưa có văn bản ký duyệt chính thức; không gọi là HAKR1 ban hành.**

## 3. Ma trận tương thích

> Các test Windows trong bảng là bộ kiểm thử đã viết cho HAKR1; **kết quả trên CI của commit tích hợp (`05cee48`) chưa được xác nhận tại thời điểm viết**. Chỉ coi là đạt khi `HAK_ACCEPTANCE_MATRIX.md` và `WINDOWS_ACCEPTANCE_REPORT.md` ghi PASS cho đúng SHA.

| Tình huống | Kết quả mong đợi | Kiểm chứng |
|---|---|---|
| Giấy phép/bộ cài cũ + issuer MoiApp | Kích hoạt như trước | `test-license-admin-moiapp.mjs` |
| Mã HAKA4 kích hoạt dán làm phản hồi khôi phục | Từ chối (khác định dạng và miền chữ ký) | `test-password-recovery.mjs` (Windows CI) |
| Phản hồi `company_admin` dùng cho `install_admin` và ngược lại | Từ chối | `test-password-recovery.mjs`, `test-license-admin-moiapp.mjs`, prototype |
| Yêu cầu/phản hồi quá hạn, thay bằng yêu cầu mới, dùng lại | Từ chối | Các test trên |
| Sai MST, cơ sở dữ liệu, bản cài, tài khoản | Từ chối | `test-password-recovery.mjs`, prototype |
| Mất điện tại 4 điểm của giao dịch | Nhất quán sau khôi phục | `test-password-recovery.mjs` (helper C# thật) |
| Mã hóa chuẩn tắc và chữ ký Node ↔ C# | Cùng kết quả | `vectors.json` + `hakr1-vector-qa` |
| Giấy phép ký bằng khóa khác | Từ chối | `test-license-admin-moiapp.mjs`, bộ cài QA |
| Issuer cấp cho app ngoài danh mục | Từ chối | `test-license-admin-moiapp.mjs` |

## 4. Việc chưa kiểm
- File `.haksetup` do chính `HAK-CapPhep-MoiApp.html` tạo chưa được nạp vào `HAK-License.exe` ở bước E2E tự động (test hiện dùng bộ giải mã cùng giao thức bằng Node); cần thử tay hoặc cầu nối CI.
- Khóa HAK sản xuất không có trong CI; mọi test dùng khóa thử.
