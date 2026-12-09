# Màn chọn công ty (Launcher) THẬT của HAK-License.exe bằng UI Automation trên runner Windows: hiện tên, MST, hạn giấy phép/số ngày còn lại, chế độ sử dụng, công ty thiếu thư mục;
# ô tìm kiếm lọc danh sách; các nút (Mở dữ liệu, Thêm công ty…, Gia hạn, Gỡ, Đã gỡ…, Thoát); nút "Gỡ" trả đúng "REMOVE:<id>" cho công ty đang chọn; chọn sẵn công ty gần nhất nhưng KHÔNG tự mở.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI.' }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase, System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
[StructLayout(LayoutKind.Sequential)] public struct LauncherPt { public int X; public int Y; }
public static class LauncherMouse {
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out LauncherPt p);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
  [DllImport("user32.dll")] public static extern bool CloseDesktop(IntPtr d);
  public static string Cursor() { LauncherPt p; GetCursorPos(out p); return p.X + "," + p.Y; }
  public static uint ForegroundPid() { uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid); return pid; }
  public static bool InputDesktopOpen() { IntPtr d = OpenInputDesktop(0, false, 1); if (d == IntPtr.Zero) return false; CloseDesktop(d); return true; }
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  public static void Move(int x, int y) { SetCursorPos(x, y); }
  public static void Press() { System.Threading.Thread.Sleep(200); mouse_event(2, 0, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(120); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  public static void Click(int x, int y) { SetCursorPos(x, y); System.Threading.Thread.Sleep(200); mouse_event(2, 0, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(120); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
}
'@
$AE = [System.Windows.Automation.AutomationElement]; $TS = [System.Windows.Automation.TreeScope]; $PC = [System.Windows.Automation.PropertyCondition]
$helper = Join-Path $PWD 'desktop-app/build/license-bin/HAK-License.exe'
if (!(Test-Path $helper)) { throw "Không thấy $helper." }
$work = Join-Path $env:RUNNER_TEMP ('hak-launcher-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $work | Out-Null
$soon = (Get-Date).ToUniversalTime().AddDays(10).ToString('o'); $far = (Get-Date).ToUniversalTime().AddDays(200).ToString('o'); $expired = (Get-Date).ToUniversalTime().AddDays(-2).ToString('o')
$longName = 'Công ty cổ phần dịch vụ và thương mại An Bình Phát triển bền vững'
$longPath = 'D:\Du-lieu-doanh-nghiep\BaoCaoNgay\HoSoCongTy\AnBinhPhatTrienBenVung\DuLieuNamTaiChinh'
$input = @{ lastId = 'b'; items = @(
  @{ id = 'a'; name = 'Công ty An Phát'; mst = '0100000001'; dataDir = 'C:\Du-lieu\A'; lastOpened = ''; missing = $false; licenseExpires = $far; mode = 'single' },
  @{ id = 'b'; name = 'Công ty Bình Minh'; mst = '0100000002'; dataDir = 'C:\Du-lieu\B'; lastOpened = ''; missing = $false; licenseExpires = $soon; mode = 'account' },
  @{ id = 'c'; name = 'Công ty Cẩm Tú'; mst = '0100000003'; dataDir = 'D:\Khong-co'; lastOpened = ''; missing = $true; licenseExpires = ''; mode = '' },
  @{ id = 'd'; name = 'Công ty đã hết hạn'; mst = '0100000004'; dataDir = 'C:\Du-lieu\D'; lastOpened = ''; missing = $false; licenseExpires = $expired; mode = 'single' },
  @{ id = 'e'; name = $longName; mst = '0100000005'; dataDir = $longPath; lastOpened = ''; missing = $false; licenseExpires = $far; mode = 'single' }
) } | ConvertTo-Json -Depth 4
$file = Join-Path $work 'choose.json'; [IO.File]::WriteAllText($file, $input, (New-Object Text.UTF8Encoding $false))
# Khởi chạy helper (ứng dụng console) KHÔNG tạo cửa sổ console/Terminal: nếu có, cửa sổ đó giành tiêu điểm và phủ lên hộp thoại (nguyên nhân gốc lỗi chập chờn đã ghi trong log chẩn đoán).
function Start-Helper([string[]]$Arguments) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $helper; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true
  $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
  foreach ($a in $Arguments) { $psi.ArgumentList.Add($a) }
  $p = [System.Diagnostics.Process]::Start($psi)
  [pscustomobject]@{ Process = $p; OutTask = $p.StandardOutput.ReadToEndAsync() }
}
function Get-Out($started) { if (-not $started.OutTask.Wait(10000)) { throw 'Không đọc được đầu ra của helper sau khi đã thoát.' }; [string]$started.OutTask.Result }
function Wait-Chooser($process) {
  for ($n = 0; $n -lt 100; $n++) {
    foreach ($top in $AE::RootElement.FindAll($TS::Children, (New-Object $PC($AE::ProcessIdProperty, $process.Id)))) {
      if ($top.Current.Name -like 'Chọn công ty*') { return $top }
    }
    if ($process.HasExited) { throw "Helper thoát ($($process.ExitCode)) trước khi hiện cửa sổ chọn công ty." }
    Start-Sleep -Milliseconds 300
  }
  throw 'Không thấy cửa sổ chọn công ty.'
}
function Find-ProcessControl($process, [string]$name) {
  $condition = New-Object $PC ($AE::ProcessIdProperty, $process.Id)
  foreach ($element in $AE::RootElement.FindAll($TS::Descendants, $condition)) {
    if ($element.Current.Name -ceq $name) { return $element }
  }
  $null
}
function Wait-ProcessControl($process, [string]$name) {
  for ($n = 0; $n -lt 50; $n++) {
    $element = Find-ProcessControl $process $name
    if ($element) { return $element }
    Start-Sleep -Milliseconds 100
  }
  throw "Không thấy điều khiển '$name' trong cây UI Automation của helper."
}
function Mouse-ClickElement($element) {
  $rect = $element.Current.BoundingRectangle
  if ($rect.IsEmpty -or $rect.Width -le 0 -or $rect.Height -le 0) { throw "Điều khiển '$($element.Current.Name)' không có kích thước." }
  [LauncherMouse]::Click([int]($rect.X + $rect.Width / 2), [int]($rect.Y + $rect.Height / 2))
}
$started = Start-Helper @('choose-workspace', $file)
$process = $started.Process
function Dump-Tree($element, $depth = 0) {
  $i = $element.Current; '{0}{1} [{2}] "{3}"' -f ('  ' * $depth), $i.ControlType.ProgrammaticName, $i.ClassName, $i.Name
  if ($depth -lt 8) { foreach ($c in $element.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) { Dump-Tree $c ($depth + 1) } }
}
try {
  $window = Wait-Chooser $process
  $texts = { @($window.FindAll($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text))) | ForEach-Object { $_.Current.Name }) }
  $all = (& $texts) -join ' | '
  foreach ($expected in @('Công ty An Phát', 'MST 0100000002', 'Giấy phép đến', 'còn 10 ngày', 'một người sử dụng', 'đăng nhập tài khoản', 'Không tìm thấy thư mục này', 'Giấy phép đã hết hạn', $longName, $longPath)) {
    if ($all -notlike "*$expected*") { throw "Thiếu chữ '$expected'. Có: $all" }
  }
  foreach ($name in @('Mở công ty', 'Thêm công ty', 'Quản lý', 'Thoát')) {
    if (-not $window.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, $name)))) { throw "Thiếu nút '$name'." }
  }
  foreach ($value in @($longName, $longPath)) {
    $element = $window.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, $value)))
    if (-not $element) { throw "Không thấy giá trị dài '$value' trong UI Automation." }
    $rect = $element.Current.BoundingRectangle
    $bounds = $window.Current.BoundingRectangle
    if ($rect.Left -lt $bounds.Left -or $rect.Right -gt $bounds.Right) { throw "Giá trị '$value' tràn ngang khỏi cửa sổ: $rect so với $bounds." }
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
  $manage = $window.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, 'Quản lý')))
  Mouse-ClickElement $manage
  $renew = Wait-ProcessControl $process 'Gia hạn'
  $relink = Wait-ProcessControl $process 'Tìm lại…'
  foreach ($name in @('Gỡ', 'Đã gỡ…')) { if (-not (Wait-ProcessControl $process $name)) { throw "Thiếu thao tác quản lý '$name'." } }
  if (-not $renew.Current.IsEnabled -or $relink.Current.IsEnabled) { throw 'Với công ty đang dùng được, Gia hạn phải bật và Tìm lại phải tắt.' }
  [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 250
  if ($process.HasExited) { throw 'Đóng menu Quản lý bằng Escape không được thoát khỏi cửa sổ chọn công ty.' }
  Mouse-ClickElement ($window.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, 'Công ty Cẩm Tú'))))
  Mouse-ClickElement $manage
  $renew = Wait-ProcessControl $process 'Gia hạn'
  $relink = Wait-ProcessControl $process 'Tìm lại…'
  if ($renew.Current.IsEnabled -or -not $relink.Current.IsEnabled) { throw 'Với thư mục bị mất, Gia hạn phải tắt và Tìm lại phải bật.' }
  [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 250
  Mouse-ClickElement ($window.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, 'Công ty Bình Minh'))))
  Mouse-ClickElement $manage
  # "Gỡ" áp dụng cho công ty đang chọn (chọn sẵn công ty gần nhất 'b', chưa tự mở): trả REMOVE:b rồi thoát mã 0.
  $remove = Wait-ProcessControl $process 'Gỡ'
  Mouse-ClickElement $remove
  if (-not $process.WaitForExit(15000)) { throw 'Cửa sổ không đóng sau khi bấm Gỡ.' }
  $answer = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String((Get-Out $started).Trim()))
  if ($answer -ne 'REMOVE:b') { throw "Kết quả phải là REMOVE:b, nhận '$answer'." }
  # Enter mở hồ sơ gần nhất đã chọn; cửa sổ phải chờ thao tác thay vì tự mở ngay khi khởi tạo.
  $enterStarted = Start-Helper @('choose-workspace', $file)
  $enterProcess = $enterStarted.Process
  $enterWindow = Wait-Chooser $enterProcess
  Mouse-ClickElement ($enterWindow.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, 'Công ty Bình Minh'))))
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
  if (-not $enterProcess.WaitForExit(15000)) { throw 'Enter không mở công ty đang được chọn.' }
  if ($enterProcess.ExitCode -ne 0) { throw "Enter phải mở công ty với mã thoát 0, nhận $($enterProcess.ExitCode)." }
  $enterAnswer = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String((Get-Out $enterStarted).Trim()))
  if ($enterAnswer -ne 'b') { throw "Enter phải trả mã công ty b, nhận '$enterAnswer'." }
  # Escape hủy bộ chọn mà không trả kết quả.
  $escapeStarted = Start-Helper @('choose-workspace', $file)
  $escapeProcess = $escapeStarted.Process
  $escapeWindow = Wait-Chooser $escapeProcess
  Mouse-ClickElement ($escapeWindow.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, 'Công ty Bình Minh'))))
  [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
  if (-not $escapeProcess.WaitForExit(15000)) { throw 'Escape không đóng cửa sổ chọn công ty.' }
  if ($escapeProcess.ExitCode -ne 1) { throw "Escape phải hủy với mã thoát 1, nhận $($escapeProcess.ExitCode)." }
  if ((Get-Out $escapeStarted) -match '\S') { throw 'Escape không được trả mã công ty.' }
  Write-Host 'PASS: màn chọn công ty — trạng thái, tìm kiếm, menu, thư mục bị mất, giá trị dài, phím Enter/Escape và mã kết quả.'
} catch {
  Write-Host "LỖI: $($_.Exception.Message)"
  try { foreach ($top in $AE::RootElement.FindAll($TS::Children, (New-Object $PC($AE::ProcessIdProperty, $process.Id)))) { Write-Host (Dump-Tree $top | Out-String) } } catch { }
  throw
} finally {
  if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force }
  if ($enterStarted -and -not $enterStarted.Process.HasExited) { Stop-Process -Id $enterStarted.Process.Id -Force }
  if ($escapeStarted -and -not $escapeStarted.Process.HasExited) { Stop-Process -Id $escapeStarted.Process.Id -Force }
  Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}

# ---- Phần 2 (rà soát nhóm A, TC-22/TC-23): hộp thoại THẬT "Công ty đã gỡ" (đăng ký lại) và hộp nhập MST xác nhận gỡ, điều khiển bằng chuột/phím thật. ----
# Đây là phần giao diện của hai đường REMOVE/REREGISTER mà main.js (runLauncherAction) gọi; phần dữ liệu/identity do test-storage-remove-reattach.js kiểm ở tầng workspaces.
function Start-Dialog([string]$Command, $Payload, [string]$TitlePattern) {
  $dir = Join-Path $env:RUNNER_TEMP ('hak-launcher2-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $dir | Out-Null
  $json = Join-Path $dir 'in.json'; [IO.File]::WriteAllText($json, ($Payload | ConvertTo-Json -Depth 4), (New-Object Text.UTF8Encoding $false))
  $started = Start-Helper @($Command, $json)
  $p = $started.Process
  $w = $null
  for ($n = 0; $n -lt 100 -and -not $w; $n++) {
    foreach ($top in $AE::RootElement.FindAll($TS::Children, (New-Object $PC($AE::ProcessIdProperty, $p.Id)))) { if ($top.Current.Name -like $TitlePattern) { $w = $top } }
    if (-not $w) { Start-Sleep -Milliseconds 300 }
  }
  if (-not $w) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; throw "Không thấy cửa sổ '$TitlePattern'." }
  [pscustomobject]@{ Process = $p; Window = $w; Started = $started; Dir = $dir }
}
function Find-ByName($dialog, [string]$Name) { $dialog.Window.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, $Name))) }
function Click-Element($element) { $r = $element.Current.BoundingRectangle; [LauncherMouse]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)) }
# ---- Bộ thao tác có kiểm chứng trạng thái (không bấm lặp, không tăng chờ để che lỗi): mỗi thao tác kiểm điều kiện TRƯỚC, bấm MỘT lần, rồi chờ HIỆU ỨNG cụ thể; thất bại thì in đủ trạng thái. ----
function Get-DialogState($dialog) {
  $parts = New-Object System.Collections.Generic.List[string]
  try { $parts.Add("tiếnTrìnhHộp=$($dialog.Process.Id) đãThoát=$($dialog.Process.HasExited)") } catch {}
  try { if (-not $dialog.Process.HasExited) { $parts.Add("phảnHồi=$((Get-Process -Id $dialog.Process.Id -ErrorAction Stop).Responding)") } } catch {}
  try { $wr = $dialog.Window.Current.BoundingRectangle; $parts.Add("cửaSổ=$([int]$wr.X),$([int]$wr.Y),$([int]$wr.Width),$([int]$wr.Height) bật=$($dialog.Window.Current.IsEnabled)") } catch { $parts.Add('cửaSổ=không đọc được') }
  try { $parts.Add("tiêuĐiểmPid=$([LauncherMouse]::ForegroundPid()) conTrỏ=$([LauncherMouse]::Cursor()) màuHìnhNhậpMởĐược=$([LauncherMouse]::InputDesktopOpen())") } catch {}
  $parts -join '; '
}
function Fail-Dialog($dialog, [string]$message) { throw "$message [$(Get-DialogState $dialog)]" }
# Chờ theo ĐIỀU KIỆN (thăm dò 100 ms), không ngủ cố định; hết hạn thì báo lỗi kèm trạng thái.
function Wait-Until($dialog, [scriptblock]$condition, [string]$what, [int]$timeoutMs = 15000) {
  $watch = [Diagnostics.Stopwatch]::StartNew()
  while ($watch.ElapsedMilliseconds -lt $timeoutMs) { if (& $condition) { return }; Start-Sleep -Milliseconds 100 }
  Fail-Dialog $dialog "Hết $timeoutMs ms chờ: $what."
}
# Hộp sẵn sàng nhận thao tác: tiến trình phản hồi, cửa sổ bật, kích thước/vị trí ổn định qua 3 lần đọc liên tiếp, màn hình nhập liệu mở được.
function Wait-DialogReady($dialog) {
  $script:stable = 0; $script:lastRect = ''
  Wait-Until $dialog {
    if ($dialog.Process.HasExited) { Fail-Dialog $dialog 'Hộp đã thoát trước khi thao tác.' }
    $responding = $false; try { $responding = (Get-Process -Id $dialog.Process.Id -ErrorAction Stop).Responding } catch {}
    $rect = ''; try { $wr = $dialog.Window.Current.BoundingRectangle; $rect = "$([int]$wr.X),$([int]$wr.Y),$([int]$wr.Width),$([int]$wr.Height)" } catch {}
    if ($responding -and $rect -and $rect -eq $script:lastRect -and $dialog.Window.Current.IsEnabled -and [LauncherMouse]::InputDesktopOpen()) { $script:stable++ } else { $script:stable = 0 }
    $script:lastRect = $rect
    $script:stable -ge 3
  } 'hộp thoại sẵn sàng (phản hồi, ổn định vị trí, nhập liệu mở được)' 10000
}
# Một cú bấm chuột thật có kiểm chứng: phần tử đang bật và nằm trong màn hình, điểm bấm thật sự thuộc hộp (không bị cửa sổ khác phủ), con trỏ đã tới đúng điểm.
function Click-Checked($dialog, $element, [string]$what) {
  if ($dialog.Process.HasExited) { Fail-Dialog $dialog "Hộp đã thoát trước khi bấm $what." }
  $r = $element.Current.BoundingRectangle
  if ($r.IsEmpty -or $r.Width -le 0 -or $r.Height -le 0 -or $element.Current.IsOffscreen) { Fail-Dialog $dialog "$what không nằm trong màn hình (rect=$($r.X),$($r.Y),$($r.Width),$($r.Height))." }
  $x = [int]($r.X + $r.Width / 2); $y = [int]($r.Y + $r.Height / 2)
  $hit = [System.Windows.Automation.AutomationElement]::FromPoint((New-Object System.Windows.Point($x, $y)))
  if (-not $hit -or $hit.Current.ProcessId -ne $dialog.Process.Id) { Fail-Dialog $dialog "Điểm bấm $what ($x,$y) không thuộc hộp: phần tử tại điểm = '$(if ($hit) { $hit.Current.Name + '/' + $hit.Current.ClassName + '/pid ' + $hit.Current.ProcessId } else { 'không có' })'." }
  [LauncherMouse]::Move($x, $y)
  Wait-Until $dialog { [LauncherMouse]::Cursor() -eq "$x,$y" } "con trỏ tới đúng điểm bấm $what ($x,$y)" 2000
  [LauncherMouse]::Press()
}
function Wait-Exited($dialog, [string]$what) { Wait-Until $dialog { $dialog.Process.HasExited } $what 15000 }
function Get-EditValue($edit) {
  $pattern = $null
  if ($edit.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)) { return [string]$pattern.Current.Value }
  $null   # UIA không cho đọc giá trị ô này
}
# Gõ chữ vào ô nhập của hộp: bấm đúng ô, xác nhận ô nhận tiêu điểm bàn phím, xóa nội dung cũ, gõ phím thật, rồi ĐỌC LẠI giá trị (không in giá trị) và so khớp hoàn toàn.
function Type-Into($dialog, $edit, [string]$text) {
  Click-Checked $dialog $edit 'ô nhập'
  Wait-Until $dialog { $edit.Current.HasKeyboardFocus } 'ô nhập nhận tiêu điểm bàn phím' 5000
  [System.Windows.Forms.SendKeys]::SendWait('^a{BACKSPACE}')
  [System.Windows.Forms.SendKeys]::SendWait($text)
  if ($null -ne (Get-EditValue $edit)) {
    $expectMessage = "ô nhập chứa đúng chữ đã gõ (cần $($text.Length) ký tự)"
    Wait-Until $dialog { (Get-EditValue $edit) -ceq $text } $expectMessage 5000
  }
  else { Write-Host 'GHI CHÚ: UIA không đọc lại được giá trị ô nhập; kiểm chứng gián tiếp qua chữ hộp trả về.' }
}
function Read-Answer($dialog) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String((Get-Out $dialog.Started).Trim())) }
function Stop-Dialog($dialog) { if (-not $dialog.Process.HasExited) { Stop-Process -Id $dialog.Process.Id -Force }; Remove-Item -Recurse -Force $dialog.Dir -ErrorAction SilentlyContinue }
$goneList = @{ lastId = ''; items = @(
  @{ id = 'r1'; name = 'Công ty Hoa Sen'; mst = '0100000011'; dataDir = 'D:\Du-lieu\HoaSen'; lastOpened = ''; missing = $false },
  @{ id = 'r2'; name = 'Công ty Kim Ngân'; mst = '0100000012'; dataDir = 'D:\Du-lieu\KimNgan'; lastOpened = ''; missing = $false }) }
$dialog = $null
try {
  # 2a) Chọn công ty đã gỡ rồi "Đăng ký lại": trả đúng REREGISTER:<id>; chưa chọn mà bấm thì không đóng/không trả gì.
  $dialog = Start-Dialog 'choose-removed' $goneList '*Công ty đã gỡ*'
  Wait-DialogReady $dialog
  $shown = (@($dialog.Window.FindAll($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text))) | ForEach-Object { $_.Current.Name })) -join ' | '
  foreach ($expected in @('Công ty Hoa Sen', 'MST 0100000011', 'Công ty Kim Ngân', 'D:\Du-lieu\KimNgan', 'vẫn còn nguyên dữ liệu')) { if ($shown -notlike "*$expected*") { throw "Hộp 'Công ty đã gỡ' thiếu chữ '$expected'. Có: $shown" } }
  foreach ($name in @('Đăng ký lại', 'Quay lại')) { if (-not (Find-ByName $dialog $name)) { throw "Thiếu nút '$name'." } }
  $again = Find-ByName $dialog 'Đăng ký lại'
  Click-Checked $dialog $again 'nút Đăng ký lại (chưa chọn công ty)'; Start-Sleep -Milliseconds 800   # kiểm tra ÂM: bấm nút đang tắt không được đóng/trả gì
  if ($dialog.Process.HasExited) { throw 'Chưa chọn công ty mà bấm "Đăng ký lại" thì hộp thoại không được đóng/trả kết quả.' }
  Click-Checked $dialog (Find-ByName $dialog 'Công ty Kim Ngân') 'dòng Công ty Kim Ngân'
  Wait-Until $dialog { (Find-ByName $dialog 'Đăng ký lại').Current.IsEnabled } 'nút Đăng ký lại bật sau khi chọn công ty'
  Click-Checked $dialog (Find-ByName $dialog 'Đăng ký lại') 'nút Đăng ký lại'
  Wait-Exited $dialog 'hộp đóng sau khi chọn rồi bấm Đăng ký lại'
  if ($dialog.Process.ExitCode -ne 0) { throw "Mã thoát phải 0, nhận $($dialog.Process.ExitCode)." }
  $answer = Read-Answer $dialog
  if ($answer -ne 'REREGISTER:r2') { throw "Kết quả phải là REREGISTER:r2, nhận '$answer'." }
  Stop-Dialog $dialog
  # 2b) "Quay lại": không trả công ty nào (mã thoát 1 = hủy), main.js quay về màn chọn công ty.
  $dialog = Start-Dialog 'choose-removed' $goneList '*Công ty đã gỡ*'
  Wait-DialogReady $dialog
  Click-Checked $dialog (Find-ByName $dialog 'Quay lại') 'nút Quay lại'
  Wait-Exited $dialog 'hộp đóng sau khi bấm Quay lại'
  if ($dialog.Process.ExitCode -ne 1) { throw "Quay lại phải thoát mã 1, nhận $($dialog.Process.ExitCode)." }
  if ((Get-Out $dialog.Started) -match '\S') { throw 'Quay lại không được trả kết quả.' }
  Stop-Dialog $dialog
  # 2c) Hộp xác nhận gỡ: hiện đúng lời nhắc có MST, trả đúng chữ đã gõ khi "Xác nhận", mã 1 khi "Hủy".
  $ask = @{ title = 'Gỡ công ty'; message = 'Dữ liệu, giấy phép và sao lưu được giữ nguyên; chỉ gỡ khỏi danh sách. Gõ lại đúng mã số thuế "0100000012" của "Công ty Kim Ngân" để xác nhận.'; secret = $false }
  function Open-Prompt {
    $d = Start-Dialog 'prompt-text' $ask '*Gỡ công ty*'
    Wait-DialogReady $d
    $d
  }
  function Find-Edit($d) { @($d.Window.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.ClassName -like '*.EDIT.*' }) | Select-Object -First 1 }
  $dialog = Open-Prompt
  $shown = (@($dialog.Window.FindAll($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text))) | ForEach-Object { $_.Current.Name })) -join ' | '
  if ($shown -notlike '*0100000012*' -or $shown -notlike '*được giữ nguyên*') { throw "Hộp xác nhận gỡ thiếu lời nhắc. Có: $shown" }
  $edit = Find-Edit $dialog
  if (-not $edit) { throw 'Không thấy ô nhập MST.' }
  # Đúng MST -> Xác nhận: trả đúng chữ, mã thoát 0.
  Type-Into $dialog $edit '0100000012'
  Click-Checked $dialog (Find-ByName $dialog 'Xác nhận') 'nút Xác nhận'
  Wait-Exited $dialog 'hộp đóng sau khi nhập đúng MST rồi bấm Xác nhận'
  if ($dialog.Process.ExitCode -ne 0) { throw "Xác nhận phải thoát mã 0, nhận $($dialog.Process.ExitCode)." }
  $typed = Read-Answer $dialog
  if ($typed -ne '0100000012') { throw "Chữ trả về phải là MST đã gõ, nhận '$typed'." }
  Stop-Dialog $dialog
  # Sai MST -> Xác nhận: hộp trả đúng chữ đã gõ (khác MST công ty), nên main.js KHÔNG gỡ (MST_MISMATCH, đã kiểm ở test-registry/test-journal).
  $dialog = Open-Prompt
  Type-Into $dialog (Find-Edit $dialog) '0100000099'
  Click-Checked $dialog (Find-ByName $dialog 'Xác nhận') 'nút Xác nhận (sai MST)'
  Wait-Exited $dialog 'hộp đóng sau khi nhập sai MST rồi bấm Xác nhận'
  $wrong = Read-Answer $dialog
  if ($wrong -eq '0100000012' -or $wrong -ne '0100000099') { throw "Sai MST phải trả đúng chữ đã gõ (khác MST công ty), nhận '$wrong'." }
  Stop-Dialog $dialog
  # Hủy: mã 1, không trả gì.
  $dialog = Open-Prompt
  Click-Checked $dialog (Find-ByName $dialog 'Hủy') 'nút Hủy'
  Wait-Exited $dialog 'hộp đóng sau khi bấm Hủy'
  if ($dialog.Process.ExitCode -ne 1) { throw "Hủy phải thoát mã 1, nhận $($dialog.Process.ExitCode)." }
  if ((Get-Out $dialog.Started) -match '\S') { throw 'Hủy không được trả kết quả.' }
  Stop-Dialog $dialog
  # Đóng cửa sổ (nút X / WindowPattern.Close) khi đã gõ dở: coi như hủy, mã 1, không trả gì.
  $dialog = Open-Prompt
  Type-Into $dialog (Find-Edit $dialog) '0100000012'
  $windowPattern = $dialog.Window.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern)
  $windowPattern.Close()
  Wait-Exited $dialog 'hộp đóng sau khi đóng cửa sổ'
  if ($dialog.Process.ExitCode -ne 1) { throw "Đóng cửa sổ phải thoát mã 1 (hủy), nhận $($dialog.Process.ExitCode)." }
  if ((Get-Out $dialog.Started) -match '\S') { throw 'Đóng cửa sổ không được trả kết quả.' }
  Write-Host 'PASS: hộp thoại gỡ/đăng ký lại công ty — danh sách công ty đã gỡ, nút bị tắt khi chưa chọn, chọn rồi Đăng ký lại trả REREGISTER:<id>, Quay lại/Hủy/đóng cửa sổ trả mã 1 không kết quả, hộp gõ lại MST trả đúng chữ đã gõ (đúng và sai MST).'
} catch {
  Write-Host "LỖI: $($_.Exception.Message)"
  try { if ($dialog) { foreach ($top in $AE::RootElement.FindAll($TS::Children, (New-Object $PC($AE::ProcessIdProperty, $dialog.Process.Id)))) { Write-Host (Dump-Tree $top | Out-String) } } } catch { }
  throw
} finally { if ($dialog) { Stop-Dialog $dialog } }
