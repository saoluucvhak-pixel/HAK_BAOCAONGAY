using System;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

internal static class Program
{
    private const string Product = LicenseProtocol.Product;
    private static readonly byte[] StateContext = Encoding.UTF8.GetBytes(Product);
    private const int MaxFileBytes = 32768;
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = MaxFileBytes * 2 };
    private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    // Không gian dữ liệu của công ty đang chọn do ứng dụng truyền qua HAK_WORKSPACE_DIR; không có thì dùng chỗ mặc định cũ.
    private static readonly string LicensePath = Path.Combine(ResolveWorkspaceDir(), "license.haklic");

    private static string ResolveWorkspaceDir()
    {
        string requested = Environment.GetEnvironmentVariable("HAK_WORKSPACE_DIR");
        if (!string.IsNullOrWhiteSpace(requested) && Path.IsPathRooted(requested)) return Path.GetFullPath(requested);
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "HAK", "BaoCaoNgay");
    }
    private static readonly AccountStore Accounts = new AccountStore(
        Path.Combine(Path.GetDirectoryName(LicensePath), "account.hakaccount"));
    private static readonly string AuditPath = Path.Combine(Path.GetDirectoryName(LicensePath), "auth-audit.log");

    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            var policy = ReadPolicy();
            if (args.Length == 1 && args[0] == "enroll")
                return Enroll(policy, LicensePath, false);
            if (args.Length == 1 && args[0] == "enroll-install")
                return EnrollInstall(policy);
            if (args.Length == 1 && args[0] == "login")
            {
                var mode = Accounts.Read();
                if (mode == null) return AccountDialog.ChooseMode(Accounts) ? 0 : 1;
                if (!mode.Enabled) return 0;
                return AccountDialog.Credentials("Đăng nhập Báo cáo ngày", "Đăng nhập", Accounts.Verify,
                    false, null, null, () => RecoverPassword(policy)) ? 0 : 1;
            }
            if (args.Length == 1 && args[0] == "check-incoming")
            {
                // Giấy phép của công ty khác do bộ cài để chờ (chưa ghi đè giấy phép đang dùng).
                WriteCompany(ReadLicense(policy, LicensePath + ".incoming"));
                return 0;
            }
            if (args.Length == 1 && args[0] == "accept-incoming")
            {
                string incoming = LicensePath + ".incoming";
                ReadLicense(policy, incoming);
                ReplaceFile(incoming, LicensePath);
                return 0;
            }
            if (args.Length == 2 && args[0] == "choose-workspace")
            {
                var input = Json.Deserialize<WorkspaceDialogs.ChooseInput>(Utf8.GetString(ReadLimited(args[1], MaxFileBytes * 8)));
                string chosen = WorkspaceDialogs.Choose(input);
                if (chosen == null) return 1;
                Console.WriteLine(Convert.ToBase64String(Utf8.GetBytes(chosen)));
                return 0;
            }
            if (args.Length == 2 && args[0] == "new-workspace")
            {
                var input = Json.Deserialize<WorkspaceDialogs.NewInput>(Utf8.GetString(ReadLimited(args[1])));
                string choice;
                if (!WorkspaceDialogs.CreateNew(input, out choice)) return 1;
                Console.WriteLine(Convert.ToBase64String(Utf8.GetBytes(choice)));
                return 0;
            }
            if (args.Length == 1 && args[0] == "account-mode")
            {
                WriteAccountMode();
                return 0;
            }
            if (args.Length == 2 && args[0] == "configure-account")
            {
                bool enabled = Accounts.Read()?.Enabled == true;
                bool saved;
                if (args[1] == "enable" && !enabled)
                    saved = AccountDialog.Credentials("Bật đăng nhập", "Tạo tài khoản", Accounts.Enable, true);
                else if (args[1] == "disable" && enabled)
                    saved = AccountDialog.Credentials("Tắt đăng nhập", "Xác nhận tắt", Accounts.Disable);
                else
                    throw new InvalidOperationException("Chế độ tài khoản đã thay đổi. Mở lại Cấu hình.");
                if (!saved) return 1;
                WriteAccountMode();
                return 0;
            }
            if (args.Length == 2 && Regex.IsMatch(args[1], @"\A[0-9a-f]{32}\z"))
            {
                string pending = LicensePath + ".pending-" + args[1];
                if (args[0] == "enroll-change") return Enroll(policy, pending, true);
                if (args[0] == "discard-change")
                {
                    File.Delete(pending);
                    return 0;
                }
                if (args[0] == "commit-change")
                {
                    ReadLicense(policy, pending);
                    ReplaceFile(pending, LicensePath);
                    return 0;
                }
            }

            if (args.Length == 1 && args[0] == "check")
            {
                WriteCompany(ReadLicense(policy, LicensePath));
                return 0;
            }

            if (policy.qa && args.Length == 1 && args[0] == "check-other-machine-qa")
            {
                var installed = ReadInstalledAuthorization();
                try
                {
                    LicenseProtocol.OpenSetup(Convert.FromBase64String(installed.authorization),
                        policy.publicKey, installed.session, "foreign-machine");
                }
                catch (InvalidDataException error) when (error.Message == "Giấy phép thuộc ứng dụng hoặc thiết bị khác.")
                {
                    Console.Error.WriteLine("HAK-DEVICE-MISMATCH");
                    return 31;
                }
                return 0;
            }

            // Only the isolated Windows CI build accepts unattended test input.
            if (policy.qa && args.Length == 2 && args[0] == "prepare-install-qa")
            {
                var session = LicenseProtocol.NewSession();
                Directory.CreateDirectory(Path.GetDirectoryName(LicensePath));
                File.WriteAllBytes(LicensePath + ".pending-qa", Protect(Json.Serialize(session)));
                File.WriteAllText(args[1], Json.Serialize(new { device = session.wire }), Utf8);
                return 0;
            }
            if (policy.qa && args.Length == 3 && args[0] == "accept-install-qa")
            {
                string pending = LicensePath + ".pending-qa";
                var session = Json.Deserialize<LicenseProtocol.Session>(Unprotect(ReadLimited(pending)));
                File.Delete(pending);
                LicenseProtocol.VerifyResponse(Utf8.GetString(ReadLimited(args[2])).Trim(), policy.publicKey, session);
                AcceptFile(args[1], policy, session);
                if (Accounts.Read() == null) Accounts.InitializeDirect();
                return 0;
            }
            // QA CI only: password recovery by license, without dialogs.
            if (policy.qa && args.Length == 3 && args[0] == "enable-account-qa")
            {
                Accounts.Enable(args[1], args[2]);
                return 0;
            }
            if (policy.qa && args.Length == 3 && args[0] == "login-qa")
            {
                Accounts.Verify(args[1], args[2]);
                return 0;
            }
            if (policy.qa && args.Length == 2 && args[0] == "prepare-reset-qa")
            {
                var session = LicenseProtocol.NewSession();
                Directory.CreateDirectory(Path.GetDirectoryName(LicensePath));
                File.WriteAllBytes(LicensePath + ".pending-reset-qa", Protect(Json.Serialize(session)));
                File.WriteAllText(args[1], Json.Serialize(new { device = session.wire }), Utf8);
                return 0;
            }
            if (policy.qa && args.Length == 4 && args[0] == "accept-reset-qa")
            {
                string pending = LicensePath + ".pending-reset-qa";
                var session = Json.Deserialize<LicenseProtocol.Session>(Unprotect(ReadLimited(pending)));
                File.Delete(pending); // a pending request is good for one attempt
                VerifyRecovery(policy, session, Utf8.GetString(ReadLimited(args[2])), ReadLimited(args[1]));
                ApplyReset(args[3], session);
                return 0;
            }
            Console.Error.WriteLine("Usage: HAK-License check | enroll | enroll-install | login | account-mode");
            return 2;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error.Message);
            // Setup runs this helper with no console: show the failure instead of exiting silently.
            if (args.Length == 1 && (args[0] == "enroll-install" || args[0] == "enroll"))
                System.Windows.Forms.MessageBox.Show("Không khởi động được công cụ kích hoạt HAK.\n\n" + error,
                    "Kích hoạt HAK", System.Windows.Forms.MessageBoxButtons.OK, System.Windows.Forms.MessageBoxIcon.Error);
            return 1;
        }
    }

    /// <summary>Xác minh trả lời của HAK cho yêu cầu khôi phục: chữ ký HAK, đúng yêu cầu đang chờ, đúng máy, còn hạn. Không lưu giấy phép.</summary>
    private static void VerifyRecovery(Policy policy, LicenseProtocol.Session session, string responseText, byte[] setupFile)
    {
        LicenseProtocol.VerifyResponse(Regex.Replace(responseText ?? "", @"\s+", ""), policy.publicKey, session);
        Verify(setupFile, policy, session);
    }

    /// <summary>Ghi nhật ký TRƯỚC rồi mới đổi mật khẩu: không có lần đặt lại nào mà không có dòng AUTH_RESET_BY_LICENSE.</summary>
    private static void ApplyReset(string newPassword, LicenseProtocol.Session session)
    {
        var state = Accounts.Read();
        if (state == null || !state.Enabled) throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
        AccountStore.CheckPassword(newPassword);
        string request;
        using (var sha = SHA256.Create())
            request = BitConverter.ToString(sha.ComputeHash(Utf8.GetBytes(session.wire))).Replace("-", "").ToLowerInvariant().Substring(0, 12);
        try { AuditLog.Append(AuditPath, "AUTH_RESET_BY_LICENSE", state.Username, "request=" + request); }
        catch (Exception error) { throw new IOException("Không ghi được nhật ký nên chưa đổi mật khẩu. " + error.Message); }
        Accounts.ResetPassword(newPassword);
    }

    /// <summary>Quên mật khẩu: tạo yêu cầu HAK4 mới, chờ HAK cấp mã HAKA4 và file .haksetup, rồi cho đặt mật khẩu mới.</summary>
    private static bool RecoverPassword(Policy policy)
    {
        var state = Accounts.Read();
        if (state == null || !state.Enabled) throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
        var session = LicenseProtocol.NewSession();
        var info = new ActivationDialog.Info
        {
            Application = "Báo cáo ngày HAK", LicenseCode = Product, MachineCode = MachineIdentity.Fingerprint.Value
        };
        var options = new ActivationDialog.Options
        {
            WindowTitle = "Khôi phục mật khẩu quản trị Báo cáo ngày HAK", Heading = "Quên mật khẩu quản trị",
            Subtitle = "Gửi mã yêu cầu cho HAK. Có mã phản hồi và file thì làm tiếp để đặt mật khẩu mới."
        };
        bool approved = ActivationDialog.Run(info, session.wire,
            () => { session = LicenseProtocol.NewSession(); return session.wire; },
            text => LicenseProtocol.VerifyResponse(Regex.Replace(text, @"\s+", ""), policy.publicKey, session),
            file => Verify(ReadLimited(file), policy, session), options);
        if (!approved) return false;
        return AccountDialog.Credentials("Đặt mật khẩu mới", "Đặt mật khẩu", (user, password) => ApplyReset(password, session),
            true, null, state.Username);
    }

    private static void WriteAccountMode()
    {
        var mode = Accounts.Read();
        if (mode == null) throw new InvalidOperationException("Chưa chọn chế độ tài khoản.");
        Console.WriteLine(mode.Enabled ? "account" : "direct");
    }

    private static bool EnsureAccountMode()
    {
        return Accounts.Read() != null || AccountDialog.ChooseMode(Accounts);
    }

    private static int EnrollInstall(Policy policy)
    {
        string pending = LicensePath + ".install-" + Guid.NewGuid().ToString("N");
        try
        {
            if (Enroll(policy, pending, false) != 0 || !EnsureAccountMode()) return 1;
            string target = LicensePath;
            if (File.Exists(LicensePath))
            {
                License existing = null;
                try { existing = ReadLicense(policy, LicensePath); }
                catch (Exception) { /* giấy phép cũ không đọc được: coi như chưa có, ghi giấy phép mới như thường */ }
                var added = ReadLicense(policy, pending);
                if (existing != null && !SameCompany(existing.company, added.company))
                {
                    // Khác công ty: KHÔNG ghi đè giấy phép đang dùng. Để chờ; lần mở app đầu tiên sẽ hỏi tạo dữ liệu riêng cho công ty mới.
                    target = LicensePath + ".incoming";
                    System.Windows.Forms.MessageBox.Show(
                        "Giấy phép vừa nhập thuộc công ty khác với giấy phép đang có trên máy.\n\n" +
                        "Đang dùng: " + Describe(existing.company) + "\nVừa nhập: " + Describe(added.company) + "\n\n" +
                        "Cài đặt KHÔNG ghi đè giấy phép và dữ liệu hiện tại. Khi mở Báo cáo ngày lần đầu, ứng dụng sẽ hỏi bạn " +
                        "tạo dữ liệu riêng cho công ty mới và chọn thư mục lưu.",
                        "Kích hoạt HAK", System.Windows.Forms.MessageBoxButtons.OK, System.Windows.Forms.MessageBoxIcon.Information);
                }
            }
            ReplaceFile(pending, target);
            return 0;
        }
        finally { if (File.Exists(pending)) File.Delete(pending); }
    }

    private static string MstKey(string value)
    {
        return Regex.Replace(value ?? "", "[^0-9A-Za-z]", "").ToUpperInvariant();
    }

    private static string Describe(Company company)
    {
        string mst = MstKey(company.MST);
        return (company.TenCty ?? "") + (mst.Length > 0 ? " (MST " + company.MST + ")" : " (chưa có MST)");
    }

    /// <summary>Cùng luật với company-change.js: MST khác (10 số đầu) là công ty khác; chưa có MST thì so tên.</summary>
    private static bool SameCompany(Company oldCompany, Company newCompany)
    {
        string x = MstKey(oldCompany.MST), y = MstKey(newCompany.MST);
        bool sameName = string.Equals((oldCompany.TenCty ?? "").Trim(), (newCompany.TenCty ?? "").Trim(), StringComparison.OrdinalIgnoreCase);
        if (x.Length == 0 && y.Length == 0) return sameName;
        if (x.Length == 0) return sameName;
        if (y.Length == 0) return false;
        return x.Substring(0, Math.Min(10, x.Length)) == y.Substring(0, Math.Min(10, y.Length));
    }

    private static int Enroll(Policy policy, string path, bool reportCompany)
    {
        try
        {
            var session = LicenseProtocol.NewSession();
            var info = new ActivationDialog.Info
            {
                Application = "Báo cáo ngày HAK", LicenseCode = Product, MachineCode = MachineIdentity.Fingerprint.Value
            };
            return ActivationDialog.Run(info, session.wire,
                () => { session = LicenseProtocol.NewSession(); return session.wire; },
                text => LicenseProtocol.VerifyResponse(Regex.Replace(text, @"\s+", ""), policy.publicKey, session),
                file =>
                {
                    var license = AcceptFile(file, policy, session, path);
                    if (reportCompany) WriteCompany(license);
                }) ? 0 : 1;
        }
        catch (Exception error)
        {
            System.Windows.Forms.MessageBox.Show("Không tạo được mã yêu cầu trên máy này. " + error.Message,
                "Kích hoạt HAK", System.Windows.Forms.MessageBoxButtons.OK, System.Windows.Forms.MessageBoxIcon.Error);
            return 1;
        }
    }

    private static License ReadLicense(Policy policy, string path)
    {
        var installed = ReadInstalledAuthorization(path);
        return Verify(Convert.FromBase64String(installed.authorization), policy, installed.session);
    }

    private static void WriteCompany(License license)
    {
        Console.WriteLine(Convert.ToBase64String(Utf8.GetBytes(Json.Serialize(license.company))));
    }

    private static Policy ReadPolicy()
    {
        using (Stream resource = Assembly.GetExecutingAssembly().GetManifestResourceStream("hak-license-policy.json"))
        {
            if (resource == null) throw new InvalidDataException("HAK issuer policy is missing.");
            using (var reader = new StreamReader(resource, Utf8))
                return Json.Deserialize<Policy>(reader.ReadToEnd());
        }
    }

    private static byte[] ReadLimited(string file, int limit = MaxFileBytes)
    {
        using (var stream = File.OpenRead(file))
        {
            if (stream.Length <= 0 || stream.Length > limit)
                throw new InvalidDataException("Invalid HAK license file length.");
            using (var reader = new BinaryReader(stream))
                return reader.ReadBytes((int)stream.Length);
        }
    }

    private static License AcceptFile(string file, Policy policy, LicenseProtocol.Session session, string destination = null)
    {
        var blob = ReadLimited(file);
        var license = Verify(blob, policy, session);
        SaveLicense(blob, session, destination ?? LicensePath);
        return license;
    }

    private static License Verify(byte[] blob, Policy policy, LicenseProtocol.Session session)
    {
        var license = LicenseProtocol.OpenSetup(blob, policy.publicKey, session, MachineIdentity.Fingerprint.Value);
        if (license.company == null) throw new InvalidDataException("File phản hồi thiếu thông tin công ty.");
        ValidateCompany(license.company);
        return license;
    }

    private static void ValidateCompany(Company profile)
    {
        if (string.IsNullOrWhiteSpace(profile.TenCty) || profile.TenCty.Length > 200)
            throw new InvalidDataException("Tên công ty trong file HAK không hợp lệ.");
        ValidateSource(profile.PhieuCan, "Phiếu cân", true);
        ValidateSource(profile.DNTT, "Đề nghị thanh toán", true);
        ValidateSource(profile.HDNCC, "Hợp đồng NCC", false);
        ValidateSource(profile.Hosokeo, "Hồ sơ keo", false);
        ValidateSource(profile.XuatHang, "Xuất hàng", false, true);
    }

    private static void ValidateSource(string address, string label, bool required, bool wholeSheet = false)
    {
        address = (address ?? "").Trim();
        if (!required && address.Length == 0) return;
        Uri url;
        if (address.Length > 2000 || address.IndexOfAny(new[] { '\'', '"', '`', '<', '>', '\\', '\r', '\n' }) >= 0 ||
            !Uri.TryCreate(address, UriKind.Absolute, out url) || url.Scheme != "https" ||
            url.Host != "docs.google.com" || !url.IsDefaultPort || !string.IsNullOrEmpty(url.UserInfo))
            throw new InvalidDataException(label + " cần liên kết Google Sheets HTTPS hợp lệ.");
        if (wholeSheet)
        {
            var sheet = Regex.Match(url.AbsolutePath, @"^/spreadsheets/d/([A-Za-z0-9_-]+)(?:/|$)");
            if (!sheet.Success || sheet.Groups[1].Value == "e")
                throw new InvalidDataException(label + " cần liên kết của cả file Google Sheets.");
            return;
        }
        var query = System.Web.HttpUtility.ParseQueryString(url.Query);
        bool published = Regex.IsMatch(url.AbsolutePath, @"^/spreadsheets/d/e/[^/]+/pub/?$") && query.GetValues("output")?[0] == "csv";
        bool exported = Regex.IsMatch(url.AbsolutePath, @"^/spreadsheets/d/[^/]+/export/?$") && query.GetValues("format")?[0] == "csv";
        if (!published && !exported) throw new InvalidDataException(label + " cần liên kết xuất CSV.");
    }

    private static byte[] Protect(string data)
    {
        return ProtectedData.Protect(Utf8.GetBytes(data), StateContext, DataProtectionScope.CurrentUser);
    }

    private static string Unprotect(byte[] data)
    {
        return Utf8.GetString(ProtectedData.Unprotect(data, StateContext, DataProtectionScope.CurrentUser));
    }

    private static InstalledAuthorization ReadInstalledAuthorization(string path = null)
    {
        var stored = Json.Deserialize<InstalledAuthorization>(Unprotect(ReadLimited(path ?? LicensePath, MaxFileBytes * 2)));
        if (stored?.session == null || string.IsNullOrEmpty(stored.authorization))
            throw new InvalidDataException("Cần mã phản hồi cho lần cài này.");
        return stored;
    }

    private static void SaveLicense(byte[] blob, LicenseProtocol.Session session, string destination)
    {
        string directory = Path.GetDirectoryName(destination);
        Directory.CreateDirectory(directory);
        string temp = Path.Combine(directory, Path.GetRandomFileName());
        try
        {
            var installed = new InstalledAuthorization
            {
                session = session, authorization = Convert.ToBase64String(blob)
            };
            File.WriteAllBytes(temp, Protect(Json.Serialize(installed)));
            ReplaceFile(temp, destination);
        }
        finally { File.Delete(temp); }
    }

    private static void ReplaceFile(string source, string destination)
    {
        if (File.Exists(destination)) File.Replace(source, destination, null);
        else File.Move(source, destination);
    }

    public sealed class InstalledAuthorization
    {
        public LicenseProtocol.Session session { get; set; }
        public string authorization { get; set; }
    }
    public sealed class Policy { public string publicKey { get; set; } public bool qa { get; set; } }
    public sealed class Company
    {
        public string TenCty { get; set; }
        public string DiaChi { get; set; }
        public string MST { get; set; }
        public string SDT { get; set; }
        public string MaHS { get; set; }
        public string NhaMay { get; set; }
        public string DiaChiThuMua { get; set; }
        public string PhieuCan { get; set; }
        public string DNTT { get; set; }
        public string HDNCC { get; set; }
        public string Hosokeo { get; set; }
        public string XuatHang { get; set; }
    }
    public sealed class License
    {
        public Company company { get; set; }
    }
}
