using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

// TC-63: sập tiến trình giữa lúc di chuyển tài khoản v1 -> v2 và giữa lúc ghi bộ đếm khóa tạm. Tiến trình con THẬT bị Process.Kill ở nhiều thời điểm khác nhau
// (khoảng trước/trong/sau lần ghi), rồi kiểm tra bất biến trên tệp còn lại: đọc được (không hỏng nửa chừng), không nhân đôi tài khoản/thông tin đăng nhập,
// bộ đếm khóa tạm không tự giảm/reset, bản v1 gốc không bị đổi, và chạy lại (replay) thao tác trên tệp còn lại vẫn đúng.
// Giới hạn: Process.Kill không chọn được đúng lệnh hệ thống đang chạy, nên đây là kiểm thử lặp theo thời gian (nhiều điểm), không phải chèn lỗi từng dòng.
internal static class CrashReplayTests
{
    private static readonly byte[] Context = Encoding.UTF8.GetBytes("com.hakgroup.baocaongay.account-v1");
    private const string Pw = "Crash-QA-password-1";

    internal static void Run()
    {
        string root = Path.Combine(Path.GetTempPath(), "hak-account-crash-" + Guid.NewGuid().ToString("N"));
        try
        {
            Directory.CreateDirectory(root);
            int stillV1 = 0, migrated = 0;
            MigrationCrashes(Path.Combine(root, "m", "account.hakaccount"), out stillV1, out migrated);
            LockoutCrashes(Path.Combine(root, "l", "account.hakaccount"));
            AtomicReplace(Path.Combine(root, "a"));
            Console.WriteLine("PASS: account store crash replay — kill giữa migration v1->v2 (" + stillV1 + " lần còn v1, " + migrated + " lần đã v2) và giữa ghi bộ đếm khóa tạm: không hỏng tệp, không nhân đôi tài khoản, không tự reset khóa, replay an toàn.");
        }
        finally { try { if (Directory.Exists(root)) Directory.Delete(root, true); } catch (IOException) { } }
    }

    // Chế độ tiến trình con (được gọi từ Program.Main khi có tham số): chạy vô hạn hoặc một lần rồi thoát, bị cha kill.
    internal static int Child(string mode, string path)
    {
        if (mode == "migrate")
        {
            new AccountStore(path).Authenticate("legacy", Pw);
            return 0;
        }
        if (mode == "lockout")
        {
            for (;;)
            {
                try { new AccountStore(path).Authenticate("lock", "wrong password"); }
                catch (UnauthorizedAccessException) { }
            }
        }
        return 2;
    }

    private static Process Start(string mode, string path)
    {
        var info = new ProcessStartInfo(Assembly.GetEntryAssembly().Location, "crash-child " + mode + " \"" + path + "\"") { UseShellExecute = false, CreateNoWindow = true };
        return Process.Start(info);
    }

    private static void KillAfter(Process child, int milliseconds)
    {
        if (!child.WaitForExit(milliseconds))
        {
            try { child.Kill(); } catch (InvalidOperationException) { /* đã tự thoát */ }
        }
        child.WaitForExit();
        child.Dispose();
    }

    private static byte[] Seal(string json) { return ProtectedData.Protect(Encoding.UTF8.GetBytes(json), Context, DataProtectionScope.CurrentUser); }

    private static void MigrationCrashes(string path, out int stillV1, out int migrated)
    {
        stillV1 = 0; migrated = 0;
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        var salt = new byte[16]; new RNGCryptoServiceProvider().GetBytes(salt);
        byte[] hash; using (var kdf = new Rfc2898DeriveBytes(Pw, salt, 600000, HashAlgorithmName.SHA256)) hash = kdf.GetBytes(32);
        byte[] original = Seal("{\"Version\":1,\"Enabled\":true,\"Username\":\"LEGACY\",\"Salt\":\"" + Convert.ToBase64String(salt) + "\",\"Hash\":\"" + Convert.ToBase64String(hash) + "\"}");
        for (int i = 0; i < 24; i++)
        {
            string label = "migration crash #" + i + ": ";
            foreach (string leftover in Directory.GetFiles(Path.GetDirectoryName(path))) File.Delete(leftover);
            File.WriteAllBytes(path, original);
            KillAfter(Start("migrate", path), 40 + i * 30);

            var state = new AccountStore(path).Read();
            Ensure(state != null && state.Mode == "account", label + "tệp còn lại đọc được ở chế độ tài khoản");
            Ensure(state.Users.Count == 1 && state.Users[0].Username == "LEGACY" && state.Users[0].Role == AccountStore.RoleAdmin, label + "đúng một quản trị LEGACY, không nhân đôi thông tin đăng nhập");
            if (File.Exists(path + ".v1.bak")) Ensure(File.ReadAllBytes(path + ".v1.bak").SequenceEqual(original), label + "bản v1 gốc giữ nguyên byte");
            if (File.ReadAllBytes(path).SequenceEqual(original)) stillV1++; else migrated++;

            // Replay: chạy lại đăng nhập trên tệp còn lại (chưa/đã di chuyển) vẫn đúng, sai mật khẩu vẫn bị từ chối, không sinh thêm tài khoản.
            Reject<UnauthorizedAccessException>(() => new AccountStore(path).Authenticate("legacy", "wrong password"));
            new AccountStore(path).Authenticate("legacy", Pw);
            var after = new AccountStore(path).ListUsers();
            Ensure(after.Length == 1 && !after[0].Locked, label + "sau replay vẫn một tài khoản");
            Ensure(File.Exists(path + ".v1.bak") && File.ReadAllBytes(path + ".v1.bak").SequenceEqual(original), label + "sau replay vẫn giữ bản v1 gốc");
        }
    }

    private static void LockoutCrashes(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        new AccountStore(path).Enable("Lock", Pw);
        string userId = new AccountStore(path).Read().Users[0].UserId;
        int previous = 0;
        for (int i = 0; i < 10; i++)
        {
            string label = "lockout crash #" + i + ": ";
            KillAfter(Start("lockout", path), 200 + i * 130);

            var state = new AccountStore(path).Read();
            Ensure(state != null && state.Users.Count == 1 && state.Users[0].UserId == userId, label + "đúng một tài khoản, cùng UserId (không nhân đôi/thay thế) — thực tế: " + (state == null ? "tệp không đọc được/không tồn tại (null); tệp tồn tại=" + File.Exists(path) : "số tài khoản=" + state.Users.Count + ", cùng UserId=" + (state.Users.Count > 0 && state.Users[0].UserId == userId)) + "; tệp trong thư mục: " + string.Join(",", Directory.GetFiles(Path.GetDirectoryName(path)).Select(Path.GetFileName)));
            var user = state.Users[0];
            bool locked = !string.IsNullOrEmpty(user.LockedUntil);
            int progress = (locked ? 1000 : 0) + user.FailedCount;
            // Chỉ có lần đăng nhập sai nên bộ đếm chỉ tăng: sập tiến trình không được làm giảm/xóa bộ đếm hay mở khóa.
            Ensure(progress >= previous, label + "bộ đếm khóa tạm không giảm (trước " + previous + ", sau " + progress + ")");
            previous = progress;
            if (locked) Reject<UnauthorizedAccessException>(() => new AccountStore(path).Authenticate("lock", Pw));   // đã khóa thì đúng mật khẩu cũng bị từ chối
        }
        // Replay: sau chuỗi sập, các lần sai tiếp theo dẫn tới khóa; khóa tồn tại qua tiến trình mới và chặn cả mật khẩu đúng.
        for (int i = 0; i < AccountStore.MaxFailures + 1; i++) Reject<UnauthorizedAccessException>(() => new AccountStore(path).Authenticate("lock", "wrong password"));
        Ensure(new AccountStore(path).ListUsers()[0].Locked, "sau replay tài khoản bị khóa tạm");
        Reject<UnauthorizedAccessException>(() => new AccountStore(path).Authenticate("lock", Pw));
        Ensure(new AccountStore(path).ListUsers().Length == 1, "sau replay vẫn một tài khoản");
    }

    // Thay thế tệp bằng một lệnh hệ thống: có/không có tệp đích; không để lại tệp phụ (không có "~RF*.TMP") và không bao giờ mất tệp đích.
    private static void AtomicReplace(string dir)
    {
        Directory.CreateDirectory(dir);
        string target = Path.Combine(dir, "state.bin");
        string first = Path.Combine(dir, "first.tmp"), second = Path.Combine(dir, "second.tmp");
        File.WriteAllBytes(first, new byte[] { 1 });
        AtomicFile.ReplaceOrMove(first, target);   // chưa có đích: chuyển
        Ensure(File.ReadAllBytes(target).SequenceEqual(new byte[] { 1 }) && !File.Exists(first), "AtomicFile: chưa có đích thì chuyển đúng nội dung");
        File.WriteAllBytes(second, new byte[] { 2, 2 });
        AtomicFile.ReplaceOrMove(second, target);  // đã có đích: thay thế
        Ensure(File.ReadAllBytes(target).SequenceEqual(new byte[] { 2, 2 }) && !File.Exists(second), "AtomicFile: đã có đích thì thay thế đúng nội dung");
        Ensure(Directory.GetFiles(dir).Select(Path.GetFileName).SequenceEqual(new[] { "state.bin" }), "AtomicFile: không để lại tệp phụ (~RF*.TMP): " + string.Join(",", Directory.GetFiles(dir).Select(Path.GetFileName)));
        Reject<IOException>(() => AtomicFile.ReplaceOrMove(Path.Combine(dir, "khong-ton-tai.tmp"), target));   // nguồn thiếu: lỗi rõ, đích còn nguyên
        Ensure(File.ReadAllBytes(target).SequenceEqual(new byte[] { 2, 2 }), "AtomicFile: lỗi thì đích còn nguyên");
        // Đích đang bị khóa (tiến trình khác đang mở không chia sẻ): thay thế thất bại rõ ràng, đích giữ NGUYÊN nội dung (không rỗng, không mất), nguồn còn để thử lại.
        string third = Path.Combine(dir, "third.tmp");
        File.WriteAllBytes(third, new byte[] { 3, 3, 3 });
        using (new FileStream(target, FileMode.Open, FileAccess.Read, FileShare.None))
        {
            Reject<IOException>(() => AtomicFile.ReplaceOrMove(third, target));
        }
        Ensure(File.Exists(third), "AtomicFile: đích bị khóa thì nguồn còn nguyên để thử lại");
        Ensure(File.ReadAllBytes(target).SequenceEqual(new byte[] { 2, 2 }), "AtomicFile: đích bị khóa thì giữ nguyên nội dung cũ, không rỗng/không mất");
        // Đích chỉ-đọc (thiếu quyền ghi): lỗi rõ, đích còn nguyên; bỏ cờ chỉ-đọc rồi thay thế thành công.
        File.SetAttributes(target, FileAttributes.ReadOnly);
        try { Reject<IOException>(() => AtomicFile.ReplaceOrMove(third, target)); }
        finally { File.SetAttributes(target, FileAttributes.Normal); }
        Ensure(File.ReadAllBytes(target).SequenceEqual(new byte[] { 2, 2 }), "AtomicFile: đích chỉ-đọc giữ nguyên nội dung cũ");
        AtomicFile.ReplaceOrMove(third, target);   // thử lại sau khi hết khóa/hết chỉ-đọc
        Ensure(File.ReadAllBytes(target).SequenceEqual(new byte[] { 3, 3, 3 }) && !File.Exists(third), "AtomicFile: thử lại thành công sau khi hết khóa");
    }

    private static void Ensure(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    private static void Reject<T>(Action operation) where T : Exception
    {
        try { operation(); }
        catch (T) { return; }
        catch (Exception other) { throw new InvalidOperationException("Expected " + typeof(T).Name + " but got " + other.GetType().Name + ": " + other.Message); }
        throw new InvalidOperationException("Expected " + typeof(T).Name);
    }
}
