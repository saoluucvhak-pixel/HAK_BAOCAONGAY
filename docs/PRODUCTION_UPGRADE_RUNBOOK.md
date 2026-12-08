# Quy trình nghiệm thu nâng cấp từ bộ cài production thật (TC-66 / RC-59)

Mục tiêu: chứng minh nâng cấp từ **V2.7.0 production** (`installer-v2.7.0-44.1`, SHA-256 `3f37a64acf3abe185bf26868c0841c8c51ed97c696aec212ca3f182ea5bd298c`) lên bộ cài ứng viên giữ nguyên giấy phép, danh mục công ty, tài khoản và dữ liệu. Không cần khóa riêng, vault hay mật khẩu của HAK. Không dùng bản QA hay khóa thử.

## Chuẩn bị trên máy Windows thử nghiệm và cấp phản hồi HAK
1. Trên MÁY THỬ (Windows sạch hoặc máy ảo), tải bộ cài 2.7.0 từ release, kiểm SHA-256 ở trên, cài bằng giao diện.
2. Cửa sổ kích hoạt hiện **mã yêu cầu `HAK4.…`**. Gửi mã này cho HAK (hoặc dùng HTML cấp phép chính thức) để nhận **mã phản hồi `HAKA4.…`** và tệp **`.haksetup`** của một công ty thử; dán/chọn vào cửa sổ kích hoạt để hoàn tất cài đặt.
3. Mở ứng dụng, đăng nhập tài khoản thử, mở cấu hình và dữ liệu công ty. Tạo khoản vay, bản sao lưu và báo cáo nghiệp vụ với bộ dữ liệu thử cố định. Lưu bảng xuất trước nâng cấp để đối chiếu từng dòng và dòng tổng. Ghi lại chế độ tài khoản, công ty, kỳ báo cáo và kết quả mở dữ liệu rồi đóng ứng dụng bình thường.
4. Lưu snapshot máy thử sau khi chuẩn bị. Dùng snapshot này để chạy riêng cài tương tác và silent, mỗi lượt đều bắt đầu từ 2.7.0 đã kích hoạt. Sau mỗi lượt, mở app qua lối bình thường, đăng nhập bằng tài khoản thử cũ, kiểm tra đúng công ty và dữ liệu. Lập lại cùng kỳ với đúng dữ liệu nguồn, so từng dòng và tổng cộng với bản trước. Ghi kết quả vào hồ sơ cùng báo cáo tự động.

## Việc Agent/CI tự động hóa (đã có)
- Kiểm hash artifact: `desktop-app/tests/verify-production-source.ps1 -Tag installer-v2.7.0-44.1 -ExpectedSha256 3f37a64a…` (chạy trong CI).
- Nâng cấp và so sánh trước/sau: `desktop-app/tests/verify-production-upgrade.ps1 -Candidate <bộ cài ứng viên> -ExpectedCandidateSha256 <SHA-256 của EXE> -ExpectedSourceSha <SHA nguồn ứng viên>` (thêm `-Silent` để kiểm cập nhật silent). Đặt `BUILD_INFO.json` cạnh EXE. Script kiểm đối chiếu các SHA, phiên bản và chính sách trước khi cài. Script ghi `truoc.json`, `sau.json`, `bao-cao.json` và trả mã lỗi nếu giấy phép, tài khoản, định danh công ty, tệp dữ liệu hoặc tệp sao lưu bị mất hay đổi.
- Cổng cài đặt (`install-guard`): bộ cài trả mã 33 và không đụng dữ liệu khi ứng dụng đang ghi.

## Kết quả cần ghi vào ma trận
TC-66 và RC-59 chỉ chuyển PASS khi `bao-cao.json` có `ketQua = PASS` cho cả cài tương tác và silent, trên đúng SHA-256 của bộ cài ứng viên cuối; kèm bằng chứng từ bước mở app, đăng nhập và đối chiếu từng dòng/tổng cộng. Đính kèm báo cáo và SHA vào `WINDOWS_ACCEPTANCE_REPORT.md`.

## Gói nghiệm thu cho EXE ứng viên cuối (cập nhật 07/12/2026)
**Giá trị ghim (không đổi nếu không có lỗi sản phẩm mới):**
- EXE: `Báo cáo ngày Setup 2.7.1.exe`, SHA-256 `4324dccde6860f94496fd5be004786071c3ff2400135ee301559809e39dde799`, nguồn `d4e987410c45db0ee45ca5c932bcf2e6be7d5eb1`, artifact `BaoCaoNgay-installer` của [run 47983606342](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47983606342) (cùng `BUILD_INFO.json`, `SHA256SUMS.txt`).
- Xác minh nguồn gốc trước khi cài: `gh attestation verify "<EXE>" --repo saoluucvhak-pixel/HAK_BAOCAONGAY --signer-workflow saoluucvhak-pixel/HAK_BAOCAONGAY/.github/workflows/release-installer.yml --source-digest d4e987410c45db0ee45ca5c932bcf2e6be7d5eb1`, rồi `Get-FileHash` khớp SHA-256 trên.

**Chạy trên máy Windows QA cách ly (không qua GitHub Actions; không đăng mã/phản hồi lên Issue, PR, log công khai):**
1. Làm theo "Chuẩn bị trên máy Windows thử nghiệm" ở trên (kích hoạt 2.7.0 bằng phản hồi do chủ sở hữu cấp qua kênh riêng). Lưu snapshot máy.
2. Ca A: `./desktop-app/tests/verify-production-upgrade.ps1 -Candidate <EXE> -ExpectedCandidateSha256 4324dccd…dde799 -ExpectedSourceSha d4e98741… -OutDir <thư mục A>` (tương tác). Khôi phục snapshot, Ca B: thêm `-Silent` (`-OutDir <thư mục B>`).
3. Sau mỗi ca: mở app, đăng nhập tài khoản cũ, lập lại báo cáo cùng kỳ; đối chiếu bằng `node desktop-app/tests/production-upgrade-data.mjs compare truoc.json sau.json` và `node desktop-app/tests/compare-exports.mjs <xuất trước> <xuất sau>` (Excel/Word/PDF).
4. Ca C (khôi phục): từ trạng thái sau nâng cấp, chạy lại bộ cài 2.7.0 chính thức (giao diện; bộ cài 2.7.0 đòi kích hoạt lại), mở app, so `truoc.json` với snapshot mới. Ghi nhận trung thực kể cả khi kích hoạt lại bị từ chối.
5. Gửi lại chủ sở hữu/agent **chỉ** `bao-cao.json`, `so-sanh.txt`, `so-sanh-xuat.json`, SHA-256 các tệp (không gửi `license.haklic`, `account.hakaccount`, mã HAK4/HAKA4, `.haksetup`, mật khẩu).

**Điều kiện ghi PASS:** TC-66, RC-59 chỉ PASS khi Ca A và Ca B đều `ketQua = PASS` trên đúng SHA-256 trên; BC-30 chỉ PASS khi đối chiếu xuất đủ phạm vi ma trận (kể cả ngân hàng, WO, 02-TNDN, tổng hợp, quý/năm, 5 tệp ngoài golden). Ca C chỉ bổ sung bằng chứng Rollback (vẫn PARTIAL nếu không có tự quay lại). Bằng chứng khóa thử/tập dượt không thay thế.

## Bổ sung cho người vận hành máy Windows 10 QA (SmartScreen, kết quả, dọn môi trường)
1. **SmartScreen thực tế (TC-66 phần cảnh báo):** trên Windows 10 sạch có SmartScreen bật, chạy bản cài ứng viên vừa tải về như người dùng thật (không tắt SmartScreen, không bỏ chặn tệp). Chụp màn hình cảnh báo (nếu có: "Windows protected your PC"/nhà phát hành không xác định), ghi chính xác chữ hiển thị, lựa chọn đã bấm và kết quả. EXE hiện NotSigned nên cảnh báo là kết quả mong đợi, không phải lỗi cài; ghi nhận để so với bản đã ký sau khi chủ sở hữu duyệt ký số.
2. **Trước nâng cấp:** `verify-production-upgrade.ps1` tự chụp trước/sau (xem ở trên); thủ công: `node desktop-app/tests/production-upgrade-data.mjs snapshot <cổng> truoc.json` (chụp bảng báo cáo qua cổng gỡ lỗi Chromium của bản production đã bật), lưu bảng xuất; lưu snapshot VM. Ghi thêm bằng tay: databaseId, danh sách tài khoản/vai trò, băm `license.haklic` (không gửi nội dung).
3. **Sau nâng cấp (mỗi ca tương tác và silent):** `production-upgrade-data.mjs snapshot <cổng> sau.json` rồi `compare truoc.json sau.json`; mở app, đăng nhập từng vai trò (Admin, Entry, View), kiểm giấy phép còn hiệu lực, thư mục sao lưu còn trỏ đúng, thực hiện một sao lưu và một khôi phục thử trên bản sao.
4. **Rollback:** Ca C ở trên; ghi cả trường hợp kích hoạt lại bị từ chối (không che giấu).
5. **Dọn môi trường:** khôi phục snapshot; xóa `*.hakx`, `*.key`, `.haksetup`, mã HAK4/HAKA4 khỏi máy và khỏi mọi tệp gửi đi; chỉ gửi `bao-cao.json`, `so-sanh*.json/txt`, ảnh SmartScreen và các SHA-256.
6. **Yêu cầu cấp phép thật (một lần):** theo `docs/evidence/qa-owner-package-2.7.0-to-2.7.1.md`; sinh HAK4 trên chính máy QA này; gửi qua `desktop-app/tests/exchange` (ký + mã hóa, đối chiếu fingerprint qua điện thoại). Không tạo HAK4 giả; không đăng lên Issue/PR/log.

## Giấy phép THẬT qua KÊNH RIÊNG trên máy Windows QA có kiểm soát (quyết định chủ sở hữu 08/12/2026)
Lý do: runner GitHub-hosted không nhận được bí mật động một cách riêng tư (Issue/Actions log/artifact của kho công khai là công khai), nên **cấm** `allow_public_exchange` cho giấy phép production thật (workflow từ chối). Run `48012154950` (kênh Issue) đã được hủy an toàn: không có phản hồi nào được đăng; bằng chứng kỹ thuật duy nhất là bộ cài 2.7.0 production đã xác minh hash và sinh được mã yêu cầu HAK4 thật.

### Chuẩn bị một lần (người vận hành máy QA + chủ sở hữu)
1. Máy Windows QA cách ly (VM có snapshot; khuyến nghị Windows 10 để quan sát SmartScreen). Đăng ký làm **self-hosted runner** của kho với nhãn `self-hosted, windows, hak-qa` (GitHub → Settings → Actions → Runners). Chỉ chạy workflow từ nhánh đã review; máy không chứa dữ liệu thật khác; sau nghiệm thu khôi phục snapshot/gỡ runner.
2. Máy có Node 22 và Git (workflow tự checkout). Tạo thư mục `C:\HAK-QA\exchange`.
3. **Chủ sở hữu** mở `desktop-app/tests/exchange/hak-owner-exchange.html` (offline; kiểm SHA-256 theo `SHA256SUMS`), mục 1 tạo danh tính, tải **`owner.id` (công khai)** copy vào `C:\HAK-QA\owner.id` trên máy QA; **đọc fingerprint** cho người vận hành qua kênh KHÁC (điện thoại). Khóa riêng `owner.key` ở lại với chủ sở hữu.

### Mỗi lượt nghiệm thu
1. Dispatch `release-installer.yml`: `production_upgrade=true`, `dry_run=false`, **`private_machine=true`**, `owner_fp=<fingerprint chủ sở hữu>`, và ba giá trị ứng viên cuối (`candidate_run`, `candidate_sha256`, `candidate_source_sha` — xem mục "Giá trị ghim"). KHÔNG đặt `allow_public_exchange`.
2. Runner tải 2.7.0 production, kiểm SHA-256, cài bằng giao diện, sinh **HAK4 thật** và ghi **gói yêu cầu mã hóa + ký** `C:\HAK-QA\exchange\request-cai-nen.hakx` cùng fingerprint công khai của runner (`request-cai-nen.fp`, cũng in ra log; fingerprint là công khai theo thiết kế). Mã HAK4 KHÔNG xuất hiện trong log/Issue/artifact.
3. Người vận hành chuyển `request-cai-nen.hakx` cho chủ sở hữu **ngoài GitHub** (USB/thư mục chia sẻ nội bộ) và đọc cho chủ sở hữu qua điện thoại: fingerprint runner, Run ID, nhãn `cai-nen`, mục đích `qa-upgrade-2.7.0-to-2.7.1`, sản phẩm `com.hakgroup.baocaongay`, lần thử `1`.
4. Chủ sở hữu (offline): mục 2 của công cụ — nhập các giá trị vừa nghe (không chép từ gói), **Xác thực và mở yêu cầu**; dùng **`HAK-CapPhep.html` chính thức** (SHA-256 `fa40884c…0349`) cấp HAKA4 + `.haksetup` cho đúng mã HAK4 vừa mở (đối chiếu Product ID, pháp nhân QA); mục 3: dán **hai dòng** vào "Phản hồi giấy phép": dòng 1 `HAKA4.…`, dòng 2 **base64 của tệp `.haksetup`**; **Mã hóa + ký gói phản hồi**, lưu thành `response-cai-nen.hakx`.
5. Chuyển `response-cai-nen.hakx` về `C:\HAK-QA\exchange` trên máy QA (trong vòng 15 phút kể từ khi gói yêu cầu được tạo). Runner kiểm chữ ký, nhãn, Run ID, hạn, nonce; sai một điều kiện là bị từ chối và vẫn chờ gói đúng.
6. Runner kích hoạt, tạo dữ liệu, nâng cấp tương tác và silent, đối chiếu. Sau lượt: xóa gói/khóa tạm; chủ sở hữu bấm "Xóa mọi thứ khỏi bộ nhớ trang", xóa `owner.key` tạm nếu tạo mới cho phiên, xóa `request-*.hakx`, `response-*.hakx`.
7. Nếu cần thêm yêu cầu cấp phép (ví dụ cài lại 2.7.0 ở Ca C), runner tạo gói mới với nhãn khác; lặp bước 3–5.

### Kiểm soát và giới hạn
- Kênh đã được kiểm thử tự động (24 ca Node + `test-owner-exchange-local.ps1`: dương; âm: sai nhãn, sai Run ID, hết hạn, bị sửa, dùng lại phản hồi cũ; log/thư mục trao đổi không chứa dữ liệu nhạy cảm) — chỉ chứng minh kênh QA, **không** chứng minh kích hoạt production.
- Gói chỉ có hiệu lực ≤ 15 phút, dùng một lần (sổ nonce), gắn Run ID/nhãn/mục đích/sản phẩm; chỉ runner giữ khóa riêng phiên (xóa sau phiên).
- Không dùng máy GitHub-hosted cho giấy phép thật; không bỏ qua cơ chế từ chối cài im lặng khi chưa có giấy phép (mã 31).

### Phương án tự động hoàn toàn trên runner GitHub-hosted: gói MÃ HÓA qua Issue (chỉ khi chủ sở hữu cho phép riêng — `sealed_issue_exchange=true`)
Mục đích: Agent tự chạy toàn bộ cài 2.7.0 → hoạt động dữ liệu → nâng cấp tương tác/silent → so sánh → rollback; chủ sở hữu chỉ **cấp giấy phép một lần**.
- Mã yêu cầu HAK4, HAKA4 và `.haksetup` **không bao giờ** xuất hiện dạng rõ trên GitHub: runner chỉ đăng **gói đã mã hóa (X25519 + AES-256-GCM) và ký (Ed25519)** làm bình luận `HAK-SEALED-REQ|<Run>|<nhãn>|<fingerprint runner>`; chỉ chủ sở hữu (khóa riêng `owner.key` offline) mở được; phản hồi là gói mã hóa gắn Run ID/nhãn/mục đích/sản phẩm, hết hạn ≤15 phút, dùng một lần; chỉ khóa phiên của runner (trong bộ nhớ job, xóa cuối phiên) giải mã được. Máy runner là máy tạm: giấy phép gắn thiết bị nên vô dụng sau khi runner bị hủy.
- Chủ sở hữu mỗi lần: mở `hak-owner-exchange.html` offline → dán gói (dòng thứ hai của bình luận `HAK-SEALED-REQ`) → nhập Run ID/nhãn/fingerprint runner → **Xác thực và mở** → cấp HAKA4 bằng `HAK-CapPhep.html` → dán hai dòng (HAKA4…, base64 .haksetup) → **Mã hóa + ký** → đăng bình luận `HAK-SEALED-RESP|<Run>|<nhãn>` xuống dòng rồi gói.
- Rủi ro tồn dư cần chủ sở hữu chấp nhận bằng văn bản trước khi bật: gói mã hóa tồn tại công khai trên Issue; fingerprint runner đọc từ log công khai (xác thực yếu hơn đọc qua điện thoại); khóa phiên runner nằm trong bộ nhớ job chạy mã của nhánh PR.
- Mặc định TẮT. Không dùng cùng `allow_public_exchange`.
