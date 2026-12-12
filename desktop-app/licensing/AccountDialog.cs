using System;
using System.Drawing;
using System.Windows.Forms;

// Cửa sổ chọn cách dùng (một người / tài khoản) và cửa sổ đăng nhập, tạo tài khoản, đặt mật khẩu mới.
// Dùng chung bộ dựng giao diện UiKit với màn kích hoạt: thẻ bo góc, ô nhập bo góc, thông báo lỗi nằm trong thẻ.
internal static class AccountDialog
{
    internal static bool ChooseMode(AccountStore accounts)
    {
        Application.EnableVisualStyles();
        var exit = UiKit.MakeButton("Thoát", false, 110);
        exit.DialogResult = DialogResult.Cancel;
        var shell = UiKit.Shell.CreateSplit("Chọn cách sử dụng Báo cáo ngày", "Chọn cách sử dụng",
            "Chọn cách mở ứng dụng trên máy này. Có thể đổi lại trong Cài đặt.", 420, new Button[0], new Button[] { exit });
        using (var dialog = shell.Form)
        {
            int width = UiKit.Inner;
            var direct = UiKit.MakeButton("Một người sử dụng · Bỏ qua", false, width);
            var account = UiKit.MakeButton("Sử dụng tài khoản đăng nhập", true, width);
            direct.Margin = new Padding(0, 0, 0, 10);
            account.Margin = new Padding(0);
            var banner = new UiKit.Banner();
            var card = UiKit.Card();
            card.Controls.Add(UiKit.CardTitle("Cách mở ứng dụng"));
            card.Controls.Add(account);
            var accountNote = UiKit.Wrap("Mỗi người có tài khoản và mật khẩu riêng.", UiKit.Body, UiKit.Muted, 14);
            accountNote.Margin = new Padding(0, 6, 0, 14);
            card.Controls.Add(accountNote);
            card.Controls.Add(direct);
            var directNote = UiKit.Wrap("Mở thẳng, không hỏi mật khẩu.", UiKit.Body, UiKit.Muted, 0);
            directNote.Margin = new Padding(0, 6, 0, 0);
            card.Controls.Add(directNote);
            card.Controls.Add(banner);
            shell.Stack.Controls.Add(card);
            direct.Click += (sender, args) =>
            {
                try
                {
                    accounts.InitializeDirect();
                    dialog.DialogResult = DialogResult.OK;
                }
                catch (Exception error) { banner.Say(error.Message, false); }
            };
            account.Click += (sender, args) =>
            {
                if (Credentials("Tạo tài khoản đăng nhập", "Tạo tài khoản", accounts.Enable, true, dialog))
                    dialog.DialogResult = DialogResult.OK;
            };
            dialog.CancelButton = exit;
            return dialog.ShowDialog() == DialogResult.OK;
        }
    }

    internal static bool Credentials(string title, string action, Action<string, string> apply,
        bool create = false, IWin32Window owner = null, string lockedUser = null, Func<string, bool> forgot = null)
    {
        Application.EnableVisualStyles();
        var confirm = UiKit.MakeButton(action, true, 170);
        var cancel = UiKit.MakeButton("Hủy", false, 100);
        cancel.DialogResult = DialogResult.Cancel;
        string subtitle = create
            ? (lockedUser != null ? "Đặt mật khẩu mới cho tài khoản này. Mật khẩu ít nhất 8 ký tự." : "Tạo tài khoản đăng nhập. Mật khẩu ít nhất 8 ký tự.")
            : "Nhập tên tài khoản và mật khẩu để tiếp tục.";
        // Chân trang gọn: Hủy (phụ) và hành động chính (xanh) căn phải.
        var shell = UiKit.Shell.CreateSplit(title, title, subtitle, 420, new Button[0], new Button[] { cancel, confirm });
        using (var dialog = shell.Form)
        {
            var user = new TextBox { MaxLength = 80, AccessibleName = "Tên tài khoản", Text = lockedUser ?? "", ReadOnly = lockedUser != null };
            var password = new TextBox { MaxLength = 128, UseSystemPasswordChar = true, AccessibleName = "Mật khẩu" };
            var repeat = new TextBox { MaxLength = 128, UseSystemPasswordChar = true, AccessibleName = "Nhập lại mật khẩu" };
            var banner = new UiKit.Banner();

            var card = UiKit.Card();
            card.Controls.Add(UiKit.Wrap("Tên tài khoản", UiKit.Bold, UiKit.Ink, 4));
            card.Controls.Add(UiKit.Field(user, 38, "Nhập tên tài khoản"));
            card.Controls.Add(UiKit.Wrap(create ? "Mật khẩu (ít nhất 8 ký tự)" : "Mật khẩu", UiKit.Bold, UiKit.Ink, 4));
            // Hàng mật khẩu: ô nhập + "Hiện mật khẩu" nằm bên phải (cột riêng nên không đè lên ô nhập).
            var show = new CheckBox
            {
                Text = "Hiện mật khẩu", AutoSize = true, Font = UiKit.Body, ForeColor = UiKit.Muted, BackColor = Color.Transparent,
                AccessibleName = "Hiện mật khẩu", Cursor = Cursors.Hand, UseVisualStyleBackColor = false,
                Anchor = AnchorStyles.Left, Margin = new Padding(10, 0, 0, 10)
            };
            int showWidth = UiKit.Dip(TextRenderer.MeasureText(show.Text, show.Font).Width) + 30;   // đơn vị thiết kế 96 DPI (WinForms tự nhân theo DPI)
            var passwordRow = new TableLayoutPanel
            {
                ColumnCount = 2, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Margin = new Padding(0),
                BackColor = Color.Transparent
            };
            passwordRow.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, UiKit.Inner - showWidth - 10));
            passwordRow.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            passwordRow.Controls.Add(UiKit.Field(password, 38, "Nhập mật khẩu", UiKit.Inner - showWidth - 10), 0, 0);
            passwordRow.Controls.Add(show, 1, 0);
            card.Controls.Add(passwordRow);
            if (create)
            {
                card.Controls.Add(UiKit.Wrap("Nhập lại mật khẩu", UiKit.Bold, UiKit.Ink, 4));
                card.Controls.Add(UiKit.Field(repeat, 38, "Nhập lại mật khẩu"));
            }
            show.CheckedChanged += (sender, args) =>
            {
                password.UseSystemPasswordChar = !show.Checked;
                if (create) repeat.UseSystemPasswordChar = !show.Checked;
            };
            Action<string, string, Func<string, bool>> addRecoveryLink = (text, accessibleName, handler) =>
            {
                var link = new LinkLabel
                {
                    Text = text, AutoSize = true, Margin = new Padding(0, 2, 0, 0),
                    AccessibleName = accessibleName, LinkColor = UiKit.Primary, ActiveLinkColor = UiKit.PrimaryDark,
                    VisitedLinkColor = UiKit.Primary, LinkBehavior = LinkBehavior.HoverUnderline, Cursor = Cursors.Hand,
                    BackColor = Color.Transparent
                };
                link.LinkClicked += (sender, args) =>
                {
                    try
                    {
                        if (!handler(user.Text.Trim())) return;
                        MessageBox.Show(dialog, "Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.", dialog.Text,
                            MessageBoxButtons.OK, MessageBoxIcon.Information);
                        password.Clear();
                        banner.Clear();
                        password.Focus();
                    }
                    catch (Exception error) { banner.Say(error.Message, false); }
                };
                card.Controls.Add(link);
            };
            if (forgot != null) addRecoveryLink("Quên mật khẩu quản trị?", "Quên mật khẩu quản trị", forgot);
            card.Controls.Add(banner);
            shell.Stack.Controls.Add(card);

            confirm.Click += (sender, args) =>
            {
                try
                {
                    if (create && !string.Equals(password.Text, repeat.Text, StringComparison.Ordinal))
                        throw new ArgumentException("Hai mật khẩu chưa khớp.");
                    apply(user.Text, password.Text);
                    dialog.DialogResult = DialogResult.OK;
                }
                catch (Exception error)
                {
                    banner.Say(error.Message, false);
                    password.SelectAll();
                    password.Focus();
                }
            };
            dialog.AcceptButton = confirm;
            dialog.CancelButton = cancel;
            dialog.ActiveControl = lockedUser != null ? (Control)password : user;
            return dialog.ShowDialog(owner) == DialogResult.OK;
        }
    }
}
