using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;

// Thay thế tệp trạng thái bằng MỘT lệnh hệ thống (MoveFileEx REPLACE_EXISTING | WRITE_THROUGH).
// Lý do: File.Replace (ReplaceFile) nhiều bước; bị kill giữa chừng thì tệp đích có thể MẤT (chỉ còn "<tên>~RFxxxx.TMP"), CI TC-63 đã bắt được
// (account.hakaccount biến mất). Với trạng thái bảo mật (tài khoản, đồng hồ, sổ khôi phục, giấy phép) tệp mất = mất bảo vệ, nên phải dùng một lệnh đổi tên-thay thế duy nhất.
internal static class AtomicFile
{
    private const int MOVEFILE_REPLACE_EXISTING = 0x1;
    private const int MOVEFILE_WRITE_THROUGH = 0x8;

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool MoveFileEx(string existing, string target, int flags);

    /// <summary>Đặt <paramref name="source"/> thành <paramref name="destination"/>: hoặc giữ nguyên bản cũ, hoặc đã là bản mới; không bao giờ để mất tệp đích.</summary>
    internal static void ReplaceOrMove(string source, string destination)
    {
        if (!MoveFileEx(source, destination, MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH))
            throw new IOException("Không thay thế được tệp " + destination + ": " + new Win32Exception(Marshal.GetLastWin32Error()).Message);
    }
}
