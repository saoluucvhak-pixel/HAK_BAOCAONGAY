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

    /// <summary>Nhãn trạng thái giấy phép trên thẻ công ty: còn hạn, sắp hết hạn (≤ 30 ngày), đã hết hạn hoặc chưa có giấy phép hợp lệ.</summary>
    internal static void LicenseBadge(string iso, DateTime now, out string text, out UiKit.BadgeKind kind)
    {
        DateTime expires;
        if (string.IsNullOrEmpty(iso) || !DateTime.TryParse(iso, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out expires))
        {
            text = "Chưa có giấy phép";
            kind = UiKit.BadgeKind.Err;
            return;
        }
        var days = (int)Math.Ceiling((expires.ToUniversalTime() - now.ToUniversalTime()).TotalDays);
        if (days <= 0) { text = "Đã hết hạn"; kind = UiKit.BadgeKind.Err; return; }
        if (days <= 30) { text = "Sắp hết hạn · còn " + days + " ngày"; kind = UiKit.BadgeKind.Warn; return; }
        text = "Còn " + days + " ngày";
        kind = UiKit.BadgeKind.Ok;
    }

    /// <summary>Đoạn giấy phép ở hàng 2 của thẻ: "Giấy phép đến dd/MM/yyyy" khi còn hạn; còn lại dùng đúng câu của LicenseText (đã hết hạn / chưa có).</summary>
    internal static string LicenseLine(string iso, DateTime now)
    {
        DateTime expires;
        bool warn;
        if (!string.IsNullOrEmpty(iso) && DateTime.TryParse(iso, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out expires) &&
            (int)Math.Ceiling((expires.ToUniversalTime() - now.ToUniversalTime()).TotalDays) > 0)
            return "Giấy phép đến " + expires.ToLocalTime().ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);
        return LicenseText(iso, now, out warn);
    }

    private static string Capitalize(string text)
    {
        return string.IsNullOrEmpty(text) ? text : char.ToUpper(text[0], CultureInfo.CurrentCulture) + text.Substring(1);
    }

    /// <summary>Trả về: mã công ty để mở; "NEW" (thêm công ty); "RENEW:id" (gia hạn); "REMOVE:id" (gỡ); "RELINK:id" (tìm lại thư mục); "REMOVED" (xem công ty đã gỡ); null = thoát.</summary>
    internal static string Choose(ChooseInput input)
    {
        Application.EnableVisualStyles();
        // Cụm thao tác phụ (trái): Secondary / Ghost / Danger; cụm hành động chính (phải): Thoát + Mở dữ liệu.
        var open = UiKit.MakeButton("Mở dữ liệu", UiKit.ButtonVariant.Primary, 132);
        var add = UiKit.MakeButton("Thêm công ty…", UiKit.ButtonVariant.Secondary, 130);
        var renew = UiKit.MakeButton("Gia hạn", UiKit.ButtonVariant.Secondary, 80);
        var relink = UiKit.MakeButton("Tìm lại…", UiKit.ButtonVariant.Ghost, 92);
        var removed = UiKit.MakeButton("Đã gỡ…", UiKit.ButtonVariant.Ghost, 84);
        var remove = UiKit.MakeButton("Gỡ", UiKit.ButtonVariant.Danger, 60);
        var exit = UiKit.MakeButton("Thoát", UiKit.ButtonVariant.Secondary, 84);
        exit.DialogResult = DialogResult.Cancel;
        var shell = UiKit.Shell.CreateSplit("Chọn công ty - Báo cáo ngày HAK", "Chọn công ty",
            "Mỗi công ty có dữ liệu và giấy phép riêng, lưu ở thư mục riêng. Chọn công ty cần mở.", 740,
            new Button[] { add, renew, relink, removed, remove }, new Button[] { exit, open });
        string selected = null;
        string result = null;
        var rows = new List<UiKit.RoundedCard>();
        var ids = new List<string>();
        var missingFlags = new List<bool>();
        var haystacks = new List<string>();
        using (shell.Form)
        using (var tip = new ToolTip())
        {
            var search = new TextBox { AccessibleName = "Tìm công ty" };
            shell.Stack.Controls.Add(UiKit.Field(search, input.items.Count <= 2 ? 34 : 38, "Tìm theo tên công ty, mã số thuế hoặc thư mục...", UiKit.ContentWidth));
            int selectedIndex = -1;
            Action<int> pick = index =>
            {
                selected = ids[index];
                selectedIndex = index;
                for (int i = 0; i < rows.Count; i++)
                {
                    if (i == index) rows[i].Mark(UiKit.PrimarySoft, UiKit.Primary, true);
                    else rows[i].Mark(Color.White, UiKit.Line, false);
                }
                open.Enabled = !missingFlags[index];
                renew.Enabled = !missingFlags[index];
                relink.Enabled = missingFlags[index];   // chỉ công ty bị mất thư mục dữ liệu mới cần tìm lại
                UiKit.SetVariant(relink, missingFlags[index] ? UiKit.ButtonVariant.Secondary : UiKit.ButtonVariant.Ghost);
                remove.Enabled = true;
            };
            Action<int> openNow = index => { pick(index); if (open.Enabled) open.PerformClick(); };
            int firstReady = -1, preferred = -1;
            foreach (var item in input.items)
            {
                var index = rows.Count;
                var card = UiKit.Card();
                card.Margin = new Padding(0, 0, 0, 10);
                card.Padding = new Padding(UiKit.Pad + 4, 14, UiKit.Pad, 8);
                card.Cursor = Cursors.Hand;
                int inner = UiKit.ContentWidth - card.Padding.Horizontal;

                // Hàng 1: tên công ty (đậm 11pt) bên trái, nhãn trạng thái giấy phép bên phải.
                string badgeText;
                UiKit.BadgeKind badgeKind;
                if (item.missing) { badgeText = "Thiếu thư mục"; badgeKind = UiKit.BadgeKind.Err; }
                else LicenseBadge(item.licenseExpires, DateTime.UtcNow, out badgeText, out badgeKind);
                var badge = UiKit.MakeBadge(badgeText, badgeKind);
                var head = new TableLayoutPanel
                {
                    ColumnCount = 2, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Margin = new Padding(0, 0, 0, 4),
                    BackColor = Color.Transparent, MinimumSize = new Size(inner, 0), MaximumSize = new Size(inner, 0)
                };
                head.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
                head.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
                var name = UiKit.Wrap(Title(item), UiKit.CardName, item.missing ? UiKit.Muted : UiKit.Ink, 0, inner - badge.Width - 16);
                name.Anchor = AnchorStyles.Left;
                badge.Anchor = AnchorStyles.Right;
                head.Controls.Add(name, 0, 0);
                head.Controls.Add(badge, 1, 0);
                card.Controls.Add(head);

                // Hàng 2: MST · giấy phép · lần mở gần nhất · chế độ sử dụng.
                var detail = new List<string>();
                if (!string.IsNullOrWhiteSpace(item.mst)) detail.Add("MST " + item.mst);
                if (!item.missing) detail.Add(LicenseLine(item.licenseExpires, DateTime.UtcNow));
                var opened = Opened(item.lastOpened);
                if (opened.Length > 0) detail.Add(opened);
                if (!item.missing) detail.Add(Capitalize(ModeText(item.mode)));
                if (detail.Count > 0) card.Controls.Add(UiKit.Wrap(string.Join("  ·  ", detail.ToArray()), UiKit.Body, UiKit.Muted, 4, inner));

                // Hàng 3: đường dẫn thư mục dữ liệu, chữ nhỏ, rút gọn giữa; rê chuột hiện đường dẫn đầy đủ.
                var path = new UiKit.PathLabel(item.dataDir ?? "", inner);
                tip.SetToolTip(path, item.dataDir ?? "");
                card.Controls.Add(path);
                if (item.missing)
                    card.Controls.Add(UiKit.Wrap("Không tìm thấy thư mục này (ổ đĩa hoặc USB chưa cắm?). Cắm lại rồi mở lại ứng dụng.", UiKit.Body, UiKit.Err, 6, inner));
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
            // Phím mũi tên Lên/Xuống đổi công ty đang chọn (trong các thẻ đang hiện) khi tiêu điểm ở ô tìm kiếm; Enter mở (AcceptButton).
            shell.Form.KeyPreview = true;
            shell.Form.KeyDown += (sender, args) =>
            {
                if (args.KeyCode != Keys.Up && args.KeyCode != Keys.Down) return;
                if (shell.Form.ActiveControl != null && !object.ReferenceEquals(shell.Form.ActiveControl, search)) return;
                int step = args.KeyCode == Keys.Down ? 1 : -1;
                int target = selectedIndex;
                for (int i = selectedIndex + step; i >= 0 && i < rows.Count; i += step)
                {
                    if (rows[i].Visible) { target = i; break; }
                }
                if (target >= 0 && target != selectedIndex)
                {
                    pick(target);
                    shell.Scroll.ScrollControlIntoView(rows[target]);
                }
                args.Handled = true;
                args.SuppressKeyPress = true;
            };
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
        var shell = UiKit.Shell.CreateSplit("Công ty đã gỡ - Báo cáo ngày HAK", "Công ty đã gỡ",
            "Công ty đã gỡ vẫn còn nguyên dữ liệu. Đăng ký lại sẽ kiểm tra đúng mã số thuế, mã dữ liệu và thư mục trước khi mở.", 632,
            new Button[0], new Button[] { back, again });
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
        var shell = UiKit.Shell.CreateSplit(input.title ?? "Xác nhận", input.title ?? "Xác nhận", input.message ?? "", 560, new Button[0], new Button[] { cancel, ok });
        string result = null;
        using (shell.Form)
        {
            var box = new TextBox { AccessibleName = "Nội dung xác nhận", UseSystemPasswordChar = input.secret };
            // Ô nhập nằm trong thẻ (như màn Đăng nhập): Windows UI Automation chỉ liệt kê đúng con của vùng chứa khi nó là thẻ, không phải một khung đơn lẻ.
            var card = UiKit.Card();
            card.Controls.Add(UiKit.Field(box));
            shell.Stack.Controls.Add(card);
            ok.Click += (sender, args) => { result = box.Text; shell.Form.DialogResult = DialogResult.OK; };
            shell.Form.AcceptButton = ok;
            shell.Form.CancelButton = cancel;
            shell.Form.ActiveControl = box;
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
        var shell = UiKit.Shell.CreateSplit("Dữ liệu công ty mới - Báo cáo ngày HAK",
            input.otherCompany ? "Giấy phép này thuộc công ty khác" : "Tạo dữ liệu cho công ty mới",
            input.otherCompany
                ? "Giấy phép vừa nhập khác công ty của dữ liệu đang dùng. Cần tạo dữ liệu riêng để hai công ty không lẫn vào nhau; dữ liệu công ty cũ không bị đổi hay xóa."
                : "Chọn nơi lưu dữ liệu của công ty này. Dữ liệu các công ty khác không bị đổi hay xóa.",
            632, new Button[0], new Button[] { cancel, create });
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
