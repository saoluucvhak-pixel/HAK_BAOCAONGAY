using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// Bộ dựng giao diện chung cho các cửa sổ của trình trợ giúp HAK (kích hoạt, đăng nhập, chọn công ty, tạo dữ liệu công ty mới).
// Phong cách doanh nghiệp: nền xám nhạt, dải tiêu đề trắng có nhãn thương hiệu, thẻ trắng bo góc, nút 4 mức (chính/phụ/nhẹ/nguy hiểm), nhãn trạng thái (badge).
// Mọi điều khiển tự vẽ đều tô kín nền bằng màu thật của vùng chứa trước khi vẽ hình bo góc (không còn 4 góc đen) và dùng TextRenderer để chữ sắc nét.
// Bố cục tự co giãn theo chữ và DPI (không dùng tọa độ cố định) nên không bị cắt nút/chữ ở màn hình 100-150%.
internal static class UiKit
{
    /// <summary>Bề rộng vùng nội dung (thẻ); đặt bởi Shell.Create trước khi dựng thẻ.</summary>
    internal static int ContentWidth = 632;
    internal const int Pad = 18;
    internal static int Inner { get { return ContentWidth - 2 * Pad; } }

    // Màu thương hiệu HAK và bảng màu trung tính.
    // Tông HAK Luxe (khớp ứng dụng chính và bản xuất Excel/PDF): #1D3A63, hover #162E50, nhấn #10233E. Chữ trắng trên nền này đạt tương phản AA (khoảng 11:1).
    internal static readonly Color Primary = Color.FromArgb(0x1D, 0x3A, 0x63);
    internal static readonly Color PrimaryHover = Color.FromArgb(0x16, 0x2E, 0x50);
    internal static readonly Color PrimaryDark = Color.FromArgb(0x10, 0x23, 0x3E);
    internal static readonly Color PrimaryDisabled = Color.FromArgb(0xA6, 0xB3, 0xC7);
    internal static readonly Color PrimarySoft = Color.FromArgb(0xEE, 0xF2, 0xF8);
    internal static readonly Color Ink = Color.FromArgb(0x1E, 0x29, 0x3B);
    internal static readonly Color Muted = Color.FromArgb(0x47, 0x55, 0x69);
    internal static readonly Color Subtle = Color.FromArgb(0x64, 0x74, 0x8B);
    internal static readonly Color Line = Color.FromArgb(0xE2, 0xE8, 0xF0);
    internal static readonly Color FieldLine = Color.FromArgb(0xCB, 0xD5, 0xE1);
    internal static readonly Color Page = Color.FromArgb(0xF5, 0xF7, 0xFA);
    internal static readonly Color Hover = Color.FromArgb(0xF1, 0xF5, 0xF9);
    internal static readonly Color Pressed = Color.FromArgb(0xE2, 0xE8, 0xF0);
    internal static readonly Color DisabledFill = Color.FromArgb(0xF1, 0xF5, 0xF9);
    internal static readonly Color DisabledLine = Color.FromArgb(0xE2, 0xE8, 0xF0);
    internal static readonly Color DisabledInk = Color.FromArgb(0x94, 0xA3, 0xB8);
    internal static readonly Color Ok = Color.FromArgb(0x16, 0x65, 0x34);
    internal static readonly Color OkSoft = Color.FromArgb(0xDC, 0xF2, 0xE3);
    internal static readonly Color Warn = Color.FromArgb(0x92, 0x40, 0x0E);
    internal static readonly Color WarnSoft = Color.FromArgb(0xFE, 0xF3, 0xC7);
    internal static readonly Color Err = Color.FromArgb(0xB4, 0x23, 0x18);
    internal static readonly Color ErrSoft = Color.FromArgb(0xFE, 0xF3, 0xF2);
    internal static readonly Color ErrPressed = Color.FromArgb(0xFE, 0xE4, 0xE2);

    internal static readonly Font Body = new Font("Segoe UI", 9.5F);
    internal static readonly Font Bold = new Font("Segoe UI", 9.5F, FontStyle.Bold);
    internal static readonly Font Heading = new Font("Segoe UI", 10.5F, FontStyle.Bold);
    internal static readonly Font CardName = new Font("Segoe UI", 11F, FontStyle.Bold);
    internal static readonly Font Title = new Font("Segoe UI", 16F, FontStyle.Bold);
    internal static readonly Font Small = new Font("Segoe UI", 8.5F);
    internal static readonly Font BadgeFont = new Font("Segoe UI", 8.5F, FontStyle.Bold);
    internal static readonly Font BrandFont = new Font("Segoe UI", 8F, FontStyle.Bold);
    internal static readonly Font Mono = new Font("Consolas", 9.5F);

    private const TextFormatFlags CenterFlags = TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter |
        TextFormatFlags.EndEllipsis | TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine;

    private static float scale;

    /// <summary>Hệ số DPI của phiên (1,0 ở 96 DPI = 100%; 1,25; 1,5…). Kích thước điều khiển được khai theo đơn vị thiết kế 96 DPI và WinForms nhân lên khi hiện cửa sổ.</summary>
    internal static float Scale
    {
        get
        {
            if (scale <= 0F)
            {
                try { using (var g = Graphics.FromHwnd(IntPtr.Zero)) scale = Math.Max(1F, g.DpiX / 96F); }
                catch (Exception) { scale = 1F; }
            }
            return scale;
        }
    }

    /// <summary>Đổi số pixel THẬT (kết quả đo chữ ở DPI hiện tại) về đơn vị thiết kế 96 DPI, để không bị nhân hai lần khi WinForms tự co giãn theo DPI.</summary>
    internal static int Dip(int pixels)
    {
        return (int)Math.Ceiling(pixels / Scale);
    }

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

    /// <summary>Màu nền thật của vùng chứa: đi ngược cây cha tới điều khiển có nền đặc (thẻ trả về màu thẻ). Dùng để tô kín nền trước khi vẽ hình bo góc.</summary>
    internal static Color BackOf(Control parent)
    {
        for (var c = parent; c != null; c = c.Parent)
        {
            var card = c as RoundedCard;
            if (card != null) return card.Fill;
            if (c.BackColor.A == 255) return c.BackColor;
        }
        return Page;
    }

    private static void Smooth(Graphics g)
    {
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, string lParam);

    /// <summary>Chữ gợi ý mờ trong ô nhập (EM_SETCUEBANNER). Gắn lại mỗi lần tạo lại handle; không áp dụng cho ô nhiều dòng.</summary>
    internal static void SetPlaceholder(TextBox box, string text)
    {
        if (box == null || box.Multiline) return;
        EventHandler apply = (sender, args) =>
        {
            try { SendMessage(box.Handle, 0x1501, (IntPtr)1, text ?? ""); }
            catch (Exception) { /* gợi ý chỉ là trang trí: lỗi không được làm hỏng hộp thoại */ }
        };
        box.HandleCreated += apply;
        if (box.IsHandleCreated) apply(box, EventArgs.Empty);
    }

    /// <summary>Bốn mức nút: Primary (hành động chính), Secondary (phụ), Ghost (nhẹ, không viền), Danger (thao tác nguy hiểm).</summary>
    internal enum ButtonVariant { Primary, Secondary, Ghost, Danger }

    /// <summary>Nút bo góc có trạng thái rê chuột, nhấn, khóa, tiêu điểm bàn phím. Kế thừa Button nên Windows UI Automation vẫn thấy là nút có tên = chữ trên nút.</summary>
    internal sealed class RoundButton : Button
    {
        private ButtonVariant variant;
        private bool hover, down;

        internal RoundButton(ButtonVariant variant)
        {
            this.variant = variant;
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
            BackColor = Color.Transparent;
            FlatStyle = FlatStyle.Flat;
            Cursor = Cursors.Hand;
        }

        internal ButtonVariant Variant
        {
            get { return variant; }
            set { if (variant != value) { variant = value; Invalidate(); } }
        }

        protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { hover = false; down = false; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnMouseDown(MouseEventArgs e) { down = true; Invalidate(); base.OnMouseDown(e); }
        protected override void OnMouseUp(MouseEventArgs e) { down = false; Invalidate(); base.OnMouseUp(e); }
        protected override void OnEnabledChanged(EventArgs e) { hover = false; down = false; Invalidate(); base.OnEnabledChanged(e); }
        protected override void OnGotFocus(EventArgs e) { Invalidate(); base.OnGotFocus(e); }
        protected override void OnLostFocus(EventArgs e) { Invalidate(); base.OnLostFocus(e); }
        protected override void OnParentChanged(EventArgs e) { Invalidate(); base.OnParentChanged(e); }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            // Tô kín TOÀN BỘ vùng nút bằng màu nền thật của vùng chứa trước khi vẽ hình bo góc: không còn điểm ảnh chưa khởi tạo ở 4 góc.
            g.Clear(BackOf(Parent));
            Smooth(g);
            Color fill, edge, ink;
            bool drawFill = true, drawEdge = true;
            if (!Enabled)
            {
                fill = DisabledFill; edge = DisabledLine; ink = DisabledInk;
            }
            else switch (variant)
            {
                case ButtonVariant.Primary:
                    fill = down ? PrimaryDark : hover ? PrimaryHover : Primary;
                    edge = fill; ink = Color.White;
                    break;
                case ButtonVariant.Danger:
                    fill = down ? ErrPressed : hover ? ErrSoft : Color.White;
                    edge = Err; ink = Err;
                    break;
                case ButtonVariant.Ghost:
                    fill = down ? Pressed : Hover;
                    edge = Line; ink = hover || down ? Ink : Muted;
                    drawFill = hover || down;
                    drawEdge = hover || down;
                    break;
                default:
                    fill = down ? Pressed : hover ? Hover : Color.White;
                    edge = hover || down ? Subtle : FieldLine; ink = Ink;
                    break;
            }
            var rect = new Rectangle(0, 0, Width - 1, Height - 1);
            using (var path = RoundPath(rect, 8))
            {
                if (drawFill) using (var brush = new SolidBrush(fill)) g.FillPath(brush, path);
                if (drawEdge) using (var pen = new Pen(edge, 1F)) g.DrawPath(pen, path);
            }
            if (Focused && ShowFocusCues)
            {
                using (var path = RoundPath(new Rectangle(3, 3, Width - 7, Height - 7), 6))
                using (var pen = new Pen(Color.FromArgb(150, ink), 1F) { DashStyle = DashStyle.Dot })
                    g.DrawPath(pen, path);
            }
            TextRenderer.DrawText(g, Text, Font, new Rectangle(6, 0, Width - 12, Height), ink, CenterFlags);
        }
    }

    internal static Button MakeButton(string text, bool primary, int width)
    {
        return MakeButton(text, primary ? ButtonVariant.Primary : ButtonVariant.Secondary, width);
    }

    internal static Button MakeButton(string text, ButtonVariant variant, int width)
    {
        // Nút luôn đủ rộng cho chữ ở mọi DPI/cỡ chữ (không bao giờ cắt chữ): rộng tối thiểu = chữ đậm đo được (quy về đơn vị thiết kế) + 28.
        int need = Dip(TextRenderer.MeasureText(text ?? "", Bold, new Size(int.MaxValue, int.MaxValue),
            TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine).Width) + 28;
        if (width < need) width = need;
        return new RoundButton(variant)
        {
            Text = text, Size = new Size(width, 38), MinimumSize = new Size(width, 38), Font = Bold, Margin = new Padding(0, 0, 10, 0)
        };
    }

    /// <summary>Đổi mức nút khi đang chạy (ví dụ nút "Tìm lại…" nổi bật khi thiếu thư mục).</summary>
    internal static void SetVariant(Button button, ButtonVariant variant)
    {
        var round = button as RoundButton;
        if (round != null) round.Variant = variant;
    }

    /// <summary>Chữ tự xuống dòng trong bề rộng thẻ (maxWidth = 0: bề rộng trong của thẻ).</summary>
    internal static Label Wrap(string text, Font font, Color color, int bottom = 8, int maxWidth = 0)
    {
        return new Label
        {
            Text = text, Font = font, ForeColor = color, AutoSize = true, MaximumSize = new Size(maxWidth > 0 ? maxWidth : Inner, 0),
            Margin = new Padding(0, 0, 0, bottom), BackColor = Color.Transparent, UseMnemonic = false
        };
    }

    /// <summary>Thẻ trắng bo góc, viền mảnh, rộng cố định, cao theo nội dung. Fill/Edge đổi được (dùng cho dòng đang chọn); Accent vẽ thanh nhấn xanh ở cạnh trái.</summary>
    internal sealed class RoundedCard : TableLayoutPanel
    {
        internal Color Fill = Color.White;
        internal Color Edge = Line;
        internal bool Accent;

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
            var g = e.Graphics;
            // Tô kín toàn bộ vùng thẻ bằng màu nền của vùng chứa phía ngoài (không để lộ điểm ảnh chưa khởi tạo ở góc bo).
            using (var back = new SolidBrush(BackOf(Parent))) g.FillRectangle(back, ClientRectangle);
            Smooth(g);
            using (var path = RoundPath(new Rectangle(0, 0, Width - 1, Height - 1), 12))
            using (var brush = new SolidBrush(Fill))
            using (var pen = new Pen(Edge, Accent ? 1.25F : 1F))
            {
                g.FillPath(brush, path);
                if (Accent)
                {
                    var state = g.Save();
                    g.SetClip(path);
                    using (var bar = new SolidBrush(Primary)) g.FillRectangle(bar, 0, 0, 4, Height);
                    g.Restore(state);
                }
                g.DrawPath(pen, path);
            }
        }

        internal void Mark(Color fill, Color edge)
        {
            Mark(fill, edge, false);
        }

        internal void Mark(Color fill, Color edge, bool accent)
        {
            Fill = fill;
            Edge = edge;
            Accent = accent;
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

    /// <summary>Khung ô nhập: Panel bật vẽ đệm đôi, tự vẽ viền bo góc.</summary>
    internal sealed class FieldFrame : Panel
    {
        internal FieldFrame()
        {
            DoubleBuffered = true;
            SetStyle(ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
        }
    }

    /// <summary>Ô nhập viền bo góc (viền xanh đậm hơn khi đang gõ). Trả về khung; `box` là ô chữ bên trong. width = 0: bề rộng trong của thẻ.</summary>
    internal static Panel Field(TextBox box, int height = 38, string placeholder = null, int width = 0)
    {
        bool multiline = box.Multiline;
        if (width <= 0) width = Inner;
        var frame = new FieldFrame
        {
            Size = new Size(width, height), Anchor = AnchorStyles.Left | AnchorStyles.Right, Margin = new Padding(0, 0, 0, 10),
            BackColor = Color.Transparent
        };
        box.BorderStyle = BorderStyle.None;
        box.BackColor = Color.White;
        box.Anchor = multiline ? AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right
            : AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
        box.Location = new Point(12, multiline ? 9 : (height - 18) / 2);
        box.Size = new Size(width - 24, multiline ? height - 18 : 20);
        bool focused = false;
        box.Enter += (sender, args) => { focused = true; frame.Invalidate(); };
        box.Leave += (sender, args) => { focused = false; frame.Invalidate(); };
        frame.Paint += (sender, args) =>
        {
            var g = args.Graphics;
            g.Clear(BackOf(frame.Parent));
            Smooth(g);
            using (var path = RoundPath(new Rectangle(0, 0, frame.Width - 1, frame.Height - 1), 8))
            using (var brush = new SolidBrush(Color.White))
            using (var pen = new Pen(focused ? Primary : FieldLine, focused ? 1.75F : 1F))
            {
                g.FillPath(brush, path);
                g.DrawPath(pen, path);
            }
        };
        frame.Click += (sender, args) => box.Focus();
        frame.Controls.Add(box);
        if (!string.IsNullOrEmpty(placeholder)) SetPlaceholder(box, placeholder);
        return frame;
    }

    /// <summary>Loại nhãn trạng thái: còn hạn/bình thường (xanh lá), sắp hết hạn (hổ phách), lỗi/hết hạn (đỏ nhạt), thông tin (xám).</summary>
    internal enum BadgeKind { Ok, Warn, Err, Info }

    /// <summary>Nhãn trạng thái bo tròn. Kế thừa Label nên UI Automation đọc được chữ của nhãn như một đoạn chữ.</summary>
    internal sealed class Badge : Label
    {
        private readonly BadgeKind kind;

        internal Badge(string text, BadgeKind kind)
        {
            this.kind = kind;
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
            AutoSize = false;
            UseMnemonic = false;
            BackColor = Color.Transparent;
            Font = BadgeFont;
            Text = text;
            var measured = TextRenderer.MeasureText(text, BadgeFont, new Size(int.MaxValue, int.MaxValue),
                TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine);
            Size = new Size(Dip(measured.Width) + 22, Dip(measured.Height) + 8);
            Margin = new Padding(8, 0, 0, 0);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(BackOf(Parent));
            Smooth(g);
            Color fill, ink;
            switch (kind)
            {
                case BadgeKind.Ok: fill = OkSoft; ink = Ok; break;
                case BadgeKind.Warn: fill = WarnSoft; ink = Warn; break;
                case BadgeKind.Err: fill = ErrSoft; ink = Err; break;
                default: fill = Hover; ink = Muted; break;
            }
            using (var path = RoundPath(new Rectangle(0, 0, Width - 1, Height - 1), Math.Max(2, (Height - 1) / 2)))
            using (var brush = new SolidBrush(fill))
                g.FillPath(brush, path);
            TextRenderer.DrawText(g, Text, Font, new Rectangle(0, 0, Width, Height), ink, CenterFlags);
        }
    }

    internal static Badge MakeBadge(string text, BadgeKind kind)
    {
        return new Badge(text, kind);
    }

    /// <summary>Dòng chữ nhỏ có rút gọn đường dẫn kiểu "C:\...\Thư mục" khi quá rộng; tên truy cập là đường dẫn đầy đủ.</summary>
    internal sealed class PathLabel : Label
    {
        internal PathLabel(string text, int width)
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
            AutoSize = false;
            UseMnemonic = false;
            BackColor = Color.Transparent;
            Font = Small;
            ForeColor = Subtle;
            Text = text;
            Size = new Size(width, Dip(TextRenderer.MeasureText("Ag", Small, new Size(int.MaxValue, int.MaxValue), TextFormatFlags.NoPadding).Height) + 4);
            Margin = new Padding(0, 0, 0, 6);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.Clear(BackOf(Parent));
            TextRenderer.DrawText(e.Graphics, Text, Font, new Rectangle(0, 0, Width, Height), ForeColor,
                TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.PathEllipsis | TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine);
        }
    }

    /// <summary>Nhãn thương hiệu chữ in hoa có giãn chữ (vẽ từng ký tự cách nhau 1,5 px).</summary>
    internal sealed class BrandLabel : Label
    {
        private const int Spacing = 2;

        /// <summary>Khoảng giãn chữ theo pixel THẬT: nhân theo hệ số DPI để giãn chữ không bị hẹp lại ở 125–150%.</summary>
        private static int SpacingPx { get { return Math.Max(1, (int)Math.Round(Spacing * UiKit.Scale)); } }

        internal BrandLabel(string text)
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
            AutoSize = false;
            UseMnemonic = false;
            BackColor = Color.Transparent;
            Font = BrandFont;
            ForeColor = Primary;
            Text = text;
            int width = 0, height = 0;
            foreach (var ch in text)
            {
                var size = Measure(ch);
                width += size.Width + SpacingPx;
                height = Math.Max(height, size.Height);
            }
            Size = new Size(Dip(width) + 2, Dip(height) + 2);
            Margin = new Padding(0, 0, 0, 2);
        }

        private Size Measure(char ch)
        {
            var size = TextRenderer.MeasureText(ch.ToString(), BrandFont, new Size(int.MaxValue, int.MaxValue),
                TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine);
            return ch == ' ' ? new Size(Math.Max(size.Width, 4), size.Height) : size;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.Clear(BackOf(Parent));
            int x = 0;
            foreach (var ch in Text)
            {
                var size = Measure(ch);
                TextRenderer.DrawText(g, ch.ToString(), Font, new Rectangle(x, 0, size.Width + 2, Height), ForeColor,
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine);
                x += size.Width + SpacingPx;
            }
        }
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
                Location = new Point(12, 9), UseMnemonic = false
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
            var g = e.Graphics;
            g.Clear(BackOf(Parent));
            Smooth(g);
            using (var path = RoundPath(new Rectangle(0, 0, Width - 1, Height - 1), 8))
            using (var brush = new SolidBrush(good ? OkSoft : ErrSoft))
                g.FillPath(brush, path);
        }
    }

    /// <summary>Biểu tượng ứng dụng nhúng trong HAK-License.exe (ApplicationIcon); null nếu không đọc được.</summary>
    internal static Icon AppIcon()
    {
        try { return Icon.ExtractAssociatedIcon(Application.ExecutablePath); }
        catch (Exception) { return null; }
    }

    /// <summary>Khung cửa sổ: dải tiêu đề thương hiệu, vùng cuộn chứa các thẻ, chân trang cố định (hai cụm nút) luôn nhìn thấy.</summary>
    internal sealed class Shell
    {
        internal Form Form;
        internal FlowLayoutPanel Stack;
        internal Panel Scroll;

        /// <summary>Các hộp thoại cũ: mọi nút xếp một hàng từ trái sang phải trong chân trang.</summary>
        internal static Shell Create(string windowTitle, string heading, string subtitle, int contentWidth, params Button[] footerButtons)
        {
            return CreateSplit(windowTitle, heading, subtitle, contentWidth, footerButtons, new Button[0]);
        }

        /// <summary>Chân trang hai cụm: `left` (thao tác phụ) căn trái, `right` (hành động chính) căn phải.</summary>
        internal static Shell CreateSplit(string windowTitle, string heading, string subtitle, int contentWidth, Button[] left, Button[] right)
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
            var icon = AppIcon();
            if (icon != null) { form.Icon = icon; form.ShowIcon = true; }

            var root = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 3, Margin = new Padding(0) };
            root.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));

            // Dải tiêu đề: nền trắng, nhãn thương hiệu nhỏ, tiêu đề chính, mô tả ngắn, đường phân cách mảnh phía dưới.
            var header = new TableLayoutPanel
            {
                Dock = DockStyle.Fill, ColumnCount = 1, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink,
                Padding = new Padding(30, 16, 30, 14), Margin = new Padding(0), BackColor = Color.White
            };
            header.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            var brandRow = new FlowLayoutPanel
            {
                AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, WrapContents = false, FlowDirection = FlowDirection.LeftToRight,
                Margin = new Padding(0, 0, 0, 6), BackColor = Color.White
            };
            if (icon != null)
            {
                try
                {
                    var logo = new PictureBox
                    {
                        Size = new Size(18, 18), SizeMode = PictureBoxSizeMode.Zoom, BackColor = Color.White, Margin = new Padding(0, 0, 8, 0),
                        Image = new Icon(icon, 32, 32).ToBitmap()
                    };
                    brandRow.Controls.Add(logo);
                }
                catch (Exception) { /* logo chỉ là trang trí */ }
            }
            brandRow.Controls.Add(new BrandLabel("HAK GROUP · BÁO CÁO NGÀY"));
            header.Controls.Add(brandRow);
            header.Controls.Add(Wrap(heading, Title, Ink, 4, contentWidth));
            header.Controls.Add(Wrap(subtitle, Body, Muted, 0, contentWidth));
            header.Paint += (sender, args) =>
            {
                using (var pen = new Pen(Line))
                    args.Graphics.DrawLine(pen, 0, header.Height - 1, header.Width, header.Height - 1);
            };

            var scroll = new Panel { Dock = DockStyle.Fill, AutoScroll = true, BackColor = Page, Margin = new Padding(0) };
            var stack = new FlowLayoutPanel
            {
                FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoSize = true,
                AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new Padding(30, 20, 0, 0), Location = new Point(0, 0),
                BackColor = Page,
                // Bề rộng tối thiểu = lề trái + vùng nội dung: ô nhập neo hai bên không tự góp bề rộng nên nếu thiếu dòng này, hộp chỉ có một ô nhập sẽ co về 30 px.
                MinimumSize = new Size(contentWidth + 30, 0)
            };
            scroll.Controls.Add(stack);

            // Chân trang: nền trắng, vạch phân cách mảnh phía trên; cụm thao tác phụ bên trái, cụm hành động chính bên phải.
            var bar = new TableLayoutPanel
            {
                Dock = DockStyle.Fill, ColumnCount = 3, RowCount = 1, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink,
                Padding = new Padding(30, 14, 30, 16), Margin = new Padding(0), BackColor = Color.White
            };
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            bar.Controls.Add(Group(left), 0, 0);
            bar.Controls.Add(Group(right), 2, 0);
            bar.Paint += (sender, args) =>
            {
                using (var pen = new Pen(Line))
                    args.Graphics.DrawLine(pen, 0, 0, bar.Width, 0);
            };

            root.Controls.Add(header, 0, 0);
            root.Controls.Add(scroll, 0, 1);
            root.Controls.Add(bar, 0, 2);
            form.Controls.Add(root);

            // Cao vừa nội dung nhưng không vượt vùng làm việc của màn hình; thấp hơn thì thanh cuộn xuất hiện, dải tiêu đề và hàng nút vẫn hiện.
            bool shown = false;
            // Tính theo độ dư THỰC TẾ của vùng cuộn (không ước lượng chiều cao dải tiêu đề/chân trang): dư > 0 thì thu thấp cửa sổ, thiếu thì nới (tối đa bằng vùng làm việc).
            Action fit = () =>
            {
                var area = Screen.FromControl(form).WorkingArea;
                int slack = scroll.ClientSize.Height - (stack.PreferredSize.Height + 4);
                int wanted = Math.Min(form.Height - slack, area.Height - 16);
                if (Math.Abs(wanted - form.Height) <= 1) return;
                form.Height = wanted;
                form.Top = area.Top + Math.Max(0, (area.Height - form.Height) / 2);
            };
            form.Shown += (sender, args) => { shown = true; fit(); };
            stack.SizeChanged += (sender, args) => { if (shown) fit(); };

            shell.Form = form;
            shell.Stack = stack;
            shell.Scroll = scroll;
            return shell;
        }

        private static FlowLayoutPanel Group(Button[] buttons)
        {
            var group = new FlowLayoutPanel
            {
                AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, WrapContents = false, FlowDirection = FlowDirection.LeftToRight,
                Margin = new Padding(0), BackColor = Color.White, Anchor = AnchorStyles.None
            };
            foreach (var button in buttons) group.Controls.Add(button);
            if (buttons.Length > 0) buttons[buttons.Length - 1].Margin = new Padding(0);
            return group;
        }
    }
}
