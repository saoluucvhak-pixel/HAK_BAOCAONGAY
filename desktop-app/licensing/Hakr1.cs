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

// Recovery V1.0: yêu cầu HAKR1, phản hồi HAKRA1, purpose RESET_ADMIN_PASSWORD (HAK_RECOVERY_PROTOCOL_SPEC_V1.0.md). Chữ ký Ed25519 trong miền riêng
// "hak-recovery-response-v1\n", tách khỏi HAK4/HAKA4/.haksetup v4 (không đổi). CHỈ chạy ở bản QA cho đến khi giao thức và chính sách khóa được duyệt (policy.qa).
// Phạm vi của Báo cáo ngày: COMPANY_ADMIN. Install Admin dùng Windows Authentication nên KHÔNG khôi phục bằng HAKR1 (INSTALL_ADMIN → RECOVERY_UNSUPPORTED).

internal sealed class RecoveryException : Exception
{
    public string Code { get; private set; }
    public RecoveryException(string code, string message) : base(message) { Code = code.StartsWith("RECOVERY_") ? code : "RECOVERY_" + code; }
}

internal sealed class RecoveryEnv
{
    public string Product, Machine, Install, Company, Mst, Database;
    public Func<string, bool> AccountActive;   // accountId ổn định (UserId) → còn là quản trị viên hoạt động
}

/// <summary>Kết quả xác minh phản hồi: nội dung đã kiểm + hạn quyền đặt lại (tối đa 5 phút, không vượt hạn phản hồi).</summary>
internal sealed class VerifiedGrant
{
    public IDictionary<string, object> Grant;
    public long GrantExpiresAt;
}

internal static class Hakr1
{
    internal const string Domain = "hak-recovery-response-v1\n";
    internal const string PurposeReset = "RESET_ADMIN_PASSWORD";
    internal const string KindCompany = "COMPANY_ADMIN";
    internal const long RequestTtl = 86400;   // yêu cầu hiệu lực 24 giờ
    internal const long ResponseTtl = 900;    // phản hồi hiệu lực 15 phút
    internal const long GrantTtl = 300;       // quyền đặt lại tối đa 5 phút sau khi xác minh
    internal const long Skew = 60;            // lệch đồng hồ tối đa 60 giây
    internal const int MaxAttempts = 5;       // tối đa 5 lần xác minh sai cho một yêu cầu, sau đó phải tạo yêu cầu mới (Q7)
    private const string RequestPrefix = "HAKR1.";
    private const string GrantPrefix = "HAKRA1.";
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 65536 };
    private static readonly Regex Product = new Regex(@"\Acom\.hakgroup\.[a-z0-9][a-z0-9.-]{0,63}\z", RegexOptions.CultureInvariant);
    private static readonly Regex Mst = new Regex(@"\A\d{10}(-\d{3})?\z", RegexOptions.CultureInvariant);
    private static readonly Regex Ident = new Regex(@"\A[A-Za-z0-9-]{1,64}\z", RegexOptions.CultureInvariant);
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

    private static void RequireScope(IDictionary<string, object> scope)
    {
        string kind = Str(scope, "kind");
        if (kind != KindCompany) throw Fail("UNSUPPORTED", "Phạm vi khôi phục không được hỗ trợ (Install Admin dùng Windows Authentication).");
        ExactKeys(scope, "accountId", "companyId", "databaseId", "kind", "mst");
        string mst = Str(scope, "mst"), database = Str(scope, "databaseId"), account = Str(scope, "accountId"), company = Str(scope, "companyId");
        if (mst == null || !Mst.IsMatch(mst)) throw Fail("SCOPE_MST", "MST không đúng định dạng.");
        if (database == null || !Uuid.IsMatch(database)) throw Fail("SCOPE_DB", "databaseId không đúng định dạng.");
        if (account == null || !Ident.IsMatch(account)) throw Fail("SCOPE_ACCOUNT", "Mã tài khoản đích không hợp lệ.");
        if (company == null || !Ident.IsMatch(company)) throw Fail("SCOPE_COMPANY", "companyId không hợp lệ.");
    }

    private static void RequireRequest(IDictionary<string, object> request)
    {
        ExactKeys(request, "createdAt", "expiresAt", "installationId", "machine", "nonce", "product", "purpose", "requestId", "scope", "type", "v");
        if (Num(request, "v") != 1 || Str(request, "type") != "recovery-request") throw Fail("REQUEST_TYPE", "Sai loại hoặc phiên bản yêu cầu.");
        if (Str(request, "purpose") != PurposeReset) throw Fail("PURPOSE", "Mục đích khôi phục không được hỗ trợ.");
        string product = Str(request, "product");
        if (product == null || !Product.IsMatch(product)) throw Fail("PRODUCT", "Mã ứng dụng không hợp lệ.");
        foreach (var field in new[] { "machine", "installationId", "requestId", "nonce" }) Unb64(Str(request, field), 16);
        long created = Num(request, "createdAt");
        if (created <= 0) throw Fail("CREATED_AT", "createdAt không hợp lệ.");
        if (Num(request, "expiresAt") != created + RequestTtl) throw Fail("EXPIRES_AT", "Hạn yêu cầu phải đúng 24 giờ.");
        RequireScope(ScopeOf(request));
    }

    // ---------- Bên yêu cầu ----------

    /// <summary>Tạo yêu cầu, ghi yêu cầu chờ (DPAPI) TRƯỚC khi trả mã để hiển thị. Yêu cầu mới vô hiệu hóa yêu cầu cũ của cùng tài khoản + phạm vi. backdate chỉ cho kiểm thử QA.</summary>
    internal static string CreateRequest(RecoveryStore store, string product, string machine, string installationId, string companyId,
        string accountId, string mst, string databaseId, long now, long backdate = 0)
    {
        var scope = new Dictionary<string, object>
        {
            { "accountId", accountId }, { "companyId", companyId }, { "databaseId", databaseId }, { "kind", KindCompany }, { "mst", mst }
        };
        var random = new byte[32];
        using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(random);
        long created = now - backdate;
        var request = new Dictionary<string, object>
        {
            { "v", 1 }, { "type", "recovery-request" }, { "product", product }, { "purpose", PurposeReset },
            { "machine", machine }, { "installationId", installationId },
            { "requestId", LicenseProtocol.Encode(random.Take(16).ToArray()) }, { "nonce", LicenseProtocol.Encode(random.Skip(16).ToArray()) },
            { "createdAt", created }, { "expiresAt", created + RequestTtl }, { "scope", scope }
        };
        RequireRequest(request);
        string canonical = Canonicalize(request);
        store.AddPending(new RecoveryStore.PendingEntry
        {
            Request = (string)request["requestId"], Canonical = canonical, State = "PENDING",
            CreatedAt = created, ExpiresAt = created + RequestTtl, Account = KindCompany + ":" + accountId
        }, now);
        return RequestPrefix + LicenseProtocol.Encode(Encoding.UTF8.GetBytes(canonical));
    }

    // ---------- Bên kiểm tra ----------

    /// <summary>Tách phản hồi HAKRA1, kiểm chữ ký Ed25519 trong miền hak-recovery-response-v1, đọc payload chuẩn tắc. Khóa kiểm chỉ là khóa ghim trong ứng dụng.</summary>
    internal static IDictionary<string, object> OpenGrant(string wire, string issuerPublicKeyB64)
    {
        wire = Regex.Replace(wire ?? "", @"\s+", "");
        var parts = wire.Split('.');
        if (wire.Length > 4096 || parts.Length != 3 || parts[0] + "." != GrantPrefix) throw Fail("GRANT_WIRE", "Mã phản hồi HAKRA1 không hợp lệ.");
        string text = new UTF8Encoding(false, true).GetString(Unb64(parts[1]));
        byte[] signature = Unb64(parts[2], 64);
        var verifier = new Ed25519Signer();
        verifier.Init(false, new Ed25519PublicKeyParameters(Unb64(issuerPublicKeyB64, 32), 0));
        var signed = Encoding.UTF8.GetBytes(Domain + text);
        verifier.BlockUpdate(signed, 0, signed.Length);
        if (!verifier.VerifySignature(signature)) throw Fail("SIGNATURE", "Phản hồi thiếu chữ ký hợp lệ của HAK hoặc đã bị sửa.");
        return ParseCanonical(text);
    }

    /// <summary>Kiểm tra phản hồi. Mọi bước phải đạt; hỏng một bước thì ném RecoveryException và không đổi gì. Chưa cấp phiên quản trị.</summary>
    internal static VerifiedGrant VerifyGrant(string wire, string issuerPublicKeyB64, RecoveryEnv env, RecoveryStore store, long now)
    {
        var grant = OpenGrant(wire, issuerPublicKeyB64);
        ExactKeys(grant, "expiresAt", "installationId", "issuedAt", "kid", "machine", "product", "purpose", "requestHash", "requestId", "responseId", "scope", "type", "v");
        if (Num(grant, "v") != 1 || Str(grant, "type") != "recovery-response") throw Fail("GRANT_FIELDS", "Phản hồi sai loại hoặc phiên bản.");
        if (Str(grant, "kid") != KeyId(issuerPublicKeyB64)) throw Fail("KEY_ID", "Khóa cấp không khớp.");
        Unb64(Str(grant, "responseId"), 16);
        if (Str(grant, "purpose") != PurposeReset) throw Fail("PURPOSE_MISMATCH", "Phản hồi không đúng mục đích.");
        var scope = ScopeOf(grant);
        RequireScope(scope);   // INSTALL_ADMIN và phạm vi lạ bị từ chối ở đây (capability của Báo cáo ngày = COMPANY_ADMIN)

        // So với yêu cầu ĐANG CHỜ do chính ứng dụng lưu (không tin dữ liệu tự khai trong phản hồi).
        var pending = store.FindPending(Str(grant, "requestId"));
        if (pending == null) throw Fail("NO_PENDING", "Không có yêu cầu đang chờ cho phản hồi này (đã dùng, hết hạn hoặc không phải của máy này).");
        if (pending.State == "LOCKED") throw Fail("TOO_MANY_ATTEMPTS", "Đã nhập sai quá " + MaxAttempts + " lần cho yêu cầu này. Tạo yêu cầu mới.");
        if (pending.State == "SUPERSEDED") throw Fail("REQUEST_SUPERSEDED", "Yêu cầu đã bị thay bằng yêu cầu mới hơn.");
        if (pending.State != "PENDING") throw Fail("REQUEST_CONSUMED", "Yêu cầu đã được sử dụng.");
        if (Sha256B64(pending.Canonical) != Str(grant, "requestHash")) throw Fail("REQUEST_HASH", "Phản hồi thuộc yêu cầu khác.");
        var request = ParseCanonical(pending.Canonical);
        foreach (var field in new[] { "product", "purpose", "machine", "installationId", "requestId" })
            if (Str(grant, field) != Str(request, field)) throw Fail("FIELD_MISMATCH", "Trường " + field + " không khớp yêu cầu.");
        if (Canonicalize(scope) != Canonicalize(ScopeOf(request))) throw Fail("SCOPE_MISMATCH", "Phạm vi không khớp yêu cầu.");

        // So với môi trường hiện tại.
        if (Str(grant, "product") != env.Product) throw Fail("PRODUCT_MISMATCH", "Sai sản phẩm.");
        if (Str(grant, "machine") != env.Machine) throw Fail("MACHINE_MISMATCH", "Sai thiết bị.");
        if (Str(grant, "installationId") != env.Install) throw Fail("INSTALL_MISMATCH", "Sai bản cài.");
        if (Str(scope, "companyId") != env.Company) throw Fail("COMPANY_MISMATCH", "Sai công ty.");
        if (Str(scope, "mst") != env.Mst) throw Fail("MST_MISMATCH", "Sai MST.");
        if (Str(scope, "databaseId") != env.Database) throw Fail("DATABASE_MISMATCH", "Sai cơ sở dữ liệu.");
        if (!env.AccountActive(Str(scope, "accountId"))) throw Fail("ACCOUNT_MISSING", "Tài khoản đích không còn là quản trị viên hoạt động.");

        // Thời hạn do ISSUER ký; đồng hồ máy cho lệch Skew.
        long issuedAt = Num(grant, "issuedAt"), expiresAt = Num(grant, "expiresAt"), createdAt = Num(request, "createdAt"), requestExpires = Num(request, "expiresAt");
        if (now > requestExpires + Skew) throw Fail("REQUEST_EXPIRED", "Yêu cầu đã quá 24 giờ. Tạo yêu cầu mới.");
        if (expiresAt - issuedAt > ResponseTtl || expiresAt <= issuedAt) throw Fail("LIFETIME", "Thời hạn phản hồi quá dài hoặc không hợp lệ.");
        if (issuedAt < createdAt - Skew || issuedAt > requestExpires + Skew) throw Fail("ISSUED_OUT_OF_WINDOW", "Thời điểm cấp không hợp lệ so với yêu cầu.");
        if (issuedAt > now + Skew) throw Fail("GRANT_FUTURE", "Phản hồi chưa có hiệu lực.");
        if (now > expiresAt + Skew) throw Fail("GRANT_EXPIRED", "Phản hồi đã hết hạn (quá 15 phút). Tạo yêu cầu mới.");
        return new VerifiedGrant { Grant = grant, GrantExpiresAt = Math.Min(now + GrantTtl, expiresAt) };
    }

    // ---------- Giao dịch đổi mật khẩu + tiêu thụ yêu cầu (journal) ----------

    private static void TryAudit(string auditPath, string action, string target, string detail)
    {
        try { AuditLog.Append(auditPath, action, target, detail); } catch (Exception) { /* nhật ký bổ sung: không đổi kết quả giao dịch */ }
    }

    /// <summary>
    /// PREPARED → VERIFIED → STAGED → COMMITTING → COMMITTED → CLEANED. crash(point) cho kiểm thử mô phỏng mất điện ở: after-prepared, after-verified,
    /// after-staged, after-committing, after-account, after-committed. Trước COMMITTING mọi lỗi giữ nguyên credential cũ.
    /// </summary>
    internal static void Apply(RecoveryStore store, AccountStore accounts, string auditPath, VerifiedGrant verified, string newPassword, long now,
        Action<string> crash = null)
    {
        crash = crash ?? (point => { });
        var grant = verified.Grant;
        string accountId = Str(ScopeOf(grant), "accountId");
        string username = accounts.UsernameOf(accountId);
        if (username == null) throw Fail("ACCOUNT_MISSING", "Tài khoản đích không còn là quản trị viên hoạt động.");
        if (store.ReadJournal() != null) throw Fail("JOURNAL_BUSY", "Còn giao dịch khôi phục dở dang; khởi động lại ứng dụng để hoàn tất.");
        var credential = accounts.PrepareCredential(newPassword);   // kiểm độ dài mật khẩu trước khi bắt đầu
        var journal = new RecoveryStore.Journal
        {
            Request = Str(grant, "requestId"), RequestHash = Str(grant, "requestHash"), Target = accountId, State = "PREPARED",
            OldDigest = accounts.CredentialDigest(username), Credential = credential, GrantExpiresAt = verified.GrantExpiresAt
        };
        store.WriteJournal(journal);
        crash("after-prepared");
        if (now > verified.GrantExpiresAt + Skew)
        {
            store.DeleteJournal();
            throw Fail("GRANT_EXPIRED", "Quyền đặt lại đã hết hạn (5 phút). Xác minh lại mã phản hồi nếu còn hiệu lực, hoặc tạo yêu cầu mới.");
        }
        journal.State = "VERIFIED";
        store.WriteJournal(journal);
        crash("after-verified");
        // Ghi nhật ký TRƯỚC khi đổi: không có lần đặt lại nào mà không có dòng nhật ký; lỗi ghi ⇒ không đổi gì.
        try { AuditLog.Append(auditPath, "RECOVERY_RESET_AUTHORIZED", username, "request=" + Fingerprint(journal.RequestHash)); }
        catch (Exception error)
        {
            store.DeleteJournal();
            throw new IOException("Không ghi được nhật ký nên chưa đổi mật khẩu. " + error.Message);
        }
        journal.State = "STAGED";
        store.WriteJournal(journal);
        crash("after-staged");
        journal.State = "COMMITTING";
        store.WriteJournal(journal);
        crash("after-committing");
        accounts.ApplyCredential(username, journal.Credential);   // đổi đúng một tài khoản, xóa khóa tạm của chính nó
        crash("after-account");
        store.MarkConsumed(journal.Request);
        TryAudit(auditPath, "RECOVERY_RESET_COMMITTED", username, "request=" + Fingerprint(journal.RequestHash));
        journal.State = "COMMITTED";
        store.WriteJournal(journal);
        crash("after-committed");
        store.DeleteJournal();   // CLEANED
    }

    /// <summary>Gọi khi khởi động. Trước COMMITTING → hủy (credential cũ giữ nguyên, yêu cầu còn dùng được trong hạn). COMMITTING/COMMITTED → hoàn tất.</summary>
    internal static string Recover(RecoveryStore store, AccountStore accounts, string auditPath)
    {
        var journal = store.ReadJournal();
        if (journal == null) return "none";
        if (journal.State == "PREPARED" || journal.State == "VERIFIED" || journal.State == "STAGED")
        {
            TryAudit(auditPath, "RECOVERY_ROLLBACK", journal.Target, "request=" + Fingerprint(journal.RequestHash));
            store.DeleteJournal();
            return "rolled_back";
        }
        if (journal.State != "COMMITTING" && journal.State != "COMMITTED") throw Fail("JOURNAL_STATE", "Trạng thái journal khôi phục không hợp lệ.");
        string username = accounts.UsernameOf(journal.Target);
        if (username == null) throw Fail("ACCOUNT_MISSING", "Tài khoản đích của giao dịch dở dang không còn; giữ nguyên journal.");
        if (!accounts.HasCredential(username, journal.Credential)) accounts.ApplyCredential(username, journal.Credential);
        store.MarkConsumed(journal.Request);
        if (journal.State == "COMMITTING") TryAudit(auditPath, "RECOVERY_RESET_COMMITTED", username, "request=" + Fingerprint(journal.RequestHash));   // COMMITTED: dòng này đã ghi trước khi mất điện
        store.DeleteJournal();
        return "rolled_forward";
    }
}

/// <summary>Kho yêu cầu chờ và journal khôi phục (DPAPI, ghi nguyên tử) + mã bản cài.</summary>
internal sealed class RecoveryStore
{
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 1 << 20 };
    private static readonly byte[] Context = Encoding.UTF8.GetBytes("com.hakgroup.baocaongay.recovery-v1");   // khóa DPAPI riêng: trạng thái khôi phục không nằm trong sao lưu nghiệp vụ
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
        public string State { get; set; }          // PENDING | CONSUMED | SUPERSEDED | LOCKED (quá số lần xác minh sai)
        public int Attempts { get; set; }
        public long CreatedAt { get; set; }
        public long ExpiresAt { get; set; }
        public string Account { get; set; }        // "COMPANY_ADMIN:<accountId>": mỗi tài khoản + phạm vi một yêu cầu hiệu lực
    }
    public sealed class PendingFile { public int Version { get; set; } public List<PendingEntry> Entries { get; set; } }
    public sealed class Journal
    {
        public string Request { get; set; }
        public string RequestHash { get; set; }
        public string Target { get; set; }          // accountId ổn định
        public string State { get; set; }           // PREPARED | VERIFIED | STAGED | COMMITTING | COMMITTED
        public long GrantExpiresAt { get; set; }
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
        // Dọn yêu cầu quá hạn (24 giờ + dung sai) hoặc đã tiêu thụ/bị thay quá 1 ngày sau khi hết hạn: khởi động lại không kéo dài hạn.
        file.Entries.RemoveAll(e => e.State == "PENDING" ? now > e.ExpiresAt + Hakr1.Skew : now > e.ExpiresAt + 86400);
        return file;
    }

    internal void AddPending(PendingEntry entry, long now)
    {
        var file = LoadPending(now);
        // Yêu cầu mới vô hiệu hóa yêu cầu cũ của cùng tài khoản + phạm vi: phản hồi của mã cũ không còn dùng được.
        foreach (var older in file.Entries.Where(e => e.State == "PENDING" && e.Account == entry.Account)) older.State = "SUPERSEDED";
        file.Entries.Add(entry);
        while (file.Entries.Count > 16)
        {
            int index = file.Entries.FindIndex(e => e.State != "PENDING");   // ưu tiên bỏ mục đã dùng/bị thay/bị khóa, giữ yêu cầu còn hiệu lực
            file.Entries.RemoveAt(index >= 0 ? index : 0);
        }
        Write(pendingPath, file);
    }

    /// <summary>Ghi nhận một lần xác minh sai cho yêu cầu đang hiệu lực của tài khoản; đủ MaxAttempts thì khóa yêu cầu. Trả true nếu vừa bị khóa.</summary>
    internal bool RegisterFailure(string accountKey, int limit, long now)
    {
        var file = Read<PendingFile>(pendingPath);
        if (file == null || file.Entries == null) return false;
        var entry = file.Entries.FirstOrDefault(e => e.State == "PENDING" && e.Account == accountKey && now <= e.ExpiresAt + Hakr1.Skew);
        if (entry == null) return false;
        entry.Attempts++;
        bool locked = entry.Attempts >= limit;
        if (locked) entry.State = "LOCKED";
        Write(pendingPath, file);
        return locked;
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
