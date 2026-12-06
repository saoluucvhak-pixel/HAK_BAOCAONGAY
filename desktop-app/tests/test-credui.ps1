# Hộp thoại CredUI (Windows Security) THẬT của xác thực quản trị bản cài, điều khiển bằng UI Automation trên runner Windows (W08):
# đúng mật khẩu → mã thoát 0; sai mật khẩu → hộp thoại hiện lại, sai hết số lần hoặc Hủy → mã thoát 1; để trống → không được chấp nhận; Hủy ngay → 1.
# Helper chạy KHÔNG qua lối tắt QA (không đặt HAK_QA_INSTALL_AUTH). Mật khẩu của tài khoản runner được đặt thành giá trị ngẫu nhiên dùng một lần
# (máy ảo dùng một lần, không in ra log). Chỉ chạy trong CI.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI.' }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class CredMouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  public static void Click(int x, int y) { SetCursorPos(x, y); mouse_event(2, 0, 0, 0, UIntPtr.Zero); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
}
'@
$AE = [System.Windows.Automation.AutomationElement]
$TS = [System.Windows.Automation.TreeScope]
$PC = [System.Windows.Automation.PropertyCondition]
$helper = Join-Path $PWD 'desktop-app/build/license-bin/HAK-License.exe'
if (!(Test-Path $helper)) { throw "Không thấy $helper." }
$password = 'Aa1' + (-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 20 | ForEach-Object { [char]$_ }))   # luôn đủ chữ hoa, chữ thường, chữ số theo chính sách mật khẩu của runner
$wrong = 'Aa1' + (-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 20 | ForEach-Object { [char]$_ }))   # luôn đủ chữ hoa, chữ thường, chữ số theo chính sách mật khẩu của runner
net user $env:USERNAME $password | Out-Null
if ($LASTEXITCODE) { throw 'Không đặt được mật khẩu thử cho tài khoản runner.' }

function Dump-Tree($element, $depth = 0) {
  $i = $element.Current
  '{0}{1} [{2}] "{3}" id={4}' -f ('  ' * $depth), $i.ControlType.ProgrammaticName, $i.ClassName, $i.Name, $i.AutomationId
  if ($depth -lt 6) { foreach ($c in $element.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) { Dump-Tree $c ($depth + 1) } }
}
function Find-CredDialog([int]$seconds = 25) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    foreach ($w in $AE::RootElement.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) {
      if ($w.Current.ClassName -eq 'Credential Dialog Xaml Host') { return $w }
    }
    Start-Sleep -Milliseconds 300
  }
  return $null
}
function Wait-DialogGone([int]$seconds = 15) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) { if (-not (Find-CredDialog 1)) { return $true }; Start-Sleep -Milliseconds 300 }
  return $false
}
function Child($dialog, [string]$automationId) {
  $dialog.FindFirst($TS::Descendants, (New-Object $PC($AE::AutomationIdProperty, $automationId)))
}
function Click-Element($element) {
  $r = $element.Current.BoundingRectangle
  [CredMouse]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2))
}
function Press($dialog, [string]$automationId) {
  $button = Child $dialog $automationId
  if (-not $button) { throw "Không thấy nút $automationId. Cây điều khiển:`n$(Dump-Tree $dialog | Out-String)" }
  # Ưu tiên InvokePattern (không phụ thuộc vị trí chuột/cửa sổ khác che); chỉ khi không hỗ trợ mới nhấp chuột.
  try { ([System.Windows.Automation.InvokePattern]$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)).Invoke() }
  catch { Click-Element $button }
}
function Type-Password($dialog, [string]$text) {
  # Ô mật khẩu (XAML PasswordBox) có thể xuất hiện chậm hơn khung hộp thoại: thử lại tối đa 15 giây.
  $box = $null
  $deadline = (Get-Date).AddSeconds(15)
  while (-not $box -and (Get-Date) -lt $deadline) {
    foreach ($e in $dialog.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) {
      $c = $e.Current
      if ($c.ControlType -eq [System.Windows.Automation.ControlType]::Edit -or $c.AutomationId -like 'PasswordField*' -or $c.ClassName -eq 'PasswordBox') { $box = $e; break }
    }
    if (-not $box) { Start-Sleep -Milliseconds 400 }
  }
  if (-not $box) { throw "Không thấy ô mật khẩu. Cây điều khiển:`
$(Dump-Tree $dialog | Out-String)" }
  try { $box.SetFocus() } catch { Click-Element $box }
  Start-Sleep -Milliseconds 300
  if ($text) { [System.Windows.Forms.SendKeys]::SendWait($text) }
}
function Cancel-Until-Exit($process) {
  # CredUI hiện lại ngay sau lần sai và có thể chưa nhận chuột: tìm lại hộp thoại mới và bấm Hủy, tối đa 6 lần.
  for ($i = 0; $i -lt 6 -and -not $process.HasExited; $i++) {
    $dialog = Find-CredDialog 8
    if ($dialog) { Start-Sleep -Milliseconds 800; Press $dialog 'CancelButton' }
    if ($process.WaitForExit(4000)) { return }
  }
}
function Start-Helper() {
  $info = New-Object System.Diagnostics.ProcessStartInfo $helper
  $info.Arguments = 'install-auth company.add'
  $info.UseShellExecute = $false; $info.RedirectStandardError = $true; $info.RedirectStandardOutput = $true
  $info.EnvironmentVariables.Remove('HAK_QA_INSTALL_AUTH')
  [System.Diagnostics.Process]::Start($info)
}
function Finish($process, [int]$expected, [string]$label) {
  if (-not $process.WaitForExit(30000)) {
    $now = Find-CredDialog 2
    $dump = if ($now) { Dump-Tree $now | Out-String } else { '(không có hộp thoại CredUI)' }
    foreach ($w in $AE::RootElement.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) { $dump += "TOP [$($w.Current.ClassName)] `"$($w.Current.Name)`" pid=$($w.Current.ProcessId)`n" }
    $process.Kill(); throw "${label}: helper không thoát. Trạng thái:`n$dump"
  }
  if ($process.ExitCode -ne $expected) { throw "${label}: mã thoát $($process.ExitCode), cần $expected." }
  Write-Host "PASS: $label (mã thoát $expected)"
}

try {
  # 1) Đúng mật khẩu.
  $p = Start-Helper
  $d = Find-CredDialog; if (-not $d) { throw 'Hộp thoại CredUI không hiện.' }
  $texts = ($d.FindAll($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text))) | ForEach-Object { $_.Current.Name }) -join ' | '
  if ($texts -notmatch 'Xác thực quản trị Báo cáo ngày HAK' -or $texts -notmatch 'thêm công ty mới') { throw "Tiêu đề/nội dung hộp thoại không đúng: $texts" }
  Type-Password $d $password
  Press $d 'OkButton'
  Finish $p 0 'đúng mật khẩu Windows'

  # 2) Hủy ngay.
  $p = Start-Helper; $d = Find-CredDialog; if (-not $d) { throw 'Hộp thoại CredUI không hiện (hủy).' }
  Press $d 'CancelButton'
  Finish $p 1 'Hủy ngay: không xác thực'

  # 3) Sai mật khẩu rồi Hủy: hộp thoại hiện lại sau lần sai, không cấp quyền.
  $p = Start-Helper; $d = Find-CredDialog; if (-not $d) { throw 'Hộp thoại CredUI không hiện (sai).' }
  Type-Password $d $wrong
  Press $d 'OkButton'
  Start-Sleep -Seconds 3   # CredUI đóng rồi mở lại rất nhanh: không dò 'đã đóng', chỉ cần helper còn chạy và hộp thoại có mặt
  if ($p.HasExited) { throw "Sai mật khẩu mà helper đã thoát (mã $($p.ExitCode))." }
  $d2 = Find-CredDialog 20; if (-not $d2) { throw 'Sai mật khẩu mà hộp thoại không hiện lại.' }
  Cancel-Until-Exit $p
  Finish $p 1 'sai mật khẩu rồi Hủy: không xác thực'

  # 4) Sai mật khẩu hết số lần cho phép.
  $p = Start-Helper
  for ($i = 0; $i -lt 6 -and -not $p.HasExited; $i++) {
    $d = Find-CredDialog 20
    if (-not $d) { break }
    Type-Password $d $wrong
    Press $d 'OkButton'
    Start-Sleep -Seconds 3
  }
  Finish $p 1 'sai mật khẩu nhiều lần: không xác thực'

  # 5) Sai rồi đúng: sau một lần sai vẫn xác thực được bằng mật khẩu đúng.
  $p = Start-Helper; $d = Find-CredDialog; if (-not $d) { throw 'Hộp thoại CredUI không hiện (sai rồi đúng).' }
  Type-Password $d $wrong; Press $d 'OkButton'; Start-Sleep -Seconds 3
  if ($p.HasExited) { throw "Sai một lần mà helper đã thoát (mã $($p.ExitCode))." }
  $d2 = Find-CredDialog 20; if (-not $d2) { throw 'Không hiện lại hộp thoại sau lần sai.' }
  Type-Password $d2 $password; Press $d2 'OkButton'
  Finish $p 0 'sai một lần rồi đúng mật khẩu'
  Write-Host 'PASS: CredUI thật điều khiển bằng UI Automation (đúng/sai/hủy/nhiều lần sai/sai rồi đúng).'
} finally {
  Get-Process HAK-License -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}
