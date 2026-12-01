using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// Cửa sổ khôi phục mật khẩu quản trị theo HAKR1: thẻ thông tin (mục đích, tài khoản đích, MST, mã máy), mã yêu cầu HAKR1 để gửi HAK,
// ô dán mã phản hồi HAKRA1 (hoặc chọn tệp .hakra1). Tiêu đề kết thúc bằng "Báo cáo ngày HAK" như các cửa sổ khác của helper.
internal static class RecoveryDialog
{
    internal sealed class Info
    {
        public string Application, Purpose, Account, Mst, Machine, Heading, Subtitle;
    }

    private const int EM_SETCUEBANNER = 0x1501;
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessage(IntPtr window, int message, IntPtr wParam, string lParam);

    internal static bool Run(Info info, string requestCode, Func<string> newRequest, Action<string> verify)
    {
        Application.EnableVisualStyles();
        var copy = UiKit.MakeButton("Sao chép mã yêu cầu", true, 180);
        var fresh = UiKit.MakeButton("Tạo mã yêu cầu mới", false, 180);
        var confirm = UiKit.MakeButton("Xác minh phản hồi", true, 180);
        var importFile = UiKit.MakeButton("Chọn tệp .hakra1…", false, 180);
        var cancel = UiKit.MakeButton("Thoát", false, 110);
        cancel.DialogResult = DialogResult.Cancel;

        var shell = UiKit.Shell.Create("Khôi phục mật khẩu quản trị Báo cáo ngày HAK", info.Heading, info.Subtitle, 632, cancel);
        var dialog = shell.Form;
        using (dialog)
        {
            var infoCard = UiKit.Card();
            infoCard.Controls.Add(UiKit.CardTitle("Thông tin yêu cầu"));
            infoCard.Controls.Add(UiKit.Facts(new[]
            {
                new[] { "Ứng dụng", info.Application },
                new[] { "Mục đích", info.Purpose },
                new[] { "Tài khoản đích", info.Account },
                new[] { "Mã số thuế", info.Mst },
                new[] { "Mã máy", info.Machine },
            }));
            shell.Stack.Controls.Add(infoCard);

            var bannerOne = new UiKit.Banner();
            var bannerTwo = new UiKit.Banner();

            var stepOne = UiKit.Card();
            stepOne.Controls.Add(UiKit.CardTitle("Bước 1 · Gửi mã yêu cầu cho HAK"));
            stepOne.Controls.Add(UiKit.Wrap("Mã chỉ dùng một lần và có hiệu lực 15 phút. Gửi mã dưới đây cho HAK và giữ cửa sổ này đang mở.", UiKit.Body, UiKit.Muted, 10));
            var request = new TextBox
            {
                Text = requestCode, ReadOnly = true, Multiline = true, ScrollBars = ScrollBars.Vertical, Font = UiKit.Mono,
                AccessibleName = "Mã yêu cầu"
            };
            stepOne.Controls.Add(UiKit.Field(request, 96));
            stepOne.Controls.Add(Row(copy, fresh));
            stepOne.Controls.Add(bannerOne);
            shell.Stack.Controls.Add(stepOne);

            var stepTwo = UiKit.Card();
            stepTwo.Controls.Add(UiKit.CardTitle("Bước 2 · Nhập mã phản hồi HAKRA1"));
            var response = new TextBox
            {
                MaxLength = 4096, Multiline = true, ScrollBars = ScrollBars.Vertical, Font = UiKit.Mono, AccessibleName = "Mã phản hồi"
            };
            stepTwo.Controls.Add(UiKit.Field(response, 96));
            stepTwo.Controls.Add(Row(confirm, importFile));
            stepTwo.Controls.Add(bannerTwo);
            shell.Stack.Controls.Add(stepTwo);

            copy.Click += (sender, args) =>
            {
                try
                {
                    Clipboard.SetText(request.Text);
                    copy.Text = "✓ Đã sao chép";
                    bannerOne.Say("Đã sao chép mã yêu cầu (" + request.Text.Length + " ký tự). Gửi cho HAK.", true);
                }
                catch (ExternalException)
                {
                    request.SelectAll();
                    request.Focus();
                    bannerOne.Say("Bộ nhớ tạm đang bận. Bấm Ctrl+C để sao chép mã.", false);
                }
            };
            fresh.Click += (sender, args) =>
            {
                try
                {
                    request.Text = newRequest();
                    response.Text = "";
                    copy.Text = "Sao chép mã yêu cầu";
                    bannerTwo.Clear();
                    bannerOne.Say("Đã tạo mã yêu cầu mới. Phản hồi của mã cũ không còn dùng được.", true);
                    response.Focus();
                }
                catch (Exception error) { bannerOne.Say(error.Message, false); }
            };
            importFile.Click += (sender, args) =>
            {
                using (var picker = new OpenFileDialog { Filter = "Phản hồi khôi phục HAK (*.hakra1)|*.hakra1|Mọi tệp (*.*)|*.*" })
                {
                    if (picker.ShowDialog(dialog) != DialogResult.OK) return;
                    try
                    {
                        var info2 = new FileInfo(picker.FileName);
                        if (info2.Length <= 0 || info2.Length > 4096) throw new InvalidDataException("Tệp phản hồi không hợp lệ (tối đa 4 KB).");
                        response.Text = File.ReadAllText(picker.FileName).Trim();
                        bannerTwo.Say("Đã nạp tệp. Bấm Xác minh phản hồi.", true);
                    }
                    catch (Exception error) { bannerTwo.Say(error.Message, false); }
                }
            };
            confirm.Click += (sender, args) =>
            {
                try
                {
                    verify(response.Text);
                    dialog.DialogResult = DialogResult.OK;
                }
                catch (Exception error) { bannerTwo.Say(error.Message, false); }
            };
            dialog.Shown += (sender, args) =>
            {
                try { SendMessage(response.Handle, EM_SETCUEBANNER, (IntPtr)1, "HAKRA1.…"); }
                catch (Exception error) when (error is DllNotFoundException || error is EntryPointNotFoundException) { /* chữ gợi ý chỉ là phần trang trí */ }
            };
            dialog.CancelButton = cancel;
            dialog.ActiveControl = response;
            return dialog.ShowDialog() == DialogResult.OK;
        }
    }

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
