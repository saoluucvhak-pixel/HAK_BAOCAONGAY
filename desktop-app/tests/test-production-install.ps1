# Cài bộ cài PRODUCTION-MODE (policy.qa=false, không có lệnh QA, khóa ghim là KHÓA THỬ của CI) bằng giao diện thật: cửa sổ kích hoạt HAK (nhập phản hồi + chọn tệp
# .haksetup) rồi trình cài NSIS tương tác; kiểm giấy phép, mở được, gỡ cài đặt giữ dữ liệu/giấy phép, cài lại cần phê duyệt mới. Điều khiển bằng UI Automation.
# Chỉ chạy trên runner CI: ./test-production-install.ps1 -Installer <Setup.exe> -IssuerPem <issuer-qa.pem>
param([Parameter(Mandatory)][string]$Installer, [Parameter(Mandatory)][string]$IssuerPem, [string]$BaseInstaller = '')
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI.' }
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
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$work = Join-Path $env:RUNNER_TEMP ('hak-prodinstall-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $work | Out-Null
$installDir = Join-Path $work 'installed'
$dataDir = Join-Path $env:LOCALAPPDATA 'HAK\BaoCaoNgay'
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
function Activate($setupProcess, [string]$label, [bool]$optional = $false) {
  $window = Find-Activation $(if ($optional) { 25 } else { 60 })
  if ($window -and $script:forbidActivation) { throw "${label}: cập nhật thông thường không được hỏi cấp lại giấy phép." }
  if (-not $window -and $optional) { Write-Host "[$label] không yêu cầu kích hoạt lại (giữ giấy phép cũ)"; return }
  if (-not $window) { throw "${label}: không thấy cửa sổ kích hoạt HAK." }
  $request = $null
  foreach ($e in (Edits $window)) { $v = Value $e; if ($v -and $v.StartsWith('HAK4.')) { $request = $v.Trim(); break } }
  if (-not $request) { throw "${label}: không đọc được mã yêu cầu HAK4. Cây điều khiển:`n$(Dump-Tree $window | Out-String)" }
  $approval = Join-Path $work ('approval-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $approval | Out-Null
  node (Join-Path $here 'make-approval.mjs') $IssuerPem $request $approval
  if ($LASTEXITCODE) { throw "${label}: không tạo được phản hồi thử." }
  $response = (Get-Content (Join-Path $approval 'response.txt') -Raw).Trim()
  $box = (Edits $window | Where-Object { -not (Value $_).StartsWith('HAK4.') } | Select-Object -First 1)
  if (-not $box) { throw "${label}: không thấy ô mã trả lời." }
  Click-Center $box; Start-Sleep -Milliseconds 300
  [System.Windows.Forms.SendKeys]::SendWait($response)
  Start-Sleep -Milliseconds 500
  Write-Host ("[sau khi gõ] độ dài mã trả lời yêu cầu {0}, nội dung ô: {1} ký tự" -f $response.Length, ((Edits $window | ForEach-Object { (Value $_).Length }) -join '/'))
  # Dùng bàn phím: Enter ở ô mã trả lời kích hoạt nút mặc định (Kiểm tra mã phản hồi); sau khi hợp lệ nút mặc định chuyển thành "Chọn file .haksetup…".
  # (Nút bên dưới có thể nằm ngoài vùng nhìn thấy của cửa sổ cuộn nên không nhấp chuột.)
  $r = $window.Current.BoundingRectangle
  Write-Host ("[cửa sổ] {0},{1} {2}x{3}" -f $r.X, $r.Y, $r.Width, $r.Height)
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
  Start-Sleep -Seconds 3
  Say-Texts $window 'sau Enter (kiểm tra mã phản hồi)'
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
  Start-Sleep -Seconds 3
  Write-Host ('[hộp thoại mở file] các cửa sổ cấp trên: ' + ((Tops (HelperPids) | ForEach-Object { '"' + $_.Current.Name + '"' }) -join ', '))
  # Hộp thoại mở file chuẩn của Windows: ô tên tệp đang giữ tiêu điểm.
  [System.Windows.Forms.SendKeys]::SendWait((Join-Path $approval 'approved.haksetup').Replace('{', '{{}').Replace('}', '{}}'))
  Start-Sleep -Milliseconds 400
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
  Start-Sleep -Seconds 3
  if (-not $setupProcess.HasExited) { $w2 = Find-Activation 3; if ($w2) { Say-Texts $w2 'sau chọn file' } }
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
function Install-Interactive([string]$label, [string]$file = $Installer, [bool]$optionalActivation = $false, [bool]$forbidActivation = $false) {
  $script:forbidActivation = $forbidActivation
  $script:perUserChosen = $false
  $setup = Start-Process -FilePath $file -ArgumentList "/D=$installDir" -PassThru
  Activate $setup $label $optionalActivation
  Choose-Mode
  Drive-Wizard $setup
  if ($setup.ExitCode -ne 0) { throw "${label}: mã thoát của trình cài là $($setup.ExitCode)." }
  $script:installDir = Resolve-InstallDir
  Write-Host "[cài đặt] thư mục: $script:installDir"
  Get-Process -ErrorAction SilentlyContinue | Where-Object { $p = $_.Path; $p -and $p.StartsWith($installDir) } | Stop-Process -Force -ErrorAction SilentlyContinue
}
function Main-Exe() {
  $exe = @(Get-ChildItem $installDir -Filter '*.exe' | Where-Object { $_.Name -notmatch '^(uninstall|HAK-License)' })
  if ($exe.Count -ne 1) { throw "Cần đúng một tệp chạy chính, thấy $($exe.Count)." }
  $exe[0].FullName
}

try {
  Remove-Item -Recurse -Force $dataDir -ErrorAction SilentlyContinue
  if ($BaseInstaller) {
    # 0) Nâng cấp từ nguồn production 2.6.1 (cùng chế độ production, khóa thử): cài bản nền, tạo dữ liệu, cài đè candidate, kiểm giữ nguyên, rồi gỡ cài đặt.
    Install-Interactive 'cài bản nền 2.6.1' $BaseInstaller
    $baseVersion = (Get-ItemProperty (Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' | ForEach-Object { $_.PSPath } | Where-Object { (Get-ItemProperty $_).DisplayName -like 'Báo cáo ngày*' } | Select-Object -First 1)).DisplayVersion
    if ($baseVersion -ne '2.6.1') { throw "Bản nền phải là 2.6.1, thấy '$baseVersion'." }
    if (-not (Test-Path (Join-Path $dataDir 'license.haklic'))) { throw 'Bản nền không có giấy phép.' }
    $marker = Join-Path $dataDir 'upgrade-marker.txt'; Set-Content $marker 'du-lieu-nguoi-dung-khong-duoc-mat' -Encoding UTF8
    $before = @{}; Get-ChildItem $dataDir -Recurse -File | Where-Object { $_.Name -notmatch 'log|audit' } | ForEach-Object { $before[$_.FullName] = (Get-FileHash $_.FullName).Hash }
    Write-Host "[nâng cấp] $($before.Count) tệp dữ liệu trước nâng cấp"
    Install-Interactive 'nâng cấp lên candidate' $Installer $true $true
    $newVersion = (Get-ItemProperty (Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' | ForEach-Object { $_.PSPath } | Where-Object { (Get-ItemProperty $_).DisplayName -like 'Báo cáo ngày*' } | Select-Object -First 1)).DisplayVersion
    if ($newVersion -eq '2.6.1' -or -not $newVersion) { throw "Sau nâng cấp phiên bản phải mới hơn 2.6.1, thấy '$newVersion'." }
    foreach ($path in $before.Keys) {
      if (-not (Test-Path $path)) { throw "Mất tệp dữ liệu sau nâng cấp: $path" }
      if ((Get-FileHash $path).Hash -ne $before[$path]) { throw "Tệp dữ liệu bị đổi sau nâng cấp: $path" }
    }
    $up = Start-Process -FilePath (Main-Exe) -ArgumentList '--hak-check-license' -Wait -PassThru -WindowStyle Hidden
    if ($up.ExitCode -ne 0) { throw "Kiểm tra giấy phép sau nâng cấp trả mã $($up.ExitCode)." }
    Write-Host "PASS: nâng cấp production-mode 2.6.1 -> $newVersion giữ nguyên $($before.Count) tệp dữ liệu (kể cả giấy phép, không hỏi cấp lại)"
    $unBase = Get-ChildItem $installDir -Filter 'Uninstall*.exe' | Select-Object -First 1
    Start-Process -FilePath $unBase.FullName -ArgumentList '/S' -Wait | Out-Null; Start-Sleep -Seconds 3
    if (-not (Test-Path $marker)) { throw 'Gỡ cài đặt sau nâng cấp đã xóa dữ liệu người dùng.' }
    Write-Host 'PASS: gỡ cài đặt sau nâng cấp giữ dữ liệu người dùng'
    Remove-Item -Recurse -Force $dataDir -ErrorAction SilentlyContinue
  }
  # 1) Cài mới bằng giao diện thật (production-mode: không có lối tắt QA).
  Install-Interactive 'cài mới'
  $exe = Main-Exe
  if (-not (Test-Path (Join-Path $dataDir 'license.haklic'))) { throw 'Không có giấy phép sau khi cài.' }
  $check = Start-Process -FilePath $exe -ArgumentList '--hak-check-license' -Wait -PassThru -WindowStyle Hidden
  if ($check.ExitCode -ne 0) { throw "Kiểm tra giấy phép sau cài mới trả mã $($check.ExitCode)." }
  Write-Host 'PASS: cài mới production-mode bằng cửa sổ kích hoạt + trình cài thật; giấy phép hợp lệ'
  # Tách QA/production trên bản ĐÃ CÀI: mọi lệnh QA và HAKR1 bị từ chối (cờ khôi phục mặc định tắt), không tạo tệp yêu cầu.
  $helper = Join-Path $installDir 'resources\HAK-License.exe'
  if (-not (Test-Path $helper)) { $helper = (Get-ChildItem $installDir -Recurse -Filter 'HAK-License.exe' | Select-Object -First 1).FullName }
  foreach ($qaArgs in @(@('prepare-reset-qa', (Join-Path $work 'req.txt'), 'COMPANY_ADMIN'), @('hakr1-vector-qa', (Join-Path $work 'v.json')), @('recover-reset-qa'), @('login-qa', 'a', 'b'))) {
    $r = Start-Process -FilePath $helper -ArgumentList $qaArgs -Wait -PassThru -WindowStyle Hidden
    if ($r.ExitCode -eq 0) { throw "Lệnh QA '$($qaArgs[0])' không được chạy ở bản production." }
  }
  if (Test-Path (Join-Path $work 'req.txt')) { throw 'Bản production không được tạo yêu cầu HAKR1.' }
  Write-Host 'PASS: bản production-mode đã cài từ chối mọi lệnh QA/HAKR1 (cờ khôi phục tắt)'
  $licenseHash = (Get-FileHash (Join-Path $dataDir 'license.haklic')).Hash
  # 2) Gỡ cài đặt giữ dữ liệu và giấy phép.
  $uninstaller = Get-ChildItem $installDir -Filter 'Uninstall*.exe' | Select-Object -First 1
  if (-not $uninstaller) { throw 'Không thấy trình gỡ cài đặt.' }
  $un = Start-Process -FilePath $uninstaller.FullName -ArgumentList '/S' -Wait -PassThru
  Start-Sleep -Seconds 3
  if ((Test-Path (Join-Path $installDir (Split-Path $exe -Leaf)))) { throw 'Ứng dụng vẫn còn sau khi gỡ cài đặt.' }
  if (-not (Test-Path (Join-Path $dataDir 'license.haklic'))) { throw 'Gỡ cài đặt đã xóa giấy phép.' }
  if ((Get-FileHash (Join-Path $dataDir 'license.haklic')).Hash -ne $licenseHash) { throw 'Giấy phép bị đổi sau khi gỡ cài đặt.' }
  Write-Host 'PASS: gỡ cài đặt xóa ứng dụng, giữ nguyên giấy phép và dữ liệu'
  # 3) Cài lại khi giấy phép còn hợp lệ: giữ nguyên (UX-01 §7), không hiện cửa sổ kích hoạt.
  Install-Interactive 'cài lại' $Installer $true $true
  $check = Start-Process -FilePath (Main-Exe) -ArgumentList '--hak-check-license' -Wait -PassThru -WindowStyle Hidden
  if ($check.ExitCode -ne 0) { throw "Kiểm tra giấy phép sau cài lại trả mã $($check.ExitCode)." }
  Write-Host 'PASS: cài lại giữ giấy phép hợp lệ, không hỏi cấp lại'
  Write-Host 'PASS: bộ cài production-mode — cài mới, gỡ cài đặt giữ dữ liệu/giấy phép, cài lại (UI Automation, khóa thử).'
} catch {
  Write-Host "LỖI: $($_.Exception.Message)"
  foreach ($w in (Tops (@(HelperPids) + @(Get-Process | Where-Object { $_.ProcessName -match 'Setup|Uninstall|báo|bao' } | ForEach-Object { $_.Id })))) { Write-Host (Dump-Tree $w | Out-String) }
  throw
} finally {
  Get-Process -Name HAK-License -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}
