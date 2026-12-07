using System.Collections.Generic;
using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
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
    // Mốc đồng hồ CHUNG cho mọi hồ sơ công ty của bản cài (thư mục gốc, không phải thư mục từng công ty).
    private static readonly string ClockRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "HAK", "BaoCaoNgay");
    private static readonly ClockGuard Clock = new ClockGuard(Path.Combine(ClockRoot, "license", "clock.json"), Path.Combine(ClockRoot, "clock-audit.log"));
    private static readonly string AuditPath = Path.Combine(Path.GetDirectoryName(LicensePath), "auth-audit.log");
    private static readonly AccountStore Accounts = new AccountStore(
        Path.Combine(Path.GetDirectoryName(LicensePath), "account.hakaccount"), AuditPath);

    [DllImport("kernel32.dll")] private static extern bool FreeConsole();
    [DllImport("kernel32.dll")] private static extern uint GetConsoleProcessList(uint[] processList, uint processCount);
    private static readonly Regex DialogCommand = new Regex("^(enroll|login|step-up|manage-users|install-auth|configure-account|choose-workspace|new-workspace|choose-removed|prompt-text)$");
    /// <summary>
    /// Lệnh có hộp thoại được ứng dụng gọi KHÔNG ẩn cửa sổ (nếu ẩn thì hộp thoại cũng bị ẩn). Helper là ứng dụng console, nên khi bên gọi là tiến trình GUI
    /// (Electron, bộ cài) Windows tạo một cửa sổ console/Windows Terminal riêng, nó giành tiêu điểm và phủ lên hộp thoại (đã quan sát trên Windows CI).
    /// Nếu console này chỉ có mình helper (không phải console của người dùng đang gõ lệnh) thì tách ra; đầu ra đã chuyển hướng (ống dẫn) vẫn hoạt động.
    /// </summary>
    private static void DetachOwnConsole(string[] args)
    {
        try
        {
            if (args.Length == 0 || !DialogCommand.IsMatch(args[0])) return;
            var attached = new uint[4];
            if (GetConsoleProcessList(attached, (uint)attached.Length) == 1) FreeConsole();
        }
        catch (Exception) { /* không có console hoặc API không dùng được: giữ nguyên hành vi cũ */ }
    }

    [STAThread]
    private static int Main(string[] args)
    {
        DetachOwnConsole(args);
        try
        {
            var policy = ReadPolicy();
            if (args.Length == 1 && args[0] == "enroll")
                return Enroll(policy, LicensePath, false);
            // Cập nhật/cài lại trên máy ĐÃ ĐĂNG KÝ: không hỏi cấp lại (UX-01 §7). Mỗi công ty có giấy phép riêng và được kiểm riêng khi mở, nên bộ cài không dùng một giấy phép
            // mặc định để thay mặt mọi công ty: giữ nếu BẤT KỲ giấy phép nào (mặc định hoặc của một công ty trong danh mục) còn hợp lệ — một công ty hết hạn/hỏng
            // không ép cả bản cài kích hoạt lại (công ty đó được gia hạn trong ứng dụng). Không nới verifier: kiểm tra vẫn đủ chữ ký/máy/bản cài/hạn.
            // KHÔNG có giấy phép hợp lệ nào (kể cả khi danh mục còn công ty) → mã 1 → bộ cài chạy luồng kích hoạt đầy đủ.
            // Cổng cài đặt (TC-64): bộ cài KHÔNG chạy khi ứng dụng/giao dịch đang ghi dữ liệu. Chặn (mã 33) nếu: còn journal giao dịch chưa kết thúc hoặc không đọc được, khóa danh mục do
            // tiến trình còn sống giữ, hoặc ứng dụng đang báo bận (đang có tác vụ ghi). Không ép đóng tiến trình, không xóa journal/dữ liệu.
            // Hàng rào Setup↔APP (TC-64): Setup giữ system/setup.lock trong SUỐT lúc cập nhật; APP không mở/ghi khi lock còn của Setup đang sống, Setup thứ hai bị từ chối (mã 34).
            // Chủ lock = pid + thời điểm khởi chạy của tiến trình Setup (pid bị tái sử dụng hay Setup bị dừng cưỡng chế thì lock coi là hết hiệu lực).
            if (args.Length == 3 && args[0] == "setup-fence" && (args[1] == "acquire" || args[1] == "release"))
            {
                int pid;
                if (!int.TryParse(args[2], out pid) || pid <= 0) throw new ArgumentException("Mã tiến trình Setup không hợp lệ.");
                return SetupFence(Path.GetDirectoryName(LicensePath), args[1] == "acquire", pid) ? 0 : 34;
            }
            if (args.Length == 1 && args[0] == "install-guard")
            {
                string reason = InstallGuardReason(Path.GetDirectoryName(LicensePath));
                if (reason == null) return 0;
                Console.Error.WriteLine(reason);
                return 33;
            }
            if (args.Length == 1 && args[0] == "keep-license")
                return KeepLicense(policy) ? 0 : 1;
            if (args.Length == 1 && args[0] == "enroll-install")
                return EnrollInstall(policy);
            if (args.Length == 1 && args[0] == "login")
            {
                if (policy.qa || policy.recovery) RecoverInterruptedReset();   // HAKR1: chỉ bản QA hoặc bản dựng có cờ kích hoạt khôi phục (mặc định tắt, cần phê duyệt)
                var mode = Accounts.Read();
                if (mode == null)
                {
                    if (!AccountDialog.ChooseMode(Accounts)) return 1;
                    // Vừa chọn chế độ: nếu là tài khoản thì người dùng vừa tạo quản trị viên đầu tiên, đó là danh tính của phiên.
                    var created = Accounts.Read();
                    if (created != null && created.Enabled) WriteIdentity(Accounts.Lookup(created.Username));
                    return 0;
                }
                if (!mode.Enabled) return 0;
                AccountStore.Identity who = null;
                // Chỉ bản dựng QA của CI (policy.qa không bao giờ bật ở bản phát hành): E2E Electron đăng nhập bằng biến môi trường thay cho hộp thoại, vẫn qua Authenticate thật.
                string qaUser = policy.qa ? Environment.GetEnvironmentVariable("HAK_QA_LOGIN_USER") : null;
                if (!string.IsNullOrEmpty(qaUser))
                {
                    WriteIdentity(Accounts.Authenticate(qaUser, Environment.GetEnvironmentVariable("HAK_QA_LOGIN_PASSWORD") ?? ""));
                    return 0;
                }
                bool loggedIn = AccountDialog.Credentials("Đăng nhập Báo cáo ngày", "Đăng nhập",
                    (user, password) => { who = Accounts.Authenticate(user, password); },
                    false, null, null, typed => RecoverPassword(policy, typed));
                if (!loggedIn) return 1;
                WriteIdentity(who); // vai trò thật của phiên để ứng dụng phân quyền; không có mật khẩu hay hash
                return 0;
            }
            // Phiên còn hiệu lực? (0 = còn; 1 = đã bị thu hồi: tài khoản bị xóa/vô hiệu hoặc mật khẩu đã đổi/đặt lại). Không mở giao diện.
            if (args.Length == 3 && args[0] == "session-check")
            {
                if (!Regex.IsMatch(args[1], @"\A[0-9a-f]{32}\z") || !Regex.IsMatch(args[2], @"\A[0-9a-f]{16}\z")) return 1;
                return Accounts.SessionValid(args[1], args[2]) ? 0 : 1;
            }
            // Xác thực lại ĐÚNG tài khoản của phiên hiện tại (step-up cho thao tác nhạy cảm). 0 = đúng, 1 = hủy/sai.
            if (args.Length == 2 && args[0] == "step-up")
            {
                if (!Regex.IsMatch(args[1], @"\A[0-9a-f]{32}\z")) throw new ArgumentException("Mã phiên không hợp lệ.");
                var current = Accounts.Describe(args[1]);
                if (current == null) throw new UnauthorizedAccessException("Phiên đăng nhập không còn hiệu lực.");
                return AccountDialog.Credentials("Xác nhận quản trị", "Xác nhận", (user, password) =>
                {
                    var who = Accounts.Authenticate(user, password);
                    if (who.UserId != args[1]) throw new UnauthorizedAccessException("Sai tài khoản hoặc mật khẩu.");
                }, false, null, current.Username) ? 0 : 1;
            }
            // Quản lý người dùng của hồ sơ (chỉ quản trị viên; ứng dụng đã step-up trước). In lại danh tính hiện hành của người gọi.
            if (args.Length == 2 && args[0] == "manage-users")
            {
                if (!Regex.IsMatch(args[1], @"\A[0-9a-f]{32}\z")) throw new ArgumentException("Mã phiên không hợp lệ.");
                var me = Accounts.Describe(args[1]);
                if (me == null || me.Role != AccountStore.RoleAdmin) throw new UnauthorizedAccessException("Chỉ quản trị viên được quản lý người dùng.");
                UserDialog.Manage(Accounts, me);
                WriteIdentity(Accounts.Describe(args[1])); // trống nếu tài khoản vừa bị xóa/vô hiệu
                return 0;
            }
            // Xác thực quản trị bản cài bằng tài khoản Windows (0 = đã xác thực, 1 = hủy/sai). Chỉ nhận mục đích trong danh sách cho phép.
            if (args.Length == 2 && args[0] == "install-auth")
            {
                // Chỉ bản dựng QA của CI (policy.qa không bao giờ bật ở bản phát hành): kịch bản tự động chọn kết quả thay cho hộp thoại Windows.
                string qaAnswer = policy.qa ? Environment.GetEnvironmentVariable("HAK_QA_INSTALL_AUTH") : null;
                if (qaAnswer == "allow" || qaAnswer == "deny")
                {
                    if (!InstallAuth.IsKnownPurpose(args[1])) throw new ArgumentException("Mục đích xác thực không hợp lệ.");
                    return qaAnswer == "allow" ? 0 : 1;
                }
                return InstallAuth.Verify(args[1]) ? 0 : 1;
            }
            // QA: kiểm tra đường LogonUser/tách domain của xác thực quản trị cài đặt với tài khoản Windows thật (không qua hộp thoại). 0 = đúng tài khoản đang chạy.
            if (policy.qa && args.Length == 4 && args[0] == "install-auth-credential-qa")
                return InstallAuth.CheckLogon(args[1], args[2] == "-" ? null : args[2], args[3]) ? 0 : 1;
            if (args.Length == 2 && args[0] == "choose-workspace")
            {
                var input = Json.Deserialize<WorkspaceDialogs.ChooseInput>(Utf8.GetString(ReadLimited(args[1], MaxFileBytes * 8)));
                string chosen = WorkspaceDialogs.Choose(input);
                if (chosen == null) return 1;
                Console.WriteLine(Convert.ToBase64String(Utf8.GetBytes(chosen)));
                return 0;
            }
            if (args.Length == 2 && args[0] == "choose-removed")
            {
                var input = Json.Deserialize<WorkspaceDialogs.ChooseInput>(Utf8.GetString(ReadLimited(args[1], MaxFileBytes * 8)));
                string chosen = WorkspaceDialogs.ChooseRemoved(input);
                if (chosen == null) return 1;
                Console.WriteLine(Convert.ToBase64String(Utf8.GetBytes(chosen)));
                return 0;
            }
            if (args.Length == 2 && args[0] == "prompt-text")
            {
                var input = Json.Deserialize<WorkspaceDialogs.PromptInput>(Utf8.GetString(ReadLimited(args[1])));
                string typed = WorkspaceDialogs.Prompt(input);
                if (typed == null) return 1;
                Console.WriteLine(Convert.ToBase64String(Utf8.GetBytes(typed)));
                return 0;
            }
            // Trạng thái giấy phép và chế độ sử dụng của NHIỀU công ty trong MỘT lần chạy (Launcher không gọi helper lần lượt từng hồ sơ). Chỉ metadata.
            if (args.Length == 2 && args[0] == "license-status")
            {
                var input = Json.Deserialize<StatusInput>(Utf8.GetString(ReadLimited(args[1], MaxFileBytes * 8)));
                var output = new List<StatusItem>();
                foreach (var item in input.items ?? new List<StatusRequest>())
                {
                    var status = new StatusItem { id = item.id, expires = 0, mode = "" };
                    try
                    {
                        string dir = Path.GetFullPath(item.licenseDir);
                        try { status.expires = ReadLicense(policy, Path.Combine(dir, "license.haklic")).expiresAt; } catch (Exception) { status.expires = 0; }
                        try
                        {
                            var accountState = new AccountStore(Path.Combine(dir, "account.hakaccount"), Path.Combine(dir, "auth-audit.log")).Read();
                            status.mode = accountState == null ? "" : (accountState.Enabled ? "account" : "single");
                        }
                        catch (Exception) { status.mode = ""; }
                    }
                    catch (Exception) { /* thư mục không dùng được: trạng thái trống */ }
                    output.Add(status);
                }
                Console.WriteLine(Convert.ToBase64String(Utf8.GetBytes(Json.Serialize(output))));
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
                string enabledAs = null;
                if (args[1] == "enable" && !enabled)
                    saved = AccountDialog.Credentials("Bật đăng nhập", "Tạo tài khoản", (user, password) =>
                    {
                        Accounts.Enable(user, password);
                        enabledAs = user;
                    }, true);
                else if (args[1] == "disable" && enabled)
                    saved = AccountDialog.Credentials("Tắt đăng nhập", "Xác nhận tắt", Accounts.Disable);
                else
                    throw new InvalidOperationException("Chế độ tài khoản đã thay đổi. Mở lại Cấu hình.");
                if (!saved) return 1;
                WriteAccountMode();
                if (enabledAs != null) WriteIdentity(Accounts.Lookup(enabledAs)); // dòng thứ hai: danh tính của người vừa bật đăng nhập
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
                var checkedLicense = ReadLicense(policy, LicensePath);
                try { Clock.Check(); }
                catch (ClockGuard.ClockAnomalyException anomaly)
                {
                    Console.Error.WriteLine(anomaly.Message);
                    return 32; // mã riêng: ứng dụng báo lỗi đồng hồ, KHÔNG chuyển sang kích hoạt lại giấy phép
                }
                WriteCompany(checkedLicense);
                return 0;
            }

            // Ngày hết hạn của giấy phép đã cài (giây UTC) để cảnh báo trước hạn. Giấy phép phải hợp lệ; không in dữ liệu công ty.
            if (args.Length == 1 && args[0] == "expiry")
            {
                Console.WriteLine(ReadLicense(policy, LicensePath).expiresAt);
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
            if (policy.qa && args.Length == 4 && args[0] == "add-user-qa")
            {
                Accounts.AddUser(args[1], args[2], args[3]);
                return 0;
            }
            if (policy.qa && args.Length == 3 && args[0] == "login-qa")
            {
                Accounts.Verify(args[1], args[2]);
                return 0;
            }
            // QA (chỉ bản dựng CI): khôi phục mật khẩu HAKR1/HAKRA1 không qua hộp thoại. Chỉ phạm vi COMPANY_ADMIN; INSTALL_ADMIN phải bị từ chối.
            if (policy.qa && (args.Length == 3 || args.Length == 4) && args[0] == "prepare-reset-qa")
            {
                if (args[2] != Hakr1.KindCompany) throw new RecoveryException("UNSUPPORTED", "Phạm vi khôi phục không được hỗ trợ (Install Admin dùng Windows Authentication).");
                long backdate = args.Length == 4 ? long.Parse(args[3]) : 0;
                var env = BuildRecoveryEnv(policy);
                string account = Accounts.ResolveRecoveryTarget(QaRecoveryUser());
                string wire = Hakr1.CreateRequest(Recovery, env.Product, env.Machine, env.Install, env.Company, Accounts.UserIdOf(account), env.Mst, env.Database,
                    NowChecked(), backdate);
                AuditRecovery("RECOVERY_REQUEST_CREATED", account, "kind=" + Hakr1.KindCompany);
                File.WriteAllText(args[1], wire, Utf8);
                return 0;
            }
            if (policy.qa && args.Length == 4 && args[0] == "accept-reset-qa")
            {
                // args: <tệp phản hồi> <mật khẩu mới> <phạm vi kỳ vọng>. Phạm vi do bên gọi (capability của ứng dụng) quyết định, không đọc từ phản hồi.
                if (args[3] != Hakr1.KindCompany) throw new RecoveryException("UNSUPPORTED", "Phạm vi khôi phục không được hỗ trợ.");
                var env = BuildRecoveryEnv(policy);
                string grantText = File.ReadAllText(args[1], Utf8);
                long verifyNow = NowChecked();
                var verified = VerifyAndAudit(policy, grantText, env, verifyNow, Accounts.UserIdOf(Accounts.ResolveRecoveryTarget(QaRecoveryUser())));
                string crashAt = Environment.GetEnvironmentVariable("HAK_QA_CRASH_AT");
                long delay = long.Parse(Environment.GetEnvironmentVariable("HAK_QA_APPLY_DELAY_S") ?? "0");   // mô phỏng người dùng chậm nhập mật khẩu mới
                Hakr1.Apply(Recovery, Accounts, AuditPath, verified, args[2], verifyNow + delay,
                    point => { if (!string.IsNullOrEmpty(crashAt) && crashAt == point) Environment.Exit(99); });
                return 0;
            }
            if (policy.qa && args.Length == 1 && args[0] == "recover-reset-qa")
            {
                Console.WriteLine(Hakr1.Recover(Recovery, Accounts, AuditPath));
                return 0;
            }
            // QA: kiểm tra chéo với prototype Node bằng vector cố định (mã hóa chuẩn tắc, chữ ký, kiểm tra từng trường).
            if (policy.qa && args.Length == 2 && args[0] == "hakr1-vector-qa")
                return Hakr1Vectors.Run(args[1]) ? 0 : 1;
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

    private static readonly RecoveryStore Recovery = new RecoveryStore(Path.GetDirectoryName(LicensePath));

    private static long NowChecked()
    {
        // Đồng hồ lùi → từ chối (mã CLOCK_ANOMALY); không âm thầm tiếp tục.
        try { Clock.Check(); }
        catch (ClockGuard.ClockAnomalyException) { throw new InvalidOperationException("Đồng hồ máy không đúng. Chỉnh lại ngày giờ Windows rồi thử lại."); }
        return DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    }

    private static string NormalizeMst(string value)
    {
        var match = Regex.Match((value ?? "").Replace(" ", "").Replace(".", ""), @"\A(\d{10})(?:-?(\d{3}))?\z");
        if (!match.Success) throw new InvalidDataException("Mã số thuế trong giấy phép không hợp lệ nên chưa khôi phục được mật khẩu.");
        return match.Groups[1].Value + (match.Groups[2].Success ? "-" + match.Groups[2].Value : "");
    }

    /// <summary>Môi trường kiểm tra khôi phục: MST lấy từ GIẤY PHÉP đã xác minh; databaseId do ứng dụng truyền (HAK_DATABASE_ID) từ danh mục công ty.</summary>
    private static RecoveryEnv BuildRecoveryEnv(Policy policy)
    {
        string qaMst = policy.qa ? Environment.GetEnvironmentVariable("HAK_QA_COMPANY_MST") : null;
        string mst = NormalizeMst(!string.IsNullOrEmpty(qaMst) ? qaMst : ReadLicense(policy, LicensePath).company.MST);
        string database = Environment.GetEnvironmentVariable("HAK_DATABASE_ID");
        if (string.IsNullOrEmpty(database)) throw new InvalidOperationException("Hồ sơ công ty chưa có mã cơ sở dữ liệu nên chưa khôi phục được mật khẩu.");
        string company = Environment.GetEnvironmentVariable("HAK_COMPANY_ID");
        if (string.IsNullOrEmpty(company)) throw new InvalidOperationException("Hồ sơ công ty chưa có mã công ty nên chưa khôi phục được mật khẩu.");
        return new RecoveryEnv
        {
            Product = Product, Machine = MachineIdentity.Fingerprint.Value, Install = RecoveryStore.InstallId(ClockRoot),
            Company = company, Mst = mst, Database = database, AccountActive = id => Accounts.UsernameOf(id) != null
        };
    }

    /// <summary>Hoàn tất hoặc hủy giao dịch khôi phục bị gián đoạn (mất điện) trước khi cho đăng nhập.</summary>
    private static void RecoverInterruptedReset()
    {
        try { Hakr1.Recover(Recovery, Accounts, AuditPath); }
        catch (Exception) { /* không chặn đăng nhập; lần khôi phục kế tiếp sẽ báo JOURNAL_BUSY nếu còn dở */ }
    }

    /// <summary>Khóa công khai dùng để xác minh HAKRA1. Production: khóa ghim của bản dựng. CHỈ bản QA của CI mới được ghim khóa công khai QA của License Center RC2 (HAK_QA_RECOVERY_PUBLIC_KEY, 43 ký tự base64url).</summary>
    private static string RecoveryKey(Policy policy)
    {
        string qaKey = policy.qa ? Environment.GetEnvironmentVariable("HAK_QA_RECOVERY_PUBLIC_KEY") : null;
        return !string.IsNullOrEmpty(qaKey) && Regex.IsMatch(qaKey, @"\A[A-Za-z0-9_-]{43}\z") ? qaKey : policy.publicKey;
    }

    private static void AuditRecovery(string action, string target, string detail)
    {
        try { AuditLog.Append(AuditPath, action, target, detail); } catch (Exception) { /* nhật ký bổ sung: không đổi kết quả */ }
    }

    /// <summary>Xác minh phản hồi HAKRA1 (chưa cấp phiên quản trị); ghi audit kết quả. Từ chối ghi RECOVERY_REJECTED kèm mã lỗi, không ghi mã phản hồi.</summary>
    private static VerifiedGrant VerifyAndAudit(Policy policy, string grantText, RecoveryEnv env, long now, string accountId)
    {
        try
        {
            var verified = Hakr1.VerifyGrant(grantText, RecoveryKey(policy), env, Recovery, now);
            AuditRecovery("RECOVERY_RESPONSE_VERIFIED", Accounts.UsernameOf((string)((IDictionary<string, object>)verified.Grant["scope"])["accountId"]) ?? "", "kind=" + Hakr1.KindCompany);
            return verified;
        }
        catch (RecoveryException error)
        {
            AuditRecovery("RECOVERY_REJECTED", "", "code=" + error.Code);
            // Mỗi lần sai làm tăng bộ đếm của yêu cầu đang hiệu lực; đủ 5 lần thì khóa yêu cầu (phải tạo yêu cầu mới).
            if (error.Code != "RECOVERY_TOO_MANY_ATTEMPTS" && !string.IsNullOrEmpty(accountId)
                && Recovery.RegisterFailure(Hakr1.KindCompany + ":" + accountId, Hakr1.MaxAttempts, now))
                AuditRecovery("RECOVERY_REQUEST_LOCKED", "", "attempts=" + Hakr1.MaxAttempts);
            throw;
        }
    }

    /// <summary>Quên mật khẩu quản trị công ty (COMPANY_ADMIN): yêu cầu HAKR1 → phản hồi HAKRA1 của HAK → xác minh → mật khẩu mới → đăng nhập lại.
    /// Install Admin dùng Windows Authentication nên không có đường khôi phục bằng HAKR1. Không cấp phiên quản trị khi mới xác minh mã.</summary>
    private static bool RecoverPassword(Policy policy, string typedName)
    {
        // HAKR1/HAKRA1 chưa được duyệt (protocolApproved=false): production giữ đường khôi phục hiện hành của 2.6.1
        // (xác nhận HAK4/HAKA4 như bản đang phát hành) cho đến khi có phê duyệt và quyền phát hành; chỉ bản dựng QA của CI mới chạy HAKR1.
        if (!policy.qa && !policy.recovery) return RecoverPasswordLegacy(policy, typedName);
        var state = Accounts.Read();
        if (state == null || !state.Enabled) throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
        // Chỉ khôi phục được MỘT tài khoản quản trị rõ ràng; không đổi mật khẩu/vai trò/chế độ của tài khoản khác.
        string target = Accounts.ResolveRecoveryTarget(typedName);
        string accountId = Accounts.UserIdOf(target);
        if (Recovery.ReadJournal() != null) { RecoverInterruptedReset(); if (Recovery.ReadJournal() != null) throw new InvalidOperationException("Còn giao dịch khôi phục dở dang. Khởi động lại ứng dụng."); }
        var env = BuildRecoveryEnv(policy);
        Func<string> newRequest = () =>
        {
            string wire = Hakr1.CreateRequest(Recovery, env.Product, env.Machine, env.Install, env.Company, accountId, env.Mst, env.Database, NowChecked());
            AuditRecovery("RECOVERY_REQUEST_CREATED", target, "kind=" + Hakr1.KindCompany);
            return wire;
        };
        var info = new RecoveryDialog.Info
        {
            Application = "Báo cáo ngày HAK", Account = target, Mst = env.Mst, Machine = env.Machine,
            Purpose = "Quên mật khẩu quản trị công ty",
            Heading = "Quên mật khẩu quản trị",
            Subtitle = "Gửi mã yêu cầu cho HAK. Có mã phản hồi thì dán vào để đặt mật khẩu mới."
        };
        string grantText = null;
        VerifiedGrant verified = null;
        bool approved = RecoveryDialog.Run(info, newRequest(), newRequest,
            text =>
            {
                verified = VerifyAndAudit(policy, text, env, NowChecked(), accountId);
                grantText = text;
            });
        if (!approved) return false;
        return AccountDialog.Credentials("Đặt mật khẩu mới", "Đặt mật khẩu", (user, password) =>
        {
            // Kiểm tra lại trạng thái ngay trước khi đổi, NHƯNG giữ hạn quyền đặt lại ban đầu (tối đa 5 phút kể từ lúc xác minh).
            long now = NowChecked();
            var again = Hakr1.VerifyGrant(grantText, RecoveryKey(policy), env, Recovery, now);
            again.GrantExpiresAt = verified.GrantExpiresAt;
            Hakr1.Apply(Recovery, Accounts, AuditPath, again, password, now);
        }, true, null, target);   // xong: quay lại màn đăng nhập, người dùng phải đăng nhập lại bằng mật khẩu mới
    }

    /// <summary>Đường khôi phục của 2.6.1 (giữ nguyên hành vi trong production): tạo yêu cầu HAK4, chờ mã HAKA4 + .haksetup, rồi đặt mật khẩu mới.</summary>
    private static bool RecoverPasswordLegacy(Policy policy, string typedName)
    {
        var state = Accounts.Read();
        if (state == null || !state.Enabled) throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
        // Xác định MỘT tài khoản quản trị đích TRƯỚC khi bắt người dùng làm bước kích hoạt (nhiều quản trị viên: phải nhập đúng tên).
        string target = Accounts.ResolveRecoveryTarget(typedName);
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
        return AccountDialog.Credentials("Đặt mật khẩu mới", "Đặt mật khẩu", (user, password) => ApplyResetLegacy(password, session, target),
            true, null, target);
    }

    /// <summary>Ghi nhật ký TRƯỚC rồi mới đổi mật khẩu (như 2.6.1).</summary>
    private static void ApplyResetLegacy(string newPassword, LicenseProtocol.Session session, string target)
    {
        var state = Accounts.Read();
        if (state == null || !state.Enabled) throw new InvalidOperationException("Chưa bật chế độ đăng nhập.");
        AccountStore.CheckPassword(newPassword);
        string request;
        using (var sha = SHA256.Create())
            request = BitConverter.ToString(sha.ComputeHash(Utf8.GetBytes(session.wire))).Replace("-", "").ToLowerInvariant().Substring(0, 12);
        try { AuditLog.Append(AuditPath, "AUTH_RESET_BY_LICENSE", target, "request=" + request); }
        catch (Exception error) { throw new IOException("Không ghi được nhật ký nên chưa đổi mật khẩu. " + error.Message); }
        Accounts.ResetPassword(target, newPassword);
    }

    /// <summary>In danh tính phiên (không có mật khẩu/hash). Không có danh tính thì in dòng trống.</summary>
    private static void WriteIdentity(AccountStore.Identity who)
    {
        Console.WriteLine(who == null ? "" : Json.Serialize(new { userId = who.UserId, username = who.Username, role = who.Role, epoch = who.Epoch }));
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

    private static long? ProcessStartMs(int pid)
    {
        try { using (var process = System.Diagnostics.Process.GetProcessById(pid)) return new DateTimeOffset(process.StartTime.ToUniversalTime()).ToUnixTimeMilliseconds(); }
        catch (Exception) { return null; }
    }

    /// <summary>
    /// Chủ (pid + thời điểm khởi chạy) còn sống? Không có thời điểm ghi (dấu định dạng cũ) thì chỉ xét pid. Tiến trình tồn tại nhưng không đọc được thời điểm khởi chạy
    /// (ví dụ Setup chạy quyền quản trị còn tiến trình này thì không) = còn sống: KHÔNG được phá lock chỉ vì không đọc được.
    /// </summary>
    private static bool OwnerLive(Dictionary<string, object> data, string startKey)
    {
        object pid, start;
        if (data == null || !data.TryGetValue("pid", out pid)) return false;
        int id = Convert.ToInt32(pid);
        if (!ProcessAlive(id)) return false;
        if (!data.TryGetValue(startKey, out start) || start == null) return true;
        var actual = ProcessStartMs(id);
        return !actual.HasValue || Math.Abs(actual.Value - Convert.ToInt64(start)) <= 10000;
    }

    /// <summary>true nếu nội dung lock Setup còn hiệu lực: tiến trình còn sống VÀ đúng thời điểm khởi chạy đã ghi (khác xa = pid đã đổi chủ). Nội dung hỏng/rỗng = không còn chủ nào chứng minh được.</summary>
    private static bool SetupLockTextLive(string text)
    {
        try
        {
            var data = new JavaScriptSerializer().DeserializeObject(text) as Dictionary<string, object>;
            return data != null && data.ContainsKey("startMs") && OwnerLive(data, "startMs");
        }
        catch (Exception) { return false; }
    }

    /// <summary>true nếu lock Setup còn hiệu lực. Lock đang bị giữ mở (Setup khác đang ghi nó) = còn hiệu lực. Không có lock = không.</summary>
    private static bool SetupLockLive(string file)
    {
        string text;
        try { text = File.ReadAllText(file, Utf8); }
        catch (FileNotFoundException) { return false; }
        catch (DirectoryNotFoundException) { return false; }
        catch (IOException) { return true; }   // đang bị Setup khác mở để ghi: coi là sống, không phá
        catch (UnauthorizedAccessException) { return true; }
        return SetupLockTextLive(text);
    }

    /// <summary>
    /// Thu hồi lock CŨ một cách nguyên tử: đọc nội dung, xác định đã hết hiệu lực, đổi tên sang tên duy nhất (chỉ một bên đổi tên được), đọc lại và chỉ xóa nếu nội dung đúng là bản đã xét.
    /// Nếu nội dung đã đổi (ta vừa lấy nhầm lock MỚI của Setup khác) thì trả nguyên tử về chỗ cũ, KHÔNG bao giờ xóa. Trả true khi lock cũ đã được dọn (hoặc không còn).
    /// </summary>
    private static bool ReclaimStaleSetupLock(string file)
    {
        string text;
        try { text = File.ReadAllText(file, Utf8); }
        catch (FileNotFoundException) { return true; }
        catch (DirectoryNotFoundException) { return true; }
        catch (IOException) { return false; }
        catch (UnauthorizedAccessException) { return false; }
        if (SetupLockTextLive(text)) return false;
        string moved = file + ".stale-" + Guid.NewGuid().ToString("N");
        try { File.Move(file, moved); }
        catch (IOException) { return false; }                 // đã bị bên khác đổi tên/xóa hoặc đang mở: vòng sau xét lại
        catch (UnauthorizedAccessException) { return false; }
        string movedText = null;
        try { movedText = File.ReadAllText(moved, Utf8); } catch (Exception) { /* không đọc lại được: coi như khác */ }
        if (movedText == text)
        {
            try { File.Delete(moved); } catch (Exception) { /* tệp tạm .stale-* còn lại không ảnh hưởng hàng rào */ }
            return true;
        }
        try { File.Move(moved, file); } catch (Exception) { /* có lock mới khác đã được tạo: giữ bản đã đổi tên làm bằng chứng, không xóa */ }
        return false;
    }

    private static bool SetupFence(string root, bool acquire, int pid)
    {
        string dir = Path.Combine(root, "system"), file = Path.Combine(dir, "setup.lock");
        Directory.CreateDirectory(dir);
        if (!acquire)
        {
            try
            {
                var data = new JavaScriptSerializer().DeserializeObject(File.ReadAllText(file, Utf8)) as Dictionary<string, object>;
                object owner;
                if (data != null && data.TryGetValue("pid", out owner) && Convert.ToInt32(owner) == pid) File.Delete(file);
            }
            catch (Exception) { /* không có lock của mình: không làm gì */ }
            return true;
        }
        var started = ProcessStartMs(pid);
        if (!started.HasValue) throw new InvalidOperationException("Không đọc được tiến trình Setup.");
        // Tuần tự hóa việc giành/thu hồi giữa các Setup bằng mutex hệ điều hành (tự nhả khi tiến trình chết). Không tạo được mutex thì vẫn an toàn nhờ CreateNew + đổi tên nguyên tử ở dưới.
        System.Threading.Mutex gate = null;
        bool held = false;
        try
        {
            string id;
            using (var sha = SHA256.Create()) id = BitConverter.ToString(sha.ComputeHash(Utf8.GetBytes(dir.ToLowerInvariant()))).Replace("-", "").Substring(0, 32);
            gate = new System.Threading.Mutex(false, "Global\\HAK_SetupFence_" + id);
            try { held = gate.WaitOne(20000); }
            catch (System.Threading.AbandonedMutexException) { held = true; }   // chủ trước chết khi đang giữ: ta nhận quyền
            if (!held) { gate.Dispose(); gate = null; Console.Error.WriteLine("Không giành được hàng rào Setup."); return false; }
        }
        catch (UnauthorizedAccessException) { if (gate != null) { gate.Dispose(); gate = null; } }
        catch (System.Threading.WaitHandleCannotBeOpenedException) { if (gate != null) { gate.Dispose(); gate = null; } }
        try
        {
            for (int attempt = 0; attempt < 5; attempt++)
            {
                try
                {
                    using (var stream = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    {
                        var bytes = Utf8.GetBytes(new JavaScriptSerializer().Serialize(new { pid = pid, startMs = started.Value, at = DateTime.UtcNow.ToString("o") }));
                        stream.Write(bytes, 0, bytes.Length);
                    }
                    return true;
                }
                catch (IOException)
                {
                    if (SetupLockLive(file)) { Console.Error.WriteLine("Có một Setup khác đang cập nhật ứng dụng."); return false; }
                    // Lock cũ: chỉ thu hồi bằng đổi tên nguyên tử + kiểm chứng nội dung; KHÔNG File.Delete trực tiếp (có thể xóa nhầm lock mới của Setup khác).
                    ReclaimStaleSetupLock(file);
                }
            }
            Console.Error.WriteLine("Không giành được hàng rào Setup.");
            return false;
        }
        finally { if (gate != null) { if (held) { try { gate.ReleaseMutex(); } catch (Exception) { } } gate.Dispose(); } }
    }

    private static bool ProcessAlive(int pid)
    {
        System.Diagnostics.Process process;
        try { process = System.Diagnostics.Process.GetProcessById(pid); }
        catch (Exception) { return false; }   // không có tiến trình mang pid này
        using (process)
        {
            try { return !process.HasExited; }
            catch (System.ComponentModel.Win32Exception) { return true; }   // tồn tại nhưng không đủ quyền xem trạng thái (Setup quyền quản trị): coi là còn sống
            catch (Exception) { return false; }
        }
    }

    /// <summary>null = an toàn để cài; ngược lại là lý do chặn. Mọi trạng thái không đọc được đều chặn (fail closed).</summary>
    private static string InstallGuardReason(string root)
    {
        var serializer = new JavaScriptSerializer { MaxJsonLength = 1 << 20 };
        try
        {
            string operations = Path.Combine(root, "system", "operations");
            if (Directory.Exists(operations))
                foreach (var file in Directory.GetFiles(operations, "*.json"))
                {
                    var op = serializer.DeserializeObject(File.ReadAllText(file, Utf8)) as Dictionary<string, object>;
                    object phase;
                    if (op == null || !op.TryGetValue("phase", out phase) || !(phase is string))
                        return "Có giao dịch dữ liệu không đọc được (" + Path.GetFileName(file) + "). Hãy mở ứng dụng để phục hồi trước khi cài.";
                    if ((string)phase != "CLEANED" && (string)phase != "FAILED")
                        return "Còn giao dịch dữ liệu chưa kết thúc. Hãy mở và đóng ứng dụng bình thường để hoàn tất trước khi cài.";
                }
            string lockFile = Path.Combine(root, "companies.json.lock");
            if (File.Exists(lockFile))
            {
                var token = serializer.DeserializeObject(File.ReadAllText(lockFile, Utf8)) as Dictionary<string, object>;
                if (OwnerLive(token, "start"))
                    return "Ứng dụng đang cập nhật danh mục công ty. Hãy đợi xong rồi cài.";
            }
            string fence = Path.Combine(root, "system", "setup.lock");
            if (File.Exists(fence) && SetupLockLive(fence)) return "Một Setup khác đang cập nhật ứng dụng. Hãy đợi Setup đó xong.";
            string busy = Path.Combine(root, "system", "app-busy.json");
            if (File.Exists(busy))
            {
                var marker = serializer.DeserializeObject(File.ReadAllText(busy, Utf8)) as Dictionary<string, object>;
                if (OwnerLive(marker, "startMs"))   // pid đã tái sử dụng bởi tiến trình khác (khởi chạy lệch thời điểm ghi) thì dấu cũ không chặn mãi
                    return "Ứng dụng đang ghi dữ liệu (sao lưu, khôi phục, nhập hoặc đồng bộ). Hãy đợi xong và đóng ứng dụng bình thường rồi cài.";
            }
        }
        catch (Exception error) { return "Không kiểm tra được trạng thái dữ liệu nên không cài (" + error.Message + ")."; }
        return null;
    }

    private static bool KeepLicense(Policy policy)
    {
        var candidates = new List<string> { LicensePath };
        try
        {
            string registryFile = Path.Combine(Path.GetDirectoryName(LicensePath), "companies.json");
            if (File.Exists(registryFile) && new FileInfo(registryFile).Length <= (4 << 20))
            {
                var root = new JavaScriptSerializer { MaxJsonLength = 4 << 20 }.DeserializeObject(File.ReadAllText(registryFile, Utf8)) as Dictionary<string, object>;
                var items = root != null && root.ContainsKey("items") ? root["items"] as System.Collections.IEnumerable : null;
                if (items != null)
                    foreach (var entry in items)
                    {
                        var item = entry as Dictionary<string, object>;
                        if (item == null) continue;
                        object dir;
                        if (item.TryGetValue("licenseDir", out dir) && dir is string && Path.IsPathRooted((string)dir))
                            candidates.Add(Path.Combine(Path.GetFullPath((string)dir), "license.haklic"));
                    }
            }
        }
        catch (Exception) { /* danh mục hỏng/không đọc được: chỉ còn giấy phép mặc định để quyết định */ }
        foreach (var path in candidates)
        {
            try { ReadLicense(policy, path); return true; }
            catch (Exception) { /* giấy phép này không hợp lệ: xét giấy phép khác */ }
        }
        return false;
    }

    private static int EnrollInstall(Policy policy)
    {
        string pending = LicensePath + ".install-" + Guid.NewGuid().ToString("N");
        try
        {
            if (Enroll(policy, pending, false) != 0 || !EnsureAccountMode()) return 1;
            ReplaceFile(pending, LicensePath);
            return 0;
        }
        finally { if (File.Exists(pending)) File.Delete(pending); }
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

    /// <summary>Chỉ dùng trong các lệnh *-qa (đã nằm sau cổng policy.qa): chọn tài khoản quản trị đích khi có nhiều quản trị viên.</summary>
    private static string QaRecoveryUser()
    {
        string name = Environment.GetEnvironmentVariable("HAK_QA_RECOVERY_USER");
        return string.IsNullOrEmpty(name) ? null : name;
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
        // gid (nếu có) phải là đúng một số nguyên dương: không nhận gid lặp, rỗng hay chứa ký tự lạ.
        var gids = query.GetValues("gid");
        if (gids != null && (gids.Length != 1 || !Regex.IsMatch(gids[0] ?? "", @"^[0-9]{1,12}$")))
            throw new InvalidDataException(label + " có gid không hợp lệ.");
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
    public sealed class StatusRequest { public string id { get; set; } public string licenseDir { get; set; } }
    public sealed class StatusInput { public List<StatusRequest> items { get; set; } }
    public sealed class StatusItem { public string id { get; set; } public long expires { get; set; } public string mode { get; set; } }
    public sealed class Policy { public string publicKey { get; set; } public bool qa { get; set; } public bool recovery { get; set; } }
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
        public long expiresAt { get; set; } // giây UTC; chỉ dùng để cảnh báo trước hạn, không được in cùng dữ liệu công ty
    }
}
