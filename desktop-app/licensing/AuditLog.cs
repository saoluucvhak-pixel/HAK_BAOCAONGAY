using System;
using System.IO;
using System.Text;

// Nhật ký sự kiện tài khoản (một dòng cho mỗi sự kiện): giờ UTC, tên sự kiện, tên tài khoản và chi tiết.
// Không ghi mật khẩu hay mã phản hồi. Ký tự điều khiển (xuống dòng...) bị thay để không giả được dòng nhật ký.
internal static class AuditLog
{
    private const int MaxFieldLength = 200;

    internal static void Append(string path, string eventName, string username, string detail)
    {
        string line = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'") + " " + Clean(eventName) +
            " user=" + Clean(username) + " " + Clean(detail);
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        File.AppendAllText(path, line + "\r\n", new UTF8Encoding(false));
    }

    private static string Clean(string value)
    {
        var text = new StringBuilder();
        foreach (char c in (value ?? "").Trim())
        {
            if (text.Length >= MaxFieldLength) break;
            text.Append(char.IsControl(c) ? '_' : c);
        }
        return text.ToString();
    }
}
