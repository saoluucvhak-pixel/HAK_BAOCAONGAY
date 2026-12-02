using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

// Kiểm thử mốc đồng hồ chung (V3.3 §07, TC-05/TC-71): khởi tạo + audit, lùi giờ bị phát hiện, tự hết khi giờ đúng, tăng tối đa 14 ngày mỗi lần,
// không bao giờ hạ mốc, file hỏng, nhiều tiến trình, bền qua khởi động lại.
internal static class ClockGuardTests
{
    private static readonly byte[] Context = Encoding.UTF8.GetBytes("com.hakgroup.baocaongay.clock-v1");
    private const long Day = 86400;

    internal static void Run()
    {
        string root = Path.Combine(Path.GetTempPath(), "hak-clock-" + Guid.NewGuid().ToString("N"));
        try
        {
            Directory.CreateDirectory(root);
            Basics(Path.Combine(root, "a"));
            Cap(Path.Combine(root, "b"));
            Corrupt(Path.Combine(root, "c"));
            Concurrency(Path.Combine(root, "d"));
            Console.WriteLine("PASS: clock guard — init + audit, rollback detected, self-heals on correct time, 14-day cap, never lowers, corrupt state repaired, concurrent writers keep the maximum.");
        }
        finally { if (Directory.Exists(root)) Directory.Delete(root, true); }
    }

    private static void Basics(string dir)
    {
        string path = Path.Combine(dir, "license", "clock.json"), audit = Path.Combine(dir, "clock-audit.log");
        long now = 1_800_000_000;
        Func<ClockGuard> make = () => new ClockGuard(path, audit, () => now);
        Ensure(make().Check() == ClockGuard.Outcome.Initialized, "No state file → initialized from the current time");
        Ensure(File.ReadAllText(audit).Contains("CLOCK_INITIALIZED"), "Initialization is audited");
        Ensure(make().ReadMaxSeen() == now, "MaxSeen = now");
        Ensure(!Encoding.UTF8.GetString(File.ReadAllBytes(path)).Contains("MaxSeen"), "State file is protected, not plain JSON");

        now += 3600;
        Ensure(make().Check() == ClockGuard.Outcome.Ok && make().ReadMaxSeen() == now, "Normal forward time advances the mark");
        long mark = now;
        now -= 300; // chỉnh lùi nhỏ (đồng bộ NTP) trong dung sai
        Ensure(make().Check() == ClockGuard.Outcome.Ok, "Small backward correction inside the tolerance is accepted");
        Ensure(make().ReadMaxSeen() == mark, "The mark is never lowered");

        now = mark - ClockGuard.ToleranceSeconds - 60;
        try { make().Check(); throw new InvalidOperationException("Expected CLOCK_ANOMALY"); }
        catch (ClockGuard.ClockAnomalyException error) { Ensure(error.Code == "CLOCK_ANOMALY" && error.Message.Contains("CLOCK_ANOMALY"), "Anomaly carries its code"); }
        Ensure(new ClockGuard(path, audit, () => now).ReadMaxSeen() == mark, "A rollback does not lower or change the mark");
        now = mark - 2 * Day; // lùi nhiều ngày để dùng giấy phép hết hạn
        Reject<ClockGuard.ClockAnomalyException>(() => make().Check());
        Reject<ClockGuard.ClockAnomalyException>(() => new ClockGuard(path, audit, () => now).Check()); // tiến trình mới, vẫn bị phát hiện (mốc nằm trong file)
        now = mark - ClockGuard.ToleranceSeconds + 10; // giờ đúng trở lại → tự hết
        Ensure(make().Check() == ClockGuard.Outcome.Ok, "Correct time unlocks without any manual step");
        now = mark + 10;
        Ensure(make().Check() == ClockGuard.Outcome.Ok && make().ReadMaxSeen() == mark + 10, "Mark resumes advancing");
    }

    private static void Cap(string dir)
    {
        string path = Path.Combine(dir, "license", "clock.json");
        long now = 1_800_000_000;
        Func<ClockGuard> make = () => new ClockGuard(path, null, () => now);
        make().Check();
        long start = now;
        now = start + 400 * Day; // đồng hồ nhảy sai về tương lai gần 1 năm
        Ensure(make().Check() == ClockGuard.Outcome.Ok, "A forward jump is accepted");
        Ensure(make().ReadMaxSeen() == start + ClockGuard.MaxAdvanceSeconds, "...but the mark advances at most 14 days per check");
        now = start + 20 * Day; // đã chỉnh lại giờ đúng (thực tế mới qua 20 ngày)
        Ensure(make().Check() == ClockGuard.Outcome.Ok, "Correcting the clock after one jumped check is not a permanent lock (mark only 14 days ahead)");
        now = start + 7 * Day; // lùi nhưng vẫn kẹt trong 14 ngày bị đẩy
        Reject<ClockGuard.ClockAnomalyException>(() => make().Check());
    }

    private static void Corrupt(string dir)
    {
        string path = Path.Combine(dir, "license", "clock.json"), audit = Path.Combine(dir, "clock-audit.log");
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        long now = 1_800_000_000;
        foreach (byte[] bad in new[] { new byte[] { 1, 2, 3 }, new byte[0], ProtectedData.Protect(Encoding.UTF8.GetBytes("{not json"), Context, DataProtectionScope.CurrentUser),
            ProtectedData.Protect(Encoding.UTF8.GetBytes("{\"Version\":9,\"MaxSeen\":5}"), Context, DataProtectionScope.CurrentUser),
            ProtectedData.Protect(Encoding.UTF8.GetBytes("{\"Version\":1,\"MaxSeen\":-4}"), Context, DataProtectionScope.CurrentUser) })
        {
            File.WriteAllBytes(path, bad);
            Ensure(new ClockGuard(path, audit, () => now).Check() == ClockGuard.Outcome.Repaired, "Unreadable state is repaired from the current time");
            Ensure(new ClockGuard(path, audit, () => now).ReadMaxSeen() == now, "Repaired mark equals now");
            now += 10;
        }
        Ensure(File.ReadAllText(audit).Split(new[] { "CLOCK_STATE_REPAIRED" }, StringSplitOptions.None).Length - 1 == 5, "Every repair is audited");
        // Không ghi được audit không được chặn người dùng.
        string blocked = Path.Combine(dir, "blocked");
        Directory.CreateDirectory(blocked);
        File.Delete(path);
        Ensure(new ClockGuard(path, blocked, () => now).Check() == ClockGuard.Outcome.Initialized, "Audit failure never blocks");
    }

    private static void Concurrency(string dir)
    {
        string path = Path.Combine(dir, "license", "clock.json");
        long baseTime = 1_800_000_000;
        new ClockGuard(path, null, () => baseTime).Check();
        var errors = new List<Exception>();
        var offsets = new[] { 10L, 4000L, 20L, 3000L, 5000L, 30L, 2000L, 4500L };
        var threads = offsets.Select(offset => new Thread(() =>
        {
            try { new ClockGuard(path, null, () => baseTime + offset).Check(); }
            catch (Exception error) { lock (errors) errors.Add(error); }
        })).ToList();
        threads.ForEach(t => t.Start());
        threads.ForEach(t => t.Join());
        // Một số lần có thể bị coi là lùi (>10 phút) tùy thứ tự chạy; điều quan trọng: không lỗi nào khác và mốc cuối là LỚN NHẤT.
        Ensure(errors.All(e => e is ClockGuard.ClockAnomalyException), "Only rollback detections are allowed: " + string.Join("; ", errors.Select(e => e.Message)));
        Ensure(new ClockGuard(path, null, () => baseTime).ReadMaxSeen() == baseTime + 5000L, "Concurrent writers never lower the mark: the largest wins");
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
