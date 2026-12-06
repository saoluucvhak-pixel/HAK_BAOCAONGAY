# Tiến trình nền trên runner CI: trả lời hộp thoại Windows Security (CredUI) của xác thực quản trị bản cài bằng mật khẩu của tài khoản runner.
# Mật khẩu là giá trị ngẫu nhiên dùng một lần do người gọi đặt bằng `net user` (máy ảo dùng một lần), truyền qua biến môi trường HAK_CRED_PW, không in ra log.
# Chạy tới khi tệp dừng xuất hiện. Chỉ trên runner CI.
param([Parameter(Mandatory)][string]$StopFile)
$ErrorActionPreference = 'Continue'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI.' }
$password = $env:HAK_CRED_PW
if (-not $password) { throw 'Thiếu HAK_CRED_PW.' }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class CredAnswerMouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  public static void Click(int x, int y) { SetCursorPos(x, y); mouse_event(2, 0, 0, 0, UIntPtr.Zero); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
}
'@
$AE = [System.Windows.Automation.AutomationElement]
$TS = [System.Windows.Automation.TreeScope]
$PC = [System.Windows.Automation.PropertyCondition]
function Find-Dialog() {
  foreach ($w in $AE::RootElement.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) {
    if ($w.Current.ClassName -eq 'Credential Dialog Xaml Host') { return $w }
  }
  $null
}
function Click-Element($element) { $r = $element.Current.BoundingRectangle; [CredAnswerMouse]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)) }
while (-not (Test-Path -LiteralPath $StopFile)) {
  try {
    $dialog = Find-Dialog
    if ($dialog) {
      Start-Sleep -Milliseconds 1200
      $box = $null
      $deadline = (Get-Date).AddSeconds(15)
      while (-not $box -and (Get-Date) -lt $deadline) {
        foreach ($e in $dialog.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) {
          $c = $e.Current
          if ($c.ControlType -eq [System.Windows.Automation.ControlType]::Edit -or $c.AutomationId -like 'PasswordField*' -or $c.ClassName -eq 'PasswordBox') { $box = $e; break }
        }
        if (-not $box) { Start-Sleep -Milliseconds 400 }
      }
      if ($box) {
        try { $box.SetFocus() } catch { Click-Element $box }
        Start-Sleep -Milliseconds 300
        [System.Windows.Forms.SendKeys]::SendWait($password)
        $ok = $dialog.FindFirst($TS::Descendants, (New-Object $PC($AE::AutomationIdProperty, 'OkButton')))
        if ($ok) { try { ([System.Windows.Automation.InvokePattern]$ok.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)).Invoke() } catch { Click-Element $ok } }
        Write-Host '[CredUI] đã nhập mật khẩu và bấm OK'
        Start-Sleep -Seconds 3
      }
    }
  } catch { Write-Host "[CredUI] lỗi tạm thời: $($_.Exception.Message)" }
  Start-Sleep -Milliseconds 500
}
