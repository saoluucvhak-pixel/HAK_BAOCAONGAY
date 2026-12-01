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

## 2. Khôi phục mật khẩu: HAKR1 — chỉ bản QA, chưa được phê duyệt

**Production không chạy HAKR1.** Helper production (`policy.qa=false`) dùng đường khôi phục hiện hành của 2.6.1 (HAK4/HAKA4 + `.haksetup`, nhật ký `AUTH_RESET_BY_LICENSE`); issuer `HAK-CapPhep-MoiApp.html` mặc định từ chối `HAKR1Q` (chỉ mở bằng `?recoveryDraft=test` để kiểm thử với khóa giả lập). Chỉ bản dựng QA của CI có HAKR1, để giữ prototype và test độc lập. Install Admin dùng Windows Authentication nên **không** có đường HAKR1 (`install_admin`/`sidHash` đã bỏ).

HAK4/HAKA4/`.haksetup` giữ nguyên bản. Bản thử nghiệm HAKR1 (cặp định dạng riêng, không đụng V4):

| | Yêu cầu `HAKR1Q.<b64url canonical JSON>` | Phản hồi `HAKR1.<payload>.<chữ ký>` |
|---|---|---|
| Nội dung | `product`, `purpose` (`company_admin`), `machine`, `install`, `request`, `nonce`, `createdAt`, `scope` {`account`, `mst`, `database`} | `kid`, `requestHash`, cùng các trường ràng buộc, `issuedAt`, `expiresAt` (≤ +900 s) |
| Mã hóa | JSON chuẩn tắc | như bên trái |
| Chữ ký | — | Ed25519 trên `"hak-recovery-v1\n"` + payload; cùng khóa HAK, miền khác `hak-unlock-v4`/`hak-setup-v4` |

Đặc tả: `HAK_RECOVERY_PROTOCOL_DRAFT_V1.0.md` (đã cài đặt thử), `HAK_RECOVERY_PROTOCOL_DRAFT_V1.1.md` (đề xuất căn theo Recovery Master), `HAK_RECOVERY_THREAT_MODEL.md`, `HAK_RECOVERY_COMPATIBILITY_MATRIX.md`. **Trạng thái:** `protocolApproved = false`; không đổi wire/domain/key/TTL/trust khi chưa có phê duyệt.

## 3. Ma trận tương thích (CI xanh, xem `BUILD_INFO.json` cho SHA)

| Tình huống | Kết quả mong đợi | Kiểm chứng |
|---|---|---|
| Giấy phép/bộ cài cũ + issuer MoiApp | Kích hoạt như trước | `test-license-admin-moiapp.mjs` |
| HAKA4 kích hoạt dán làm phản hồi HAKR1 (QA) | Từ chối | `test-password-recovery.mjs` (Windows CI) |
| `install_admin` | Không hỗ trợ: helper QA không tạo yêu cầu, issuer từ chối | `test-password-recovery.mjs`, `test-license-admin-moiapp.mjs` |
| Issuer mặc định + `HAKR1Q` | Từ chối, không ký | `test-license-admin-moiapp.mjs` |
| Sai MST/cơ sở dữ liệu/bản cài/hết hạn/dùng lại (QA) | Từ chối | `test-password-recovery.mjs` |
| Mất điện 4 điểm (QA) | Nhất quán | `test-password-recovery.mjs` |
| Mã hóa chuẩn tắc Node ↔ C# | Cùng kết quả | `vectors.json` + `hakr1-vector-qa` |
| Giấy phép ký bằng khóa khác / ngoài danh mục | Từ chối | `test-license-admin-moiapp.mjs`, bộ cài QA |

## 4. License Center V2.0 RC1 (HTML ứng viên, không thay issuer production)

Nguồn: `docs/standards/10_LICENSE_CENTER/HAK_LICENSE_CENTER_V2.0_RC1.html` trên nhánh bàn giao (commit `fa52166`); bản sao nguyên văn dùng cho test tại `desktop-app/tests/fixtures/license-center-rc1/` (blob SHA `88bb7a16e11ef92cdf9ec13e30b3663792237dd8`). Test: `desktop-app/tests/test-license-center-rc1.mjs` trong job `desktop-upgrade-tests` — RC1 chạy trong Microsoft Edge của runner Windows, nạp **khóa giả lập** của CI (không phải khóa HAK thật), cấp cho yêu cầu do **HAK-License.exe QA** tạo, rồi helper kiểm tra bằng `accept-install-qa`.

| Ca | Kết quả mong đợi | Kết quả CI (SHA `34132c6`, run job `142760263782`) |
|---|---|---|
| Kích hoạt hợp lệ HAK4 → HAKA4 + `.haksetup` v4 | Verifier C# chấp nhận | PASS |
| Cấp cho thiết bị khác | Verifier C# từ chối | PASS |
| Ký bằng khóa khác khóa ghim | Verifier C# từ chối | PASS |
| `.haksetup` bị sửa 1 ký tự | Verifier C# từ chối | PASS |
| Ngày hết hạn quá khứ | RC1 từ chối cấp ("Ngày hết hạn phải ở trong tương lai") | PASS |
| Sản phẩm ngoài danh mục | RC1 từ chối | PASS |
| `HAKR1Q` | RC1 từ chối (BLOCKED, không ký) | PASS |

Khác biệt RC1 so với `HAK-CapPhep-MoiApp.html` (đã đọc mã): danh mục RC1 có 7 sản phẩm (MoiApp: 2 sản phẩm `baocaongay`, `xuathang`); RC1 có loại phát hành (kích hoạt/gia hạn/cấp lại), lý do bắt buộc, ô xác nhận "đã xác minh người yêu cầu", sổ phát hành và xuất sổ; RC1 chặn HAKR1, MoiApp chỉ ký HAKR1 khi mở bằng cờ kiểm thử. Hằng số V4 giống nhau (`hak-unlock-v4`, `hak-setup-v4`, `hak-company-v4`). Chưa kiểm: gia hạn/cấp lại RC1 ↔ verifier C#, vault `.hakkey` cũ của MoiApp nạp vào RC1 (định dạng `hak-ed25519-issuer-v1` giống nhau, khóa nạp qua `localStorage` đã chạy), thử tay trên máy HAK. Không thay thế issuer production: quyết định của chủ dự án.

## 5. Việc chưa kiểm
- Khóa HAK sản xuất không có trong CI; mọi test dùng khóa thử. Nâng cấp từ production 2.6.1 với giấy phép thật: BLOCKED.
- Gia hạn và cấp lại qua RC1 chưa chạy với verifier C#.
