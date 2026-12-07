# Màn chọn công ty (Launcher) THẬT của HAK-License.exe bằng UI Automation trên runner Windows: hiện tên, MST, hạn giấy phép/số ngày còn lại, chế độ sử dụng, công ty thiếu thư mục;
# ô tìm kiếm lọc danh sách; các nút (Mở dữ liệu, Thêm công ty…, Gia hạn, Gỡ, Đã gỡ…, Thoát); nút "Gỡ" trả đúng "REMOVE:<id>" cho công ty đang chọn; chọn sẵn công ty gần nhất nhưng KHÔNG tự mở.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI.' }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase, System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class LauncherMouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  public static void Click(int x, int y) { SetCursorPos(x, y); System.Threading.Thread.Sleep(200); mouse_event(2, 0, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(120); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
}
'@
$AE = [System.Windows.Automation.AutomationElement]; $TS = [System.Windows.Automation.TreeScope]; $PC = [System.Windows.Automation.PropertyCondition]
$helper = Join-Path $PWD 'desktop-app/build/license-bin/HAK-License.exe'
if (!(Test-Path $helper)) { throw "Không thấy $helper." }
$work = Join-Path $env:RUNNER_TEMP ('hak-launcher-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $work | Out-Null
$soon = (Get-Date).ToUniversalTime().AddDays(10).ToString('o'); $far = (Get-Date).ToUniversalTime().AddDays(200).ToString('o')
$input = @{ lastId = 'b'; items = @(
  @{ id = 'a'; name = 'Công ty An Phát'; mst = '0100000001'; dataDir = 'C:\Du-lieu\A'; lastOpened = ''; missing = $false; licenseExpires = $far; mode = 'single' },
  @{ id = 'b'; name = 'Công ty Bình Minh'; mst = '0100000002'; dataDir = 'C:\Du-lieu\B'; lastOpened = ''; missing = $false; licenseExpires = $soon; mode = 'account' },
  @{ id = 'c'; name = 'Công ty Cẩm Tú'; mst = '0100000003'; dataDir = 'D:\Khong-co'; lastOpened = ''; missing = $true; licenseExpires = ''; mode = '' }
) } | ConvertTo-Json -Depth 4
$file = Join-Path $work 'choose.json'; [IO.File]::WriteAllText($file, $input, (New-Object Text.UTF8Encoding $false))
$out = Join-Path $work 'out.txt'
$process = Start-Process -FilePath $helper -ArgumentList @('choose-workspace', $file) -PassThru -RedirectStandardOutput $out
function Dump-Tree($element, $depth = 0) {
  $i = $element.Current; '{0}{1} [{2}] "{3}"' -f ('  ' * $depth), $i.ControlType.ProgrammaticName, $i.ClassName, $i.Name
  if ($depth -lt 8) { foreach ($c in $element.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) { Dump-Tree $c ($depth + 1) } }
}
try {
  $window = $null
  for ($n = 0; $n -lt 100 -and -not $window; $n++) {
    foreach ($top in $AE::RootElement.FindAll($TS::Children, (New-Object $PC($AE::ProcessIdProperty, $process.Id)))) { if ($top.Current.Name -like 'Chọn công ty*') { $window = $top } }
    if (-not $window) { Start-Sleep -Milliseconds 300 }
  }
  if (-not $window) { throw 'Không thấy cửa sổ chọn công ty.' }
  $texts = { @($window.FindAll($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text))) | ForEach-Object { $_.Current.Name }) }
  $all = (& $texts) -join ' | '
  foreach ($expected in @('Công ty An Phát', 'MST 0100000002', 'Giấy phép đến', 'còn 10 ngày', 'một người sử dụng', 'đăng nhập tài khoản', 'Không tìm thấy thư mục này')) {
    if ($all -notlike "*$expected*") { throw "Thiếu chữ '$expected'. Có: $all" }
  }
  foreach ($name in @('Mở dữ liệu', 'Thêm công ty…', 'Gia hạn', 'Gỡ', 'Đã gỡ…', 'Tìm lại…', 'Thoát')) {
    if (-not $window.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, $name)))) { throw "Thiếu nút '$name'." }
  }
  # Tìm kiếm: gõ MST của công ty C → các công ty khác biến mất khỏi danh sách.
  $search = @($window.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.ClassName -like '*.EDIT.*' }) | Select-Object -First 1
  if (-not $search) { throw 'Không thấy ô tìm kiếm.' }
  # Ô nhập WinForms nằm trong khung vẽ tay nên UIA không cho SetFocus/ValuePattern: bấm chuột thật vào ô rồi gõ phím thật như người dùng.
  $rect = $search.Current.BoundingRectangle
  [LauncherMouse]::Click([int]($rect.X + $rect.Width / 2), [int]($rect.Y + $rect.Height / 2)); Start-Sleep -Milliseconds 400
  [System.Windows.Forms.SendKeys]::SendWait('0100000003'); Start-Sleep -Milliseconds 900
  $filtered = (& $texts) -join ' | '
  if ($filtered -notlike '*Công ty Cẩm Tú*' -or $filtered -like '*Công ty An Phát*' -or $filtered -like '*Công ty Bình Minh*') { throw "Tìm kiếm không lọc đúng. Có: $filtered" }
  [System.Windows.Forms.SendKeys]::SendWait('^a{BACKSPACE}'); Start-Sleep -Milliseconds 900
  if (((& $texts) -join ' | ') -notlike '*Công ty An Phát*') { throw 'Xóa từ khóa phải hiện lại đủ danh sách.' }
  # "Gỡ" áp dụng cho công ty đang chọn (chọn sẵn công ty gần nhất 'b', chưa tự mở): trả REMOVE:b rồi thoát mã 0.
  $remove = $window.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, 'Gỡ')))
  $r = $remove.Current.BoundingRectangle   # nút vẽ tay không có InvokePattern: bấm chuột thật
  [LauncherMouse]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2))
  if (-not $process.WaitForExit(15000)) { throw 'Cửa sổ không đóng sau khi bấm Gỡ.' }
  $answer = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String((Get-Content $out -Raw).Trim()))
  if ($answer -ne 'REMOVE:b') { throw "Kết quả phải là REMOVE:b, nhận '$answer'." }
  Write-Host 'PASS: màn chọn công ty — chữ hiển thị, hạn giấy phép, chế độ, tìm kiếm, nút hành động, trả đúng công ty đang chọn.'
} catch {
  Write-Host "LỖI: $($_.Exception.Message)"
  try { foreach ($top in $AE::RootElement.FindAll($TS::Children, (New-Object $PC($AE::ProcessIdProperty, $process.Id)))) { Write-Host (Dump-Tree $top | Out-String) } } catch { }
  throw
} finally {
  if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force }
  Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}

# ---- Phần 2 (rà soát nhóm A, TC-22/TC-23): hộp thoại THẬT "Công ty đã gỡ" (đăng ký lại) và hộp nhập MST xác nhận gỡ, điều khiển bằng chuột/phím thật. ----
# Đây là phần giao diện của hai đường REMOVE/REREGISTER mà main.js (runLauncherAction) gọi; phần dữ liệu/identity do test-storage-remove-reattach.js kiểm ở tầng workspaces.
function Start-Dialog([string]$Command, $Payload, [string]$TitlePattern) {
  $dir = Join-Path $env:RUNNER_TEMP ('hak-launcher2-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $dir | Out-Null
  $json = Join-Path $dir 'in.json'; [IO.File]::WriteAllText($json, ($Payload | ConvertTo-Json -Depth 4), (New-Object Text.UTF8Encoding $false))
  $out = Join-Path $dir 'out.txt'
  $p = Start-Process -FilePath $helper -ArgumentList @($Command, $json) -PassThru -RedirectStandardOutput $out
  $w = $null
  for ($n = 0; $n -lt 100 -and -not $w; $n++) {
    foreach ($top in $AE::RootElement.FindAll($TS::Children, (New-Object $PC($AE::ProcessIdProperty, $p.Id)))) { if ($top.Current.Name -like $TitlePattern) { $w = $top } }
    if (-not $w) { Start-Sleep -Milliseconds 300 }
  }
  if (-not $w) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; throw "Không thấy cửa sổ '$TitlePattern'." }
  [pscustomobject]@{ Process = $p; Window = $w; Out = $out; Dir = $dir }
}
function Find-ByName($dialog, [string]$Name) { $dialog.Window.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, $Name))) }
function Click-Element($element) { $r = $element.Current.BoundingRectangle; [LauncherMouse]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)) }
# Nút đóng hộp thoại: bấm bằng chuột thật; nếu hộp chưa đóng sau 4 giây (cửa sổ chưa nhận chuột do tranh tiêu điểm trên runner) thì bấm lại, tối đa 3 lần, và GHI RÕ vào log. Các khẳng định về mã thoát/kết quả bên dưới giữ nguyên.
function Click-Closing($dialog, $name) {
  for ($try = 1; $try -le 3; $try++) {
    $button = Find-ByName $dialog $name
    if (-not $button) { if ($dialog.Process.HasExited) { return }; throw "Thiếu nút '$name'." }
    try { $dialog.Window.SetFocus() } catch {}   # đưa hộp lên trước/nhận tiêu điểm trước khi bấm chuột thật
    Start-Sleep -Milliseconds 300
    Click-Element $button
    if ($dialog.Process.WaitForExit(4000)) { if ($try -gt 1) { Write-Host "GHI CHÚ: nút '$name' phải bấm $try lần mới đóng hộp." }; return }
  }
  # Chuột thật vẫn không tới được nút: kích hoạt nút bằng UI Automation (InvokePattern), cùng bộ xử lý nhấn của WinForms; ghi rõ vào log.
  $button = Find-ByName $dialog $name
  if ($button) {
    $pattern = $null
    if ($button.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) { Write-Host "GHI CHÚ: chuột không đóng được hộp, dùng InvokePattern cho nút '$name'."; $pattern.Invoke() }
  }
  if (-not $dialog.Process.WaitForExit(4000)) {
    # Cuối cùng: phím tắt chuẩn của hộp (Enter = Xác nhận qua AcceptButton, Esc = Hủy), ghi rõ vào log.
    $key = switch ($name) { 'Xác nhận' { '{ENTER}' } 'Hủy' { '{ESC}' } default { $null } }
    if ($key) { Write-Host "GHI CHÚ: chuột và InvokePattern không đóng được hộp, dùng phím $key cho nút '$name'."; try { $dialog.Window.SetFocus() } catch {}; Start-Sleep -Milliseconds 300; [System.Windows.Forms.SendKeys]::SendWait($key) }
  }
  if (-not $dialog.Process.WaitForExit(4000)) {
    $b = Find-ByName $dialog $name
    if ($b) { $r = $b.Current.BoundingRectangle; Write-Host "[chẩn đoán] nút '$name': rect=$($r.X),$($r.Y),$($r.Width),$($r.Height) enabled=$($b.Current.IsEnabled) offscreen=$($b.Current.IsOffscreen) cửaSổEnabled=$($dialog.Window.Current.IsEnabled) màn=$([System.Windows.Forms.Screen]::PrimaryScreen.Bounds)" }
    try {
      $pt = New-Object System.Windows.Point(($r.X + $r.Width / 2), ($r.Y + $r.Height / 2))
      $hit = [System.Windows.Automation.AutomationElement]::FromPoint($pt)
      if ($hit) { Write-Host "[chẩn đoán] phần tử tại điểm bấm: tên='$($hit.Current.Name)' lớp=$($hit.Current.ClassName) pid=$($hit.Current.ProcessId) (hộp: pid=$($dialog.Process.Id))" }
      foreach ($top in $AE::RootElement.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) {
        $tr = $top.Current.BoundingRectangle
        if ($tr.Contains($pt)) { Write-Host "[chẩn đoán] cửa sổ phủ điểm bấm: '$($top.Current.Name)' lớp=$($top.Current.ClassName) pid=$($top.Current.ProcessId)" }
      }
      $helperAlive = Get-Process -Id $dialog.Process.Id -ErrorAction SilentlyContinue
      if ($helperAlive) { Write-Host "[chẩn đoán] tiến trình hộp: phản hồi=$($helperAlive.Responding) cpu=$($helperAlive.CPU)" }
    } catch { Write-Host "[chẩn đoán] lỗi khi dò điểm bấm: $($_.Exception.Message)" }
  }
}
function Read-Answer($dialog) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String((Get-Content $dialog.Out -Raw).Trim())) }
function Stop-Dialog($dialog) { if (-not $dialog.Process.HasExited) { Stop-Process -Id $dialog.Process.Id -Force }; Remove-Item -Recurse -Force $dialog.Dir -ErrorAction SilentlyContinue }
$goneList = @{ lastId = ''; items = @(
  @{ id = 'r1'; name = 'Công ty Hoa Sen'; mst = '0100000011'; dataDir = 'D:\Du-lieu\HoaSen'; lastOpened = ''; missing = $false },
  @{ id = 'r2'; name = 'Công ty Kim Ngân'; mst = '0100000012'; dataDir = 'D:\Du-lieu\KimNgan'; lastOpened = ''; missing = $false }) }
$dialog = $null
try {
  # 2a) Chọn công ty đã gỡ rồi "Đăng ký lại": trả đúng REREGISTER:<id>; chưa chọn mà bấm thì không đóng/không trả gì.
  $dialog = Start-Dialog 'choose-removed' $goneList '*Công ty đã gỡ*'
  $shown = (@($dialog.Window.FindAll($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text))) | ForEach-Object { $_.Current.Name })) -join ' | '
  foreach ($expected in @('Công ty Hoa Sen', 'MST 0100000011', 'Công ty Kim Ngân', 'D:\Du-lieu\KimNgan', 'vẫn còn nguyên dữ liệu')) { if ($shown -notlike "*$expected*") { throw "Hộp 'Công ty đã gỡ' thiếu chữ '$expected'. Có: $shown" } }
  foreach ($name in @('Đăng ký lại', 'Quay lại')) { if (-not (Find-ByName $dialog $name)) { throw "Thiếu nút '$name'." } }
  Click-Element (Find-ByName $dialog 'Đăng ký lại'); Start-Sleep -Milliseconds 800
  if ($dialog.Process.HasExited) { throw 'Chưa chọn công ty mà bấm "Đăng ký lại" thì hộp thoại không được đóng/trả kết quả.' }
  Click-Element (Find-ByName $dialog 'Công ty Kim Ngân'); Start-Sleep -Milliseconds 500
  Click-Element (Find-ByName $dialog 'Đăng ký lại')
  if (-not $dialog.Process.WaitForExit(15000)) { throw 'Hộp thoại không đóng sau khi chọn rồi bấm Đăng ký lại.' }
  if ($dialog.Process.ExitCode -ne 0) { throw "Mã thoát phải 0, nhận $($dialog.Process.ExitCode)." }
  $answer = Read-Answer $dialog
  if ($answer -ne 'REREGISTER:r2') { throw "Kết quả phải là REREGISTER:r2, nhận '$answer'." }
  Stop-Dialog $dialog
  # 2b) "Quay lại": không trả công ty nào (mã thoát 1 = hủy), main.js quay về màn chọn công ty.
  $dialog = Start-Dialog 'choose-removed' $goneList '*Công ty đã gỡ*'
  Click-Element (Find-ByName $dialog 'Quay lại')
  if (-not $dialog.Process.WaitForExit(15000)) { throw 'Hộp thoại không đóng sau khi bấm Quay lại.' }
  if ($dialog.Process.ExitCode -ne 1) { throw "Quay lại phải thoát mã 1, nhận $($dialog.Process.ExitCode)." }
  Stop-Dialog $dialog
  # 2c) Hộp xác nhận gỡ: hiện đúng lời nhắc có MST, trả đúng chữ đã gõ khi "Xác nhận", mã 1 khi "Hủy".
  $ask = @{ title = 'Gỡ công ty'; message = 'Dữ liệu, giấy phép và sao lưu được giữ nguyên; chỉ gỡ khỏi danh sách. Gõ lại đúng mã số thuế "0100000012" của "Công ty Kim Ngân" để xác nhận.'; secret = $false }
  $dialog = Start-Dialog 'prompt-text' $ask '*Gỡ công ty*'
  $shown = (@($dialog.Window.FindAll($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text))) | ForEach-Object { $_.Current.Name })) -join ' | '
  if ($shown -notlike '*0100000012*' -or $shown -notlike '*được giữ nguyên*') { throw "Hộp xác nhận gỡ thiếu lời nhắc. Có: $shown" }
  $edit = @($dialog.Window.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.ClassName -like '*.EDIT.*' }) | Select-Object -First 1
  if (-not $edit) { throw 'Không thấy ô nhập MST.' }
  Click-Element $edit; Start-Sleep -Milliseconds 400
  [System.Windows.Forms.SendKeys]::SendWait('0100000012'); Start-Sleep -Milliseconds 500
  Click-Closing $dialog 'Xác nhận'
  if (-not $dialog.Process.WaitForExit(15000)) { throw 'Hộp xác nhận không đóng sau khi bấm Xác nhận.' }
  $typed = Read-Answer $dialog
  if ($typed -ne '0100000012') { throw "Chữ trả về phải là MST đã gõ, nhận '$typed'." }
  Stop-Dialog $dialog
  $dialog = Start-Dialog 'prompt-text' $ask '*Gỡ công ty*'
  Click-Closing $dialog 'Hủy'
  if (-not $dialog.Process.WaitForExit(15000)) { throw 'Hộp xác nhận không đóng sau khi bấm Hủy.' }
  if ($dialog.Process.ExitCode -ne 1) { throw "Hủy phải thoát mã 1, nhận $($dialog.Process.ExitCode)." }
  Write-Host 'PASS: hộp thoại gỡ/đăng ký lại công ty — danh sách công ty đã gỡ, chọn rồi Đăng ký lại trả REREGISTER:<id>, Quay lại/Hủy trả mã 1, hộp gõ lại MST trả đúng chữ đã gõ.'
} catch {
  Write-Host "LỖI: $($_.Exception.Message)"
  try { if ($dialog) { foreach ($top in $AE::RootElement.FindAll($TS::Children, (New-Object $PC($AE::ProcessIdProperty, $dialog.Process.Id)))) { Write-Host (Dump-Tree $top | Out-String) } } } catch { }
  throw
} finally { if ($dialog) { Stop-Dialog $dialog } }
