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
        var shell = UiKit.Shell.Create("Chọn cách sử dụng Báo cáo ngày", "Chọn cách sử dụng",
            "Chọn cách mở ứng dụng trên máy này. Có thể đổi lại trong Cài đặt.", 420, exit);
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
        bool create = false, IWin32Window owner = null, string lockedUser = null, Func<string, bool> forgot = null,
        Func<string, bool> forgotInstall = null)
    {
        Application.EnableVisualStyles();
        var confirm = UiKit.MakeButton(action, true, 170);
        var cancel = UiKit.MakeButton("Hủy", false, 100);
        cancel.DialogResult = DialogResult.Cancel;
        string subtitle = create
            ? (lockedUser != null ? "Đặt mật khẩu mới cho tài khoản này. Mật khẩu ít nhất 8 ký tự." : "Tạo tài khoản đăng nhập. Mật khẩu ít nhất 8 ký tự.")
            : "Nhập tên tài khoản và mật khẩu để tiếp tục.";
        var shell = UiKit.Shell.Create(title, title, subtitle, 420, confirm, cancel);
        using (var dialog = shell.Form)
        {
            var user = new TextBox { MaxLength = 80, AccessibleName = "Tên tài khoản", Text = lockedUser ?? "", ReadOnly = lockedUser != null };
            var password = new TextBox { MaxLength = 128, UseSystemPasswordChar = true, AccessibleName = "Mật khẩu" };
            var repeat = new TextBox { MaxLength = 128, UseSystemPasswordChar = true, AccessibleName = "Nhập lại mật khẩu" };
            var banner = new UiKit.Banner();

            var card = UiKit.Card();
            card.Controls.Add(UiKit.Wrap("Tên tài khoản", UiKit.Bold, UiKit.Ink, 4));
            card.Controls.Add(UiKit.Field(user));
            card.Controls.Add(UiKit.Wrap(create ? "Mật khẩu (ít nhất 8 ký tự)" : "Mật khẩu", UiKit.Bold, UiKit.Ink, 4));
            card.Controls.Add(UiKit.Field(password));
            if (create)
            {
                card.Controls.Add(UiKit.Wrap("Nhập lại mật khẩu", UiKit.Bold, UiKit.Ink, 4));
                card.Controls.Add(UiKit.Field(repeat));
            }
            Action<string, string, Func<string, bool>> addRecoveryLink = (text, accessibleName, handler) =>
            {
                var link = new LinkLabel
                {
                    Text = text, AutoSize = true, Margin = new Padding(0, 0, 0, 0),
                    AccessibleName = accessibleName, LinkColor = UiKit.Primary, ActiveLinkColor = UiKit.PrimaryDark,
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
            if (forgotInstall != null)
                addRecoveryLink("Quản trị cài đặt: đặt lại mật khẩu quản trị (cần tài khoản Windows)", "Quản trị cài đặt đặt lại mật khẩu quản trị", forgotInstall);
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
        bool create = false, IWin32Window owner = null, string lockedUser = null, Func<string, bool> forgot = null,
        Func<string, bool> forgotInstall = null)
    {
        Application.EnableVisualStyles();
        var confirm = UiKit.MakeButton(action, true, 170);
        var cancel = UiKit.MakeButton("Hủy", false, 100);
        cancel.DialogResult = DialogResult.Cancel;
        string subtitle = create
            ? (lockedUser != null ? "Đặt mật khẩu mới cho tài khoản này. Mật khẩu ít nhất 8 ký tự." : "Tạo tài khoản đăng nhập. Mật khẩu ít nhất 8 ký tự.")
            : "Nhập tên tài khoản và mật khẩu để tiếp tục.";
        var shell = UiKit.Shell.Create(title, title, subtitle, 420, confirm, cancel);
        using (var dialog = shell.Form)
        {
            var user = new TextBox { MaxLength = 80, AccessibleName = "Tên tài khoản", Text = lockedUser ?? "", ReadOnly = lockedUser != null };
            var password = new TextBox { MaxLength = 128, UseSystemPasswordChar = true, AccessibleName = "Mật khẩu" };
            var repeat = new TextBox { MaxLength = 128, UseSystemPasswordChar = true, AccessibleName = "Nhập lại mật khẩu" };
            var banner = new UiKit.Banner();

            var card = UiKit.Card();
            card.Controls.Add(UiKit.Wrap("Tên tài khoản", UiKit.Bold, UiKit.Ink, 4));
            card.Controls.Add(UiKit.Field(user));
            card.Controls.Add(UiKit.Wrap(create ? "Mật khẩu (ít nhất 8 ký tự)" : "Mật khẩu", UiKit.Bold, UiKit.Ink, 4));
            card.Controls.Add(UiKit.Field(password));
            if (create)
            {
                card.Controls.Add(UiKit.Wrap("Nhập lại mật khẩu", UiKit.Bold, UiKit.Ink, 4));
                card.Controls.Add(UiKit.Field(repeat));
            }
            if (forgot != null)
            {
                var link = new LinkLabel
                {
                    Text = "Quên mật khẩu quản trị?", AutoSize = true, Margin = new Padding(0, 0, 0, 0),
                    AccessibleName = "Quên mật khẩu quản trị", LinkColor = UiKit.Primary, ActiveLinkColor = UiKit.PrimaryDark,
                    BackColor = Color.Transparent
                };
                link.LinkClicked += (sender, args) =>
                {
                    try
                    {
                        if (!forgot(user.Text.Trim())) return;
                        MessageBox.Show(dialog, "Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.", dialog.Text,
                            MessageBoxButtons.OK, MessageBoxIcon.Information);
                        password.Clear();
                        banner.Clear();
                        password.Focus();
                    }
                    catch (Exception error) { banner.Say(error.Message, false); }
                };
                card.Controls.Add(link);
            }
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
