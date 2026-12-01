using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Org.BouncyCastle.Crypto.Parameters;
using Org.BouncyCastle.Crypto.Signers;

// Giao thức khôi phục mật khẩu HAKR1 (đặc tả: HAK_RECOVERY_PROTOCOL_DRAFT_V1.0.md; chủ dự án đã chọn các đề xuất Q1–Q8).
// Không đổi HAK4/HAKA4/.haksetup v4 hay khóa công khai: HAKR1 là cặp định dạng riêng, ký trong miền "hak-recovery-v1\n".
// Hai phạm vi: company_admin (quên mật khẩu) và install_admin (quản trị bản cài, đã xác thực Windows, ràng buộc SID).

internal sealed class RecoveryException : Exception
{
    public string Code { get; private set; }
    public RecoveryException(string code, string message) : base(message) { Code = code; }
}

internal sealed class RecoveryEnv
{
    public string Product, Machine, Install, Mst, Database, SidHash;
    public Func<string, bool> AccountExists;
}

internal static class Hakr1
{
    internal const string Domain = "hak-recovery-v1\n";
    internal const string PurposeCompany = "company_admin";
    internal const string PurposeInstall = "install_admin";
    internal const long MaxLifetime = 900;   // 15 phút
    internal const long Skew = 120;          // dung sai đồng hồ 2 phút
    private const string RequestPrefix = "HAKR1Q.";
    private const string GrantPrefix = "HAKR1.";
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 65536 };
    private static readonly Regex Product = new Regex(@"\Acom\.hakgroup\.[a-z0-9][a-z0-9.-]{0,63}\z", RegexOptions.CultureInvariant);
    private static readonly Regex Mst = new Regex(@"\A\d{10}(-\d{3})?\z", RegexOptions.CultureInvariant);
    private static readonly Regex Uuid = new Regex(@"\A[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\z", RegexOptions.CultureInvariant);
    private static readonly Regex Base64Url = new Regex(@"\A[A-Za-z0-9_-]+\z", RegexOptions.CultureInvariant);
    private static readonly byte[] SpkiPrefix = { 0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00 };

    private static RecoveryException Fail(string code, string message = null) { return new RecoveryException(code, message ?? code); }

    // ---------- Mã hóa chuẩn tắc ----------

    internal static string Canonicalize(object value)
    {
        if (value == null) throw Fail("CANON_NULL", "Không cho phép null.");
        var text = value as string;
        if (text != null) return Quote(text);
        if (value is int || value is long)
        {
            long number = Convert.ToInt64(value, CultureInfo.InvariantCulture);
            if (Math.Abs(number) > 9007199254740991L) throw Fail("CANON_NUMBER", "Chỉ cho phép số nguyên an toàn.");
            return number.ToString(CultureInfo.InvariantCulture);
        }
        if (value is bool || value is double || value is float || value is decimal) throw Fail("CANON_TYPE", "Không cho phép boolean hoặc số thực.");
        var dictionary = value as IDictionary<string, object>;
        if (dictionary != null)
        {
            var keys = dictionary.Keys.ToList();
            keys.Sort(StringComparer.Ordinal);
            return "{" + string.Join(",", keys.Select(key => Quote(key) + ":" + Canonicalize(dictionary[key]))) + "}";
        }
        var list = value as IEnumerable;
        if (list != null) return "[" + string.Join(",", list.Cast<object>().Select(Canonicalize)) + "]";
        throw Fail("CANON_TYPE", "Kiểu dữ liệu không hỗ trợ.");
    }

    private static string Quote(string text)
    {
        bool normal;
        try { normal = text.IsNormalized(NormalizationForm.FormC); } catch (ArgumentException) { normal = false; }
        if (!normal) throw Fail("CANON_UNICODE", "Chuỗi phải ở dạng Unicode NFC.");
        var builder = new StringBuilder("\"");
        foreach (char c in text)
        {
            switch (c)
            {
                case '"': builder.Append("\\\""); break;
                case '\\': builder.Append("\\\\"); break;
                case '\b': builder.Append("\\b"); break;
                case '\f': builder.Append("\\f"); break;
                case '\n': builder.Append("\\n"); break;
                case '\r': builder.Append("\\r"); break;
                case '\t': builder.Append("\\t"); break;
                default:
                    if (c < 0x20) builder.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                    else builder.Append(c);
                    break;
            }
        }
        return builder.Append('"').ToString();
    }

    /// <summary>Văn bản PHẢI đúng bằng dạng chuẩn tắc của chính nó (loại khóa trùng, khoảng trắng, sai thứ tự khóa, số thực).</summary>
    internal static IDictionary<string, object> ParseCanonical(string text)
    {
        object value;
        try { value = Json.DeserializeObject(text); } catch (Exception) { throw Fail("PARSE", "Payload không phải JSON."); }
        if (Canonicalize(value) != text) throw Fail("NOT_CANONICAL", "Payload không ở dạng chuẩn tắc.");
        var dictionary = value as IDictionary<string, object>;
        if (dictionary == null) throw Fail("PARSE", "Payload phải là đối tượng JSON.");
        return dictionary;
    }

    internal static byte[] Unb64(string text, int length = 0)
    {
        if (text == null || !Base64Url.IsMatch(text)) throw Fail("BASE64", "Dữ liệu base64url không hợp lệ.");
        string base64 = text.Replace('-', '+').Replace('_', '/');
        byte[] bytes;
        try { bytes = Convert.FromBase64String(base64.PadRight((base64.Length + 3) / 4 * 4, '=')); }
        catch (FormatException) { throw Fail("BASE64", "Dữ liệu base64url không hợp lệ."); }
        if ((length != 0 && bytes.Length != length) || LicenseProtocol.Encode(bytes) != text) throw Fail("BASE64", "Dữ liệu base64url không hợp lệ.");
        return bytes;
    }

    private static string Sha256B64(string text)
    {
        using (var sha = SHA256.Create()) return LicenseProtocol.Encode(sha.ComputeHash(Encoding.UTF8.GetBytes(text)));
    }

    internal static string Fingerprint(string requestHashB64)
    {
        return BitConverter.ToString(Unb64(requestHashB64, 32)).Replace("-", "").ToLowerInvariant().Substring(0, 12);
    }

    internal static string KeyId(string publicKeyB64)
    {
        var spki = SpkiPrefix.Concat(Unb64(publicKeyB64, 32)).ToArray();
        using (var sha = SHA256.Create()) return LicenseProtocol.Encode(sha.ComputeHash(spki)).Substring(0, 11);
    }

    internal static string SidHash()
    {
        var identity = System.Security.Principal.WindowsIdentity.GetCurrent();
        string sid = identity.User == null ? null : identity.User.Value;
        if (string.IsNullOrEmpty(sid)) throw Fail("SID", "Không đọc được tài khoản Windows hiện tại.");
        return Sha256B64(sid);
    }

    // ---------- Kiểm tra trường ----------

    private static string Str(IDictionary<string, object> map, string key)
    {
        object value;
        return map.TryGetValue(key, out value) ? value as string : null;
    }

    private static long Num(IDictionary<string, object> map, string key)
    {
        object value;
        if (!map.TryGetValue(key, out value) || !(value is int || value is long)) throw Fail("NUMBER", "Trường " + key + " phải là số nguyên.");
        return Convert.ToInt64(value, CultureInfo.InvariantCulture);
    }

    private static void ExactKeys(IDictionary<string, object> map, params string[] keys)
    {
        var actual = map.Keys.OrderBy(k => k, StringComparer.Ordinal).ToArray();
        var expected = keys.OrderBy(k => k, StringComparer.Ordinal).ToArray();
        if (!actual.SequenceEqual(expected)) throw Fail("FIELDS", "Có trường thừa hoặc thiếu.");
    }

    private static IDictionary<string, object> ScopeOf(IDictionary<string, object> map)
    {
        object value;
        var scope = map.TryGetValue("scope", out value) ? value as IDictionary<string, object> : null;
        if (scope == null) throw Fail("SCOPE", "Thiếu phạm vi.");
        return scope;
    }

    private static void RequireScope(string purpose, IDictionary<string, object> scope)
    {
        if (purpose == PurposeInstall) ExactKeys(scope, "account", "database", "mst", "sidHash");
        else ExactKeys(scope, "account", "database", "mst");
        string mst = Str(scope, "mst"), database = Str(scope, "database"), account = Str(scope, "account");
        if (mst == null || !Mst.IsMatch(mst)) throw Fail("SCOPE_MST", "MST không đúng định dạng.");
        if (database == null || !Uuid.IsMatch(database)) throw Fail("SCOPE_DB", "databaseId không đúng định dạng.");
        if (string.IsNullOrEmpty(account) || account.Length > 64) throw Fail("SCOPE_ACCOUNT", "Tài khoản đích không hợp lệ.");
        if (purpose == PurposeInstall) Unb64(Str(scope, "sidHash"), 32);
    }

    private static void RequireRequest(IDictionary<string, object> request)
    {
        ExactKeys(request, "createdAt", "install", "machine", "nonce", "product", "purpose", "request", "scope", "type", "v");
        if (Num(request, "v") != 1 || Str(request, "type") != "recovery-request") throw Fail("REQUEST_TYPE", "Sai loại hoặc phiên bản yêu cầu.");
        string purpose = Str(request, "purpose");
        if (purpose != PurposeCompany && purpose != PurposeInstall) throw Fail("PURPOSE", "Mục đích không được hỗ trợ.");
        string product = Str(request, "product");
        if (product == null || !Product.IsMatch(product)) throw Fail("PRODUCT", "Mã ứng dụng không hợp lệ.");
        foreach (var field in new[] { "machine", "install", "request", "nonce" }) Unb64(Str(request, field), 16);
        if (Num(request, "createdAt") <= 0) throw Fail("CREATED_AT", "createdAt không hợp lệ.");
        RequireScope(purpose, ScopeOf(request));
    }

    // ---------- Bên yêu cầu ----------

    /// <summary>Tạo yêu cầu, ghi yêu cầu chờ (DPAPI) TRƯỚC khi trả mã để hiển thị. backdate chỉ dùng cho kiểm thử QA.</summary>
    internal static string CreateRequest(RecoveryStore store, string purpose, string product, string machine, string install,
        string account, string mst, string database, string sidHash, long now, long backdate = 0)
    {
        var scope = new Dictionary<string, object> { { "account", account }, { "database", database }, { "mst", mst } };
        if (purpose == PurposeInstall) scope["sidHash"] = sidHash;
        var random = new byte[32];
        using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(random);
        var request = new Dictionary<string, object>
        {
            { "v", 1 }, { "type", "recovery-request" }, { "product", product }, { "purpose", purpose },
            { "machine", machine }, { "install", install },
            { "request", LicenseProtocol.Encode(random.Take(16).ToArray()) }, { "nonce", LicenseProtocol.Encode(random.Skip(16).ToArray()) },
            { "createdAt", now - backdate }, { "scope", scope }
        };
        RequireRequest(request);
        string canonical = Canonicalize(request);
        store.AddPending(new RecoveryStore.PendingEntry
        {
            Request = (string)request["request"], Canonical = canonical, State = "PENDING",
            CreatedAt = now - backdate, Account = account, Purpose = purpose
        }, now);
        return RequestPrefix + LicenseProtocol.Encode(Encoding.UTF8.GetBytes(canonical));
    }

    // ---------- Bên kiểm tra ----------

    /// <summary>Tách phản hồi, kiểm chữ ký Ed25519 trong miền hak-recovery-v1, đọc payload chuẩn tắc. Chưa kiểm trường nghiệp vụ.</summary>
    internal static IDictionary<string, object> OpenGrant(string wire, string issuerPublicKeyB64)
    {
        wire = Regex.Replace(wire ?? "", @"\s+", "");
        var parts = wire.Split('.');
        if (wire.Length > 4096 || parts.Length != 3 || parts[0] + "." != GrantPrefix) throw Fail("GRANT_WIRE", "Mã phản hồi HAKR1 không hợp lệ.");
        string text = new UTF8Encoding(false, true).GetString(Unb64(parts[1]));
        byte[] signature = Unb64(parts[2], 64);
        var verifier = new Ed25519Signer();
        verifier.Init(false, new Ed25519PublicKeyParameters(Unb64(issuerPublicKeyB64, 32), 0));
        var signed = Encoding.UTF8.GetBytes(Domain + text);
        verifier.BlockUpdate(signed, 0, signed.Length);
        if (!verifier.VerifySignature(signature)) throw Fail("SIGNATURE", "Phản hồi thiếu chữ ký hợp lệ của HAK hoặc đã bị sửa.");
        return ParseCanonical(text);
    }

    /// <summary>Kiểm tra phản hồi theo mục 7.3 của đặc tả. Mọi bước phải đạt; hỏng một bước thì ném RecoveryException và không đổi gì.</summary>
    internal static IDictionary<string, object> VerifyGrant(string wire, string issuerPublicKeyB64, string expectedPurpose,
        RecoveryEnv env, RecoveryStore store, long now)
    {
        var grant = OpenGrant(wire, issuerPublicKeyB64);
        ExactKeys(grant, "expiresAt", "install", "issuedAt", "kid", "machine", "product", "purpose", "request", "requestHash", "scope", "type", "v");
        if (Num(grant, "v") != 1 || Str(grant, "type") != "recovery-grant") throw Fail("GRANT_FIELDS", "Phản hồi sai loại hoặc phiên bản.");
        if (Str(grant, "kid") != KeyId(issuerPublicKeyB64)) throw Fail("KEY_ID", "Khóa cấp không khớp.");
        if (Str(grant, "purpose") != expectedPurpose) throw Fail("PURPOSE_MISMATCH", "Phản hồi không đúng mục đích.");

        // So với yêu cầu ĐANG CHỜ do chính ứng dụng lưu (không tin dữ liệu tự khai trong phản hồi).
        var pending = store.FindPending(Str(grant, "request"));
        if (pending == null) throw Fail("NO_PENDING", "Không có yêu cầu đang chờ cho phản hồi này (đã dùng, hết hạn hoặc không phải của máy này).");
        if (pending.State != "PENDING") throw Fail("REQUEST_CONSUMED", "Yêu cầu đã được sử dụng.");
        if (Sha256B64(pending.Canonical) != Str(grant, "requestHash")) throw Fail("REQUEST_HASH", "Phản hồi thuộc yêu cầu khác.");
        var request = ParseCanonical(pending.Canonical);
        foreach (var field in new[] { "product", "purpose", "machine", "install", "request" })
            if (Str(grant, field) != Str(request, field)) throw Fail("FIELD_MISMATCH", "Trường " + field + " không khớp yêu cầu.");
        var scope = ScopeOf(grant);
        if (Canonicalize(scope) != Canonicalize(ScopeOf(request))) throw Fail("SCOPE_MISMATCH", "Phạm vi không khớp yêu cầu.");
        RequireScope(expectedPurpose, scope);

        // So với môi trường hiện tại.
        if (Str(grant, "product") != env.Product) throw Fail("PRODUCT_MISMATCH", "Sai sản phẩm.");
        if (Str(grant, "machine") != env.Machine) throw Fail("MACHINE_MISMATCH", "Sai thiết bị.");
        if (Str(grant, "install") != env.Install) throw Fail("INSTALL_MISMATCH", "Sai bản cài.");
        if (Str(scope, "mst") != env.Mst) throw Fail("MST_MISMATCH", "Sai MST.");
        if (Str(scope, "database") != env.Database) throw Fail("DATABASE_MISMATCH", "Sai cơ sở dữ liệu.");
        if (!env.AccountExists(Str(scope, "account"))) throw Fail("ACCOUNT_MISSING", "Tài khoản đích không còn là quản trị viên hoạt động.");
        if (expectedPurpose == PurposeInstall && Str(scope, "sidHash") != env.SidHash) throw Fail("SID_MISMATCH", "Không phải tài khoản Windows đã yêu cầu.");

        // Thời hạn do ISSUER ký; đồng hồ máy cho lệch Skew.
        long issuedAt = Num(grant, "issuedAt"), expiresAt = Num(grant, "expiresAt"), createdAt = Num(request, "createdAt");
        if (expiresAt - issuedAt > MaxLifetime || expiresAt <= issuedAt) throw Fail("LIFETIME", "Thời hạn phản hồi quá dài hoặc không hợp lệ.");
        if (issuedAt < createdAt || issuedAt - createdAt > MaxLifetime) throw Fail("ISSUED_BEFORE_REQUEST", "Thời điểm cấp không hợp lệ so với yêu cầu.");
        if (issuedAt > now + Skew) throw Fail("GRANT_FUTURE", "Phản hồi chưa có hiệu lực.");
        if (now > expiresAt + Skew) throw Fail("GRANT_EXPIRED", "Phản hồi đã hết hạn (quá 15 phút). Tạo yêu cầu mới.");
        return grant;
    }

    // ---------- Giao dịch đổi mật khẩu + tiêu thụ yêu cầu (journal) ----------

    private static string AuditEvent(string purpose)
    {
        return purpose == PurposeInstall ? "AUTH_RESET_BY_INSTALL_ADMIN" : "AUTH_RESET_BY_LICENSE";
    }

    /// <summary>crash(point) cho phép kiểm thử mô phỏng mất điện ở: after-journal, after-committing, after-account, after-consume.</summary>
    internal static void Apply(RecoveryStore store, AccountStore accounts, string auditPath, IDictionary<string, object> grant,
        string newPassword, Action<string> crash = null)
    {
        crash = crash ?? (point => { });
        string target = Str(ScopeOf(grant), "account"), purpose = Str(grant, "purpose");
        if (store.ReadJournal() != null) throw Fail("JOURNAL_BUSY", "Còn giao dịch khôi phục dở dang; khởi động lại ứng dụng để hoàn tất.");
        var credential = accounts.PrepareCredential(newPassword);   // kiểm độ dài mật khẩu trước khi bắt đầu
        var journal = new RecoveryStore.Journal
        {
            Request = Str(grant, "request"), RequestHash = Str(grant, "requestHash"), Purpose = purpose, Target = target,
            State = "PREPARED", OldDigest = accounts.CredentialDigest(target), Credential = credential
        };
        store.WriteJournal(journal);
        crash("after-journal");
        // Ghi nhật ký TRƯỚC khi đổi: không có lần đặt lại nào mà không có dòng nhật ký.
        try { AuditLog.Append(auditPath, AuditEvent(purpose), target, "request=" + Fingerprint(journal.RequestHash)); }
        catch (Exception error)
        {
            store.DeleteJournal();
            throw new IOException("Không ghi được nhật ký nên chưa đổi mật khẩu. " + error.Message);
        }
        journal.State = "COMMITTING";
        store.WriteJournal(journal);
        crash("after-committing");
        accounts.ApplyCredential(target, journal.Credential);
        crash("after-account");
        store.MarkConsumed(journal.Request);
        crash("after-consume");
        store.DeleteJournal();
    }

    /// <summary>Gọi khi khởi động. PREPARED → bỏ (chưa đổi gì; yêu cầu vẫn dùng được trong hạn). COMMITTING → hoàn tất (đặt mật khẩu mới nếu chưa, tiêu thụ yêu cầu).</summary>
    internal static string Recover(RecoveryStore store, AccountStore accounts, string auditPath)
    {
        var journal = store.ReadJournal();
        if (journal == null) return "none";
        if (journal.State == "PREPARED")
        {
            try { AuditLog.Append(auditPath, "AUTH_RESET_ABORTED", journal.Target, "request=" + Fingerprint(journal.RequestHash)); } catch (Exception) { /* nhật ký phụ */ }
            store.DeleteJournal();
            return "rolled_back";
        }
        if (journal.State != "COMMITTING") throw Fail("JOURNAL_STATE", "Trạng thái journal khôi phục không hợp lệ.");
        if (!accounts.HasCredential(journal.Target, journal.Credential)) accounts.ApplyCredential(journal.Target, journal.Credential);
        store.MarkConsumed(journal.Request);
        store.DeleteJournal();
        return "rolled_forward";
    }
}

/// <summary>Kho yêu cầu chờ và journal khôi phục (DPAPI, ghi nguyên tử) + mã bản cài.</summary>
internal sealed class RecoveryStore
{
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 1 << 20 };
    private static readonly byte[] Context = Encoding.UTF8.GetBytes("com.hakgroup.baocaongay.recovery-v1");
    private readonly string pendingPath, journalPath;

    internal RecoveryStore(string directory)
    {
        pendingPath = Path.Combine(directory, "recovery-pending.hak");
        journalPath = Path.Combine(directory, "recovery-journal.hak");
    }

    public sealed class PendingEntry
    {
        public string Request { get; set; }
        public string Canonical { get; set; }
        public string State { get; set; }          // PENDING | CONSUMED
        public long CreatedAt { get; set; }
        public string Account { get; set; }
        public string Purpose { get; set; }
    }
    public sealed class PendingFile { public int Version { get; set; } public List<PendingEntry> Entries { get; set; } }
    public sealed class Journal
    {
        public string Request { get; set; }
        public string RequestHash { get; set; }
        public string Purpose { get; set; }
        public string Target { get; set; }
        public string State { get; set; }           // PREPARED | COMMITTING
        public string OldDigest { get; set; }
        public AccountStore.Credential Credential { get; set; }
    }

    private static T Read<T>(string path) where T : class
    {
        if (!File.Exists(path)) return null;
        try
        {
            var plain = ProtectedData.Unprotect(File.ReadAllBytes(path), Context, DataProtectionScope.CurrentUser);
            return Json.Deserialize<T>(Encoding.UTF8.GetString(plain));
        }
        catch (Exception) { throw new RecoveryException("STORE_CORRUPT", "Dữ liệu khôi phục mật khẩu trên máy bị hỏng nên không dùng được."); }
    }

    private static void Write(string path, object value)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        var protectedBytes = ProtectedData.Protect(Encoding.UTF8.GetBytes(Json.Serialize(value)), Context, DataProtectionScope.CurrentUser);
        string temp = path + ".tmp";
        using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            stream.Write(protectedBytes, 0, protectedBytes.Length);
            stream.Flush(true);
        }
        if (File.Exists(path)) File.Replace(temp, path, null);
        else File.Move(temp, path);
    }

    private PendingFile LoadPending(long now)
    {
        var file = Read<PendingFile>(pendingPath) ?? new PendingFile { Version = 1, Entries = new List<PendingEntry>() };
        if (file.Entries == null) file.Entries = new List<PendingEntry>();
        // Dọn yêu cầu đã quá hạn (kể cả dung sai) hoặc đã tiêu thụ quá 1 ngày.
        file.Entries.RemoveAll(e => e.State == "PENDING" ? now > e.CreatedAt + Hakr1.MaxLifetime + 2 * Hakr1.Skew + Hakr1.MaxLifetime
                                                         : now > e.CreatedAt + 86400);
        return file;
    }

    internal void AddPending(PendingEntry entry, long now)
    {
        var file = LoadPending(now);
        // Yêu cầu mới thay yêu cầu cũ cùng tài khoản và mục đích: phản hồi của mã cũ không còn dùng được.
        file.Entries.RemoveAll(e => e.State == "PENDING" && e.Account == entry.Account && e.Purpose == entry.Purpose);
        file.Entries.Add(entry);
        while (file.Entries.Count > 16) file.Entries.RemoveAt(0);
        Write(pendingPath, file);
    }

    internal PendingEntry FindPending(string request)
    {
        var file = Read<PendingFile>(pendingPath);
        return file == null || file.Entries == null ? null : file.Entries.FirstOrDefault(e => e.Request == request);
    }

    internal void MarkConsumed(string request)
    {
        var file = Read<PendingFile>(pendingPath);
        if (file == null || file.Entries == null) return;
        var entry = file.Entries.FirstOrDefault(e => e.Request == request);
        if (entry == null || entry.State == "CONSUMED") return;
        entry.State = "CONSUMED";
        Write(pendingPath, file);
    }

    internal Journal ReadJournal() { return Read<Journal>(journalPath); }
    internal void WriteJournal(Journal journal) { Write(journalPath, journal); }
    internal void DeleteJournal() { if (File.Exists(journalPath)) File.Delete(journalPath); }

    /// <summary>Mã bản cài: 16 byte ngẫu nhiên tạo lần chạy đầu, lưu bằng DPAPI ở thư mục gốc của bản cài (dùng chung mọi hồ sơ công ty).</summary>
    internal static string InstallId(string rootDirectory)
    {
        string path = Path.Combine(rootDirectory, "install-id.hak");
        var existing = Read<InstallFile>(path);
        if (existing != null && !string.IsNullOrEmpty(existing.Id))
        {
            Hakr1.Unb64(existing.Id, 16);
            return existing.Id;
        }
        var bytes = new byte[16];
        using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(bytes);
        var created = new InstallFile { Version = 1, Id = LicenseProtocol.Encode(bytes) };
        Write(path, created);
        return created.Id;
    }
    public sealed class InstallFile { public int Version { get; set; } public string Id { get; set; } }
}

/// <summary>Kiểm chứng chéo với prototype Node (QA/CI): cùng vector phải cho cùng mã hóa chuẩn tắc, cùng kết quả chữ ký và cùng mã khóa.</summary>
internal static class Hakr1Vectors
{
    internal static bool Run(string path)
    {
        var json = new JavaScriptSerializer { MaxJsonLength = 1 << 20 };
        var root = (IDictionary<string, object>)json.DeserializeObject(File.ReadAllText(path, new UTF8Encoding(false, true)));
        string publicKey = (string)root["publicKey"];
        bool ok = true;
        Action<string> bad = message => { ok = false; Console.Error.WriteLine("VECTOR LỖI: " + message); };

        foreach (IDictionary<string, object> entry in (IEnumerable)root["canonical"])
        {
            string expected = (string)entry["expected"];
            try { if (Hakr1.Canonicalize(entry["input"]) != expected) bad("canonical khác: " + expected); }
            catch (RecoveryException error) { bad("canonical ném " + error.Code + " cho " + expected); }
        }
        foreach (string text in (IEnumerable)root["rejectCanonical"])
        {
            try { Hakr1.ParseCanonical(text); bad("phải từ chối payload không chuẩn tắc: " + text); }
            catch (RecoveryException) { /* đúng mong đợi */ }
        }
        foreach (IDictionary<string, object> entry in (IEnumerable)root["grants"])
        {
            bool valid = (bool)entry["valid"];
            string wire = (string)entry["wire"];
            try
            {
                var grant = Hakr1.OpenGrant(wire, publicKey);
                if (!valid) bad("phản hồi sai phải bị từ chối: " + wire.Substring(0, 24));
                else if ((string)grant["kid"] != Hakr1.KeyId(publicKey)) bad("kid không khớp");
                else if (Hakr1.Canonicalize(grant) != (string)entry["canonical"]) bad("payload chuẩn tắc khác");
            }
            catch (RecoveryException error) { if (valid) bad("phản hồi đúng bị từ chối: " + error.Code); }
        }
        if (Hakr1.KeyId(publicKey) != (string)root["keyId"]) bad("keyId khác Node");
        return ok;
    }
}
