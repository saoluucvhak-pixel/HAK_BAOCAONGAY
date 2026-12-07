# Hộp thoại của helper khi bên gọi là tiến trình GUI dùng ống dẫn (giống Electron): KHÔNG được có cửa sổ console/Windows Terminal mang tên helper phủ lên hộp thoại.
# Bên gọi mô phỏng: wscript.exe (tiến trình GUI, không có console) dùng WScript.Shell.Exec (ống dẫn), đúng kiểu execFile của ứng dụng với windowsHide=false.
# Trước khi sửa (Program.DetachOwnConsole) Windows CI ghi nhận một cửa sổ CASCADIA_HOSTING_WINDOW_CLASS tên là đường dẫn helper, rect phủ hộp thoại và đang giữ tiêu điểm.
param([string]$Helper = (Join-Path $PWD 'desktop-app/build/license-bin/HAK-License.exe'))
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI.' }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [System.Windows.Automation.AutomationElement]; $TS = [System.Windows.Automation.TreeScope]; $PC = [System.Windows.Automation.PropertyCondition]
$Helper = (Resolve-Path $Helper).Path
$dir = Join-Path $env:RUNNER_TEMP ('hak-noconsole-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $dir | Out-Null
$json = Join-Path $dir 'in.json'
[IO.File]::WriteAllText($json, '{"title":"Gỡ công ty","message":"kiểm tra cửa sổ console","secret":false}', (New-Object Text.UTF8Encoding $false))
$vbs = Join-Path $dir 'exec.vbs'
$line = 'Set e = sh.Exec("""' + $Helper + '"" prompt-text ""' + $json + '""")'
Set-Content -LiteralPath $vbs -Encoding ascii -Value @('Set sh = CreateObject("WScript.Shell")', $line, 'WScript.Sleep 40000', 'e.Terminate')
$caller = Start-Process wscript.exe -ArgumentList @($vbs) -PassThru
try {
  $dialog = $null
  for ($n = 0; $n -lt 100 -and -not $dialog; $n++) {
    $dialog = $AE::RootElement.FindFirst($TS::Children, (New-Object $PC($AE::NameProperty, 'Gỡ công ty')))
    if (-not $dialog) { Start-Sleep -Milliseconds 200 }
  }
  if (-not $dialog) { throw 'Không thấy hộp thoại "Gỡ công ty" của helper.' }
  # Đợi trạng thái ổn định rồi liệt kê mọi cửa sổ cấp trên mang tên helper hoặc lớp console.
  Start-Sleep -Seconds 3
  $consoleWindows = @()
  foreach ($top in $AE::RootElement.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) {
    $c = $top.Current
    if ($c.Name -like '*HAK-License*' -or $c.ClassName -eq 'ConsoleWindowClass') { $consoleWindows += "tên='$($c.Name)' lớp=$($c.ClassName) pid=$($c.ProcessId)" }
  }
  if ($consoleWindows.Count) { throw "Có cửa sổ console/Terminal của helper trong lúc hiện hộp thoại: $($consoleWindows -join ' ; ')" }
  # Hộp thoại phải đóng được và trả mã 1 (hủy) bằng thao tác cửa sổ chuẩn.
  $dialog.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
  $gone = $false
  for ($n = 0; $n -lt 50 -and -not $gone; $n++) { if (-not (Get-Process -Name 'HAK-License' -ErrorAction SilentlyContinue)) { $gone = $true } else { Start-Sleep -Milliseconds 200 } }
  if (-not $gone) { throw 'Helper không thoát sau khi đóng hộp thoại.' }
  Write-Host 'PASS: helper chạy từ tiến trình GUI bằng ống dẫn không tạo cửa sổ console/Terminal phủ hộp thoại; đóng hộp thì helper thoát.'
} finally {
  Get-Process -Name 'HAK-License' -ErrorAction SilentlyContinue | Stop-Process -Force
  if ($caller -and -not $caller.HasExited) { Stop-Process -Id $caller.Id -Force -ErrorAction SilentlyContinue }
  Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue
}
