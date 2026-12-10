# Chụp ảnh màn hình thật của hai hộp thoại WinForms (Chọn công ty, Đăng nhập) để đối chiếu giao diện bằng mắt. KHÔNG phải bài kiểm tra: lỗi ở đây không được làm hỏng CI.
$ErrorActionPreference = 'Continue'
try {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase, System.Windows.Forms, System.Drawing
  Add-Type @'
using System; using System.Runtime.InteropServices;
public static class ShotDpi {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, System.Text.StringBuilder sb, int n);
  [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
  public static string Children(IntPtr top) {
    var sb = new System.Text.StringBuilder();
    EnumChildWindows(top, (h, l) => { var c = new System.Text.StringBuilder(128); GetClassName(h, c, 128); sb.AppendLine("hwnd=" + h + " parent=" + GetParent(h) + " visible=" + IsWindowVisible(h) + " class=" + c); return true; }, IntPtr.Zero);
    return sb.ToString();
  }
}
'@
  [ShotDpi]::SetProcessDPIAware() | Out-Null
  $AE = [System.Windows.Automation.AutomationElement]; $TS = [System.Windows.Automation.TreeScope]; $PC = [System.Windows.Automation.PropertyCondition]
  $helper = Join-Path $PWD 'desktop-app/build/license-bin/HAK-License.exe'
  $out = Join-Path $PWD 'dialog-screenshots'; New-Item -ItemType Directory -Force $out | Out-Null
  $work = Join-Path $env:RUNNER_TEMP ('hak-shot-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $work | Out-Null
  function Shoot([string[]]$Arguments, [string]$TitlePattern, [string]$File) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $helper; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true
    foreach ($a in $Arguments) { $psi.ArgumentList.Add($a) }
    $p = [System.Diagnostics.Process]::Start($psi)
    try {
      $w = $null
      for ($n = 0; $n -lt 60 -and -not $w; $n++) {
        foreach ($top in $AE::RootElement.FindAll($TS::Children, (New-Object $PC($AE::ProcessIdProperty, $p.Id)))) { if ($top.Current.Name -like $TitlePattern) { $w = $top } }
        if (-not $w) { Start-Sleep -Milliseconds 300 }
      }
      if (-not $w) { Write-Host "Không thấy cửa sổ '$TitlePattern' để chụp."; return }
      Start-Sleep -Milliseconds 1200
      $r = $w.Current.BoundingRectangle
      $bmp = New-Object System.Drawing.Bitmap([int]$r.Width, [int]$r.Height)
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.CopyFromScreen([int]$r.X, [int]$r.Y, 0, 0, $bmp.Size)
      $bmp.Save((Join-Path $out $File), [System.Drawing.Imaging.ImageFormat]::Png)
      $g.Dispose(); $bmp.Dispose()
      Write-Host "Đã chụp $File ($([int]$r.Width)x$([int]$r.Height))."
      # Cây UIA kèm tọa độ để chẩn đoán bố cục (chỉ in ra log).
      function Dump($e, $d) { $i = $e.Current; Write-Host ('{0}{1} [{2}] "{3}" {4} offscreen={5}' -f ('  ' * $d), $i.ControlType.ProgrammaticName, $i.ClassName, $i.Name, $i.BoundingRectangle, $i.IsOffscreen); if ($d -lt 9) { foreach ($c in $e.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) { Dump $c ($d + 1) } } }
      Write-Host "--- cây UIA của $File ---"; Dump $w 0
      Write-Host "--- cửa sổ con Win32 của $File ---"; Write-Host ([ShotDpi]::Children([IntPtr]$w.Current.NativeWindowHandle))
    } finally { if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force } }
  }
  $soon = (Get-Date).ToUniversalTime().AddDays(10).ToString('o'); $far = (Get-Date).ToUniversalTime().AddDays(388).ToString('o'); $now = (Get-Date).ToUniversalTime().ToString('o')
  $input = @{ lastId = 'b'; items = @(
    @{ id = 'a'; name = 'Công ty An Phát'; mst = '0401447476-001'; dataDir = 'C:\Users\Public\Documents\HAK-Du-lieu\An-Phat\Bao-cao-ngay\2026'; lastOpened = $now; missing = $false; licenseExpires = $far; mode = 'single' },
    @{ id = 'b'; name = 'Công ty Bình Minh'; mst = '0100000002'; dataDir = 'C:\Du-lieu\B'; lastOpened = $now; missing = $false; licenseExpires = $soon; mode = 'account' },
    @{ id = 'c'; name = 'Công ty Cẩm Tú'; mst = '0100000003'; dataDir = 'D:\Khong-co'; lastOpened = ''; missing = $true; licenseExpires = ''; mode = '' }
  ) } | ConvertTo-Json -Depth 4
  $file = Join-Path $work 'choose.json'; [IO.File]::WriteAllText($file, $input, (New-Object Text.UTF8Encoding $false))
  Shoot @('choose-workspace', $file) 'Chọn công ty*' 'chon-cong-ty.png'
  $ask = @{ title = 'Gỡ công ty'; message = 'Dữ liệu, giấy phép và sao lưu được giữ nguyên; chỉ gỡ khỏi danh sách. Gõ lại đúng mã số thuế "0100000012" của "Công ty Kim Ngân" để xác nhận.' } | ConvertTo-Json
  $askFile = Join-Path $work 'ask.json'; [IO.File]::WriteAllText($askFile, $ask, (New-Object Text.UTF8Encoding $false))
  Shoot @('prompt-text', $askFile) 'Gỡ công ty*' 'xac-nhan-go.png'
  & $helper enable-account-qa HAK 'Old-password-1' 2>$null | Out-Null
  Shoot @('login') 'Đăng nhập Báo cáo ngày*' 'dang-nhap.png'
} catch { Write-Host "Không chụp được ảnh (không ảnh hưởng kết quả kiểm thử): $($_.Exception.Message)" }
$global:LASTEXITCODE = 0
exit 0
