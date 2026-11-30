using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

// Bộ dựng giao diện chung cho các cửa sổ của trình trợ giúp HAK (kích hoạt, đăng nhập, chọn công ty, tạo dữ liệu công ty mới).
// Phong cách: nền xám nhạt, thẻ trắng bo góc, nút và ô nhập bo góc, thông báo xanh/đỏ nằm ngay trong thẻ.
// Bố cục tự co giãn theo chữ và DPI (không dùng tọa độ cố định) nên không bị cắt nút/chữ ở màn hình 125-200%.
internal static class UiKit
{
    /// <summary>Bề rộng vùng nội dung (thẻ); đặt bởi Shell.Create trước khi dựng thẻ.</summary>
    internal static int ContentWidth = 632;
    internal const int Pad = 18;
    internal static int Inner { get { return ContentWidth - 2 * Pad; } }

    internal static readonly Color Primary = Color.FromArgb(0x17, 0x5C, 0x9C);
    internal static readonly Color PrimaryHover = Color.FromArgb(0x1F, 0x6B, 0xB0);
    internal static readonly Color PrimaryDark = Color.FromArgb(0x12, 0x4A, 0x7E);
    internal static readonly Color PrimaryDisabled = Color.FromArgb(0x9D, 0xB8, 0xD0);
    internal static readonly Color PrimarySoft = Color.FromArgb(0xEA, 0xF2, 0xFA);
    internal static readonly Color Ink = Color.FromArgb(0x16, 0x24, 0x33);
    internal static readonly Color Muted = Color.FromArgb(0x55, 0x63, 0x70);
    internal static readonly Color Line = Color.FromArgb(0xD9, 0xDF, 0xE4);
    internal static readonly Color FieldLine = Color.FromArgb(0xA9, 0xB6, 0xC3);
    internal static readonly Color Page = Color.FromArgb(0xEF, 0xF1, 0xEF);
    internal static readonly Color Ok = Color.FromArgb(0x17, 0x62, 0x42);
    internal static readonly Color OkSoft = Color.FromArgb(0xE4, 0xF2, 0xE9);
    internal static readonly Color Err = Color.FromArgb(0xA2, 0x26, 0x38);
    internal static readonly Color ErrSoft = Color.FromArgb(0xFB, 0xE9, 0xEB);

    internal static readonly Font Body = new Font("Segoe UI", 9.5F);
    internal static readonly Font Bold = new Font("Segoe UI", 9.5F, FontStyle.Bold);
    internal static readonly Font Heading = new Font("Segoe UI", 10.5F, FontStyle.Bold);
    internal static readonly Font Title = new Font("Segoe UI", 15F, FontStyle.Bold);
    internal static readonly Font Mono = new Font("Consolas", 9.5F);

    internal static GraphicsPath RoundPath(Rectangle r, int radius)
    {
        int d = radius * 2;
        var path = new GraphicsPath();
        path.AddArc(r.X, r.Y, d, d, 180, 90);
        path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    /// <summary>Nút bo góc: chính (xanh đặc) hoặc phụ (nền trắng viền xanh); có trạng thái rê chuột, nhấn, khóa, tiêu điểm bàn phím.</summary>
    internal sealed class RoundButton : Button
    {
        private readonly bool primary;
        private bool hover, down;

        internal RoundButton(bool primary)
        {
            this.primary = primary;
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
            BackColor = Color.Transparent;
            FlatStyle = FlatStyle.Flat;
            Cursor = Cursors.Hand;
        }

        protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { hover = false; down = false; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnMouseDown(MouseEventArgs e) { down = true; Invalidate(); base.OnMouseDown(e); }
        protected override void OnMouseUp(MouseEventArgs e) { down = false; Invalidate(); base.OnMouseUp(e); }
        protected override void OnEnabledChanged(EventArgs e) { hover = false; down = false; Invalidate(); base.OnEnabledChanged(e); }
        protected override void OnGotFocus(EventArgs e) { Invalidate(); base.OnGotFocus(e); }
        protected override void OnLostFocus(EventArgs e) { Invalidate(); base.OnLostFocus(e); }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
            Color fill, edge, ink;
            if (primary)
            {
                fill = !Enabled ? PrimaryDisabled : down ? PrimaryDark : hover ? PrimaryHover : Primary;
                edge = fill;
                ink = Color.White;
            }
            else
            {
                fill = !Enabled ? Color.White : (down || hover) ? PrimarySoft : Color.White;
                edge = Enabled ? Primary : Line;
                ink = Enabled ? Primary : Muted;
            }
            var rect = new Rectangle(0, 0, Width - 1, Height - 1);
            using (var path = RoundPath(rect, 8))
            using (var brush = new SolidBrush(fill))
            using (var pen = new Pen(edge, 1F))
            {
                g.FillPath(brush, path);
                g.DrawPath(pen, path);
            }
            if (Focused && ShowFocusCues)
            {
                using (var path = RoundPath(new Rectangle(3, 3, Width - 7, Height - 7), 6))
                using (var pen = new Pen(Color.FromArgb(150, ink), 1F) { DashStyle = DashStyle.Dot })
                    g.DrawPath(pen, path);
            }
            using (var format = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter })
            using (var brush = new SolidBrush(ink))
                g.DrawString(Text, Font, brush, new RectangleF(4, 0, Width - 8, Height), format);
        }
    }

    internal static Button MakeButton(string text, bool primary, int width)
    {
        return new RoundButton(primary)
        {
            Text = text, Size = new Size(width, 36), MinimumSize = new Size(width, 36), Font = Bold, Margin = new Padding(0, 0, 10, 0)
        };
    }

    /// <summary>Chữ tự xuống dòng trong bề rộng thẻ (maxWidth = 0: bề rộng trong của thẻ).</summary>
    internal static Label Wrap(string text, Font font, Color color, int bottom = 8, int maxWidth = 0)
    {
        return new Label
        {
            Text = text, Font = font, ForeColor = color, AutoSize = true, MaximumSize = new Size(maxWidth > 0 ? maxWidth : Inner, 0),
            Margin = new Padding(0, 0, 0, bottom), BackColor = Color.Transparent
        };
    }

    /// <summary>Thẻ trắng bo góc, viền mảnh, rộng cố định, cao theo nội dung. Fill/Edge đổi được (dùng cho dòng đang chọn).</summary>
    internal sealed class RoundedCard : TableLayoutPanel
    {
        internal Color Fill = Color.White;
        internal Color Edge = Line;

        internal RoundedCard()
        {
            ColumnCount = 1;
            AutoSize = true;
            AutoSizeMode = AutoSizeMode.GrowAndShrink;
            BackColor = Color.Transparent;
            Padding = new Padding(Pad);
            Margin = new Padding(0, 0, 0, 14);
            MinimumSize = new Size(ContentWidth, 0);
            MaximumSize = new Size(ContentWidth, 0);
            ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            SetStyle(ControlStyles.OptimizedDoubleBuffer | ControlStyles.SupportsTransparentBackColor, true);
        }

        protected override void OnPaintBackground(PaintEventArgs e)
        {
            base.OnPaintBackground(e);
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using (var path = RoundPath(new Rectangle(0, 0, Width - 1, Height - 1), 12))
            using (var brush = new SolidBrush(Fill))
            using (var pen = new Pen(Edge))
            {
                e.Graphics.FillPath(brush, path);
                e.Graphics.DrawPath(pen, path);
            }
        }

        internal void Mark(Color fill, Color edge)
        {
            Fill = fill;
            Edge = edge;
            Invalidate(true);
        }
    }

    internal static RoundedCard Card()
    {
        return new RoundedCard();
    }

    /// <summary>Tiêu đề của thẻ.</summary>
    internal static Control CardTitle(string text)
    {
        return Wrap(text, Heading, Ink, 8);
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
            table.Controls.Add(Wrap(row[1], Bold, Ink, 6, Inner - 116));
        }
        return table;
    }

    /// <summary>Ô nhập viền bo góc (viền đổi màu khi đang gõ). Trả về khung; `box` là ô chữ bên trong.</summary>
    internal static Panel Field(TextBox box, int height = 38)
    {
        bool multiline = box.Multiline;
        int width = Inner;
        var frame = new Panel
        {
            Size = new Size(width, height), Anchor = AnchorStyles.Left | AnchorStyles.Right, Margin = new Padding(0, 0, 0, 10),
            BackColor = Color.Transparent
        };
        box.BorderStyle = BorderStyle.None;
        box.BackColor = Color.White;
        box.Anchor = multiline ? AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right
            : AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
        box.Location = new Point(11, multiline ? 9 : (height - 18) / 2);
        box.Size = new Size(width - 22, multiline ? height - 18 : 20);
        bool focused = false;
        box.Enter += (sender, args) => { focused = true; frame.Invalidate(); };
        box.Leave += (sender, args) => { focused = false; frame.Invalidate(); };
        frame.Paint += (sender, args) =>
        {
            args.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using (var path = RoundPath(new Rectangle(0, 0, frame.Width - 1, frame.Height - 1), 8))
            using (var brush = new SolidBrush(Color.White))
            using (var pen = new Pen(focused ? Primary : FieldLine, focused ? 1.5F : 1F))
            {
                args.Graphics.FillPath(brush, path);
                args.Graphics.DrawPath(pen, path);
            }
        };
        frame.Click += (sender, args) => box.Focus();
        frame.Controls.Add(box);
        return frame;
    }

    /// <summary>Thông báo bo góc nằm trong thẻ: xanh (thành công) hoặc đỏ (lỗi). Ẩn cho tới khi có chữ.</summary>
    internal sealed class Banner : Panel
    {
        private readonly Label label;
        private bool good = true;

        internal Banner()
        {
            AutoSize = true;
            AutoSizeMode = AutoSizeMode.GrowAndShrink;
            Visible = false;
            Margin = new Padding(0, 10, 0, 0);
            Padding = new Padding(0, 0, 12, 9);
            MinimumSize = new Size(Inner, 0);
            MaximumSize = new Size(Inner, 0);
            label = new Label
            {
                AutoSize = true, MaximumSize = new Size(Inner - 24, 0), Font = Body, BackColor = Color.Transparent,
                Location = new Point(12, 9)
            };
            Controls.Add(label);
            SetStyle(ControlStyles.OptimizedDoubleBuffer, true);
        }

        internal void Say(string text, bool success)
        {
            good = success;
            label.ForeColor = success ? Ok : Err;
            label.Text = (success && !string.IsNullOrEmpty(text) ? "✓ " : "") + text;
            Visible = !string.IsNullOrEmpty(text);
            Invalidate();
        }

        internal void Clear()
        {
            Say("", true);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using (var path = RoundPath(new Rectangle(0, 0, Width - 1, Height - 1), 8))
            using (var brush = new SolidBrush(good ? OkSoft : ErrSoft))
                e.Graphics.FillPath(brush, path);
        }
    }

    /// <summary>Khung cửa sổ: tiêu đề, vùng cuộn chứa các thẻ, hàng nút cố định ở dưới luôn nhìn thấy.</summary>
    internal sealed class Shell
    {
        internal Form Form;
        internal FlowLayoutPanel Stack;

        internal static Shell Create(string windowTitle, string heading, string subtitle, int contentWidth, params Button[] footerButtons)
        {
            ContentWidth = contentWidth;
            var shell = new Shell();
            var form = new Form
            {
                Text = windowTitle, AutoScaleDimensions = new SizeF(96F, 96F), AutoScaleMode = AutoScaleMode.Dpi,
                ClientSize = new Size(contentWidth + 60, 700), StartPosition = FormStartPosition.CenterScreen,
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
                AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new Padding(30, 20, 0, 0), Location = new Point(0, 0),
                BackColor = Page
            };
            stack.Controls.Add(Wrap(heading, Title, Ink, 4, contentWidth));
            stack.Controls.Add(Wrap(subtitle, Body, Muted, 16, contentWidth));
            scroll.Controls.Add(stack);

            var bar = new FlowLayoutPanel
            {
                Dock = DockStyle.Fill, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, WrapContents = false,
                FlowDirection = FlowDirection.LeftToRight, Padding = new Padding(30, 6, 30, 18), Margin = new Padding(0),
                BackColor = Page
            };
            foreach (var button in footerButtons) bar.Controls.Add(button);

            root.Controls.Add(scroll, 0, 0);
            root.Controls.Add(bar, 0, 1);
            form.Controls.Add(root);

            // Cao vừa nội dung nhưng không vượt vùng làm việc của màn hình; thấp hơn thì thanh cuộn xuất hiện, hàng nút vẫn hiện.
            bool shown = false;
            Action fit = () =>
            {
                var area = Screen.FromControl(form).WorkingArea;
                int chrome = form.Height - form.ClientSize.Height;
                int wanted = Math.Min(stack.PreferredSize.Height + bar.Height + chrome + 4, area.Height - 16);
                if (Math.Abs(wanted - form.Height) <= 1) return;
                form.Height = wanted;
                form.Top = area.Top + Math.Max(0, (area.Height - form.Height) / 2);
            };
            form.Shown += (sender, args) => { shown = true; fit(); };
            stack.SizeChanged += (sender, args) => { if (shown) fit(); };

            shell.Form = form;
            shell.Stack = stack;
            return shell;
        }
    }
}
