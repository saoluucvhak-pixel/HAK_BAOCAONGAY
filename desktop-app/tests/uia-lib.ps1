# Thư viện UI Automation dùng chung cho kiểm thử cài đặt bản production-mode / production thật (tách từ test-production-install.ps1; hàm giữ nguyên).
# Dùng: . ./uia-lib.ps1  (người gọi phải đặt $installDir và $work trước khi gọi Resolve-InstallDir/Drive-Wizard).
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class ProdMouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
  public static void BmClick(IntPtr hWnd) { SendMessage(hWnd, 0x00F5, IntPtr.Zero, IntPtr.Zero); }
  public static void Click(int x, int y) { SetCursorPos(x, y); System.Threading.Thread.Sleep(200); mouse_event(2, 0, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(120); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
}
'@
$AE = [System.Windows.Automation.AutomationElement]; $TS = [System.Windows.Automation.TreeScope]; $PC = [System.Windows.Automation.PropertyCondition]
function Dump-Tree($element, $depth = 0) {
  $i = $element.Current
  '{0}{1} [{2}] "{3}" id={4}' -f ('  ' * $depth), $i.ControlType.ProgrammaticName, $i.ClassName, $i.Name, $i.AutomationId
  if ($depth -lt 5) { foreach ($c in $element.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) { Dump-Tree $c ($depth + 1) } }
}
function Tops([int[]]$pids) { @($AE::RootElement.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition) | Where-Object { $pids -contains $_.Current.ProcessId }) }
function HelperPids() { @(Get-Process -Name HAK-License -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }) }
function Find-Activation([int]$seconds = 60) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    foreach ($w in (Tops (HelperPids))) { if ($w.Current.Name -like '*Báo cáo ngày HAK') { return $w } }
    Start-Sleep -Milliseconds 400
  }
  $null
}
function Edits($window) {
  @($window.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.ClassName -like '*.EDIT.*' } | Sort-Object { $_.Current.BoundingRectangle.Top })
}
function Value($element) {
  $pattern = $null
  if ($element.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)) { return $pattern.Current.Value }
  $element.Current.Name
}
function Win-Click($element) {
  # Điều khiển Win32 cổ điển của NSIS: gửi BM_CLICK thẳng tới cửa sổ nút (không phụ thuộc vị trí chuột hay InvokePattern).
  $handle = $element.Current.NativeWindowHandle
  if ($handle) { [ProdMouse]::BmClick([IntPtr]$handle) } else { Click-Center $element }
}
function Press-Button($element) {
  $pattern = $null
  if ($element.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) { $pattern.Invoke(); return }
  Click-Center $element
}
function Click-Center($element) { $r = $element.Current.BoundingRectangle; [ProdMouse]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)) }
function Find-Named($window, [string]$name) { $window.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, $name))) }
function Say-Texts($window, [string]$step) {
  $texts = @($window.FindAll($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text))) | ForEach-Object { $_.Current.Name } | Where-Object { $_ })
  Write-Host "[$step] chữ trên cửa sổ: $($texts -join ' | ')"
}
function Choose-Mode([int]$seconds = 12) {
  # Cài mới: cửa sổ "Chọn cách sử dụng" (tài khoản đăng nhập / một người sử dụng). Chọn "Một người sử dụng" rồi Enter (nút mặc định). Cài lại khi đã có chế độ: không hiện.
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    foreach ($w in (Tops (HelperPids))) {
      if ($w.Current.Name -like 'Chọn cách sử dụng*') {
        $radio = Find-Named $w 'Một người sử dụng · Bỏ qua'
        if (-not $radio) { throw "Không thấy lựa chọn một người sử dụng. Cây:`n$(Dump-Tree $w | Out-String)" }
        Click-Center $radio; Start-Sleep -Milliseconds 500
        Write-Host '[chế độ] đã chọn Một người sử dụng'
        [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
        Start-Sleep -Seconds 3
        $again = @(Tops (HelperPids) | Where-Object { $_.Current.Name -like 'Chọn cách sử dụng*' })
        if ($again.Count) { Write-Host ("[chế độ] cửa sổ còn mở, cây:`n" + (Dump-Tree $again[0] | Out-String)) }
        return
      }
    }
    Start-Sleep -Milliseconds 500
  }
  Write-Host '[chế độ] không có cửa sổ chọn cách sử dụng (đã có chế độ)'
}
function Drive-Wizard($setupProcess, [int]$seconds = 60) {
  # Trình cài NSIS tương tác: nút Next/Install/Finish là điều khiển có mã 1 (IDOK của NSIS); nhấn lần lượt tới khi tiến trình thoát.
  $deadline = (Get-Date).AddSeconds($seconds)
  while (-not $setupProcess.HasExited -and (Get-Date) -lt $deadline) {
    foreach ($w in (Tops @($setupProcess.Id))) {
      # Trang "Who should this application be installed for?": phải chọn "Only for me" thì Next mới bật.
      $perUser = $w.FindFirst($TS::Descendants, (New-Object $PC($AE::AutomationIdProperty, '1202')))
      if ($perUser -and -not $script:perUserChosen) { Win-Click $perUser; $script:perUserChosen = $true; Start-Sleep -Milliseconds 800 }
      # Trang cuối có ô "Run <tên ứng dụng>" mặc định bật: bỏ chọn để trình cài KHÔNG tự mở ứng dụng (ứng dụng tự mở sẽ ghi vào dữ liệu trước khi đối chiếu
      # và chiếm khóa một bản chạy, làm ứng dụng mở lại với cổng gỡ lỗi bị chuyển vào tiến trình cũ).
      foreach ($box in @($w.FindAll($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::CheckBox))))) {
        if ($box.Current.Name -like 'Run *') {
          $toggle = $null
          if ($box.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$toggle) -and $toggle.Current.ToggleState -eq [System.Windows.Automation.ToggleState]::On) {
            $toggle.Toggle(); Write-Host "[trình cài] đã bỏ chọn '$($box.Current.Name)'"
            Start-Sleep -Milliseconds 500
          }
        }
      }
      $button = $w.FindFirst($TS::Descendants, (New-Object $PC($AE::AutomationIdProperty, '1')))
      if ($button -and $button.Current.IsEnabled) {
        Win-Click $button
      }
    }
    Start-Sleep -Milliseconds 1500
  }
  if (-not $setupProcess.HasExited) { throw "Trình cài không kết thúc sau $seconds giây. Cây:`n$((Tops @($setupProcess.Id) | ForEach-Object { Dump-Tree $_ }) | Out-String)" }
}
function Resolve-InstallDir() {
  # Cài theo người dùng: NSIS có thể đặt ứng dụng ở nơi riêng của người dùng; lấy từ mục gỡ cài đặt trong sổ đăng ký, nếu không thì thử các thư mục thường dùng.
  $hits = @()
  foreach ($root in @('HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall')) {
    if (Test-Path $root) {
      $hits += @(Get-ChildItem $root -ErrorAction SilentlyContinue | ForEach-Object { Get-ItemProperty $_.PSPath } | Where-Object { $_.DisplayName -like 'Báo cáo ngày*' -and $_.InstallLocation })
    }
  }
  foreach ($hit in $hits) { if (Test-Path $hit.InstallLocation) { return $hit.InstallLocation.TrimEnd('\') } }
  foreach ($candidate in @($installDir, (Join-Path $env:LOCALAPPDATA 'Programs\Báo cáo ngày'), (Join-Path $env:LOCALAPPDATA 'Programs'), (Join-Path $env:ProgramFiles 'Báo cáo ngày'))) {
    if (Test-Path $candidate) {
      $found = Get-ChildItem $candidate -Recurse -Filter 'Uninstall*.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($found) { return $found.DirectoryName }
    }
  }
  throw "Không xác định được thư mục cài đặt. Mục gỡ cài đặt: $($hits | ConvertTo-Json -Compress)"
}
