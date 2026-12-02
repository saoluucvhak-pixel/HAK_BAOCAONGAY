using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

// Mốc đồng hồ chung của ứng dụng trên máy (HAK Group V3.3 §07): một file cho MỌI hồ sơ công ty của bản cài, đặt ở thư mục gốc dữ liệu
// (không nằm trong thư mục từng công ty nên đổi/xóa hồ sơ không làm mốc quay về). Lưu "MaxSeen" = mốc thời gian lớn nhất đã xác minh (giây UTC).
//  - Đồng hồ máy lùi quá dung sai (10 phút) so với MaxSeen → CLOCK_ANOMALY: từ chối mở nghiệp vụ; tự hết khi đồng hồ đúng trở lại.
//  - MaxSeen chỉ tăng tối đa 14 ngày mỗi lần kiểm tra: một lần đồng hồ nhảy sai về tương lai không khóa vĩnh viễn.
//  - Chưa có file (nâng cấp từ bản cũ) hoặc file không đọc được: khởi tạo từ giờ hiện tại và ghi audit (quyết định chủ dự án 2026-12-01).
//    Giới hạn đã biết: người có toàn quyền trên tài khoản Windows xóa file mốc rồi lùi giờ thì không phát hiện được; chuẩn cũng ghi nhận không chống
//    được người có quyền OS (V3.3 §03/§07).
//  - Ghi atomic dưới Mutex; nhiều tiến trình ghi cùng lúc luôn giữ mốc LỚN NHẤT.
internal sealed class ClockGuard
{
    internal const int ToleranceSeconds = 600;
    internal const long MaxAdvanceSeconds = 14L * 24 * 3600;
    private static readonly byte[] Context = Encoding.UTF8.GetBytes("com.hakgroup.baocaongay.clock-v1");
    private readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 4096 };
    private readonly string path;
    private readonly string auditPath;
    private readonly Func<long> unixNow;

    internal ClockGuard(string path, string auditPath = null, Func<long> unixNow = null)
    {
        this.path = path;
        this.auditPath = auditPath;
        this.unixNow = unixNow ?? (() => DateTimeOffset.UtcNow.ToUnixTimeSeconds());
    }

    internal sealed class ClockAnomalyException : InvalidOperationException
    {
        internal ClockAnomalyException(long behindSeconds)
            : base("Đồng hồ máy đang chạy lùi so với lần kiểm tra trước (khoảng " + Math.Max(1, behindSeconds / 60) +
                   " phút). Hãy chỉnh lại ngày giờ Windows cho đúng rồi mở lại ứng dụng. (CLOCK_ANOMALY)") { }
        public string Code { get { return "CLOCK_ANOMALY"; } }
    }

    public sealed class State
    {
        public int Version { get; set; }
        public long MaxSeen { get; set; }
    }

    internal enum Outcome { Ok, Initialized, Repaired }

    internal long? ReadMaxSeen()
    {
        try { var state = Load(); return state == null ? (long?)null : state.MaxSeen; }
        catch (InvalidDataException) { return null; }
    }

    /// <summary>Kiểm tra đồng hồ và cập nhật mốc. Ném ClockAnomalyException nếu đồng hồ bị lùi quá dung sai.</summary>
    internal Outcome Check()
    {
        return WithLock(() =>
        {
            long now = unixNow();
            State state = null;
            bool unreadable = false;
            try { state = Load(); }
            catch (InvalidDataException) { unreadable = true; }
            if (state == null)
            {
                // Chưa có mốc hoặc mốc không đọc được: khởi tạo từ giờ hiện tại, luôn ghi audit để dấu vết còn lại.
                Write(new State { Version = 1, MaxSeen = now });
                Audit(unreadable ? "CLOCK_STATE_REPAIRED" : "CLOCK_INITIALIZED");
                return unreadable ? Outcome.Repaired : Outcome.Initialized;
            }
            if (now + ToleranceSeconds < state.MaxSeen) throw new ClockAnomalyException(state.MaxSeen - now);
            long advanced = Math.Min(now, state.MaxSeen + MaxAdvanceSeconds);
            if (advanced > state.MaxSeen) Write(new State { Version = 1, MaxSeen = advanced }); // không bao giờ hạ mốc
            return Outcome.Ok;
        });
    }

    private State Load()
    {
        byte[] data;
        try { data = File.ReadAllBytes(path); }
        catch (FileNotFoundException) { return null; }
        catch (DirectoryNotFoundException) { return null; }
        if (data.Length == 0 || data.Length > 4096) throw new InvalidDataException("clock");
        try
        {
            byte[] plain = ProtectedData.Unprotect(data, Context, DataProtectionScope.CurrentUser);
            var state = json.Deserialize<State>(Encoding.UTF8.GetString(plain));
            Array.Clear(plain, 0, plain.Length);
            if (state == null || state.Version != 1 || state.MaxSeen <= 0) throw new InvalidDataException("clock");
            return state;
        }
        catch (InvalidDataException) { throw; }
        catch (Exception) { throw new InvalidDataException("clock"); }
    }

    private void Write(State state)
    {
        string directory = Path.GetDirectoryName(path);
        Directory.CreateDirectory(directory);
        string temporary = Path.Combine(directory, Path.GetRandomFileName());
        try
        {
            byte[] plain = Encoding.UTF8.GetBytes(json.Serialize(state));
            byte[] sealedBytes = ProtectedData.Protect(plain, Context, DataProtectionScope.CurrentUser);
            Array.Clear(plain, 0, plain.Length);
            using (var stream = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
            {
                stream.Write(sealedBytes, 0, sealedBytes.Length);
                stream.Flush(true);
            }
            if (File.Exists(path)) File.Replace(temporary, path, null);
            else File.Move(temporary, path);
        }
        finally { File.Delete(temporary); }
    }

    private void Audit(string name)
    {
        if (auditPath == null) return;
        try { AuditLog.Append(auditPath, name, "-", "state=initialized"); }
        catch (Exception) { /* không ghi được nhật ký thì không chặn người dùng đang dùng bình thường */ }
    }

    private T WithLock<T>(Func<T> action)
    {
        string name;
        using (var sha = SHA256.Create())
            name = "Local\\HAK-clock-" + BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(Path.GetFullPath(path).ToLowerInvariant()))).Replace("-", "").Substring(0, 32);
        using (var mutex = new Mutex(false, name))
        {
            bool held;
            try { held = mutex.WaitOne(TimeSpan.FromSeconds(15)); }
            catch (AbandonedMutexException) { held = true; }
            if (!held) throw new IOException("Mốc đồng hồ đang được tiến trình khác sử dụng. Thử lại sau.");
            try { return action(); }
            finally { mutex.ReleaseMutex(); }
        }
    }
}
