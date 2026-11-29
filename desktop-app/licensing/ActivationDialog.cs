using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// Cửa sổ kích hoạt giấy phép: thẻ thông tin bản cài và 3 bước (gửi mã yêu cầu, nhập mã phản hồi, nạp file .haksetup).
// Tiêu đề cửa sổ phải kết thúc bằng "Báo cáo ngày HAK" (bài test của bộ cài tìm cửa sổ theo tiêu đề này).
internal static class ActivationDialog
{
    internal sealed class Info
    {
        public string Application;
        public string LicenseCode;
        public string MachineCode;
    }

    internal sealed class Options
    {
        public string WindowTitle = "Kích hoạt và cấu hình Báo cáo ngày HAK";
        public string Heading = "Kích hoạt giấy phép HAK";
        public string Subtitle = "Chưa có giấy phép cho lần cài này. Làm theo 3 bước dưới đây để kích hoạt.";
    }

    private static readonly Color Primary = Color.FromArgb(0x17, 0x5C, 0x9C);
    private static readonly Color PrimaryDisabled = Color.FromArgb(0x9D, 0xB8, 0xD0);
    private static readonly Color Ink = Color.FromArgb(0x10, 0x29, 0x40);
    private static readonly Color Muted = Color.FromArgb(0x4A, 0x61, 0x74);
    private static readonly Color Line = Color.FromArgb(0xD5, 0xDE, 0xE7);
    private static readonly Color PageColor = Color.FromArgb(0xF4, 0xF7, 0xFA);
    private static readonly Color Ok = Color.FromArgb(0x17, 0x62, 0x42);
    private static readonly Color Err = Color.FromArgb(0xA2, 0x26, 0x38);

    private const int EM_SETCUEBANNER = 0x1501;
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessage(IntPtr window, int message, IntPtr wParam, string lParam);

    private const int CardLeft = 24;
    private const int CardWidth = 632;
    private const int Inner = 18;

    private static void StyleButton(Button button, bool primary)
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

    private static Button MakeButton(string text, bool primary, int x, int y, int width)
    {
        var button = new Button
        {
            Text = text, Location = new Point(x, y), Size = new Size(width, 32), FlatStyle = FlatStyle.Flat,
            UseVisualStyleBackColor = false, Cursor = Cursors.Hand, Font = new Font("Segoe UI", 9F, FontStyle.Bold)
        };
        button.FlatAppearance.BorderSize = 1;
        StyleButton(button, primary);
        button.EnabledChanged += (sender, args) => StyleButton(button, primary);
        return button;
    }

    private static Panel MakeCard(int top, int height)
    {
        var card = new Panel { Location = new Point(CardLeft, top), Size = new Size(CardWidth, height), BackColor = Color.White };
        card.Paint += (sender, args) =>
        {
            using (var pen = new Pen(Line))
                args.Graphics.DrawRectangle(pen, 0, 0, card.Width - 1, card.Height - 1);
        };
        return card;
    }

    private static Label MakeLabel(string text, int x, int y, int width, int height, Font font, Color color)
    {
        return new Label { Text = text, Location = new Point(x, y), Size = new Size(width, height), Font = font, ForeColor = color, BackColor = Color.Transparent };
    }

    internal static bool Run(Info info, string requestCode, Func<string> newRequest, Action<string> verifyResponse, Action<string> import,
        Options options = null)
    {
        options = options ?? new Options();
        Application.EnableVisualStyles();
        var heading = new Font("Segoe UI", 10.5F, FontStyle.Bold);
        var body = new Font("Segoe UI", 9.5F);
        var bodyBold = new Font("Segoe UI", 9.5F, FontStyle.Bold);
        var mono = new Font("Consolas", 9.5F);
        int height = Math.Min(780, Screen.PrimaryScreen.WorkingArea.Height - 80);
        using (var dialog = new Form
        {
            Text = options.WindowTitle, AutoScaleMode = AutoScaleMode.Dpi,
            ClientSize = new Size(680, height), StartPosition = FormStartPosition.CenterScreen,
            FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false, MinimizeBox = false,
            Font = body, BackColor = PageColor
        })
        using (var page = new Panel { Dock = DockStyle.Fill, AutoScroll = true, AutoScrollMinSize = new Size(0, 820), BackColor = PageColor })
        {
            page.Controls.Add(MakeLabel(options.Heading, CardLeft, 16, CardWidth, 32, new Font("Segoe UI", 16F, FontStyle.Bold), Ink));
            page.Controls.Add(MakeLabel(options.Subtitle, CardLeft, 52, CardWidth, 22, body, Muted));

            var infoCard = MakeCard(88, 120);
            infoCard.Controls.Add(MakeLabel("Thông tin bản cài", Inner, 12, 300, 24, heading, Ink));
            string[][] rows =
            {
                new[] { "Ứng dụng", info.Application },
                new[] { "Mã cấp phép", info.LicenseCode },
                new[] { "Mã máy", info.MachineCode },
            };
            for (int i = 0; i < rows.Length; i++)
            {
                infoCard.Controls.Add(MakeLabel(rows[i][0], Inner, 44 + i * 24, 110, 22, body, Muted));
                infoCard.Controls.Add(MakeLabel(rows[i][1], Inner + 112, 44 + i * 24, CardWidth - 2 * Inner - 112, 22, bodyBold, Ink));
            }

            var stepOne = MakeCard(220, 208);
            stepOne.Controls.Add(MakeLabel("Bước 1 · Gửi mã yêu cầu cho HAK", Inner, 12, 400, 24, heading, Ink));
            stepOne.Controls.Add(MakeLabel("Mỗi lần cài hoặc cài lại cần một mã yêu cầu mới. Gửi mã dưới đây cho HAK và giữ cửa sổ này đang mở.",
                Inner, 40, CardWidth - 2 * Inner, 40, body, Muted));
            var request = new TextBox
            {
                Text = requestCode, ReadOnly = true, Multiline = true, ScrollBars = ScrollBars.Vertical, Font = mono,
                Location = new Point(Inner, 84), Size = new Size(CardWidth - 2 * Inner, 70), BackColor = Color.White,
                AccessibleName = "Mã yêu cầu"
            };
            var copy = MakeButton("Sao chép mã yêu cầu", true, Inner, 164, 180);
            var fresh = MakeButton("Tạo mã yêu cầu mới", false, Inner + 192, 164, 180);
            stepOne.Controls.AddRange(new Control[] { request, copy, fresh });

            var stepTwo = MakeCard(440, 132);
            stepTwo.Controls.Add(MakeLabel("Bước 2 · Nhập mã phản hồi HAKA4", Inner, 12, 400, 24, heading, Ink));
            var response = new TextBox
            {
                Location = new Point(Inner, 44), Size = new Size(CardWidth - 2 * Inner, 26), MaxLength = 256,
                AccessibleName = "Mã trả lời"
            };
            var confirm = MakeButton("Kiểm tra mã phản hồi", true, Inner, 84, 200);
            stepTwo.Controls.AddRange(new Control[] { response, confirm });

            var stepThree = MakeCard(584, 112);
            stepThree.Controls.Add(MakeLabel("Bước 3 · Nạp file .haksetup", Inner, 12, 400, 24, heading, Ink));
            stepThree.Controls.Add(MakeLabel("Chỉ nạp được sau khi mã phản hồi ở bước 2 hợp lệ.", Inner, 40, CardWidth - 2 * Inner, 22, body, Muted));
            var importFile = MakeButton("Chọn file .haksetup…", true, Inner, 68, 200);
            importFile.Enabled = false;
            stepThree.Controls.Add(importFile);

            var status = MakeLabel("", CardLeft, 706, CardWidth, 44, body, Err);
            var cancel = MakeButton("Thoát", false, CardLeft, 758, 110);
            cancel.DialogResult = DialogResult.Cancel;
            page.Controls.AddRange(new Control[] { infoCard, stepOne, stepTwo, stepThree, status, cancel });

            bool approved = false;
            copy.Click += (sender, args) =>
            {
                try
                {
                    Clipboard.SetText(request.Text);
                    status.ForeColor = Ok;
                    status.Text = "Đã sao chép. Gửi mã yêu cầu cho người duyệt của HAK.";
                }
                catch (ExternalException)
                {
                    request.SelectAll();
                    request.Focus();
                    status.ForeColor = Err;
                    status.Text = "Bộ nhớ tạm đang bận. Bấm Ctrl+C để sao chép mã.";
                }
            };
            fresh.Click += (sender, args) =>
            {
                try
                {
                    request.Text = newRequest();
                    approved = false;
                    response.Text = "";
                    response.ReadOnly = false;
                    confirm.Enabled = true;
                    importFile.Enabled = false;
                    dialog.AcceptButton = confirm;
                    status.ForeColor = Ok;
                    status.Text = "Đã tạo mã yêu cầu mới. Mã phản hồi và file của mã cũ không còn dùng được.";
                    response.Focus();
                }
                catch (Exception error)
                {
                    status.ForeColor = Err;
                    status.Text = error.Message;
                }
            };
            confirm.Click += (sender, args) =>
            {
                try
                {
                    verifyResponse(response.Text);
                    approved = true;
                    confirm.Enabled = false;
                    response.ReadOnly = true;
                    importFile.Enabled = true;
                    dialog.AcceptButton = importFile;
                    status.ForeColor = Ok;
                    status.Text = "Mã hợp lệ. Bấm Chọn file .haksetup… và chọn file HAK gửi.";
                    importFile.Focus();
                }
                catch (Exception error)
                {
                    status.ForeColor = Err;
                    status.Text = error.Message;
                }
            };
            importFile.Click += (sender, args) =>
            {
                if (!approved) return;
                using (var picker = new OpenFileDialog { Filter = "Cài đặt công ty HAK (*.haksetup)|*.haksetup" })
                {
                    if (picker.ShowDialog(dialog) != DialogResult.OK) return;
                    try
                    {
                        import(picker.FileName);
                        dialog.DialogResult = DialogResult.OK;
                    }
                    catch (Exception error)
                    {
                        status.ForeColor = Err;
                        status.Text = error.Message;
                    }
                }
            };
            dialog.Shown += (sender, args) => SendMessage(response.Handle, EM_SETCUEBANNER, (IntPtr)1, "HAKA4.…");
            dialog.Controls.Add(page);
            dialog.AcceptButton = confirm;
            dialog.CancelButton = cancel;
            dialog.ActiveControl = response;
            return dialog.ShowDialog() == DialogResult.OK;
        }
    }
}
