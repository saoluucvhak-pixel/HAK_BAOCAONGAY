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

    private const int EM_SETCUEBANNER = 0x1501;
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessage(IntPtr window, int message, IntPtr wParam, string lParam);

    internal static bool Run(Info info, string requestCode, Func<string> newRequest, Action<string> verifyResponse, Action<string> import,
        Options options = null)
    {
        options = options ?? new Options();
        Application.EnableVisualStyles();
        var copy = UiKit.MakeButton("Sao chép mã yêu cầu", true, 176);
        var fresh = UiKit.MakeButton("Tạo mã yêu cầu mới", false, 176);
        var confirm = UiKit.MakeButton("Kiểm tra mã phản hồi", true, 200);
        var importFile = UiKit.MakeButton("Chọn file .haksetup…", true, 200);
        importFile.Enabled = false;
        var cancel = UiKit.MakeButton("Thoát", false, 110);
        cancel.DialogResult = DialogResult.Cancel;

        var shell = UiKit.Shell.Create(options.WindowTitle, options.Heading, options.Subtitle, cancel);
        var dialog = shell.Form;
        var stack = shell.Stack;
        using (dialog)
        {
            var infoCard = UiKit.Card();
            infoCard.Controls.Add(UiKit.CardTitle("Thông tin bản cài"));
            infoCard.Controls.Add(UiKit.Facts(new[]
            {
                new[] { "Ứng dụng", info.Application },
                new[] { "Mã cấp phép", info.LicenseCode },
                new[] { "Mã máy", info.MachineCode },
            }));
            stack.Controls.Add(infoCard);

            var badgeOne = new UiKit.Badge(1) { State = UiKit.Badge.Kind.Active };
            var badgeTwo = new UiKit.Badge(2);
            var badgeThree = new UiKit.Badge(3);

            var stepOne = UiKit.Card();
            stepOne.Controls.Add(UiKit.CardTitle("Gửi mã yêu cầu cho HAK", badgeOne));
            stepOne.Controls.Add(UiKit.Wrap("Mỗi lần cài hoặc cài lại cần một mã yêu cầu mới. Gửi mã dưới đây cho HAK và giữ cửa sổ này đang mở.", UiKit.Body, UiKit.Muted));
            var request = new TextBox
            {
                Text = requestCode, ReadOnly = true, Multiline = true, ScrollBars = ScrollBars.Vertical, Font = UiKit.Mono,
                Height = 78, Anchor = AnchorStyles.Left | AnchorStyles.Right, BackColor = Color.White,
                Margin = new Padding(0, 0, 0, 10), AccessibleName = "Mã yêu cầu"
            };
            stepOne.Controls.Add(request);
            stepOne.Controls.Add(Row(copy, fresh));
            stack.Controls.Add(stepOne);

            var stepTwo = UiKit.Card();
            stepTwo.Controls.Add(UiKit.CardTitle("Nhập mã phản hồi HAKA4", badgeTwo));
            var response = new TextBox
            {
                MaxLength = 256, Anchor = AnchorStyles.Left | AnchorStyles.Right, Margin = new Padding(0, 0, 0, 10),
                AccessibleName = "Mã trả lời"
            };
            stepTwo.Controls.Add(response);
            stepTwo.Controls.Add(Row(confirm));
            stack.Controls.Add(stepTwo);

            var stepThree = UiKit.Card();
            stepThree.Controls.Add(UiKit.CardTitle("Nạp file .haksetup", badgeThree));
            stepThree.Controls.Add(UiKit.Wrap("Chỉ nạp được sau khi mã phản hồi ở bước 2 hợp lệ.", UiKit.Body, UiKit.Muted));
            stepThree.Controls.Add(Row(importFile));
            stack.Controls.Add(stepThree);

            bool approved = false;
            copy.Click += (sender, args) =>
            {
                try
                {
                    Clipboard.SetText(request.Text);
                    if (!approved)
                    {
                        badgeOne.State = UiKit.Badge.Kind.Done;
                        badgeTwo.State = UiKit.Badge.Kind.Active;
                    }
                    shell.Say("Đã sao chép. Gửi mã yêu cầu cho người duyệt của HAK.", true);
                }
                catch (ExternalException)
                {
                    request.SelectAll();
                    request.Focus();
                    shell.Say("Bộ nhớ tạm đang bận. Bấm Ctrl+C để sao chép mã.", false);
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
                    badgeOne.State = UiKit.Badge.Kind.Active;
                    badgeTwo.State = UiKit.Badge.Kind.Idle;
                    badgeThree.State = UiKit.Badge.Kind.Idle;
                    dialog.AcceptButton = confirm;
                    shell.Say("Đã tạo mã yêu cầu mới. Mã phản hồi và file của mã cũ không còn dùng được.", true);
                    response.Focus();
                }
                catch (Exception error) { shell.Say(error.Message, false); }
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
                    badgeOne.State = UiKit.Badge.Kind.Done;
                    badgeTwo.State = UiKit.Badge.Kind.Done;
                    badgeThree.State = UiKit.Badge.Kind.Active;
                    dialog.AcceptButton = importFile;
                    shell.Say("Mã hợp lệ. Bấm Chọn file .haksetup… và chọn file HAK gửi.", true);
                    importFile.Focus();
                }
                catch (Exception error) { shell.Say(error.Message, false); }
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
                    catch (Exception error) { shell.Say(error.Message, false); }
                }
            };
            dialog.Shown += (sender, args) =>
            {
                try { SendMessage(response.Handle, EM_SETCUEBANNER, (IntPtr)1, "HAKA4.…"); }
                catch (Exception error) when (error is DllNotFoundException || error is EntryPointNotFoundException) { /* chữ gợi ý chỉ là phần trang trí */ }
            };
            dialog.AcceptButton = confirm;
            dialog.CancelButton = cancel;
            dialog.ActiveControl = response;
            return dialog.ShowDialog() == DialogResult.OK;
        }
    }

    /// <summary>Hàng nút nằm ngang trong thẻ.</summary>
    private static Control Row(params Button[] buttons)
    {
        var row = new FlowLayoutPanel
        {
            AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, WrapContents = false,
            FlowDirection = FlowDirection.LeftToRight, Margin = new Padding(0), BackColor = Color.Transparent
        };
        row.Controls.AddRange(buttons);
        return row;
    }
}
