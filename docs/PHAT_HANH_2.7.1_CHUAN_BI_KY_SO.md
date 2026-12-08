# Chuẩn bị ký số và phát hành 2.7.1 (CHƯA THỰC HIỆN — chờ chủ sở hữu phê duyệt)

Agent không ký Authenticode, không tag, không merge, không phát hành. Tài liệu này chuẩn bị sẵn danh mục và quy trình để chủ sở hữu duyệt.

## 1. Artifact trước ký (ứng viên cuối hiện hành — nếu mã sản phẩm đổi, cập nhật mục này)
| Mục | Giá trị |
|---|---|
| Tệp | `Báo cáo ngày Setup 2.7.1.exe` |
| Source SHA | `d4e987410c45db0ee45ca5c932bcf2e6be7d5eb1` |
| Run dựng / artifact | 47983606342 / 16132164756 (`publish=false`) |
| SHA-256 trước ký | `4324dccde6860f94496fd5be004786071c3ff2400135ee301559809e39dde799` |
| Attestation | https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/attestations/77882820 |
| Đi kèm | `BUILD_INFO.json`, `SHA256SUMS.txt`, `INSTALLER_SECURITY.json` (cùng artifact) |
| Product ID | `com.hakgroup.baocaongay` (không đổi) |

## 2. Quy trình Authenticode (chủ sở hữu cung cấp chứng chỉ; Agent không giữ khóa)
1. Chỉ ký sau khi: CI 9/9 trên source SHA, KCS độc lập đã xác nhận, TC-66/RC-59 có kết quả production hoặc chủ sở hữu chấp nhận bằng văn bản phần còn thiếu.
2. Ký bằng chứng chỉ Code Signing của HAK (SHA-256, **dấu thời gian RFC 3161** bắt buộc): `signtool sign /fd SHA256 /tr <TSA> /td SHA256 /f/<HSM> "Báo cáo ngày Setup 2.7.1.exe"`. Không ký lại các tệp đã loại trừ trong `signExts` (`HAK-License-runtime.exe`, `BouncyCastle.Cryptography.dll`).
3. Kiểm sau ký: `signtool verify /pa /v`, `Get-AuthenticodeSignature` = `Valid`, có Timestamper, chuỗi tới CA tin cậy; tính SHA-256 SAU ký (khác SHA-256 trước ký — ghi cả hai); quét Defender; `audit-installer.ps1 -RequireSignature`.
4. Chạy lại cài tương tác + silent trên máy sạch với bản đã ký; quan sát SmartScreen (kỳ vọng giảm cảnh báo; danh tiếng cần thời gian).
5. Tạo `attestation` mới cho tệp đã ký (hoặc ghi rõ chuỗi: nguồn → EXE chưa ký (attestation 77882820) → EXE đã ký, kèm cả hai SHA-256).

## 3. Release manifest (điền khi ký)
`release-manifest.json`: version 2.7.1, productId, sourceSha, lockfileSha256 (trong `BUILD_INFO.json`), sha256Unsigned, sha256Signed, signer/subject, timestamp, attestation, runId, artifactId, danh sách tệp, ngày duyệt, người duyệt.

## 4. Điều kiện phát hành (tất cả phải đạt)
- [ ] Chủ sở hữu duyệt merge PR #41 (Agent không merge).
- [ ] CI 9/9 trên source SHA cuối; không còn lỗi cổng `npm audit --audit-level=high`.
- [ ] Ngoại lệ rủi ro 11 Moderate của công cụ dựng được duyệt (`docs/evidence/dependency-audit-2026-12-08.md`) hoặc đã nâng công cụ.
- [ ] KCS độc lập ký trên đúng EXE (SHA-256 + source SHA).
- [ ] TC-66, RC-59 PASS trên máy Windows 10 đã kích hoạt production (hoặc chủ sở hữu chấp nhận bằng văn bản); BC-30 đối chiếu đủ phạm vi.
- [ ] LC-01 production: vector issuer chính thức (hoặc chủ sở hữu chấp nhận giữ PARTIAL).
- [ ] Ký Authenticode + kiểm sau ký.
- [ ] CHANGELOG, hồ sơ rollback (`docs/PHUONG_AN_ROLLBACK_VA_NANG_CAP_2.7.1.md`), manifest cập nhật.
- [ ] Tag/phát hành do chủ sở hữu thực hiện (hoặc cấp quyền từng lần). HAKR1/Recovery production vẫn TẮT.

## 5. Rollback sau phát hành
Cài lại bộ cài 2.7.0 chính thức đè lên (dữ liệu và giấy phép nằm ngoài thư mục cài); đã có bằng chứng trên CI (khóa thử) và Ca C ở runbook cho máy production.
