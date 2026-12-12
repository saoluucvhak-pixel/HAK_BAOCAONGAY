'use strict';
// Hợp đồng giao diện của hộp thoại WinForms (UiKit/WorkspaceDialogs/AccountDialog): kiểm tĩnh trên Linux.
// Bộ test UI Automation (test-launcher-ui.ps1, test-dialogs-ui.ps1) tìm điều khiển theo CHỮ và TÊN TRUY CẬP: không được đổi. Phần dựng/vẽ thật chạy trên Windows CI.
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const dir = path.join(__dirname, '..', 'licensing');
const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
const ui = read('UiKit.cs'), ws = read('WorkspaceDialogs.cs'), acc = read('AccountDialog.cs'), proj = read('HakLicense.csproj');

// 1) Chữ nút và tên truy cập mà test UIA đang tìm (màn Chọn công ty).
for (const text of ['Mở dữ liệu', 'Thêm công ty…', 'Gia hạn', 'Gỡ', 'Đã gỡ…', 'Tìm lại…', 'Thoát'])
  assert(ws.includes('MakeButton("' + text + '"'), 'thiếu nút "' + text + '" ở màn Chọn công ty');
assert(ws.includes('AccessibleName = "Tìm công ty"'), 'ô tìm kiếm giữ AccessibleName "Tìm công ty"');
assert(ws.includes('"Tìm theo tên công ty, mã số thuế hoặc thư mục..."'), 'placeholder ô tìm kiếm');
for (const text of ['Đăng ký lại', 'Quay lại', 'Xác nhận', 'Hủy']) assert(ws.includes('MakeButton("' + text + '"'), 'thiếu nút "' + text + '"');

// 2) Phân cấp nút: Primary cho Mở dữ liệu; Danger cho Gỡ; Ghost cho Tìm lại…/Đã gỡ…; Secondary cho các nút phụ còn lại.
const variant = (text) => (ws.match(new RegExp('MakeButton\\("' + text.replace(/[…]/g, '…') + '", UiKit\\.ButtonVariant\\.(\\w+)')) || [])[1];
assert.strictEqual(variant('Mở dữ liệu'), 'Primary'); assert.strictEqual(variant('Gỡ'), 'Danger');
assert.strictEqual(variant('Tìm lại…'), 'Ghost'); assert.strictEqual(variant('Đã gỡ…'), 'Ghost');
for (const t of ['Thêm công ty…', 'Gia hạn', 'Thoát']) assert.strictEqual(variant(t), 'Secondary', t);
assert(/enum ButtonVariant \{ Primary, Secondary, Ghost, Danger \}/.test(ui), 'đủ 4 kiểu nút');
assert(ws.includes('"Mở dữ liệu"') && /AcceptButton = open/.test(ws), 'Mở dữ liệu là AcceptButton');
// Hai cụm chân trang: phụ bên trái, hành động chính (Thoát, Mở dữ liệu) bên phải.
assert(/CreateSplit\([\s\S]*new Button\[\] \{ add, renew, relink, removed, remove \}, new Button\[\] \{ exit, open \}\)/.test(ws), 'chân trang hai cụm');

// 3) Đồ họa: tô kín nền thật trước khi vẽ bo góc, PixelOffsetMode chất lượng cao, TextRenderer cho chữ sắc nét.
assert(/g\.Clear\(BackOf\(Parent\)\)/.test(ui), 'RoundButton/Badge tô kín nền cha');
assert(/FillRectangle\(back, ClientRectangle\)/.test(ui), 'RoundedCard tô kín nền trước khi vẽ bo góc');
assert(/PixelOffsetMode = PixelOffsetMode\.HighQuality/.test(ui), 'PixelOffsetMode.HighQuality');
assert(/color\.A == 255|BackColor\.A == 255/.test(ui) || /BackColor\.A == 255/.test(ui), 'BackOf đi ngược cây cha khi nền trong suốt');
assert(/TextRenderer\.DrawText/.test(ui), 'chữ vẽ bằng TextRenderer');
// 4) Placeholder chuẩn Win32 và nhãn trạng thái.
assert(/0x1501/.test(ui) && /SetPlaceholder\(TextBox box, string text\)/.test(ui), 'EM_SETCUEBANNER');
assert(/HandleCreated \+= apply/.test(ui), 'gắn lại placeholder khi tạo lại handle');
assert(/enum BadgeKind \{ Ok, Warn, Err, Info \}/.test(ui) && /class Badge : Label/.test(ui), 'Badge kế thừa Label (UIA đọc được chữ)');
for (const badge of ['Còn "', 'Sắp hết hạn · còn "', 'Đã hết hạn', 'Thiếu thư mục', 'Chưa có giấy phép']) assert(ws.includes(badge), 'badge: ' + badge);
assert(/RoundButton : Button/.test(ui), 'RoundButton vẫn là Button (UIA thấy là nút)');
assert(/MinimumSize = new Size\(contentWidth \+ 30, 0\)/.test(ui), 'stack có bề rộng tối thiểu (hộp chỉ có ô nhập không được co về lề trái)');
// 5) Thương hiệu: icon ứng dụng, dải tiêu đề, nhãn thương hiệu.
assert(/<ApplicationIcon>\.\.\\build\\icon\.ico<\/ApplicationIcon>/.test(proj), 'csproj nhúng icon');
assert(fs.existsSync(path.join(dir, '..', 'build', 'icon.ico')), 'có build/icon.ico');
assert(/form\.Icon = icon/.test(ui) && /HAK GROUP · BÁO CÁO NGÀY/.test(ui), 'form.Icon và nhãn thương hiệu');
const manifest = read('app.manifest');
assert(/<dpiAware[^>]*>true<\/dpiAware>/.test(manifest) && /requestedExecutionLevel level="asInvoker"/.test(manifest) && /<ApplicationManifest>app\.manifest<\/ApplicationManifest>/.test(proj), 'nhận biết DPI, không đòi quyền cao');

// 6) Màn Đăng nhập: placeholder, "Hiện mật khẩu" ở cột riêng bên phải ô mật khẩu, liên kết quên mật khẩu giữ nguyên chữ, chân trang Hủy + hành động chính.
for (const p of ['"Nhập tên tài khoản"', '"Nhập mật khẩu"', '"Nhập lại mật khẩu"']) assert(acc.includes(p), 'placeholder ' + p);
assert(/Text = "Hiện mật khẩu"/.test(acc) && /AccessibleName = "Hiện mật khẩu"/.test(acc), 'checkbox Hiện mật khẩu');
assert(/passwordRow\.Controls\.Add\(show, 1, 0\)/.test(acc), 'Hiện mật khẩu ở cột riêng (không đè ô nhập)');
assert(acc.includes('"Quên mật khẩu quản trị?", "Quên mật khẩu quản trị"'), 'giữ nguyên chữ và tên truy cập của liên kết quên mật khẩu');
assert(/new Button\[\] \{ cancel, confirm \}/.test(acc), 'chân trang: Hủy rồi hành động chính, căn phải');
assert(/UseSystemPasswordChar = !show\.Checked/.test(acc), 'bật/tắt hiện mật khẩu');
// 8) DPI 125–150%: kích thước lấy từ kết quả đo chữ phải quy về đơn vị thiết kế 96 DPI (Dip) trước khi gán, vì WinForms nhân thêm theo DPI (AutoScaleMode.Dpi);
//    nếu không, nhãn trạng thái/đường dẫn/nhãn thương hiệu/cột "Hiện mật khẩu" bị phóng đại gấp đôi. Nút tự nới đủ chữ ở mọi DPI.
assert(/internal static int Dip\(int pixels\)/.test(ui) && /Math\.Max\(1F, g\.DpiX \/ 96F\)/.test(ui), 'Scale/Dip theo DPI hệ thống');
assert(/Size = new Size\(Dip\(measured\.Width\) \+ 22, Dip\(measured\.Height\) \+ 8\)/.test(ui), 'Badge đo theo đơn vị thiết kế');
assert(/Size = new Size\(Dip\(width\) \+ 2, Dip\(height\) \+ 2\)/.test(ui), 'BrandLabel đo theo đơn vị thiết kế');
assert(/Dip\(TextRenderer\.MeasureText\("Ag", Small/.test(ui), 'PathLabel đo theo đơn vị thiết kế');
assert(/UiKit\.Dip\(TextRenderer\.MeasureText\(show\.Text, show\.Font\)\.Width\) \+ 30/.test(acc), 'cột Hiện mật khẩu đo theo đơn vị thiết kế');
assert(/if \(width < need\) width = need;/.test(ui), 'nút tự nới đủ chữ');
assert(/AutoScaleMode = AutoScaleMode\.Dpi/.test(ui), 'form co giãn theo DPI');
// 7) Không đổi logic: giao thức trả về của Choose.
for (const token of ['"NEW"', '"RENEW:"', '"REMOVE:"', '"RELINK:"', '"REMOVED"']) assert(ws.includes(token), 'giá trị trả về ' + token);
// 9) Đồng bộ giao diện (Master V4.0): bảng màu HAK Luxe, giãn chữ BrandLabel theo DPI, và hợp đồng của các hộp thoại phụ.
assert(/Primary = Color\.FromArgb\(0x1D, 0x3A, 0x63\)/.test(ui) && /PrimaryHover = Color\.FromArgb\(0x16, 0x2E, 0x50\)/.test(ui) && /PrimaryDark = Color\.FromArgb\(0x10, 0x23, 0x3E\)/.test(ui), 'Primary theo tông HAK Luxe #1D3A63/#162E50/#10233E');
assert(/SpacingPx[\s\S]*Spacing \* UiKit\.Scale/.test(ui) && /width \+= size\.Width \+ SpacingPx/.test(ui) && /x \+= size\.Width \+ SpacingPx/.test(ui), 'BrandLabel nhân khoảng giãn chữ theo hệ số DPI ở cả đo và vẽ');
const user = read('UserDialog.cs'), rec = read('RecoveryDialog.cs'), act = read('ActivationDialog.cs');
const btn = (src, text) => (src.match(new RegExp('MakeButton\\("' + text + '", ([^,)]+)')) || [])[1];
const footer = (src, left, right) => assert(src.includes('CreateSplit(') && src.includes(left + ', new Button[] { ' + right + ' }'), 'chân trang căn phải: ' + right);
// 9a) UserDialog: giữ chữ nút; "Xóa" là Danger; hàng nút nền trong suốt; "Đóng" ở cụm phải; chú thích không còn nói thiếu bản cập nhật.
for (const text of ['Thêm người dùng', 'Đặt vai trò', 'Vô hiệu / kích hoạt', 'Xóa', 'Đổi mật khẩu của tôi', 'Đóng']) assert(user.includes('MakeButton("' + text + '"'), 'UserDialog thiếu nút "' + text + '"');
assert(btn(user, 'Xóa') === 'UiKit.ButtonVariant.Danger', 'UserDialog: nút Xóa là Danger');
assert(btn(user, 'Thêm người dùng') === 'true', 'UserDialog: Thêm người dùng giữ vai trò hành động chính');
assert((user.match(/BackColor = Color\.Transparent/g) || []).length >= 3, 'UserDialog: ba FlowLayoutPanel hàng nút nền trong suốt');
footer(user, 'new Button[0]', 'close');
assert(/AccessibleName = "Danh sách người dùng"/.test(user) && /AccessibleName = "Vai trò"/.test(user), 'UserDialog: giữ tên truy cập');
assert(!/cần bản cập nhật giao diện/.test(user) && /Chỉ xem còn bị khóa sửa dữ liệu ngay trên màn hình báo cáo/.test(user), 'UserDialog: chú thích không còn lỗi thời');
// 9b) RecoveryDialog: bỏ EM_SETCUEBANNER vô tác dụng trên ô nhiều dòng, có hướng dẫn HAKRA1 ở bước 2, tiêu đề chuẩn, nút Thoát ở cụm phải.
assert(!/EM_SETCUEBANNER|DllImport/.test(rec), 'RecoveryDialog: không còn EM_SETCUEBANNER/DllImport');
assert(rec.includes('Dán chuỗi bắt đầu bằng HAKRA1.…'), 'RecoveryDialog: hướng dẫn HAKRA1 trong bước 2');
assert(rec.includes('"Khôi phục mật khẩu quản trị - Báo cáo ngày HAK"'), 'RecoveryDialog: tiêu đề chuẩn');
for (const text of ['Sao chép mã yêu cầu', 'Tạo mã yêu cầu mới', 'Xác minh phản hồi', 'Chọn tệp .hakra1…', 'Thoát']) assert(rec.includes('MakeButton("' + text + '"'), 'RecoveryDialog thiếu nút "' + text + '"');
for (const name of ['Mã yêu cầu', 'Mã phản hồi']) assert(rec.includes('AccessibleName = "' + name + '"'), 'RecoveryDialog: tên truy cập ' + name);
footer(rec, 'new Button[0]', 'cancel');
// 9c) ActivationDialog: placeholder HAKA4.… bằng UiKit.Field cho ô 1 dòng, nút chân trang căn phải, tên truy cập giữ nguyên.
assert(/UiKit\.Field\(response, 38, "HAKA4\.…"\)/.test(act) && !/EM_SETCUEBANNER|DllImport/.test(act), 'ActivationDialog: placeholder HAKA4.… qua UiKit.Field');
assert(/Field\(TextBox box, int height = 38, string placeholder = null/.test(ui), 'UiKit.Field nhận placeholder');
for (const text of ['Sao chép mã yêu cầu', 'Tạo mã yêu cầu mới', 'Kiểm tra mã phản hồi', 'Chọn file .haksetup…', 'Thoát']) assert(act.includes('MakeButton("' + text + '"'), 'ActivationDialog thiếu nút "' + text + '"');
for (const name of ['Mã yêu cầu', 'Mã trả lời']) assert(act.includes('AccessibleName = "' + name + '"'), 'ActivationDialog: tên truy cập ' + name);
footer(act, 'new Button[0]', 'cancel');
assert(/WindowTitle = "Kích hoạt và cấu hình Báo cáo ngày HAK"/.test(act), 'ActivationDialog: tiêu đề mặc định kết thúc bằng "Báo cáo ngày HAK"');
// 9d) ChooseRemoved, Prompt, ChooseMode: chân trang CreateSplit căn phải, thứ tự [phụ, chính]; chữ nút giữ nguyên.
footer(ws, 'new Button[0]', 'back, again');
footer(ws, 'new Button[0]', 'cancel, ok');
footer(acc, 'new Button[0]', 'exit');
assert(!/UiKit\.Shell\.Create\(/.test(ws + acc + user + rec + act), 'mọi hộp thoại phụ dùng CreateSplit (không còn chân trang một hàng căn trái)');
for (const text of ['Quay lại', 'Đăng ký lại', 'Xác nhận', 'Hủy']) assert(ws.includes('MakeButton("' + text + '"'), 'giữ chữ nút "' + text + '"');
assert(ws.includes('AccessibleName = "Nội dung xác nhận"'), 'Prompt giữ tên truy cập "Nội dung xác nhận"');
assert(acc.includes('"Một người sử dụng · Bỏ qua"') && acc.includes('"Sử dụng tài khoản đăng nhập"'), 'ChooseMode giữ chữ nút');
console.log('PASS: hợp đồng giao diện hộp thoại — chữ/tên truy cập UIA giữ nguyên, 4 kiểu nút, tô kín nền bo góc, placeholder, badge, icon + DPI, đăng nhập có Hiện mật khẩu.');
