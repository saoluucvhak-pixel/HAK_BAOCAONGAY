using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

// Kiểm thử AccountStore v2 (V3.3 §08): migration v1, vai trò, admin cuối, khóa tạm bền, đồng thời, file bị sửa, audit bắt buộc.
internal static class Version2Tests
{
    private static readonly byte[] Context = Encoding.UTF8.GetBytes("com.hakgroup.baocaongay.account-v1");
    private const string Pw = "Windows-QA-password-1", Pw2 = "Second-QA-password-2", Pw3 = "Third-QA-password-3";

    internal static void Run()
    {
        string root = Path.Combine(Path.GetTempPath(), "hak-account-v2-" + Guid.NewGuid().ToString("N"));
        try
        {
            Directory.CreateDirectory(root);
            Migration(Path.Combine(root, "a", "account.hakaccount"));
            Roles(Path.Combine(root, "b", "account.hakaccount"));
            LastAdmin(Path.Combine(root, "c", "account.hakaccount"));
            Lockout(Path.Combine(root, "d", "account.hakaccount"));
            Recovery(Path.Combine(root, "e", "account.hakaccount"));
            ModeRoundTrip(Path.Combine(root, "f", "account.hakaccount"));
            Concurrency(Path.Combine(root, "g", "account.hakaccount"));
            Tampered(Path.Combine(root, "h", "account.hakaccount"));
            AuditRequired(Path.Combine(root, "i", "account.hakaccount"));
            RoleChangeEndsSession(Path.Combine(root, "j", "account.hakaccount"));
            Console.WriteLine("PASS: account store v2 — v1 migration, roles, last admin, persistent lockout, recovery target, mode round trip, concurrency, tampered files, mandatory audit.");
        }
        finally { if (Directory.Exists(root)) Directory.Delete(root, true); }
    }

    private static DateTime start = new DateTime(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc);

    private static byte[] Seal(string json) { return ProtectedData.Protect(Encoding.UTF8.GetBytes(json), Context, DataProtectionScope.CurrentUser); }

    private static void Migration(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        var salt = new byte[16]; new RNGCryptoServiceProvider().GetBytes(salt);
        byte[] hash; using (var kdf = new Rfc2898DeriveBytes(Pw, salt, 600000, HashAlgorithmName.SHA256)) hash = kdf.GetBytes(32);
        string v1 = "{\"Version\":1,\"Enabled\":true,\"Username\":\"LEGACY\",\"Salt\":\"" + Convert.ToBase64String(salt) + "\",\"Hash\":\"" + Convert.ToBase64String(hash) + "\"}";
        byte[] original = Seal(v1);
        File.WriteAllBytes(path, original);

        var store = new AccountStore(path);
        var read = store.Read();
        Ensure(read.Enabled && read.Username == "LEGACY", "v1 must read as account mode with its admin");
        Ensure(File.ReadAllBytes(path).SequenceEqual(original), "Reading must not rewrite the v1 file");
        Reject<UnauthorizedAccessException>(() => store.Authenticate("legacy", "wrong password"));
        var who = store.Authenticate("legacy", Pw);
        Ensure(who.Role == "admin" && who.Username == "LEGACY", "Legacy account becomes admin");
        Ensure(File.Exists(path + ".v1.bak") && File.ReadAllBytes(path + ".v1.bak").SequenceEqual(original), "Original v1 bytes kept as .v1.bak");
        var afterwards = new AccountStore(path).ListUsers();
        Ensure(afterwards.Length == 1 && afterwards[0].UserId == who.UserId, "Migrated user keeps a stable id");
        Ensure(new AccountStore(path).Read().Users[0].Kdf.Alg == "scrypt", "Hash upgraded to scrypt after successful login");
        new AccountStore(path).Authenticate("LEGACY", Pw);
        Reject<UnauthorizedAccessException>(() => new AccountStore(path).Authenticate("legacy", "wrong password"));
    }

    private static void Roles(string path)
    {
        var store = new AccountStore(path);
        store.Enable("Admin", Pw);
        store.AddUser("Nhập Liệu", Pw2, "entry");
        store.AddUser("Xem", Pw3, "view");
        Reject<InvalidOperationException>(() => store.AddUser("NHẬP LIỆU", Pw2, "view"));          // trùng không phân biệt hoa thường
        Reject<InvalidOperationException>(() => store.AddUser("Nhập Liệu", Pw2, "view")); // trùng sau chuẩn hóa Unicode (NFC)
        Reject<ArgumentException>(() => store.AddUser("Khac", Pw2, "root"));
        Reject<ArgumentException>(() => store.AddUser("Khac", "short", "view"));
        Reject<ArgumentException>(() => store.AddUser("   ", Pw2, "view"));
        var users = store.ListUsers();
        Ensure(users.Length == 3, "Three users");
        Ensure(store.Authenticate("xem", Pw3).Role == "view" && store.Authenticate("nhập liệu", Pw2).Role == "entry", "Roles returned by login");
        string raw = Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(path), Context, DataProtectionScope.CurrentUser));
        Ensure(!raw.Contains(Pw) && !raw.Contains(Pw2) && !raw.Contains(Pw3), "No plaintext password inside the protected file either");
        Ensure(raw.Contains("scrypt"), "KDF parameters stored per user");
        Ensure(store.Describe(users.First(u => u.Username == "Xem").UserId).Role == "view", "Describe returns the current role");
        store.SetDisabled("Xem", true);
        Reject<UnauthorizedAccessException>(() => store.Authenticate("xem", Pw3));
        Ensure(store.Describe(users.First(u => u.Username == "Xem").UserId) == null, "Disabled user has no valid session identity");
        store.SetDisabled("Xem", false);
        store.Authenticate("xem", Pw3);
        store.ChangeOwnPassword("xem", Pw3, "Changed-QA-password-4");
        Reject<UnauthorizedAccessException>(() => store.Authenticate("xem", Pw3));
        store.Authenticate("xem", "Changed-QA-password-4");
        Reject<UnauthorizedAccessException>(() => store.ChangeOwnPassword("xem", "wrong password", "Another-QA-password-5"));
        store.DeleteUser("Xem");
        Ensure(store.ListUsers().Length == 2, "User deleted");
    }

    // P0-A1: đổi vai trò phải làm mất hiệu lực phiên cũ (trước đây epoch chỉ gồm salt|hash nên phiên admin cũ vẫn "hợp lệ" sau khi bị hạ quyền).
    private static void RoleChangeEndsSession(string path)
    {
        var store = new AccountStore(path);
        store.Enable("A", Pw);
        store.AddUser("B", Pw2, "admin");
        var a = store.Authenticate("A", Pw);
        var b = store.Authenticate("B", Pw2);
        Ensure(store.SessionValid(a.UserId, a.Epoch) && store.SessionValid(b.UserId, b.Epoch), "Phiên hợp lệ ngay sau đăng nhập");
        store.SetRole("A", "view");
        Ensure(!store.SessionValid(a.UserId, a.Epoch), "Đổi vai trò admin→view làm phiên cũ của A mất hiệu lực");
        Ensure(store.SessionValid(b.UserId, b.Epoch), "Phiên của người dùng khác không bị ảnh hưởng");
        var a2 = store.Authenticate("A", Pw);
        Ensure(a2.Role == "view" && store.SessionValid(a2.UserId, a2.Epoch) && a2.Epoch != a.Epoch, "Đăng nhập lại có vai trò mới và epoch mới");
        store.SetRole("A", "entry");
        Ensure(!store.SessionValid(a2.UserId, a2.Epoch), "Mỗi lần đổi vai trò đều đổi epoch");
    }

    private static void LastAdmin(string path)
    {
        var store = new AccountStore(path);
        store.Enable("A", Pw);
        Reject<AccountStore.LastAdminProtectedException>(() => store.SetRole("A", "entry"));
        Reject<AccountStore.LastAdminProtectedException>(() => store.SetDisabled("A", true));
        Reject<AccountStore.LastAdminProtectedException>(() => store.DeleteUser("A"));
        store.AddUser("B", Pw2, "admin");
        store.SetRole("A", "view");                          // còn B nên được phép
        Reject<AccountStore.LastAdminProtectedException>(() => store.DeleteUser("B"));
        Reject<AccountStore.LastAdminProtectedException>(() => store.SetDisabled("B", true));
        Reject<AccountStore.LastAdminProtectedException>(() => store.SetRole("B", "entry"));
        Ensure(new AccountStore(path).ListUsers().Count(u => u.Role == "admin") == 1, "State unchanged after refusals");
        store.SetRole("A", "admin");
        store.SetDisabled("B", true);                        // A là admin hoạt động, B có thể bị vô hiệu
        Reject<AccountStore.LastAdminProtectedException>(() => store.SetRole("A", "view"));
        // Hai tiến trình cùng cố hạ quyền hai admin: không bao giờ được phép để lại 0 admin.
        store.SetDisabled("B", false);
        var errors = new List<Exception>();
        var t1 = new Thread(() => Try(() => new AccountStore(path).SetRole("A", "view"), errors));
        var t2 = new Thread(() => Try(() => new AccountStore(path).SetRole("B", "view"), errors));
        t1.Start(); t2.Start(); t1.Join(); t2.Join();
        Ensure(new AccountStore(path).ListUsers().Count(u => u.Role == "admin" && !u.Disabled) == 1, "Exactly one admin survives concurrent demotion");
        Ensure(errors.Count == 1 && errors[0] is AccountStore.LastAdminProtectedException, "The losing request is refused");
    }

    private static void Lockout(string path)
    {
        DateTime now = start;
        Func<DateTime> clock = () => now;
        var store = new AccountStore(path, null, clock);
        store.Enable("Lock", Pw);
        for (int i = 0; i < 4; i++) Reject<UnauthorizedAccessException>(() => store.Authenticate("lock", "wrong password " + i));
        store.Authenticate("lock", Pw);                                   // đúng mật khẩu xóa bộ đếm
        for (int i = 0; i < 4; i++) Reject<UnauthorizedAccessException>(() => store.Authenticate("lock", "wrong password " + i));
        store.Authenticate("lock", Pw);
        for (int i = 0; i < AccountStore.MaxFailures; i++) Reject<UnauthorizedAccessException>(() => store.Authenticate("lock", "wrong password"));
        try { new AccountStore(path, null, clock).Authenticate("lock", Pw); throw new InvalidOperationException("Locked account must refuse even the right password"); }
        catch (UnauthorizedAccessException error) { Ensure(error.Message.Contains("tạm khóa"), "Lockout message"); }
        Ensure(new AccountStore(path, null, clock).ListUsers()[0].Locked, "Lockout persists across process restarts");
        now = start.AddMinutes(AccountStore.LockMinutes - 1);
        Reject<UnauthorizedAccessException>(() => new AccountStore(path, null, clock).Authenticate("lock", Pw));
        now = start.AddMinutes(AccountStore.LockMinutes + 1);
        new AccountStore(path, null, clock).Authenticate("lock", Pw);
        Ensure(!new AccountStore(path, null, clock).ListUsers()[0].Locked, "Lock expires");
        // Dò tên tài khoản không tồn tại: bị chặn theo hồ sơ nhưng tài khoản thật vẫn đăng nhập được.
        for (int i = 0; i < AccountStore.MaxFailures * 2; i++) Reject<UnauthorizedAccessException>(() => store.Authenticate("nobody" + i, "wrong password"));
        try { store.Authenticate("nobody-else", "wrong password"); throw new InvalidOperationException("Expected throttle"); }
        catch (UnauthorizedAccessException error) { Ensure(error.Message.Contains("tạm khóa"), "Unknown-name throttle"); }
        store.Authenticate("lock", Pw);
    }

    private static void Recovery(string path)
    {
        var store = new AccountStore(path);
        store.Enable("Admin1", Pw);
        store.AddUser("Admin2", Pw2, "admin");
        store.AddUser("Entry", Pw3, "entry");
        for (int i = 0; i < AccountStore.MaxFailures; i++) Reject<UnauthorizedAccessException>(() => store.Authenticate("admin1", "wrong password"));
        Ensure(store.ListUsers().First(u => u.Username == "Admin1").Locked, "Admin1 locked before recovery");
        Reject<InvalidOperationException>(() => store.ResolveRecoveryTarget(""));            // nhiều admin: phải chỉ rõ
        Reject<InvalidOperationException>(() => store.ResolveRecoveryTarget("entry"));       // không phải admin
        Reject<InvalidOperationException>(() => store.ResolveRecoveryTarget("khong-co"));
        Ensure(store.ResolveRecoveryTarget("ADMIN1") == "Admin1", "Canonical username returned");
        Reject<InvalidOperationException>(() => store.ResetPassword("Entry", "New-QA-password-6"));
        Reject<ArgumentException>(() => store.ResetPassword("Admin1", "short"));
        store.ResetPassword("Admin1", "New-QA-password-6");
        store.Authenticate("admin1", "New-QA-password-6");                                    // khóa tạm của tài khoản đích đã xóa
        Reject<UnauthorizedAccessException>(() => store.Authenticate("admin1", Pw));
        store.Authenticate("admin2", Pw2);                                                    // tài khoản khác không đổi
        store.Authenticate("entry", Pw3);
        Ensure(store.ListUsers().First(u => u.Username == "Admin1").Role == "admin", "Role kept");
        store.SetDisabled("Admin2", true);
        Ensure(store.ResolveRecoveryTarget("") == "Admin1", "Single active admin is the implicit target");
    }

    private static void ModeRoundTrip(string path)
    {
        var store = new AccountStore(path);
        store.InitializeDirect();
        Reject<InvalidOperationException>(() => store.AddUser("X", Pw, "view"));             // chưa ở chế độ tài khoản
        Reject<InvalidOperationException>(() => store.Authenticate("x", Pw));
        store.Enable("Boss", Pw);
        store.AddUser("Staff", Pw2, "entry");
        Reject<UnauthorizedAccessException>(() => store.Disable("Staff", Pw2));              // chỉ admin được tắt
        Reject<UnauthorizedAccessException>(() => store.Disable("Boss", "wrong password"));
        store.Disable("Boss", Pw);
        Ensure(!store.Read().Enabled && store.ListUsers().Length == 2, "Accounts preserved (inactive) when login is turned off");
        Reject<InvalidOperationException>(() => store.Authenticate("boss", Pw));
        Reject<UnauthorizedAccessException>(() => store.Enable("Boss", "wrong password"));   // bật lại không đặt đè mật khẩu cũ
        Reject<UnauthorizedAccessException>(() => store.Enable("Staff", Pw2));               // không phải admin
        Ensure(!store.Read().Enabled, "Failed enable leaves single-user mode");
        store.Enable("boss", Pw);
        Ensure(store.Read().Enabled && store.ListUsers().Length == 2, "Re-enabling keeps existing accounts");
        store.Authenticate("staff", Pw2);
    }

    private static void Concurrency(string path)
    {
        new AccountStore(path).Enable("Root", Pw);
        var errors = new List<Exception>();
        var threads = Enumerable.Range(0, 8).Select(i => new Thread(() => Try(() => new AccountStore(path).AddUser("User" + i, Pw2, "entry"), errors))).ToList();
        threads.ForEach(t => t.Start());
        threads.ForEach(t => t.Join());
        Ensure(errors.Count == 0, "Concurrent adds must not fail: " + string.Join("; ", errors.Select(e => e.Message)));
        Ensure(new AccountStore(path).ListUsers().Length == 9, "No lost update between processes");
        var again = new List<Exception>();
        var racers = Enumerable.Range(0, 4).Select(i => new Thread(() => Try(() => new AccountStore(path).AddUser("Same", Pw2, "view"), again))).ToList();
        racers.ForEach(t => t.Start());
        racers.ForEach(t => t.Join());
        Ensure(again.Count == 3 && new AccountStore(path).ListUsers().Count(u => u.Username == "Same") == 1, "Exactly one concurrent add of the same name wins");
    }

    private static void Tampered(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        string user = "{\"UserId\":\"u1\",\"Username\":\"A\",\"Role\":\"admin\",\"Salt\":\"" + Convert.ToBase64String(new byte[16]) + "\",\"Hash\":\"" +
            Convert.ToBase64String(new byte[32]) + "\",\"Kdf\":{0},\"Disabled\":false,\"CreatedAt\":\"x\",\"FailedCount\":0,\"LockedUntil\":null}";
        Func<string, string> state = kdf => "{\"Version\":2,\"Mode\":\"account\",\"Users\":[" + user.Replace("{0}", kdf) + "],\"ProfileFailures\":0,\"ProfileLockedUntil\":null}";
        string good = "{\"Alg\":\"scrypt\",\"N\":32768,\"R\":8,\"P\":1,\"Iterations\":0}";
        File.WriteAllBytes(path, Seal(state(good)));
        Ensure(new AccountStore(path).Read().Users.Count == 1, "Well-formed v2 file reads");
        foreach (string bad in new[] {
            "{\"Alg\":\"scrypt\",\"N\":1073741824,\"R\":8,\"P\":1,\"Iterations\":0}",   // cạn bộ nhớ
            "{\"Alg\":\"scrypt\",\"N\":32768,\"R\":1000,\"P\":1,\"Iterations\":0}",
            "{\"Alg\":\"scrypt\",\"N\":30000,\"R\":8,\"P\":1,\"Iterations\":0}",         // không phải lũy thừa của 2
            "{\"Alg\":\"pbkdf2-sha256\",\"N\":0,\"R\":0,\"P\":0,\"Iterations\":2000000000}",
            "{\"Alg\":\"md5\",\"N\":0,\"R\":0,\"P\":0,\"Iterations\":1}" })
        {
            File.WriteAllBytes(path, Seal(state(bad)));
            Reject<InvalidDataException>(() => new AccountStore(path).Read());
        }
        File.WriteAllBytes(path, Seal("{\"Version\":2,\"Mode\":\"account\",\"Users\":[],\"ProfileFailures\":0}"));   // chế độ tài khoản mà không có admin
        Reject<InvalidDataException>(() => new AccountStore(path).Read());
        File.WriteAllBytes(path, Seal("{\"Version\":9}"));
        Reject<InvalidDataException>(() => new AccountStore(path).Read());
        File.WriteAllBytes(path, Seal("{not json"));
        Reject<InvalidDataException>(() => new AccountStore(path).Read());
        File.WriteAllBytes(path, Seal(state(good).Replace(Convert.ToBase64String(new byte[16]), "***")));
        Reject<InvalidDataException>(() => new AccountStore(path).Read());
    }

    private static void AuditRequired(string path)
    {
        string audit = Path.Combine(Path.GetDirectoryName(path), "auth-audit.log");
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        var store = new AccountStore(path, audit);
        store.Enable("Root", Pw);
        store.AddUser("Eve", Pw2, "entry");
        store.SetRole("Eve", "view");
        store.SetDisabled("Eve", true);
        store.DeleteUser("Eve");
        string text = File.ReadAllText(audit);
        foreach (string name in new[] { "AUTH_MODE_CHANGED", "USER_ADDED", "ROLE_CHANGED", "USER_DISABLED", "USER_DELETED" }) Ensure(text.Contains(name), "Audit has " + name);
        Ensure(!text.Contains(Pw) && !text.Contains(Pw2), "No password in audit");
        // Không ghi được audit (đường dẫn là thư mục) → thay đổi không được commit.
        string blocked = Path.Combine(Path.GetDirectoryName(path), "blocked-audit");
        Directory.CreateDirectory(blocked);
        var strict = new AccountStore(path, blocked);
        Reject<IOException>(() => strict.AddUser("Mallory", Pw3, "admin"));
        Ensure(new AccountStore(path).ListUsers().All(u => u.Username != "Mallory"), "Change not committed when audit cannot be written");
    }

    private static void Try(Action action, List<Exception> errors)
    {
        try { action(); }
        catch (Exception error) { lock (errors) errors.Add(error); }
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
