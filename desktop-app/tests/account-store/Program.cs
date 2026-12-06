using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

internal static class Program
{
    private static int Main(string[] args)
    {
        // Tiến trình con của CrashReplayTests (TC-63): chạy rồi bị tiến trình cha kill giữa chừng.
        if (args.Length == 3 && args[0] == "crash-child")
        {
            try { return CrashReplayTests.Child(args[1], args[2]); }
            catch (Exception) { return 3; }
        }
        string directory = Path.Combine(Path.GetTempPath(), "hak-account-test-" + Guid.NewGuid().ToString("N"));
        string path = Path.Combine(directory, "account.hakaccount");
        const string password = "Windows-QA-password";
        try
        {
            var accounts = new AccountStore(path);
            Ensure(accounts.Read() == null, "New install must offer mode selection");
            accounts.InitializeDirect();
            Ensure(!new AccountStore(path).Read().Enabled, "Skip persists direct access");
            Reject<ArgumentException>(() => accounts.Enable("HAK", "short"));
            accounts.Enable("HAK", password);
            Ensure(!Encoding.UTF8.GetString(File.ReadAllBytes(path)).Contains(password), "Plaintext password on disk");

            var reopened = new AccountStore(path);
            Ensure(reopened.Read().Enabled, "Account must survive reopening");
            reopened.Verify("hak", password);
            Reject<InvalidOperationException>(() => reopened.InitializeDirect());
            Reject<UnauthorizedAccessException>(() => reopened.Verify("HAK", "wrong password"));
            Reject<UnauthorizedAccessException>(() => reopened.Disable("other", password));
            Ensure(new AccountStore(path).Read().Enabled, "Invalid disable must leave login enabled");
            reopened.Disable("HAK", password);
            Ensure(!new AccountStore(path).Read().Enabled, "Valid disable must restore direct access");

            // Quên mật khẩu: đặt lại bằng giấy phép giữ nguyên tên tài khoản, đổi mật khẩu, và ghi nhật ký.
            const string newPassword = "New-Windows-QA-pass";
            Reject<InvalidOperationException>(() => new AccountStore(path).ResetPassword(newPassword));
            reopened.Enable("HAK", password);
            Reject<ArgumentException>(() => reopened.ResetPassword("short"));
            Reject<ArgumentException>(() => reopened.ResetPassword(new string('x', 129)));
            Reject<UnauthorizedAccessException>(() => reopened.Verify("HAK", newPassword));
            reopened.ResetPassword(newPassword);
            var afterReset = new AccountStore(path);
            Ensure(afterReset.Read().Enabled && afterReset.Read().Username == "HAK", "Reset must keep the account and its name");
            afterReset.Verify("hak", newPassword);
            Reject<UnauthorizedAccessException>(() => afterReset.Verify("HAK", password));
            Ensure(!Encoding.UTF8.GetString(File.ReadAllBytes(path)).Contains(newPassword), "Plaintext new password on disk");
            afterReset.Disable("HAK", newPassword);

            string audit = Path.Combine(directory, "logs", "auth-audit.log");
            AuditLog.Append(audit, "AUTH_RESET_BY_LICENSE", "HAK", "request=0123456789ab");
            AuditLog.Append(audit, "AUTH_RESET_BY_LICENSE", "evil\r\nFAKE_EVENT user=x", "request=ba9876543210");
            string[] lines = File.ReadAllLines(audit, Encoding.UTF8);
            Ensure(lines.Length == 2, "One line per event, even with line breaks in the user name");
            Ensure(lines[0].Contains("AUTH_RESET_BY_LICENSE") && lines[0].Contains("user=HAK") && lines[0].Contains("request=0123456789ab"), "Audit line content");
            Ensure(!File.ReadAllText(audit).Contains(password) && !File.ReadAllText(audit).Contains(newPassword), "No password in the log");
            Ensure(lines[1].StartsWith("20") && lines[1].Contains("Z AUTH_RESET_BY_LICENSE"), "UTC timestamp then event name");

            File.WriteAllBytes(path, new byte[] { 1, 2, 3 });
            // Tệp không giải mã được: báo lỗi có hướng dẫn (InvalidDataException), không để lộ CryptographicException thô.
            try { reopened.Read(); throw new InvalidOperationException("Expected InvalidDataException"); }
            catch (InvalidDataException error) { Ensure(error.Message.Contains("Không đọc được tệp tài khoản"), "Corrupted state message is actionable"); }
            Console.WriteLine("PASS: setup mode, credentials, protected storage, authenticated disable, license password reset, audit log and corrupted state.");
            Version2Tests.Run();
            ClockGuardTests.Run();
            CrashReplayTests.Run();
            return 0;
        }
        finally { if (Directory.Exists(directory)) Directory.Delete(directory, true); }
    }

    private static void Ensure(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    private static void Reject<T>(Action operation) where T : Exception
    {
        try { operation(); }
        catch (T) { return; }
        throw new InvalidOperationException("Expected " + typeof(T).Name);
    }
}
