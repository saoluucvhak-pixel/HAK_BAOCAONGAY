using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

// Bộ dựng giao diện chung cho các cửa sổ của trình trợ giúp HAK (kích hoạt, chọn công ty, tạo dữ liệu công ty mới).
// Bố cục tự co giãn theo chữ và DPI (không dùng tọa độ cố định) nên không bị cắt nút/chữ ở màn hình 125-200%.
internal static class UiKit
{
    internal const int CardWidth = 632;
    internal const int Pad = 18;

    internal static readonly Color Primary = Color.FromArgb(0x17, 0x5C, 0x9C);
    internal static readonly Color PrimaryDisabled = Color.FromArgb(0x9D, 0xB8, 0xD0);
    internal static readonly Color PrimarySoft = Color.FromArgb(0xEA, 0xF2, 0xFA);
    internal static readonly Color Ink = Color.FromArgb(0x10, 0x29, 0x40);
    internal static readonly Color Muted = Color.FromArgb(0x4A, 0x61, 0x74);
    internal static readonly Color Line = Color.FromArgb(0xD5, 0xDE, 0xE7);
    internal static readonly Color Page = Color.FromArgb(0xF4, 0xF7, 0xFA);
    internal static readonly Color Ok = Color.FromArgb(0x17, 0x62, 0x42);
    internal static readonly Color Err = Color.FromArgb(0xA2, 0x26, 0x38);

    internal static readonly Font Body = new Font("Segoe UI", 9.5F);
    internal static readonly Font Bold = new Font("Segoe UI", 9.5F, FontStyle.Bold);
    internal static readonly Font Heading = new Font("Segoe UI", 10.5F, FontStyle.Bold);
    internal static readonly Font Title = new Font("Segoe UI", 16F, FontStyle.Bold);
    internal static readonly Font Mono = new Font("Consolas", 9.5F);

    internal static void StyleButton(Button button, bool primary)
    {
        if (primary)
        {
            button.BackColor = button.Enabled ? Primary : PrimaryDisabled;
            button.ForeColor = Color.White;
            button.FlatAppearance.BorderColor = button.BackColor;
        }
        else
        {
            button.BackColor = Color.White;
            button.ForeColor = button.Enabled ? Primary : Muted;
            button.FlatAppearance.BorderColor = button.Enabled ? Primary : Line;
        }
    }

    internal static Button MakeButton(string text, bool primary, int width)
    {
        var button = new Button
        {
            Text = text, Size = new Size(width, 34), MinimumSize = new Size(width, 34), FlatStyle = FlatStyle.Flat,
            UseVisualStyleBackColor = false, Cursor = Cursors.Hand, Font = Bold, Margin = new Padding(0, 0, 10, 0)
        };
        button.FlatAppearance.BorderSize = 1;
        StyleButton(button, primary);
        button.EnabledChanged += (sender, args) => StyleButton(button, primary);
        return button;
    }

    /// <summary>Chữ tự xuống dòng trong bề rộng thẻ.</summary>
    internal static Label Wrap(string text, Font font, Color color, int bottom = 8, int maxWidth = CardWidth - 2 * Pad)
    {
        return new Label
        {
            Text = text, Font = font, ForeColor = color, AutoSize = true, MaximumSize = new Size(maxWidth, 0),
            Margin = new Padding(0, 0, 0, bottom), BackColor = Color.Transparent
        };
    }

    /// <summary>Thẻ trắng viền mảnh, rộng cố định, cao theo nội dung. Thêm nội dung bằng card.Controls.Add (xếp từ trên xuống).</summary>
    internal static TableLayoutPanel Card()
    {
        var card = new TableLayoutPanel
        {
            ColumnCount = 1, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, BackColor = Color.White,
            Padding = new Padding(Pad), Margin = new Padding(0, 0, 0, 12),
            MinimumSize = new Size(CardWidth, 0), MaximumSize = new Size(CardWidth, 0)
        };
        card.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        card.Paint += (sender, args) =>
        {
            using (var pen = new Pen(Line))
                args.Graphics.DrawRectangle(pen, 0, 0, card.Width - 1, card.Height - 1);
        };
        return card;
    }

    /// <summary>Hàng tiêu đề của thẻ: (số bước tròn nếu có) + tên.</summary>
    internal static Control CardTitle(string text, Badge badge = null)
    {
        var row = new FlowLayoutPanel
        {
            AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, WrapContents = false,
            FlowDirection = FlowDirection.LeftToRight, Margin = new Padding(0, 0, 0, 8), BackColor = Color.Transparent
        };
        if (badge != null) row.Controls.Add(badge);
        var label = Wrap(text, Heading, Ink, 0);
        label.Margin = new Padding(badge != null ? 10 : 0, badge != null ? 4 : 0, 0, 0);
        row.Controls.Add(label);
        return row;
    }

    /// <summary>Bảng "nhãn - giá trị" gọn, giá trị đậm và tự xuống dòng.</summary>
    internal static Control Facts(string[][] rows)
    {
        var table = new TableLayoutPanel
        {
            ColumnCount = 2, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Margin = new Padding(0),
            Anchor = AnchorStyles.Left | AnchorStyles.Right, BackColor = Color.Transparent
        };
        table.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 112));
        table.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        foreach (var row in rows)
        {
            if (string.IsNullOrWhiteSpace(row[1])) continue;
            table.Controls.Add(Wrap(row[0], Body, Muted, 6, 108));
            table.Controls.Add(Wrap(row[1], Bold, Ink, 6, CardWidth - 2 * Pad - 116));
        }
        return table;
    }

    /// <summary>Số bước hình tròn: chưa tới (viền xám), đang làm (xanh), xong (xanh lá, dấu ✓).</summary>
    internal sealed class Badge : Control
    {
        internal enum Kind { Idle, Active, Done }
        private readonly int number;
        private Kind kind;

        internal Badge(int number)
        {
            this.number = number;
            Size = new Size(26, 26);
            Margin = new Padding(0);
            SetStyle(ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint, true);
        }

        internal Kind State
        {
            get { return kind; }
            set { kind = value; Invalidate(); }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.Clear(Color.White);
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            e.Graphics.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
            Color fill = kind == Kind.Done ? Ok : kind == Kind.Active ? Primary : Color.White;
            Color edge = kind == Kind.Idle ? Line : fill;
            var area = new Rectangle(1, 1, Width - 3, Height - 3);
            using (var brush = new SolidBrush(fill)) e.Graphics.FillEllipse(brush, area);
            using (var pen = new Pen(edge, 1.5F)) e.Graphics.DrawEllipse(pen, area);
            using (var format = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
            using (var brush = new SolidBrush(kind == Kind.Idle ? Muted : Color.White))
                e.Graphics.DrawString(kind == Kind.Done ? "✓" : number.ToString(), Bold, brush, new RectangleF(0, 0, Width, Height), format);
        }
    }

    /// <summary>Khung cửa sổ: tiêu đề, vùng cuộn chứa các thẻ, chân trang cố định (trạng thái + nút) luôn nhìn thấy.</summary>
    internal sealed class Shell
    {
        internal Form Form;
        internal FlowLayoutPanel Stack;
        internal Label Status;
        private Control footer;

        internal static Shell Create(string windowTitle, string heading, string subtitle, params Button[] footerButtons)
        {
            var shell = new Shell();
            var form = new Form
            {
                Text = windowTitle, AutoScaleDimensions = new SizeF(96F, 96F), AutoScaleMode = AutoScaleMode.Dpi,
                ClientSize = new Size(710, 700), StartPosition = FormStartPosition.CenterScreen,
                FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false, MinimizeBox = false,
                Font = Body, BackColor = Page
            };
            var root = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 2, Margin = new Padding(0) };
            root.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            root.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));

            var scroll = new Panel { Dock = DockStyle.Fill, AutoScroll = true, BackColor = Page, Margin = new Padding(0) };
            var stack = new FlowLayoutPanel
            {
                FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoSize = true,
                AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new Padding(24, 18, 24, 6), Location = new Point(0, 0),
                BackColor = Page
            };
            stack.Controls.Add(Wrap(heading, Title, Ink, 4, CardWidth));
            stack.Controls.Add(Wrap(subtitle, Body, Muted, 14, CardWidth));
            scroll.Controls.Add(stack);

            var bar = new TableLayoutPanel
            {
                Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 1, BackColor = Color.White, AutoSize = true,
                Padding = new Padding(24, 10, 24, 10), MinimumSize = new Size(0, 78), Margin = new Padding(0)
            };
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            bar.Paint += (sender, args) =>
            {
                using (var pen = new Pen(Line)) args.Graphics.DrawLine(pen, 0, 0, bar.Width, 0);
            };
            var status = new Label { Dock = DockStyle.Fill, AutoSize = false, TextAlign = ContentAlignment.MiddleLeft, Font = Body, Margin = new Padding(0, 0, 12, 0) };
            var buttons = new FlowLayoutPanel
            {
                AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, WrapContents = false,
                FlowDirection = FlowDirection.LeftToRight, Anchor = AnchorStyles.Right, Margin = new Padding(0)
            };
            foreach (var button in footerButtons) buttons.Controls.Add(button);
            if (footerButtons.Length > 0) footerButtons[footerButtons.Length - 1].Margin = new Padding(0);
            bar.Controls.Add(status, 0, 0);
            bar.Controls.Add(buttons, 1, 0);

            root.Controls.Add(scroll, 0, 0);
            root.Controls.Add(bar, 0, 1);
            form.Controls.Add(root);

            // Cao vừa nội dung nhưng không vượt vùng làm việc của màn hình; thấp hơn thì thanh cuộn xuất hiện, chân trang vẫn hiện.
            form.Shown += (sender, args) =>
            {
                var area = Screen.FromControl(form).WorkingArea;
                int chrome = form.Height - form.ClientSize.Height;
                int wanted = stack.PreferredSize.Height + bar.Height + chrome + 2;
                form.Height = Math.Min(wanted, area.Height - 16);
                form.Top = area.Top + Math.Max(0, (area.Height - form.Height) / 2);
            };

            shell.Form = form;
            shell.Stack = stack;
            shell.Status = status;
            shell.footer = bar;
            return shell;
        }

        internal void Say(string text, bool good)
        {
            Status.ForeColor = good ? Ok : Err;
            Status.Text = text;
        }
    }
}
