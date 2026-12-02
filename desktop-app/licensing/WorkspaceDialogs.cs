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

    /// <summary>Trả về mã không gian được chọn, "NEW" nếu muốn thêm công ty mới, hoặc null nếu thoát.</summary>
    internal static string Choose(ChooseInput input)
    {
        Application.EnableVisualStyles();
        var open = UiKit.MakeButton("Mở dữ liệu", true, 130);
        var add = UiKit.MakeButton("Thêm công ty mới…", false, 170);
        var exit = UiKit.MakeButton("Thoát", false, 100);
        exit.DialogResult = DialogResult.Cancel;
        var shell = UiKit.Shell.Create("Chọn công ty - Báo cáo ngày HAK", "Chọn công ty",
            "Mỗi công ty có dữ liệu và giấy phép riêng, lưu ở thư mục riêng. Chọn công ty cần mở.", 632, open, add, exit);
        string selected = null;
        string result = null;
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
                open.Enabled = true;
            };
            Action<int> openNow = index => { pick(index); open.PerformClick(); };
            int firstReady = -1, preferred = -1;
            foreach (var item in input.items)
            {
                var index = rows.Count;
                var card = UiKit.Card();
                card.Margin = new Padding(0, 0, 0, 10);
                card.Padding = new Padding(UiKit.Pad, 12, UiKit.Pad, 6);
                card.Cursor = item.missing ? Cursors.Default : Cursors.Hand;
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
                    card.Controls.Add(UiKit.Wrap(text, UiKit.Body, warn ? UiKit.Err : UiKit.Muted, 4));
                }
                card.Controls.Add(UiKit.Wrap(item.dataDir, UiKit.Body, UiKit.Muted, 6));
                if (item.missing)
                    card.Controls.Add(UiKit.Wrap("Không tìm thấy thư mục này (ổ đĩa hoặc USB chưa cắm?). Cắm lại rồi mở lại ứng dụng.", UiKit.Body, UiKit.Err, 6));
                shell.Stack.Controls.Add(card);
                rows.Add(card);
                ids.Add(item.id);
                if (!item.missing)
                {
                    if (firstReady < 0) firstReady = index;
                    if (item.id == input.lastId) preferred = index;
                    Action<Control> hook = null;
                    hook = control =>
                    {
                        control.Click += (sender, args) => pick(index);
                        control.DoubleClick += (sender, args) => openNow(index);
                        foreach (Control child in control.Controls) hook(child);
                    };
                    hook(card);
                }
            }
            open.Enabled = false;
            if (preferred < 0) preferred = firstReady;
            if (preferred >= 0) pick(preferred);
            open.Click += (sender, args) =>
            {
                if (selected == null) return;
                result = selected;
                shell.Form.DialogResult = DialogResult.OK;
            };
            add.Click += (sender, args) =>
            {
                result = "NEW";
                shell.Form.DialogResult = DialogResult.OK;
            };
            shell.Form.AcceptButton = open;
            shell.Form.CancelButton = exit;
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
