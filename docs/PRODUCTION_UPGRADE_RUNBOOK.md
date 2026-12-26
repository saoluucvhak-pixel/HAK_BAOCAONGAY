# Nghiệm thu Windows Báo cáo ngày 2.7.8 → 2.7.10

Bản nền production là [installer-v2.7.8-96.1](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/releases/tag/installer-v2.7.8-96.1). SHA-256 của EXE là `929de4f77d9e25c74bb61bf54a67aafe5c686eb7c61d498c96013dd6aebeedf5`. Commit nguồn là `2d542706310a07e47f1302f2505a388a022a051a`.

## 1. Dựng ứng viên

1. Chốt commit 2.7.10 trên `main` và chờ toàn bộ job CI của đúng commit đạt.
2. Chạy **Release installer** với `publish=false`. Từ artifact **BaoCaoNgay-installer**, giữ EXE, `SHA256SUMS.txt`, `BUILD_INFO.json`, `INSTALLER_SECURITY.json` và các tệp ghép.
3. Đối chiếu SHA-256 của EXE, chứng thực GitHub của `.github/workflows/release-installer.yml` và SHA nguồn trong `BUILD_INFO.json`. Kiểm tra chính sách QA và Recovery đều tắt, khóa công khai chính thức. Lưu Run ID, SHA nguồn và SHA-256 EXE làm thông số nghiệm thu. Artifact hết hạn sau 7 ngày.

## 2. Chạy trên Windows QA

Dùng máy ảo Windows cách ly có desktop tương tác, tài khoản quản trị riêng và snapshot. Luồng tự động gỡ bản cài cũ, dọn dữ liệu thử và thay đổi mật khẩu của tài khoản QA để kiểm xác thực Windows. Máy này chỉ chứa dữ liệu thử.

1. Dùng runner `self-hosted, windows, hak-qa` trên VM đã chuẩn bị Node 22, Git, GitHub CLI, 7-Zip, Chocolatey và thư mục `C:\HAK-QA\exchange`. Giữ phiên desktop đang mở. Copy **định danh công khai** `owner.id` của công cụ trao đổi HAK vào `C:\HAK-QA\owner.id`. Đối chiếu fingerprint của chủ sở hữu bằng kênh riêng.
2. Chạy **Release installer** trên đúng commit đã dựng với các tham số:

   | Tham số | Giá trị |
   | --- | --- |
   | `production_upgrade` | `true` |
   | `private_machine` | `true` |
   | `publish`, `dry_run`, `allow_public_exchange` | `false` |
   | `base_tag` | `installer-v2.7.8-96.1` |
   | `base_sha256` | SHA-256 của bản 2.7.8 ở đầu tài liệu |
   | `base_version`, `candidate_version` | `2.7.8`, `2.7.10` |
   | `candidate_run`, `candidate_sha256`, `candidate_source_sha` | Ba giá trị đã xác minh ở bước dựng ứng viên |
   | `owner_fp` | Fingerprint công khai đã được chủ sở hữu xác nhận |

3. Runner cài 2.7.8, sinh mã HAK4 và xuất `request-cai-nen.hakx` cùng fingerprint của runner. Người vận hành chuyển gói cho HAK qua kênh riêng, xác nhận Run ID, fingerprint, nhãn `cai-nen`, mục đích `qa-upgrade-2.7.8-to-2.7.10`, sản phẩm `com.hakgroup.baocaongay` và lần thử 1. HAK mở gói bằng công cụ trao đổi, cấp HAKA4 và `.haksetup` bằng HTML quản trị chính thức, rồi trả gói mã hóa `response-cai-nen.hakx` vào thư mục trao đổi. Gói có hạn 15 phút. Nếu ca quay về bản nền yêu cầu kích hoạt, xử lý tương tự với nhãn `khoi-phuc`.
4. Giữ mã HAK4/HAKA4, `.haksetup`, mật khẩu và khóa riêng ngoài Issue, log và artifact. Phương án gói mã hóa qua Issue chỉ dùng khi chủ sở hữu phê duyệt riêng.

## 3. Duyệt bằng chứng và phát hành

- **TC-66, RC-59.** Hai ca giao diện và silent cùng bắt đầu từ trạng thái 2.7.8 đã kích hoạt. Tệp `ket-qua.json` phải có `tapDuot=false`, `ketLuan=PASS`, đúng SHA nguồn và SHA-256 của EXE. Hai tệp `bao-cao.json` ghi phiên bản nguồn 2.7.8 và đích 2.7.10, giấy phép, hồ sơ công ty, tài khoản, dữ liệu và sao lưu giữ nguyên. Xác nhận mở đúng hồ sơ và đăng nhập lại bằng tài khoản thử cũ nếu máy dùng chế độ tài khoản.
- **BC-30.** Kiểm từng dòng, dòng tổng và các tệp Excel/Word/PDF trước và sau. Cả hai ca phải qua cổng xuất. Ghi phạm vi đã chạy và phần còn thiếu trong hồ sơ, cùng kết quả thử quay về 2.7.8.
- Ghi Run ID dựng, Run ID nghiệm thu, SHA nguồn, SHA-256 EXE và người duyệt vào `WINDOWS_ACCEPTANCE_REPORT.md` hoặc hồ sơ nghiệm thu đính kèm. Luồng diễn tập CI bằng khóa thử chỉ là bằng chứng bổ sung.
- Sau khi đạt, kiểm CI của đúng SHA và đối chiếu lại SHA-256. Đưa **chính tệp EXE trong artifact đã nghiệm thu** cùng các tệp kiểm tra và ghép lên GitHub Releases với tag trỏ vào commit đã nghiệm thu. Tránh dựng EXE lần hai khi đăng release. Đối chiếu SHA-256 của EXE tải lại từ release. HTML quản trị khớp khóa công khai của EXE được giữ trong bản nháp quản trị riêng.
