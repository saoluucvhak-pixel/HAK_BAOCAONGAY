using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Org.BouncyCastle.Crypto.Generators;

// Kho tài khoản theo hồ sơ công ty (HAK Group V3.3 §08). File được bảo vệ bằng DPAPI (người dùng Windows hiện tại).
//  - Schema v2: Mode (direct | account), Users[] (userId, username, role admin|entry|view, salt, hash, kdf, disabled, createdAt, lockout).
//  - KDF scrypt (BouncyCastle) với tham số lưu theo từng tài khoản; hash PBKDF2 cũ (v1) vẫn đăng nhập được và được băm lại
//    bằng scrypt sau lần đăng nhập thành công. File v1 được giữ nguyên thành "<tên>.v1.bak" trước lần ghi v2 đầu tiên.
//  - Khóa tạm bền theo tài khoản: sai 5 lần liên tiếp → khóa 15 phút; đếm lưu trong file nên mở lại app không xóa được.
//  - Admin hoạt động cuối cùng không được vô hiệu, xóa, hạ quyền (LAST_ADMIN_PROTECTED). Mọi thay đổi chạy trong khóa Mutex
//    và đọc-sửa-ghi atomic để hai tiến trình không ghi đè nhau.
//  - Thay đổi quản trị ghi audit TRƯỚC khi commit: ghi không được thì không đổi.
internal sealed class AccountStore
{
    internal const string RoleAdmin = "admin", RoleEntry = "entry", RoleView = "view";
    internal const int MaxFailures = 5;
    internal const int LockMinutes = 15;
    internal const int MaxUsers = 50;
    private const int MaxFileBytes = 131072;
    private const int ScryptN = 32768, ScryptR = 8, ScryptP = 1, KeyBytes = 32;
    private static readonly byte[] Context = Encoding.UTF8.GetBytes("com.hakgroup.baocaongay.account-v1"); // giữ nguyên để đọc được file cũ
    private static readonly HashSet<string> Roles = new HashSet<string> { RoleAdmin, RoleEntry, RoleView };

    private readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = MaxFileBytes * 2 };
    private readonly string path;
    private readonly string auditPath;
    private readonly Func<DateTime> utcNow;

    internal AccountStore(string path, string auditPath = null, Func<DateTime> utcNow = null)
    {
        this.path = path;
        this.auditPath = auditPath;
        this.utcNow = utcNow ?? (() => DateTime.UtcNow);
    }

    // ---------- Kiểu dữ liệu ----------

    public sealed class KdfParams
    {
        public string Alg { get; set; }       // "scrypt" | "pbkdf2-sha256" (chỉ để đọc hash cũ)
        public int N { get; set; }
        public int R { get; set; }
        public int P { get; set; }
        public int Iterations { get; set; }
    }

    public sealed class User
    {
        public string UserId { get; set; }
        public string Username { get; set; }
        public string Role { get; set; }
        public string Salt { get; set; }
        public string Hash { get; set; }
        public KdfParams Kdf { get; set; }
        public bool Disabled { get; set; }
        public string CreatedAt { get; set; }
        public int FailedCount { get; set; }
        public string LockedUntil { get; set; }
    }

    public sealed class State
    {
        public int Version { get; set; }
        public string Mode { get; set; }
        public List<User> Users { get; set; }
        public int ProfileFailures { get; set; }      // sai tên tài khoản không tồn tại (chống dò tên)
        public string ProfileLockedUntil { get; set; }

        // Tương thích API cũ (v1): Enabled / Username = tài khoản quản trị đầu tiên còn hoạt động.
        [ScriptIgnore] public bool Enabled { get { return Mode == "account"; } }
        [ScriptIgnore]
        public string Username
        {
            get
            {
                var first = (Users ?? new List<User>()).FirstOrDefault(u => u.Role == RoleAdmin && !u.Disabled);
                return first == null ? null : first.Username;
            }
        }
    }

    public sealed class Probe { public int Version { get; set; } }

    public sealed class LegacyState
    {
        public int Version { get; set; }
        public bool Enabled { get; set; }
        public string Username { get; set; }
        public string Salt { get; set; }
        public string Hash { get; set; }
    }

    internal sealed class Identity
    {
        public string UserId { get; set; }
        public string Username { get; set; }
        public string Role { get; set; }
        /// <summary>Dấu thế hệ thông tin đăng nhập (không phải bí mật): đổi khi mật khẩu bị đổi/đặt lại, để thu hồi phiên cũ.</summary>
        public string Epoch { get; set; }
    }

    internal sealed class UserInfo
    {
        public string UserId { get; set; }
        public string Username { get; set; }
        public string Role { get; set; }
        public bool Disabled { get; set; }
        public bool Locked { get; set; }
    }

    private sealed class Outcome
    {
        public Identity Identity;
        public string Error;
    }

    internal sealed class LastAdminProtectedException : InvalidOperationException
    {
        internal LastAdminProtectedException()
            : base("Không thể thực hiện: đây là quản trị viên hoạt động cuối cùng. Hãy tạo hoặc kích hoạt quản trị viên khác trước (LAST_ADMIN_PROTECTED).") { }
        public string Code { get { return "LAST_ADMIN_PROTECTED"; } }
    }

    // ---------- Đọc ----------

    internal State Read()
    {
        bool legacy;
        return Load(out legacy);
    }

    private State Load(out bool legacy)
    {
        legacy = false;
        byte[] data;
        try { data = File.ReadAllBytes(path); }
        catch (FileNotFoundException) { return null; }
        catch (DirectoryNotFoundException) { return null; }
        if (data.Length == 0 || data.Length > MaxFileBytes) throw InvalidState();

        byte[] plain;
        try { plain = ProtectedData.Unprotect(data, Context, DataProtectionScope.CurrentUser); }
        catch (CryptographicException)
        {
            // Windows không giải mã được (đổi tài khoản/mật khẩu Windows bằng quản trị viên, chép file sang máy khác).
            throw new InvalidDataException("Không đọc được tệp tài khoản đăng nhập trên tài khoản Windows này (" + path +
                "). Nếu bạn là người quản trị: đóng ứng dụng, đổi tên hoặc xóa tệp này rồi mở lại để chọn chế độ đăng nhập mới. Dữ liệu báo cáo không bị ảnh hưởng.");
        }
        string text = Encoding.UTF8.GetString(plain);
        Array.Clear(plain, 0, plain.Length);
        try
        {
            int version = json.Deserialize<Probe>(text).Version;
            if (version == 1)
            {
                var old = json.Deserialize<LegacyState>(text);
                State migrated = FromLegacy(old);
                legacy = true;
                return migrated;
            }
            if (version != 2) throw InvalidState();
            return Validate(json.Deserialize<State>(text));
        }
        catch (InvalidDataException) { throw; }
        catch (Exception) { throw InvalidState(); } // JSON/base64 hỏng: lỗi có hướng dẫn, không để lộ ngoại lệ thô
    }

    private State FromLegacy(LegacyState old)
    {
        if (old == null) throw InvalidState();
        var state = new State { Version = 2, Mode = old.Enabled ? "account" : "direct", Users = new List<User>() };
        if (old.Enabled)
        {
            if (string.IsNullOrWhiteSpace(old.Username) || Convert.FromBase64String(old.Salt ?? "").Length != 16 ||
                Convert.FromBase64String(old.Hash ?? "").Length != 32) throw InvalidState();
            state.Users.Add(new User
            {
                UserId = Guid.NewGuid().ToString("N"), Username = old.Username.Trim(), Role = RoleAdmin, Salt = old.Salt, Hash = old.Hash,
                Kdf = new KdfParams { Alg = "pbkdf2-sha256", Iterations = 600000 }, CreatedAt = Iso(utcNow())
            });
        }
        return state;
    }

    private State Validate(State state)
    {
        if (state == null || (state.Mode != "direct" && state.Mode != "account") || state.Users == null || state.Users.Count > MaxUsers) throw InvalidState();
        var seen = new HashSet<string>();
        foreach (var user in state.Users)
        {
            if (user == null || string.IsNullOrWhiteSpace(user.UserId) || !Roles.Contains(user.Role ?? "")) throw InvalidState();
            string key;
            try { key = Key(user.Username); } catch (ArgumentException) { throw InvalidState(); }
            if (!seen.Add(key)) throw InvalidState();
            if (Convert.FromBase64String(user.Salt ?? "").Length != 16 || Convert.FromBase64String(user.Hash ?? "").Length != KeyBytes) throw InvalidState();
            CheckKdf(user.Kdf);
        }
        if (state.Mode == "account" && !state.Users.Any(u => u.Role == RoleAdmin && !u.Disabled)) throw InvalidState();
        return state;
    }

    private static void CheckKdf(KdfParams kdf)
    {
        if (kdf == null) throw InvalidState();
        // Giới hạn tham số để file bị sửa không gây cạn bộ nhớ/CPU.
        if (kdf.Alg == "scrypt")
        {
            bool powerOfTwo = kdf.N >= 16384 && kdf.N <= 131072 && (kdf.N & (kdf.N - 1)) == 0;
            if (!powerOfTwo || kdf.R < 8 || kdf.R > 16 || kdf.P < 1 || kdf.P > 4) throw InvalidState();
        }
        else if (kdf.Alg == "pbkdf2-sha256")
        {
            if (kdf.Iterations < 100000 || kdf.Iterations > 2000000) throw InvalidState();
        }
        else throw InvalidState();
    }

    // ---------- Chế độ ----------

    internal void InitializeDirect()
    {
        bool created = false;
        Update<bool>(state =>
        {
            if (!created) throw new InvalidOperationException("Chế độ sử dụng đã được chọn.");
            return true;
        }, true, fresh => { created = true; });
    }

    /// <summary>Bật đăng nhập: tạo quản trị viên mới, hoặc dùng lại quản trị viên cũ nếu nhập đúng mật khẩu của tài khoản đó.</summary>
    internal void Enable(string username, string password)
    {
        string name = NormalizeUsername(username);
        CheckPassword(password);
        var outcome = Update<Outcome>(state =>
        {
            if (state.Mode == "account") throw new InvalidOperationException("Đăng nhập đã được bật.");
            var existing = Find(state, name);
            if (existing != null)
            {
                // Tài khoản cũ được giữ khi tắt đăng nhập; bật lại cần chứng minh đúng mật khẩu, không đặt đè.
                if (existing.Role != RoleAdmin || existing.Disabled) return new Outcome { Error = "Tên tài khoản đã tồn tại và không phải quản trị viên đang hoạt động." };
                var attempt = TryPassword(state, existing, password, utcNow());
                if (attempt.Error != null) return attempt;
            }
            else
            {
                if (state.Users.Count >= MaxUsers) throw new InvalidOperationException("Đã đạt số tài khoản tối đa.");
                state.Users.Add(NewUser(name, password, RoleAdmin));
            }
            Audit("AUTH_MODE_CHANGED", name, "mode=account");
            state.Mode = "account";
            return new Outcome();
        }, true);
        if (outcome.Error != null) throw new UnauthorizedAccessException(outcome.Error);
    }

    /// <summary>Tắt đăng nhập (về một người sử dụng): cần đúng thông tin của một quản trị viên. Tài khoản cũ được giữ, không hoạt động.</summary>
    internal void Disable(string username, string password)
    {
        var outcome = Update<Outcome>(state =>
        {
            if (state.Mode != "account") throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
            var attempt = AttemptLogin(state, username, password);
            if (attempt.Error != null) return attempt;
            if (attempt.Identity.Role != RoleAdmin) return new Outcome { Error = "Chỉ quản trị viên được tắt đăng nhập." };
            Audit("AUTH_MODE_CHANGED", attempt.Identity.Username, "mode=direct");
            state.Mode = "direct";
            return attempt;
        });
        if (outcome.Error != null) throw new UnauthorizedAccessException(outcome.Error);
    }

    // ---------- Đăng nhập ----------

    internal static void CheckPassword(string password)
    {
        if (string.IsNullOrWhiteSpace(password) || password.Length < 8 || password.Length > 128)
            throw new ArgumentException("Nhập mật khẩu từ 8 đến 128 ký tự.");
    }

    internal static string NormalizeUsername(string raw)
    {
        string value = (raw ?? "").Trim().Normalize(NormalizationForm.FormC);
        if (value.Length == 0 || value.Length > 80) throw new ArgumentException("Nhập tên tài khoản từ 1 đến 80 ký tự.");
        foreach (char c in value) if (char.IsControl(c)) throw new ArgumentException("Tên tài khoản có ký tự không hợp lệ.");
        return value;
    }

    private static string Key(string username) { return NormalizeUsername(username).ToUpperInvariant(); }

    /// <summary>Kiểm tra thông tin đăng nhập, cập nhật khóa tạm bền. Sai → UnauthorizedAccessException.</summary>
    internal Identity Authenticate(string username, string password)
    {
        var outcome = Update<Outcome>(state =>
        {
            if (state.Mode != "account") throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
            return AttemptLogin(state, username, password);
        });
        if (outcome.Error != null) throw new UnauthorizedAccessException(outcome.Error);
        return outcome.Identity;
    }

    internal void Verify(string username, string password) { Authenticate(username, password); }

    private Outcome AttemptLogin(State state, string username, string password)
    {
        DateTime now = utcNow();
        User user = null;
        try { user = Find(state, username); } catch (ArgumentException) { /* tên không hợp lệ: coi như không tồn tại */ }
        if (password == null || password.Length > 128) password = "";
        if (user == null)
        {
            if (Locked(state.ProfileLockedUntil, now)) return new Outcome { Error = LockedMessage(state.ProfileLockedUntil, now) };
            DummyDerive(password); // cân bằng thời gian với tài khoản có thật
            state.ProfileFailures++;
            if (state.ProfileFailures >= MaxFailures * 2) { state.ProfileFailures = 0; state.ProfileLockedUntil = Iso(now.AddMinutes(LockMinutes)); }
            return new Outcome { Error = "Sai tài khoản hoặc mật khẩu." };
        }
        return TryPassword(state, user, password, now);
    }

    private Outcome TryPassword(State state, User user, string password, DateTime now)
    {
        if (Locked(user.LockedUntil, now)) return new Outcome { Error = LockedMessage(user.LockedUntil, now) };
        if (user.Disabled) { DummyDerive(password); return new Outcome { Error = "Sai tài khoản hoặc mật khẩu." }; }
        byte[] actual = Derive(password, Convert.FromBase64String(user.Salt), user.Kdf);
        try
        {
            if (!SlowEquals(Convert.FromBase64String(user.Hash), actual))
            {
                user.FailedCount++;
                if (user.FailedCount >= MaxFailures)
                {
                    user.FailedCount = 0;
                    user.LockedUntil = Iso(now.AddMinutes(LockMinutes));
                    AuditBestEffort("AUTH_LOCKED", user.Username, "minutes=" + LockMinutes);
                }
                return new Outcome { Error = "Sai tài khoản hoặc mật khẩu." };
            }
        }
        finally { Array.Clear(actual, 0, actual.Length); }
        user.FailedCount = 0;
        user.LockedUntil = null;
        if (user.Kdf.Alg != "scrypt") Rehash(user, password); // nâng cấp hash cũ sau lần đăng nhập thành công
        return new Outcome { Identity = new Identity { UserId = user.UserId, Username = user.Username, Role = user.Role, Epoch = EpochOf(user) } };
    }

    private static bool Locked(string until, DateTime now)
    {
        DateTime parsed;
        return !string.IsNullOrEmpty(until) && DateTime.TryParse(until, null, System.Globalization.DateTimeStyles.RoundtripKind, out parsed) && parsed > now;
    }

    private static string LockedMessage(string until, DateTime now)
    {
        DateTime parsed = DateTime.Parse(until, null, System.Globalization.DateTimeStyles.RoundtripKind);
        int minutes = Math.Max(1, (int)Math.Ceiling((parsed - now).TotalMinutes));
        return "Đăng nhập tạm khóa do nhập sai nhiều lần. Thử lại sau khoảng " + minutes + " phút.";
    }

    // ---------- Quản lý người dùng (quyền admin do tầng gọi kiểm trước; kho bảo vệ các bất biến) ----------

    internal UserInfo[] ListUsers()
    {
        var state = Read();
        DateTime now = utcNow();
        if (state == null) return new UserInfo[0];
        return state.Users.Select(u => new UserInfo
        {
            UserId = u.UserId, Username = u.Username, Role = u.Role, Disabled = u.Disabled, Locked = Locked(u.LockedUntil, now)
        }).ToArray();
    }

    /// <summary>Thông tin đang hiệu lực của một phiên (null nếu tài khoản đã bị xóa/vô hiệu hoặc không còn ở chế độ tài khoản).</summary>
    internal Identity Describe(string userId)
    {
        var state = Read();
        if (state == null || state.Mode != "account") return null;
        var user = state.Users.FirstOrDefault(u => u.UserId == userId && !u.Disabled);
        return user == null ? null : new Identity { UserId = user.UserId, Username = user.Username, Role = user.Role, Epoch = EpochOf(user) };
    }

    /// <summary>Danh tính của một tài khoản đang hoạt động theo tên (không kiểm tra mật khẩu: chỉ gọi ngay sau khi chính lệnh đó vừa xác thực/tạo tài khoản).</summary>
    internal Identity Lookup(string username)
    {
        var state = Read();
        if (state == null || state.Mode != "account") return null;
        User user = null;
        try { user = Find(state, username); } catch (ArgumentException) { }
        return user == null || user.Disabled ? null : new Identity { UserId = user.UserId, Username = user.Username, Role = user.Role, Epoch = EpochOf(user) };
    }

    internal void AddUser(string username, string password, string role)
    {
        string name = NormalizeUsername(username);
        CheckPassword(password);
        CheckRole(role);
        Update<bool>(state =>
        {
            if (state == null || state.Mode != "account") throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
            if (Find(state, name) != null) throw new InvalidOperationException("Tên tài khoản đã tồn tại.");
            if (state.Users.Count >= MaxUsers) throw new InvalidOperationException("Đã đạt số tài khoản tối đa.");
            Audit("USER_ADDED", name, "role=" + role);
            state.Users.Add(NewUser(name, password, role));
            return true;
        });
    }

    internal void SetRole(string username, string role)
    {
        CheckRole(role);
        Update<bool>(state =>
        {
            var user = Require(state, username);
            if (user.Role == RoleAdmin && role != RoleAdmin && IsLastActiveAdmin(state, user)) throw new LastAdminProtectedException();
            Audit("ROLE_CHANGED", user.Username, "from=" + user.Role + " to=" + role);
            user.Role = role;
            return true;
        });
    }

    internal void SetDisabled(string username, bool disabled)
    {
        Update<bool>(state =>
        {
            var user = Require(state, username);
            if (disabled && user.Role == RoleAdmin && IsLastActiveAdmin(state, user)) throw new LastAdminProtectedException();
            Audit(disabled ? "USER_DISABLED" : "USER_ENABLED", user.Username, "");
            user.Disabled = disabled;
            user.FailedCount = 0;
            user.LockedUntil = null;
            return true;
        });
    }

    internal void DeleteUser(string username)
    {
        Update<bool>(state =>
        {
            var user = Require(state, username);
            if (user.Role == RoleAdmin && IsLastActiveAdmin(state, user)) throw new LastAdminProtectedException();
            Audit("USER_DELETED", user.Username, "");
            state.Users.Remove(user);
            return true;
        });
    }

    /// <summary>Người dùng tự đổi mật khẩu: cần mật khẩu hiện tại. Chỉ đổi mật khẩu của chính tài khoản đó.</summary>
    internal void ChangeOwnPassword(string username, string oldPassword, string newPassword)
    {
        CheckPassword(newPassword);
        var outcome = Update<Outcome>(state =>
        {
            if (state.Mode != "account") throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
            var attempt = AttemptLogin(state, username, oldPassword);
            if (attempt.Error != null) return attempt;
            var user = Require(state, username);
            Audit("PASSWORD_CHANGED", user.Username, "");
            Rehash(user, newPassword);
            return attempt;
        });
        if (outcome.Error != null) throw new UnauthorizedAccessException(outcome.Error);
    }

    // ---------- Khôi phục bằng giấy phép (CapPhep) ----------

    /// <summary>Tìm tài khoản quản trị đích cho khôi phục: đúng tên nếu có; để trống thì chỉ chấp nhận khi có đúng một quản trị viên hoạt động.</summary>
    internal string ResolveRecoveryTarget(string typedName)
    {
        var state = Read();
        if (state == null || state.Mode != "account") throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
        var admins = state.Users.Where(u => u.Role == RoleAdmin && !u.Disabled).ToList();
        if (!string.IsNullOrWhiteSpace(typedName))
        {
            User match = null;
            try { match = Find(state, typedName); } catch (ArgumentException) { }
            if (match == null || match.Role != RoleAdmin || match.Disabled)
                throw new InvalidOperationException("Chỉ đặt lại được mật khẩu của tài khoản quản trị đang hoạt động. Kiểm tra lại tên tài khoản.");
            return match.Username;
        }
        if (admins.Count == 1) return admins[0].Username;
        throw new InvalidOperationException("Có nhiều quản trị viên. Nhập tên tài khoản quản trị cần đặt lại vào ô Tên tài khoản rồi chọn Quên mật khẩu.");
    }

    /// <summary>Đặt mật khẩu mới cho MỘT quản trị viên sau khi giấy phép HAK đã được xác minh. Giữ tên, vai trò, chế độ; xóa khóa tạm của tài khoản đó; không đụng tài khoản khác.</summary>
    internal void ResetPassword(string username, string newPassword)
    {
        Update<bool>(state =>
        {
            if (state == null || state.Mode != "account") throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
            CheckPassword(newPassword);
            var user = Require(state, username);
            if (user.Role != RoleAdmin || user.Disabled) throw new InvalidOperationException("Chỉ đặt lại được mật khẩu của quản trị viên đang hoạt động.");
            Rehash(user, newPassword);
            user.FailedCount = 0;
            user.LockedUntil = null;
            return true;
        });
    }

    /// <summary>Mã tài khoản ổn định (UserId) của một tên đăng nhập; null nếu không có/không ở chế độ tài khoản. Khôi phục ràng buộc theo mã này, không theo tên.</summary>
    internal string UserIdOf(string username)
    {
        var state = Read();
        if (state == null || state.Mode != "account") return null;
        try { return Require(state, username).UserId; } catch (Exception) { return null; }
    }

    /// <summary>Tên đăng nhập của quản trị viên ĐANG HOẠT ĐỘNG có mã này; null nếu không còn (bị xóa/vô hiệu/đổi vai trò).</summary>
    internal string UsernameOf(string userId)
    {
        var state = Read();
        if (state == null || state.Mode != "account" || string.IsNullOrEmpty(userId)) return null;
        var user = state.Users.FirstOrDefault(u => u.UserId == userId && u.Role == RoleAdmin && !u.Disabled);
        return user == null ? null : user.Username;
    }

    /// <summary>true nếu tên là một quản trị viên đang hoạt động (đích hợp lệ của khôi phục mật khẩu).</summary>
    internal bool IsActiveAdmin(string username)
    {
        var state = Read();
        if (state == null || state.Mode != "account") return false;
        try { var user = Require(state, username); return user.Role == RoleAdmin && !user.Disabled; }
        catch (Exception) { return false; }
    }

    /// <summary>Thông tin đăng nhập đã băm của một tài khoản (không chứa mật khẩu). Dùng để journal khôi phục phát lại idempotent khi crash.</summary>
    public sealed class Credential
    {
        public string Salt { get; set; }
        public string Hash { get; set; }
        public KdfParams Kdf { get; set; }
    }

    /// <summary>Kiểm tra mật khẩu mới rồi băm; chưa ghi gì vào tệp tài khoản.</summary>
    internal Credential PrepareCredential(string newPassword)
    {
        CheckPassword(newPassword);
        var scratch = new User();
        Rehash(scratch, newPassword);
        return new Credential { Salt = scratch.Salt, Hash = scratch.Hash, Kdf = scratch.Kdf };
    }

    /// <summary>16 ký tự hex đầu của SHA-256(vai trò|salt|hash): đổi ngay khi mật khẩu bị đổi/đặt lại HOẶC vai trò bị đổi (SetRole), nên phiên cũ mất hiệu lực ở lần session-check kế tiếp; không để lộ hash.</summary>
    private static string EpochOf(User user)
    {
        using (var sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes("session-epoch|" + (user.Role ?? "") + "|" + (user.Salt ?? "") + "|" + (user.Hash ?? "")))).Replace("-", "").ToLowerInvariant().Substring(0, 16);
    }

    /// <summary>Phiên còn hiệu lực khi tài khoản còn hoạt động và thế hệ thông tin đăng nhập chưa đổi.</summary>
    internal bool SessionValid(string userId, string epoch)
    {
        var who = Describe(userId);
        return who != null && string.Equals(who.Epoch, epoch, StringComparison.Ordinal);
    }

    /// <summary>Dấu vân tay (SHA-256) của hash hiện tại, để journal ghi lại trạng thái cũ mà không lưu hash.</summary>
    internal string CredentialDigest(string username)
    {
        var state = Read();
        if (state == null) throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
        var user = Require(state, username);
        using (var sha = SHA256.Create())
            return Convert.ToBase64String(sha.ComputeHash(Encoding.UTF8.GetBytes((user.Salt ?? "") + "|" + (user.Hash ?? ""))));
    }

    internal bool HasCredential(string username, Credential credential)
    {
        var state = Read();
        if (state == null || credential == null) return false;
        User user;
        try { user = Require(state, username); } catch (Exception) { return false; }
        return string.Equals(user.Salt, credential.Salt, StringComparison.Ordinal) && string.Equals(user.Hash, credential.Hash, StringComparison.Ordinal);
    }

    /// <summary>Ghi thông tin đăng nhập mới cho ĐÚNG MỘT quản trị viên; idempotent. Không đổi tên, vai trò, chế độ hay tài khoản khác.</summary>
    internal void ApplyCredential(string username, Credential credential)
    {
        if (credential == null || string.IsNullOrEmpty(credential.Salt) || string.IsNullOrEmpty(credential.Hash) || credential.Kdf == null)
            throw new InvalidOperationException("Thông tin đăng nhập mới không hợp lệ.");
        Update<bool>(state =>
        {
            if (state == null || state.Mode != "account") throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
            var user = Require(state, username);
            if (user.Role != RoleAdmin || user.Disabled) throw new InvalidOperationException("Chỉ đặt lại được mật khẩu của quản trị viên đang hoạt động.");
            user.Salt = credential.Salt;
            user.Hash = credential.Hash;
            user.Kdf = credential.Kdf;
            user.FailedCount = 0;
            user.LockedUntil = null;
            return true;
        });
    }

    /// <summary>Tương thích API cũ: đặt lại cho quản trị viên duy nhất.</summary>
    internal void ResetPassword(string newPassword)
    {
        var state = Read();
        if (state == null || state.Mode != "account") throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
        ResetPassword(ResolveRecoveryTarget(null), newPassword);
    }

    // ---------- Nội bộ ----------

    private static void CheckRole(string role)
    {
        if (!Roles.Contains(role ?? "")) throw new ArgumentException("Vai trò không hợp lệ (admin, entry hoặc view).");
    }

    private static User Find(State state, string username)
    {
        string key = Key(username);
        return state.Users.FirstOrDefault(u => Key(u.Username) == key);
    }

    private static User Require(State state, string username)
    {
        if (state == null || state.Mode != "account") throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
        var user = Find(state, username);
        if (user == null) throw new InvalidOperationException("Không có tài khoản này.");
        return user;
    }

    private static bool IsLastActiveAdmin(State state, User user)
    {
        return !user.Disabled && state.Users.Count(u => u.Role == RoleAdmin && !u.Disabled) <= 1;
    }

    private User NewUser(string username, string password, string role)
    {
        var user = new User { UserId = Guid.NewGuid().ToString("N"), Username = username, Role = role, CreatedAt = Iso(utcNow()) };
        Rehash(user, password);
        return user;
    }

    private static void Rehash(User user, string password)
    {
        var salt = new byte[16];
        using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(salt);
        var kdf = new KdfParams { Alg = "scrypt", N = ScryptN, R = ScryptR, P = ScryptP };
        byte[] hash = Derive(password, salt, kdf);
        try { user.Salt = Convert.ToBase64String(salt); user.Hash = Convert.ToBase64String(hash); user.Kdf = kdf; }
        finally { Array.Clear(hash, 0, hash.Length); }
    }

    private static byte[] Derive(string password, byte[] salt, KdfParams kdf)
    {
        CheckKdf(kdf);
        if (kdf.Alg == "scrypt")
        {
            byte[] bytes = Encoding.UTF8.GetBytes(password);
            try { return SCrypt.Generate(bytes, salt, kdf.N, kdf.R, kdf.P, KeyBytes); }
            finally { Array.Clear(bytes, 0, bytes.Length); }
        }
        using (var pbkdf2 = new Rfc2898DeriveBytes(password, salt, kdf.Iterations, HashAlgorithmName.SHA256))
            return pbkdf2.GetBytes(KeyBytes);
    }

    private static void DummyDerive(string password)
    {
        var salt = new byte[16];
        using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(salt);
        byte[] ignored = Derive(password ?? "", salt, new KdfParams { Alg = "scrypt", N = ScryptN, R = ScryptR, P = ScryptP });
        Array.Clear(ignored, 0, ignored.Length);
    }

    private static bool SlowEquals(byte[] expected, byte[] actual)
    {
        int diff = expected.Length ^ actual.Length;
        for (int i = 0; i < expected.Length && i < actual.Length; i++) diff |= expected[i] ^ actual[i];
        return diff == 0;
    }

    private static string Iso(DateTime value) { return value.ToUniversalTime().ToString("o"); }

    private void Audit(string name, string username, string detail)
    {
        if (auditPath == null) return;
        try { AuditLog.Append(auditPath, name, username, detail); }
        catch (Exception error) { throw new IOException("Không ghi được nhật ký nên chưa thực hiện thay đổi. " + error.Message); }
    }

    private void AuditBestEffort(string name, string username, string detail)
    {
        if (auditPath == null) return;
        try { AuditLog.Append(auditPath, name, username, detail); } catch (Exception) { /* khóa tạm vẫn có hiệu lực dù không ghi được nhật ký */ }
    }

    private static InvalidDataException InvalidState()
    {
        return new InvalidDataException("Không đọc được cấu hình tài khoản. Liên hệ quản trị HAK.");
    }

    // ---------- Đọc-sửa-ghi trong khóa ----------

    private T WithLock<T>(Func<T> action)
    {
        string full = Path.GetFullPath(path).ToLowerInvariant();
        string name;
        using (var sha = SHA256.Create())
            name = "Local\\HAK-account-" + BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(full))).Replace("-", "").Substring(0, 32);
        using (var mutex = new Mutex(false, name))
        {
            bool held;
            try { held = mutex.WaitOne(TimeSpan.FromSeconds(15)); }
            catch (AbandonedMutexException) { held = true; } // tiến trình trước chết giữa chừng; file được ghi atomic nên vẫn nhất quán
            if (!held) throw new IOException("Dữ liệu tài khoản đang được tiến trình khác sử dụng. Thử lại sau.");
            try { return action(); }
            finally { mutex.ReleaseMutex(); }
        }
    }

    /// <summary>
    /// Đọc → sửa → ghi atomic dưới khóa. `change` sửa state và trả kết quả; ném lỗi thì KHÔNG ghi gì. State đổi thì ghi, kể cả khi kết quả là lỗi
    /// đăng nhập (kết quả lỗi được trả về chứ không ném, để lưu bộ đếm khóa tạm). `allowNew`: chưa có file thì tạo state mới (chế độ direct);
    /// `init` chạy khi vừa tạo mới.
    /// </summary>
    private T Update<T>(Func<State, T> change, bool allowNew = false, Action<State> init = null)
    {
        return WithLock(() =>
        {
            bool legacy;
            State state = Load(out legacy);
            bool created = false;
            if (state == null)
            {
                if (!allowNew) throw new InvalidOperationException("Chưa chọn chế độ tài khoản.");
                state = new State { Version = 2, Mode = "direct", Users = new List<User>() };
                created = true;
                if (init != null) init(state);
            }
            string before = json.Serialize(state);
            T result = change(state);
            Validate(state);
            if (created || legacy || json.Serialize(state) != before) Write(state, legacy);
            return result;
        });
    }

    private void Write(State state, bool backupLegacy)
    {
        string directory = Path.GetDirectoryName(path);
        Directory.CreateDirectory(directory);
        if (backupLegacy && File.Exists(path))
        {
            string backup = path + ".v1.bak";
            if (!File.Exists(backup)) File.Copy(path, backup); // giữ file v1 nguyên bản để quay lại bản cũ nếu cần
        }
        state.Version = 2;
        string temporary = Path.Combine(directory, Path.GetRandomFileName());
        try
        {
            byte[] plain = Encoding.UTF8.GetBytes(json.Serialize(state));
            try
            {
                byte[] sealedBytes = ProtectedData.Protect(plain, Context, DataProtectionScope.CurrentUser);
                using (var stream = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
                {
                    stream.Write(sealedBytes, 0, sealedBytes.Length);
                    stream.Flush(true);
                }
            }
            finally { Array.Clear(plain, 0, plain.Length); }
            AtomicFile.ReplaceOrMove(temporary, path);
        }
        finally { File.Delete(temporary); }
    }
}
