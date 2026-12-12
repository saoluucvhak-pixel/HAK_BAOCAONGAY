using System;
using System.Drawing;
using System.Linq;
using System.Windows.Forms;

// Quản lý người dùng của hồ sơ công ty (chỉ quản trị viên; ứng dụng đã yêu cầu xác thực lại trước khi mở cửa sổ này).
// Mọi bất biến (admin hoạt động cuối cùng, tên duy nhất, khóa tạm, audit bắt buộc) do AccountStore bảo đảm, không dựa vào giao diện.
internal static class UserDialog
{
    private sealed class RoleOption
    {
        internal string Code, Text;
        public override string ToString() { return Text; }
    }

    private static readonly RoleOption[] RoleOptions =
    {
        new RoleOption { Code = AccountStore.RoleAdmin, Text = "Quản trị" },
        new RoleOption { Code = AccountStore.RoleEntry, Text = "Nhập liệu" },
        new RoleOption { Code = AccountStore.RoleView, Text = "Chỉ xem" },
    };

    private static string RoleText(string code)
    {
        var found = RoleOptions.FirstOrDefault(r => r.Code == code);
        return found == null ? code : found.Text;
    }

    internal static void Manage(AccountStore store, AccountStore.Identity me)
    {
        Application.EnableVisualStyles();
        var close = UiKit.MakeButton("Đóng", false, 110);
        close.DialogResult = DialogResult.Cancel;
        var shell = UiKit.Shell.CreateSplit("Quản lý người dùng - Báo cáo ngày HAK", "Quản lý người dùng",
            "Thêm người dùng, đổi vai trò, vô hiệu hóa hoặc xóa. Luôn còn ít nhất một quản trị viên đang hoạt động.", 560, new Button[0], new Button[] { close });
        using (var dialog = shell.Form)
        {
            var banner = new UiKit.Banner();
            var list = new ListView
            {
                View = View.Details, FullRowSelect = true, MultiSelect = false, HideSelection = false,
                Width = UiKit.Inner, Height = 190, Margin = new Padding(0, 0, 0, 10), AccessibleName = "Danh sách người dùng"
            };
            list.Columns.Add("Tài khoản", 230);
            list.Columns.Add("Vai trò", 120);
            list.Columns.Add("Trạng thái", 150);
            var role = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Width = 170, AccessibleName = "Vai trò" };
            role.Items.AddRange(RoleOptions.Cast<object>().ToArray());
            role.SelectedIndex = 1;

            Action refresh = () =>
            {
                list.Items.Clear();
                foreach (var info in store.ListUsers().OrderBy(u => u.Username, StringComparer.CurrentCultureIgnoreCase))
                {
                    string status = info.Disabled ? "Vô hiệu" : (info.Locked ? "Tạm khóa" : "Hoạt động");
                    var item = new ListViewItem(info.Username + (info.UserId == me.UserId ? " (bạn)" : ""));
                    item.SubItems.Add(RoleText(info.Role));
                    item.SubItems.Add(status);
                    item.Tag = info;
                    list.Items.Add(item);
                }
            };
            Func<AccountStore.UserInfo> selected = () =>
            {
                if (list.SelectedItems.Count != 1) throw new InvalidOperationException("Chọn một người dùng trong danh sách.");
                return (AccountStore.UserInfo)list.SelectedItems[0].Tag;
            };
            Action<string, Action> run = (done, action) =>
            {
                try { action(); refresh(); banner.Say(done, true); }
                catch (Exception error) { banner.Say(error.Message, false); }
            };

            var add = UiKit.MakeButton("Thêm người dùng", true, 150);
            var setRole = UiKit.MakeButton("Đặt vai trò", false, 110);
            var toggle = UiKit.MakeButton("Vô hiệu / kích hoạt", false, 160);
            var remove = UiKit.MakeButton("Xóa", UiKit.ButtonVariant.Danger, 80);
            var password = UiKit.MakeButton("Đổi mật khẩu của tôi", false, 190);

            add.Click += (sender, args) =>
            {
                try
                {
                    string chosen = ((RoleOption)role.SelectedItem).Code;
                    if (AccountDialog.Credentials("Thêm người dùng", "Thêm", (user, pass) => store.AddUser(user, pass, chosen), true, dialog))
                    {
                        refresh();
                        banner.Say("Đã thêm người dùng.", true);
                    }
                }
                catch (Exception error) { banner.Say(error.Message, false); }
            };
            setRole.Click += (sender, args) => run("Đã đổi vai trò. Người dùng đang mở ứng dụng cần mở lại để áp dụng.", () =>
            {
                var info = selected();
                store.SetRole(info.Username, ((RoleOption)role.SelectedItem).Code);
            });
            toggle.Click += (sender, args) => run("Đã đổi trạng thái tài khoản.", () =>
            {
                var info = selected();
                store.SetDisabled(info.Username, !info.Disabled);
            });
            remove.Click += (sender, args) =>
            {
                try
                {
                    var info = selected();
                    if (MessageBox.Show(dialog, "Xóa tài khoản \"" + info.Username + "\"? Dữ liệu báo cáo không bị xóa.", dialog.Text,
                        MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
                    store.DeleteUser(info.Username);
                    refresh();
                    banner.Say("Đã xóa tài khoản.", true);
                }
                catch (Exception error) { banner.Say(error.Message, false); }
            };
            password.Click += (sender, args) =>
            {
                try
                {
                    string current = null;
                    if (!AccountDialog.Credentials("Mật khẩu hiện tại", "Tiếp tục", (user, pass) => { store.Authenticate(user, pass); current = pass; },
                        false, dialog, me.Username)) return;
                    if (AccountDialog.Credentials("Đặt mật khẩu mới", "Lưu", (user, pass) => store.ChangeOwnPassword(me.Username, current, pass),
                        true, dialog, me.Username))
                        banner.Say("Đã đổi mật khẩu.", true);
                }
                catch (Exception error) { banner.Say(error.Message, false); }
            };

            var card = UiKit.Card();
            card.Controls.Add(UiKit.CardTitle("Người dùng của công ty này"));
            card.Controls.Add(list);
            card.Controls.Add(UiKit.Wrap("Vai trò áp dụng cho người dùng mới hoặc người được chọn", UiKit.Bold, UiKit.Ink, 4));
            role.Margin = new Padding(0, 0, 0, 10);
            card.Controls.Add(role);
            var row1 = new FlowLayoutPanel { AutoSize = true, FlowDirection = FlowDirection.LeftToRight, WrapContents = true, Width = UiKit.Inner, Margin = new Padding(0, 0, 0, 4), BackColor = Color.Transparent };
            row1.Controls.AddRange(new Control[] { add, setRole });
            var row2 = new FlowLayoutPanel { AutoSize = true, FlowDirection = FlowDirection.LeftToRight, WrapContents = true, Width = UiKit.Inner, Margin = new Padding(0, 0, 0, 4), BackColor = Color.Transparent };
            row2.Controls.AddRange(new Control[] { toggle, remove });
            var row3 = new FlowLayoutPanel { AutoSize = true, FlowDirection = FlowDirection.LeftToRight, WrapContents = true, Width = UiKit.Inner, Margin = new Padding(0), BackColor = Color.Transparent };
            row3.Controls.Add(password);
            card.Controls.Add(row1);
            card.Controls.Add(row2);
            card.Controls.Add(row3);
            card.Controls.Add(UiKit.Wrap(
                "Lưu ý: vai trò Nhập liệu và Chỉ xem giới hạn các chức năng cấu hình, sao lưu, khôi phục, giấy phép và tài khoản. " +
                "Vai trò Chỉ xem còn bị khóa sửa dữ liệu ngay trên màn hình báo cáo.", UiKit.Body, UiKit.Muted, 0));
            card.Controls.Add(banner);
            shell.Stack.Controls.Add(card);

            refresh();
            dialog.CancelButton = close;
            dialog.ShowDialog();
        }
    }
}
