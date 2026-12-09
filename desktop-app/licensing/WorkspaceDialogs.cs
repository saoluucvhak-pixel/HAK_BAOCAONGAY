using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.Windows.Forms;

// Hai cửa sổ cho "không gian dữ liệu theo công ty":
//  - Choose: chọn dữ liệu của công ty nào để mở (hoặc thêm công ty mới).
//  - CreateNew: tạo thư mục dữ liệu cho công ty trong giấy phép vừa nhập và chọn nơi lưu.
internal static class WorkspaceDialogs
{
    public sealed class Item
    {
        public string id { get; set; }
        public string name { get; set; }
        public string mst { get; set; }
        public string dataDir { get; set; }
        public string lastOpened { get; set; }
        public bool missing { get; set; }
        public string licenseExpires { get; set; }
        public string mode { get; set; }
    }

    public sealed class ChooseInput
    {
        public List<Item> items { get; set; }
        public string lastId { get; set; }
    }

    public sealed class NewInput
    {
        public string name { get; set; }
        public string mst { get; set; }
        public string address { get; set; }
        public string suggested { get; set; }
        public bool otherCompany { get; set; }
        public Current current { get; set; }
    }

    public sealed class Current
    {
        public string name { get; set; }
        public string mst { get; set; }
    }

    private static string Title(Item item)
    {
        if (!string.IsNullOrWhiteSpace(item.name)) return item.name;
        return item.id == "default" ? "Công ty hiện tại (dữ liệu có sẵn trên máy)" : "Công ty chưa có tên";
    }

    private static string Opened(string iso)
    {
        DateTime when;
        if (!DateTime.TryParse(iso, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out when)) return "";
        return "Mở gần nhất " + when.ToLocalTime().ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture);
    }

    /// <summary>Trạng thái giấy phép hiển thị: còn hạn (kèm số ngày), sắp hết hạn, đã hết hạn hoặc chưa có giấy phép hợp lệ.</summary>
    internal static string LicenseText(string iso, DateTime now, out bool warn)
    {
        warn = false;
        DateTime expires;
        if (string.IsNullOrEmpty(iso) || !DateTime.TryParse(iso, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out expires))
        {
            warn = true;
            return "Chưa có giấy phép hợp lệ";
        }
        var days = (int)Math.Ceiling((expires.ToUniversalTime() - now.ToUniversalTime()).TotalDays);
        var date = expires.ToLocalTime().ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);
        if (days <= 0) { warn = true; return "Giấy phép đã hết hạn (" + date + ")"; }
        warn = days <= 30;
        return "Giấy phép đến " + date + " (còn " + days + " ngày)";
    }

    internal static string ModeText(string mode)
    {
        if (mode == "account") return "đăng nhập tài khoản";
        if (mode == "single") return "một người sử dụng";
        return "chưa thiết lập chế độ";
    }

    /// <summary>Khớp tìm kiếm không phân biệt hoa thường; rỗng khớp tất cả.</summary>
    internal static bool Matches(string haystack, string query)
    {
        var q = (query ?? "").Trim();
        return q.Length == 0 || (haystack ?? "").IndexOf(q, StringComparison.CurrentCultureIgnoreCase) >= 0;
    }

    /// <summary>Trả về: mã công ty để mở; "NEW" (thêm công ty); "RENEW:id" (gia hạn); "REMOVE:id" (gỡ); "RELINK:id" (tìm lại thư mục); "REMOVED" (xem công ty đã gỡ); null = thoát.</summary>
    internal static string Choose(ChooseInput input)
    {
        Application.EnableVisualStyles();
        var open = UiKit.MakeButton("Mở công ty", true, 132);
        var add = UiKit.MakeButton("Thêm công ty", false, 132);
        var manage = UiKit.MakeButton("Quản lý", false, 104);
        var exit = UiKit.MakeButton("Thoát", false, 76);
        exit.DialogResult = DialogResult.Cancel;
        var shell = UiKit.Shell.Create("Chọn công ty - Báo cáo ngày HAK", "Chọn công ty",
            "Mỗi công ty có dữ liệu và giấy phép riêng, lưu ở thư mục riêng. Chọn công ty cần mở.", 700, open, add, manage, exit);
        string selected = null;
        string result = null;
        var rows = new List<UiKit.RoundedCard>();
        var ids = new List<string>();
        var missingFlags = new List<bool>();
        var haystacks = new List<string>();
        using (shell.Form)
        using (var management = new ContextMenuStrip { ShowImageMargin = false })
        {
            var renew = new ToolStripMenuItem("Gia hạn") { AccessibleName = "Gia hạn" };
            var relink = new ToolStripMenuItem("Tìm lại…") { AccessibleName = "Tìm lại…" };
            var remove = new ToolStripMenuItem("Gỡ") { AccessibleName = "Gỡ" };
            var removed = new ToolStripMenuItem("Đã gỡ…") { AccessibleName = "Đã gỡ…" };
            management.Items.AddRange(new ToolStripItem[] { renew, relink, remove, new ToolStripSeparator(), removed });
            manage.Click += (sender, args) => management.Show(manage, 0, manage.Height);

            var search = new TextBox { AccessibleName = "Tìm công ty" };
            shell.Stack.Controls.Add(UiKit.Field(search));
            Action<int> pick = index =>
            {
                selected = ids[index];
                for (int i = 0; i < rows.Count; i++)
                {
                    if (i == index) rows[i].Mark(UiKit.PrimarySoft, UiKit.Primary);
                    else rows[i].Mark(Color.White, UiKit.Line);
                }
                open.Enabled = !missingFlags[index];
                renew.Enabled = !missingFlags[index];
                relink.Enabled = missingFlags[index];
                remove.Enabled = true;
            };
            Action<int> openNow = index => { pick(index); if (open.Enabled) open.PerformClick(); };
            int firstReady = -1, preferred = -1;
            foreach (var item in input.items)
            {
                var index = rows.Count;
                var card = UiKit.Card();
                card.Margin = new Padding(0, 0, 0, 10);
                card.Padding = new Padding(UiKit.Pad, 12, UiKit.Pad, 6);
                card.Cursor = Cursors.Hand;
                card.Controls.Add(UiKit.Wrap(Title(item), UiKit.Heading, item.missing ? UiKit.Muted : UiKit.Ink, 4));
                var detail = new List<string>();
                if (!string.IsNullOrWhiteSpace(item.mst)) detail.Add("MST " + item.mst);
                var opened = Opened(item.lastOpened);
                if (opened.Length > 0) detail.Add(opened);
                if (detail.Count > 0) card.Controls.Add(UiKit.Wrap(string.Join("  ·  ", detail.ToArray()), UiKit.Body, UiKit.Muted, 4));
                if (!item.missing)
                {
                    bool warn;
                    var text = LicenseText(item.licenseExpires, DateTime.UtcNow, out warn);
                    card.Controls.Add(UiKit.Wrap(text + "  ·  " + ModeText(item.mode), UiKit.Body, warn ? UiKit.Err : UiKit.Muted, 4));
                }
                card.Controls.Add(UiKit.Wrap(item.dataDir, UiKit.Body, UiKit.Muted, 6));
                if (item.missing)
                    card.Controls.Add(UiKit.Wrap("Không tìm thấy thư mục này (ổ đĩa hoặc USB chưa cắm?). Cắm lại rồi mở lại ứng dụng.", UiKit.Body, UiKit.Err, 6));
                shell.Stack.Controls.Add(card);
                rows.Add(card);
                ids.Add(item.id);
                missingFlags.Add(item.missing);
                haystacks.Add(Title(item) + " " + item.mst + " " + item.dataDir);
                if (!item.missing)
                {
                    if (firstReady < 0) firstReady = index;
                    if (item.id == input.lastId) preferred = index;
                }
                Action<Control> hook = null;
                hook = control =>
                {
                    control.Click += (sender, args) => pick(index);
                    control.DoubleClick += (sender, args) => openNow(index);
                    foreach (Control child in control.Controls) hook(child);
                };
                hook(card);
            }
            search.TextChanged += (sender, args) =>
            {
                for (int i = 0; i < rows.Count; i++) rows[i].Visible = Matches(haystacks[i], search.Text);
            };
            open.Enabled = false; renew.Enabled = false; relink.Enabled = false; remove.Enabled = false;
            // Chọn sẵn công ty gần nhất (hoặc công ty đầu tiên dùng được) nhưng KHÔNG tự mở.
            if (preferred < 0) preferred = firstReady;
            if (preferred >= 0) pick(preferred);
            open.Click += (sender, args) =>
            {
                if (selected == null || !open.Enabled) return;
                result = selected;
                shell.Form.DialogResult = DialogResult.OK;
            };
            add.Click += (sender, args) => { result = "NEW"; shell.Form.DialogResult = DialogResult.OK; };
            renew.Click += (sender, args) => { if (selected == null) return; result = "RENEW:" + selected; shell.Form.DialogResult = DialogResult.OK; };
            remove.Click += (sender, args) => { if (selected == null) return; result = "REMOVE:" + selected; shell.Form.DialogResult = DialogResult.OK; };
            relink.Click += (sender, args) => { if (selected == null) return; result = "RELINK:" + selected; shell.Form.DialogResult = DialogResult.OK; };
            removed.Click += (sender, args) => { result = "REMOVED"; shell.Form.DialogResult = DialogResult.OK; };
            shell.Form.AcceptButton = open;
            shell.Form.CancelButton = exit;
            return shell.Form.ShowDialog() == DialogResult.OK ? result : null;
        }
    }

    /// <summary>Danh sách công ty đã gỡ (tombstone): chọn một công ty để đăng ký lại. Trả "REREGISTER:id" hoặc null (quay lại).</summary>
    internal static string ChooseRemoved(ChooseInput input)
    {
        Application.EnableVisualStyles();
        var back = UiKit.MakeButton("Quay lại", false, 110);
        back.DialogResult = DialogResult.Cancel;
        var again = UiKit.MakeButton("Đăng ký lại", true, 130);
        var shell = UiKit.Shell.Create("Công ty đã gỡ - Báo cáo ngày HAK", "Công ty đã gỡ",
            "Công ty đã gỡ vẫn còn nguyên dữ liệu. Đăng ký lại sẽ kiểm tra đúng mã số thuế, mã dữ liệu và thư mục trước khi mở.", 632, again, back);
        string selected = null, result = null;
        var rows = new List<UiKit.RoundedCard>();
        var ids = new List<string>();
        using (shell.Form)
        {
            Action<int> pick = index =>
            {
                selected = ids[index];
                for (int i = 0; i < rows.Count; i++)
                {
                    if (i == index) rows[i].Mark(UiKit.PrimarySoft, UiKit.Primary);
                    else rows[i].Mark(Color.White, UiKit.Line);
                }
                again.Enabled = true;
            };
            if (input.items.Count == 0) shell.Stack.Controls.Add(UiKit.Wrap("Chưa có công ty nào bị gỡ.", UiKit.Body, UiKit.Muted, 8));
            foreach (var item in input.items)
            {
                var index = rows.Count;
                var card = UiKit.Card();
                card.Margin = new Padding(0, 0, 0, 10);
                card.Padding = new Padding(UiKit.Pad, 12, UiKit.Pad, 6);
                card.Cursor = Cursors.Hand;
                card.Controls.Add(UiKit.Wrap(Title(item), UiKit.Heading, UiKit.Ink, 4));
                if (!string.IsNullOrWhiteSpace(item.mst)) card.Controls.Add(UiKit.Wrap("MST " + item.mst, UiKit.Body, UiKit.Muted, 4));
                card.Controls.Add(UiKit.Wrap(item.dataDir, UiKit.Body, UiKit.Muted, 6));
                shell.Stack.Controls.Add(card);
                rows.Add(card);
                ids.Add(item.id);
                Action<Control> hook = null;
                hook = control =>
                {
                    control.Click += (sender, args) => pick(index);
                    foreach (Control child in control.Controls) hook(child);
                };
                hook(card);
            }
            again.Enabled = false;
            again.Click += (sender, args) => { if (selected == null) return; result = "REREGISTER:" + selected; shell.Form.DialogResult = DialogResult.OK; };
            shell.Form.CancelButton = back;
            return shell.Form.ShowDialog() == DialogResult.OK ? result : null;
        }
    }

    public sealed class PromptInput
    {
        public string title { get; set; }
        public string message { get; set; }
        public bool secret { get; set; }
    }

    /// <summary>Hộp nhập một dòng chữ (gõ lại mã số thuế để xác nhận gỡ công ty). Trả chữ đã nhập hoặc null nếu hủy.</summary>
    internal static string Prompt(PromptInput input)
    {
        Application.EnableVisualStyles();
        var ok = UiKit.MakeButton("Xác nhận", true, 120);
        var cancel = UiKit.MakeButton("Hủy", false, 100);
        cancel.DialogResult = DialogResult.Cancel;
        var shell = UiKit.Shell.Create(input.title ?? "Xác nhận", input.title ?? "Xác nhận", input.message ?? "", 560, ok, cancel);
        string result = null;
        using (shell.Form)
        {
            var box = new TextBox { AccessibleName = "Nội dung xác nhận", UseSystemPasswordChar = input.secret };
            shell.Stack.Controls.Add(UiKit.Field(box));
            ok.Click += (sender, args) => { result = box.Text; shell.Form.DialogResult = DialogResult.OK; };
            shell.Form.AcceptButton = ok;
            shell.Form.CancelButton = cancel;
            shell.Form.Shown += (sender, args) => box.Focus();
            return shell.Form.ShowDialog() == DialogResult.OK ? result : null;
        }
    }

    /// <summary>
    /// Màn "Tạo dữ liệu cho công ty trong giấy phép". Trả về true và choice = thư mục đã chọn; false = hủy.
    /// Không có đường dùng giấy phép của công ty khác trên dữ liệu hiện tại (V3.3 §07/§14: lệch MST chỉ tạo hồ sơ mới).
    /// </summary>
    internal static bool CreateNew(NewInput input, out string choice)
    {
        Application.EnableVisualStyles();
        string picked = null;
        var create = UiKit.MakeButton("Tạo dữ liệu mới", true, 156);
        var cancel = UiKit.MakeButton("Hủy", false, 90);
        cancel.DialogResult = DialogResult.Cancel;
        var buttons = new[] { create, cancel };
        var shell = UiKit.Shell.Create("Dữ liệu công ty mới - Báo cáo ngày HAK",
            input.otherCompany ? "Giấy phép này thuộc công ty khác" : "Tạo dữ liệu cho công ty mới",
            input.otherCompany
                ? "Giấy phép vừa nhập khác công ty của dữ liệu đang dùng. Cần tạo dữ liệu riêng để hai công ty không lẫn vào nhau; dữ liệu công ty cũ không bị đổi hay xóa."
                : "Chọn nơi lưu dữ liệu của công ty này. Dữ liệu các công ty khác không bị đổi hay xóa.",
            632, buttons);
        using (shell.Form)
        {
            var company = UiKit.Card();
            company.Controls.Add(UiKit.CardTitle("Công ty trong giấy phép"));
            company.Controls.Add(UiKit.Facts(new[]
            {
                new[] { "Tên công ty", input.name },
                new[] { "Mã số thuế", input.mst },
                new[] { "Địa chỉ", input.address },
            }));
            shell.Stack.Controls.Add(company);

            if (input.current != null && (!string.IsNullOrWhiteSpace(input.current.name) || !string.IsNullOrWhiteSpace(input.current.mst)))
            {
                var current = UiKit.Card();
                current.Controls.Add(UiKit.CardTitle("Dữ liệu đang dùng"));
                current.Controls.Add(UiKit.Facts(new[]
                {
                    new[] { "Tên công ty", input.current.name },
                    new[] { "Mã số thuế", input.current.mst },
                }));
                shell.Stack.Controls.Add(current);
            }

            var folderCard = UiKit.Card();
            folderCard.Controls.Add(UiKit.CardTitle("Thư mục lưu dữ liệu"));
            folderCard.Controls.Add(UiKit.Wrap("Dữ liệu, giấy phép và cài đặt của công ty này nằm trong thư mục dưới đây. Nên chọn ổ cố định và sao lưu định kỳ.", UiKit.Body, UiKit.Muted));
            var path = new TextBox
            {
                Text = input.suggested ?? "", Anchor = AnchorStyles.Left | AnchorStyles.Right, Margin = new Padding(0, 0, 0, 10),
                AccessibleName = "Thư mục lưu dữ liệu"
            };
            folderCard.Controls.Add(path);
            var browse = UiKit.MakeButton("Chọn thư mục…", false, 150);
            var banner = new UiKit.Banner();
            folderCard.Controls.Add(browse);
            folderCard.Controls.Add(banner);
            shell.Stack.Controls.Add(folderCard);

            browse.Click += (sender, args) =>
            {
                using (var picker = new FolderBrowserDialog { Description = "Chọn thư mục lưu dữ liệu công ty", ShowNewFolderButton = true })
                {
                    string start = path.Text.Trim();
                    try { if (start.Length > 0 && System.IO.Directory.Exists(start)) picker.SelectedPath = start; }
                    catch (ArgumentException) { /* đường dẫn gõ dở: bỏ qua */ }
                    if (picker.ShowDialog(shell.Form) != DialogResult.OK) return;
                    // Chọn một thư mục có sẵn thì tạo thư mục con theo tên công ty, tránh trộn lẫn với file khác.
                    string chosen = picker.SelectedPath;
                    string sub = System.IO.Path.GetFileName(path.Text.TrimEnd('\\', '/'));
                    path.Text = System.IO.Directory.Exists(chosen) && System.IO.Directory.GetFileSystemEntries(chosen).Length > 0 && sub.Length > 0
                        ? System.IO.Path.Combine(chosen, sub) : chosen;
                }
            };
            create.Click += (sender, args) =>
            {
                string text = path.Text.Trim();
                if (text.Length == 0 || !System.IO.Path.IsPathRooted(text))
                {
                    banner.Say("Hãy chọn một thư mục lưu dữ liệu hợp lệ.", false);
                    return;
                }
                picked = text;
                shell.Form.DialogResult = DialogResult.OK;
            };
            shell.Form.AcceptButton = create;
            shell.Form.CancelButton = cancel;
            bool ok = shell.Form.ShowDialog() == DialogResult.OK;
            choice = ok ? picked : null;
            return ok;
        }
    }
}
