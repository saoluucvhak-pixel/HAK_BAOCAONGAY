# Trao đổi mã hóa + xác thực hai bên cho nghiệm thu nâng cấp (không qua kênh công khai)

Thay cho việc đăng mã yêu cầu/phản hồi lên Issue, PR, log Actions hay artifact công khai. Công cụ chỉ phục vụ **thử nghiệm**, **không đóng gói vào EXE production** (có test chứng minh), **không tự cấp giấy phép**, không đổi HAK V4 và không dùng khóa cấp phép HAK.

Báo cáo tự kiểm định: `docs/BAO_CAO_KIEM_DINH_KENH_TRAO_DOI.md`. Hướng dẫn cho người cấp phép: `HUONG_DAN_NGUOI_CAP_PHEP.md`.

## Mô hình (v2)
- **Mã hóa:** X25519 (khóa tạm riêng cho MỖI gói) + HKDF-SHA256 (salt = nonce 16 byte ngẫu nhiên của gói; info = `hak-exchange-v2|loại|fp-người-nhận|fp-người-gửi`) + AES-256-GCM (IV 96-bit ngẫu nhiên). Chỉ dùng `crypto` của Node; không phụ thuộc ngoài.
- **Xác thực:** mỗi bên có một *danh tính trao đổi* gồm khóa mã hóa X25519 + khóa ký Ed25519 **mới, chỉ dành cho kênh này** (không phải khóa cấp phép HAK). Định danh công khai `HAKID1.<enc>.<sig>`; fingerprint = SHA-256 của cả hai khóa nên ghim một fingerprint là ghim cả hai. **Mọi gói đều được KÝ** bởi người gửi và người nhận kiểm chữ ký bằng định danh đã ghim *trước khi* giải mã.
- **Ràng buộc (AAD, cũng nằm trong phần được ký):** `v`, loại, `productId`, `runId`, `attempt`, `sessionId`, `purpose`, `exp`, `nonce`, `ref`, fingerprint người nhận, định danh người gửi, khóa tạm. Sai một trường: chữ ký và GCM đều từ chối.
- **Từ chối khi:** sai/thiếu fingerprint người nhận hoặc người gửi, chữ ký sai, sai ràng buộc, hết hạn, TTL vượt mức, đã dùng (sổ nonce ghi bền có khóa tệp), bị sửa. Gói lỗi không "đốt" nonce.
- **TTL gói trao đổi: mặc định 300 giây, tối đa 900 giây** (chỉ của kênh này; TTL giấy phép HAK V4 không đổi).
- Công cụ không bao giờ in dữ liệu giải mã; `open-*` chỉ ghi ra tệp quyền 0600.

## Chuỗi tin cậy và điều con người PHẢI xác minh ngoài kênh
Mã hóa đơn thuần không đủ: ai biết khóa công khai cũng có thể gửi gói đã mã hóa, và kẻ chen giữa có thể thay khóa công khai. Vì vậy:

| Mục | Ai xác minh | Cách | Nếu bỏ qua |
|---|---|---|---|
| Fingerprint của **người cấp phép** | Người vận hành runner | Người cấp phép đọc fingerprint qua điện thoại/gặp trực tiếp, người vận hành nhập `--expect-fp` | Kẻ chen giữa thay khóa người cấp phép, nhận được mã yêu cầu và giả phản hồi |
| Fingerprint **khóa phiên của runner** + `runId`, `attempt`, `sessionId`, `productId`, `purpose` | Người cấp phép | Người vận hành đọc cho người cấp phép qua kênh KHÁC; người cấp phép nhập vào `--expect-sender-fp` / ô tương ứng trong công cụ HTML | Kẻ gian gửi yêu cầu giả để xin giấy phép cho máy của hắn |
| Phản hồi do người cấp phép **ký** | Runner (tự động) | `open-response` kiểm chữ ký Ed25519 với khóa ghim | Kẻ biết khóa công khai của runner giả phản hồi |
| Phản hồi gắn `ref` = nonce yêu cầu | Runner (tự động) | `open-response` so `ref` | Dùng lại phản hồi cũ cho yêu cầu khác |

Chuỗi tin cậy: (1) người cấp phép tạo danh tính, đọc fingerprint ngoài kênh → (2) runner ghim fingerprint đó, tạo danh tính phiên của mình, gửi yêu cầu **đã ký** → (3) người cấp phép nhận fingerprint runner ngoài kênh, ghim, kiểm chữ ký rồi mới tin yêu cầu → (4) người cấp phép mã hóa + ký phản hồi gắn `ref` → (5) runner kiểm chữ ký bằng khóa đã ghim ở bước 2.
Gốc tin cậy duy nhất là hai lần đối chiếu fingerprint **bằng con người qua kênh khác**; công cụ không thể tự thay thế bước này.

## Dòng lệnh (người vận hành/runner và người cấp phép dùng Node)
```
# Mỗi bên tự tạo danh tính trên máy của mình (người cấp phép cũng có thể dùng hak-owner-exchange.html)
node exchange-cli.mjs keygen --dir <thư-mục-tạm> --name owner     # -> owner.id (công khai), owner.key (RIÊNG)
node exchange-cli.mjs keygen --dir <thư-mục-tạm> --name runner    # -> runner.id, runner.key
# (đọc fingerprint hai bên cho nhau qua kênh khác)

# Runner: yêu cầu đã ký (ghi cả fingerprint khóa phiên để đọc cho người cấp phép)
node exchange-cli.mjs seal-request --to owner.id --expect-fp <FP-owner> --key runner.key --in request.txt --out req.hakx --meta-out req.meta.json \
  --product <productId> --run <runId> --attempt <n> --session <sessionId> --purpose <purpose> [--ttl 300]

# Người cấp phép: mở (phải ghim fingerprint runner), tự cấp phép bằng quy trình HAK, rồi ký phản hồi
node exchange-cli.mjs open-request --key owner.key --expect-fp <FP-owner> --expect-sender-fp <FP-runner> --ledger owner.ledger \
  --in req.hakx --out request.dec --meta-out owner.meta.json --product ... --run ... --attempt ... --session ... --purpose ...
node exchange-cli.mjs seal-response --key owner.key --meta owner.meta.json --expect-fp <FP-runner> --in response.bin --out resp.hakx

# Runner: kiểm chữ ký người cấp phép rồi mở
node exchange-cli.mjs open-response --key runner.key --expect-fp <FP-runner> --expect-sender-fp <FP-owner> --meta req.meta.json \
  --ledger runner.ledger --in resp.hakx --out response.dec

# Dọn sau phiên (ghi đè 0 rồi xóa)
node exchange-cli.mjs cleanup --dir <thư-mục-tạm>
```
Gói chuyển giữa hai bên qua kênh KHÔNG công khai (thư mục trao đổi cục bộ trên máy cách ly do HAK kiểm soát, USB, kênh nội bộ có xác thực). Gói đã mã hóa và ký nhưng vẫn không nên đăng công khai.

## Công cụ HTML offline cho người cấp phép
`hak-owner-exchange.html`: một tệp tự chứa, không gọi mạng (CSP `connect-src 'none'`), không lưu gì lên trình duyệt; dùng WebCrypto (X25519, Ed25519, HKDF, AES-GCM) nên cần **Chrome/Edge 133+, Firefox 129+ hoặc Safari 17+**; trình duyệt thiếu sẽ báo rõ và khóa các nút. Gói tạo bởi HTML mở được bằng CLI và ngược lại (`test-html-compat.mjs`, chạy Chromium thật). Kiểm toàn vẹn tệp bằng `SHA256SUMS` (xem hướng dẫn).

## Giới hạn (cần đọc)
- Cần **người có thẩm quyền HAK** và **máy cách ly do HAK kiểm soát**; công cụ không thay thế việc đó và **không tự cấp giấy phép**.
- Runner GitHub-hosted: mọi thứ trong job (khóa runner, bản rõ) nằm trên máy dùng chung, log/artifact có thể công khai. Chỉ dùng kênh này trên self-hosted/máy thử cách ly; không in, không upload `*.key`, `*.dec`, `*.meta.json` (đã có `.gitignore` chặn commit nhầm).
- Khóa riêng lưu dạng văn bản trong tệp `.key` quyền 0600 (không mật khẩu): ai đọc được tệp là giả được danh tính. Xóa bằng `cleanup`/xóa tệp sau phiên.
- Trên Windows, quyền 0600/0700 của Node không có tác dụng; đặt thư mục phiên trong hồ sơ người dùng và giới hạn ACL (`icacls <dir> /inheritance:r /grant:r "%USERNAME%:(OI)(CI)F"`).
- Fingerprint chỉ có giá trị nếu thực sự xác minh qua kênh ngoài.
- Sổ nonce chống phát lại chỉ hiệu lực trên máy giữ sổ; bản HTML chỉ nhớ trong phiên trang (đóng trang là mất), được bù bằng TTL ngắn và sổ nonce phía runner. Mất sổ nonce trong thời gian TTL thì gói còn hạn có thể mở lại.
- Gói không có bí mật chuyển tiếp với khóa dài hạn: lộ khóa riêng của người nhận *và* bắt được gói cũ thì giải mã được gói đó (khóa tạm của người gửi đã bị hủy, nhưng khóa người nhận là tĩnh). Dùng khóa riêng theo từng phiên và xóa sau phiên để giảm rủi ro.
- Chữ ký Ed25519 là gốc xác thực người gửi; không có cơ chế thu hồi khóa ngoài việc bỏ khóa và tạo khóa mới cho phiên sau.

## Kiểm thử (dữ liệu giả hoàn toàn)
```
node desktop-app/tests/exchange/test-exchange.mjs           # thư viện + CLI + tấn công giả mạo/thay khóa
node desktop-app/tests/exchange/test-html-compat.mjs        # HTML thật (Playwright Chromium) <-> Node
node desktop-app/tests/exchange/test-not-in-production.mjs  # không lọt vào gói cài
node desktop-app/tests/exchange/test-repo-secrets.mjs       # quét repo tìm khóa riêng
```
