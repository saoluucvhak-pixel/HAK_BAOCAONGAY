# Trao đổi mã hóa cho nghiệm thu nâng cấp (không qua kênh công khai)

Thay cho việc đăng mã yêu cầu/phản hồi lên Issue, PR, log Actions hay artifact công khai. Công cụ chỉ phục vụ **thử nghiệm**, không nằm trong sản phẩm production, **không tự cấp giấy phép** và không đụng HAK V4.

## Mô hình
- Mã hóa lai: X25519 ECDH (khóa tạm của người gửi) + HKDF-SHA256 + AES-256-GCM. Chỉ dùng `crypto` có sẵn của Node, không thêm phụ thuộc.
- Hai cặp khóa **riêng cho từng phiên thử**: của người có thẩm quyền HAK (người nhận yêu cầu) và của runner/ps1 (người nhận phản hồi). Không dùng khóa cấp phép HAK; không yêu cầu private key/vault/mật khẩu HAK.
- Gói tin ràng buộc (AAD) với `runId`, `attempt`, `sessionId`, loại (yêu cầu/phản hồi), `exp`, `nonce`, fingerprint người nhận, và `ref` (phản hồi gắn với nonce của yêu cầu). Sai một trường, GCM từ chối.
- Từ chối khi: sai fingerprint, hết hạn (mặc định 15 phút, tối đa 1 giờ), sai ràng buộc, đã dùng (sổ nonce ghi bền, có khóa tệp), bị sửa. Gói bị sửa không làm "cháy" nonce.
- Công cụ không bao giờ in dữ liệu giải mã; `open-*` chỉ ghi ra tệp quyền 0600.

## Quy trình
1. **Xác minh khóa ngoài kênh.** Người có thẩm quyền HAK chạy `keygen` trên máy của họ, đọc fingerprint qua kênh khác (điện thoại/gặp trực tiếp) cho người vận hành runner. Runner chỉ tin khóa công khai nếu `--expect-fp` khớp. Khóa riêng không rời máy sinh ra nó.
   ```
   node exchange-cli.mjs keygen --dir <thư-mục-tạm> --name owner     # máy người có thẩm quyền
   node exchange-cli.mjs keygen --dir <thư-mục-tạm> --name runner    # máy thử/runner
   ```
2. **Runner/ps1 tạo yêu cầu mã hóa** (nội dung = mã yêu cầu của app, do ps1 ghi vào tệp tạm):
   ```
   node exchange-cli.mjs seal-request --to owner.pub --expect-fp <FP-owner-đã-xác-minh> --reply-pub runner.pub \
     --in request.txt --out req.hakx --meta-out req.meta.json --run <runId> --attempt <n> --session <sessionId>
   ```
3. **Chuyển `req.hakx`** sang người có thẩm quyền bằng kênh KHÔNG công khai (thư mục trao đổi cục bộ trên máy cách ly do HAK kiểm soát, ổ USB, kênh nội bộ có xác thực). Gói đã mã hóa nhưng vẫn không nên đăng công khai.
4. **Người có thẩm quyền mở yêu cầu** bằng khóa riêng trên máy họ, tự cấp giấy phép bằng quy trình HAK hiện có, rồi mã hóa phản hồi (fingerprint khóa runner phải được họ xác minh ngoài kênh):
   ```
   node exchange-cli.mjs open-request --key owner.key --expect-fp <FP-owner> --ledger owner.ledger --in req.hakx \
     --out request.dec --meta-out owner.meta.json --run <runId> --attempt <n> --session <sessionId>
   node exchange-cli.mjs seal-response --meta owner.meta.json --expect-fp <FP-runner-đã-xác-minh> --in response.bin --out resp.hakx
   ```
5. **Runner mở phản hồi**:
   ```
   node exchange-cli.mjs open-response --key runner.key --expect-fp <FP-runner> --meta req.meta.json \
     --ledger runner.ledger --in resp.hakx --out response.dec
   ```
6. **Dọn sau phiên**: `node exchange-cli.mjs cleanup --dir <thư-mục-tạm>` (ghi đè số 0 rồi xóa). Sổ nonce có thể giữ lại để chặn tái sử dụng; nó không chứa bí mật.

## Vận chuyển cục bộ (không qua GitHub)
Đường dẫn gói do tham số cung cấp (`--in/--out`), nên ps1/runner đọc-ghi trong một thư mục trao đổi trên máy thử cách ly. Thư viện (`exchange.mjs`: `writePacketFile`, `readPacketFile`, `createSessionDir`, `cleanupSessionDir`) dùng được trực tiếp từ Node.

## Giới hạn (cần đọc)
- Cần **người có thẩm quyền HAK** và **máy cách ly do HAK kiểm soát**; công cụ không thay thế việc đó và **không tự cấp giấy phép**.
- Runner GitHub-hosted: mọi thứ trong job (khóa runner, bản rõ) nằm trên máy dùng chung và log/artifact có thể công khai. Chỉ dùng kênh này trên self-hosted/máy thử cách ly; không in, không upload `*.key`, `*.dec`, `*.meta.json`.
- Trên Windows, quyền 0600/0700 của Node không có tác dụng; hãy đặt thư mục phiên trong hồ sơ người dùng và giới hạn ACL (`icacls <dir> /inheritance:r /grant:r "%USERNAME%:(OI)(CI)F"`).
- Fingerprint chỉ có giá trị nếu thực sự được xác minh qua kênh ngoài; nếu không, kẻ chen giữa có thể thay khóa công khai.
- Sổ nonce chống tái sử dụng chỉ hiệu lực trên máy giữ sổ.

## Kiểm thử
`node desktop-app/tests/exchange/test-exchange.mjs` (dữ liệu giả hoàn toàn).
