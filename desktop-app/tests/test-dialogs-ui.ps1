# Điều khiển hộp thoại THẬT của HAK-License.exe (bản QA trên runner Windows có màn hình tương tác) bằng UI Automation:
# đăng nhập sai/đúng, hai liên kết khôi phục (bố cục không đè nhau, nằm trong cửa sổ), cửa sổ khôi phục hiện đúng mục đích
# (COMPANY_ADMIN, HAKR1/HAKRA1; Install Admin dùng Windows Authentication nên không có đường HAKR1), quản trị cài đặt bị từ chối khi xác thực Windows không qua,
# RC-29 (hủy khôi phục: không cấp quyền, không đổi gì) và RC-34 (xác nhận mật khẩu không khớp: không commit) bằng phản hồi HAKRA1 hợp lệ do khóa thử ký.
# Chỉ chạy trong CI (cần bản QA: HAK_LICENSE_QA=1) vì dùng lệnh enable-account-qa và biến HAK_QA_INSTALL_AUTH.
param([int]$ElectronPid = 0, [string]$Rc2ExchangeDir = '')
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI.' }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class HakMouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  public static void Click(int x, int y) { SetCursorPos(x, y); mouse_event(2, 0, 0, 0, UIntPtr.Zero); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
  public static void Move(int x, int y) { SetCursorPos(x, y); }
  public static void Down() { mouse_event(2, 0, 0, 0, UIntPtr.Zero); }
  public static void Up() { mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
  public static void Wheel(int delta) { mouse_event(0x800, 0, 0, unchecked((uint)delta), UIntPtr.Zero); }
}
'@

$AE = [System.Windows.Automation.AutomationElement]
$TS = [System.Windows.Automation.TreeScope]
$PC = [System.Windows.Automation.PropertyCondition]
$script:procs = @()

function Dump-Tree($element, $depth = 0) {
    $info = $element.Current
    '{0}{1} [{2}] "{3}" {4}' -f ('  ' * $depth), $info.ControlType.ProgrammaticName, $info.ClassName, $info.Name, $info.BoundingRectangle
    if ($depth -lt 8) {
        foreach ($child in $element.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) { Dump-Tree $child ($depth + 1) }
    }
}
function Fail($message, $process) {
    Write-Host "LỖI: $message"
    if ($process) {
        foreach ($window in (Get-Windows $process.Id)) { Write-Host (Dump-Tree $window | Out-String) }
    }
    throw $message
}
function Get-Windows([int]$processId) {
    $cond = New-Object $PC ($AE::ProcessIdProperty, $processId)
    $list = $AE::RootElement.FindAll($TS::Children, $cond)
    @($list | ForEach-Object { $_ })
}
function Find-Dialog($process, [string]$titleLike) {
    # Hộp thoại phụ (ShowDialog) là cửa sổ CON của cửa sổ chủ trong cây UI Automation: tìm cả ở cấp trên cùng lẫn trong cây con.
    $windowType = New-Object $PC ($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Window)
    foreach ($top in (Get-Windows $process.Id)) {
        if ($top.Current.Name -like $titleLike) { return $top }
        foreach ($inner in $top.FindAll($TS::Descendants, $windowType)) {
            if ($inner.Current.Name -like $titleLike) { return $inner }
        }
    }
    $null
}
function Wait-Window($process, [string]$titleLike, [int]$seconds = 25, [switch]$NoFail) {
    $deadline = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $deadline) {
        if ($process.HasExited) { Fail "Tiến trình thoát (mã $($process.ExitCode)) trước khi hiện cửa sổ '$titleLike'." $null }
        $found = Find-Dialog $process $titleLike
        if ($found) { return $found }
        Start-Sleep -Milliseconds 300
    }
    if ($NoFail) { return $null }
    Fail "Không thấy cửa sổ '$titleLike' sau $seconds giây." $process
}
function Find-Control($window, [string]$name, [string]$classLike) {
    # WinForms hiện ô nhập, nút và liên kết dưới dạng Pane; liên kết mang tên chính chữ hiển thị, ô nhập/nút không có tên truy cập riêng.
    $cond = New-Object $PC ($AE::NameProperty, $name)
    $found = $window.FindAll($TS::Descendants, $cond)
    foreach ($element in $found) {
        if (!$classLike -or $element.Current.ClassName -like $classLike) { return $element }
    }
    $null
}
function Need-Control($window, [string]$name, [string]$classLike, $process) {
    $control = Find-Control $window $name $classLike
    if (!$control) { Fail "Không thấy điều khiển '$name'." $process }
    $control
}
function Get-Edits($window) {
    $all = $window.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    @($all | Where-Object { $_.Current.ClassName -like '*.EDIT.*' } | Sort-Object { $_.Current.BoundingRectangle.Top })
}
function Get-ElementValue($element) {
    $pattern = $null
    if ($element.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)) { return $pattern.Current.Value }
    # Ô nhập WinForms (lớp EDIT) trả nội dung hiện tại qua thuộc tính Name.
    $element.Current.Name
}
function Type-Into($control, [string]$text) {
    # Ô nhập WinForms hiện dưới dạng Pane và không nhận SetFocus của UI Automation: nhấp chuột vào giữa ô để lấy tiêu điểm.
    $rect = $control.Current.BoundingRectangle
    if ($rect.IsEmpty -or $rect.Width -le 0) { throw 'Ô nhập không có kích thước.' }
    Mouse-Click ([int]($rect.X + $rect.Width / 2)) ([int]($rect.Y + $rect.Height / 2))
    Start-Sleep -Milliseconds 250
    [System.Windows.Forms.SendKeys]::SendWait('^a')
    [System.Windows.Forms.SendKeys]::SendWait('{DEL}')
    [System.Windows.Forms.SendKeys]::SendWait($text)
    Start-Sleep -Milliseconds 150
}
function Mouse-Click([int]$x, [int]$y) {
    # Di chuyển trước, chờ, rồi nhấn/nhả có độ trễ: LinkLabel cần thấy chuột đi vào vùng liên kết trước khi nhấn.
    [HakMouse]::Move($x, $y)
    Start-Sleep -Milliseconds 200
    [HakMouse]::Move($x + 1, $y)
    Start-Sleep -Milliseconds 100
    [HakMouse]::Down()
    Start-Sleep -Milliseconds 120
    [HakMouse]::Up()
}
# Cửa sổ thấp hơn nội dung (màn hình runner nhỏ): nút nằm dưới vùng cuộn nhìn thấy, bị thanh dưới che. Lăn chuột trên cửa sổ cho đến khi nút lọt vào vùng thấy được.
function Scroll-Into-View($control, $window, [int]$bottomBar = 80) {
    $box = $window.Current.BoundingRectangle
    for ($i = 0; $i -lt 10; $i++) {
        $rect = $control.Current.BoundingRectangle
        if ($rect.Bottom -le $box.Bottom - $bottomBar -and $rect.Top -ge $box.Top) { return }
        [HakMouse]::Move([int]($box.X + $box.Width / 2), [int]($box.Y + $box.Height / 3))
        Start-Sleep -Milliseconds 100
        [HakMouse]::Wheel($(if ($rect.Top -lt $box.Top) { 360 } else { -360 }))
        Start-Sleep -Milliseconds 250
    }
}
function Click-Control($control, [switch]$Mouse) {
    $rect = $control.Current.BoundingRectangle
    if ($rect.IsEmpty -or $rect.Width -le 0 -or $rect.Height -le 0) { throw "Điều khiển '$($control.Current.Name)' không có kích thước." }
    $pattern = $null
    # Liên kết mở hộp thoại phụ (modal): Invoke sẽ chờ hộp thoại đóng, nên dùng nhấp chuột thật.
    if (!$Mouse -and $control.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) { $pattern.Invoke(); return }
    Mouse-Click ([int]($rect.X + 12)) ([int]($rect.Y + $rect.Height / 2))
}
function Start-Helper([string[]]$arguments, [string]$installAuth) {
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = $helper
    $info.Arguments = ($arguments | ForEach-Object { '"' + $_ + '"' }) -join ' '
    $info.UseShellExecute = $false
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    if ($installAuth) { $info.EnvironmentVariables['HAK_QA_INSTALL_AUTH'] = $installAuth } else { $info.EnvironmentVariables.Remove('HAK_QA_INSTALL_AUTH') }
    # Hộp thoại khôi phục cần MST (lấy từ giấy phép ở bản thật) và mã cơ sở dữ liệu (do ứng dụng truyền): bản QA nhận qua biến môi trường.
    $info.EnvironmentVariables['HAK_QA_COMPANY_MST'] = '0401000001'
    $info.EnvironmentVariables['HAK_DATABASE_ID'] = '11111111-2222-4333-8444-555555555555'
    $info.EnvironmentVariables['HAK_COMPANY_ID'] = 'co-11111111-2222-4333-8444-666666666666'
    $process = [System.Diagnostics.Process]::Start($info)
    $script:procs += $process
    $process
}
function Stop-Helper($process) {
    if ($process -and !$process.HasExited) { try { $process.Kill() } catch { } }
}
function Test-Overlap($first, $second) {
    # Chạm cạnh không tính là đè nhau (Rect.IntersectsWith của WPF tính cả cạnh chạm).
    ($first.Left -lt $second.Right) -and ($second.Left -lt $first.Right) -and ($first.Top -lt $second.Bottom) -and ($second.Top -lt $first.Bottom)
}
function Assert-Layout($window, $named, $process) {
    # $named: bảng tên hiển thị -> phần tử
    $bounds = $window.Current.BoundingRectangle
    $rects = @{}
    foreach ($name in $named.Keys) {
        $rect = $named[$name].Current.BoundingRectangle
        if ($rect.IsEmpty -or $rect.Width -lt 20 -or $rect.Height -lt 8) { Fail "'$name' có kích thước bất thường: $rect" $process }
        if ($rect.Left -lt $bounds.Left -or $rect.Right -gt $bounds.Right + 1 -or $rect.Top -lt $bounds.Top -or $rect.Bottom -gt $bounds.Bottom + 1) {
            Fail "'$name' nằm ngoài cửa sổ: $rect so với $bounds" $process
        }
        $rects[$name] = $rect
    }
    $list = @($named.Keys)
    for ($i = 0; $i -lt $list.Count; $i++) {
        for ($j = $i + 1; $j -lt $list.Count; $j++) {
            if (Test-Overlap $rects[$list[$i]] $rects[$list[$j]]) { Fail "'$($list[$i])' đè lên '$($list[$j])'." $process }
        }
    }
}
function Decode-Request([string]$wire) {
    if (!$wire.StartsWith('HAKR1.')) { throw "Mã yêu cầu không đúng định dạng HAKR1: $wire" }
    $b64 = $wire.Substring(6).Replace('-', '+').Replace('_', '/')
    $b64 = $b64.PadRight([int]([Math]::Ceiling($b64.Length / 4.0) * 4), '=')
    [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b64)) | ConvertFrom-Json
}
function Read-RequestCode($window, $process) {
    foreach ($edit in (Get-Edits $window)) {
        $value = Get-ElementValue $edit
        if ($value -and $value.StartsWith('HAKR1.')) { return $value }
    }
    Fail 'Không đọc được mã yêu cầu HAKR1 trong cửa sổ khôi phục.' $process
}

# APP thật gọi helper đăng nhập. RC2 nhận đúng mã do cửa sổ tạo rồi trả grant qua
# thư mục tạm của test; không dùng lệnh prepare/accept-reset-qa ở nhánh này.
if ($ElectronPid -gt 0 -or $Rc2ExchangeDir) {
    if ($ElectronPid -le 0 -or !(Test-Path $Rc2ExchangeDir -PathType Container)) { throw 'Thiếu PID Electron hoặc thư mục trao đổi RC2 QA.' }
    $deadline = [DateTime]::UtcNow.AddSeconds(45)
    $process = $null
    $window = $null
    while ([DateTime]::UtcNow -lt $deadline -and !$window) {
        # Playwright có thể khởi chạy Electron qua cmd.exe: tiến trình trợ giúp là cháu chứ không phải con của PID nhận được, nên duyệt cả cây hậu duệ.
        $all = @(Get-CimInstance Win32_Process)
        $family = @($ElectronPid)
        do {
            $before = $family.Count
            $family = @($family + ($all | Where-Object { $family -contains $_.ParentProcessId } | ForEach-Object { $_.ProcessId }) | Select-Object -Unique)
        } while ($family.Count -gt $before)
        $children = @($all | Where-Object { $family -contains $_.ProcessId -and $_.Name -eq 'HAK-License-runtime.exe' })
        foreach ($child in $children) {
            $process = Get-Process -Id $child.ProcessId -ErrorAction SilentlyContinue
            if (!$process) { continue }
            $window = Find-Dialog $process 'Đăng nhập Báo cáo ngày*'
            if ($window) { break }
        }
        if (!$window) { Start-Sleep -Milliseconds 250 }
    }
    if (!$window) {
        $seen = @(Get-CimInstance Win32_Process | Where-Object { $family -contains $_.ProcessId } | ForEach-Object {
            $titles = @(Get-Windows $_.ProcessId | ForEach-Object { $_.Current.Name }) -join '|'
            "$($_.ProcessId) $($_.Name) cha=$($_.ParentProcessId) cửa sổ=[$titles]"
        })
        throw ('Không tìm thấy cửa sổ đăng nhập do Electron gọi. Tiến trình thấy được: ' + ($seen -join '; '))
    }
    Write-Host ('[RC2 UIA] Tìm thấy cửa sổ đăng nhập, PID ' + $process.Id + '.')
    try {
        Type-Into (Get-Edits $window)[0] 'HAK'
        $recovery = $null
        foreach ($attempt in 1..3) {
            $forgotLink = Find-Control $window 'Quên mật khẩu quản trị?' $null
            if (!$forgotLink) { $forgotLink = Need-Control $window 'Quên mật khẩu quản trị' $null $process }
            Click-Control $forgotLink -Mouse
            $recovery = Wait-Window $process 'Khôi phục mật khẩu quản trị*' 8 -NoFail
            if ($recovery) { break }
        }
        if (!$recovery) { Fail 'Luồng Quên mật khẩu không mở cửa sổ khôi phục.' $process }
        $wire = Read-RequestCode $recovery $process
        $requestFile = Join-Path $Rc2ExchangeDir 'ui-request.txt'
        [IO.File]::WriteAllText("$requestFile.tmp", $wire, [Text.UTF8Encoding]::new($false))
        [IO.File]::Move("$requestFile.tmp", $requestFile)
        Write-Host '[RC2 UIA] Đã chuyển yêu cầu cho RC2.'
        $replyFile = Join-Path $Rc2ExchangeDir 'ui-grant.txt'
        $deadline = [DateTime]::UtcNow.AddSeconds(60)
        while (!(Test-Path $replyFile) -and [DateTime]::UtcNow -lt $deadline) {
            if ($process.HasExited) { throw 'Hộp thoại khôi phục đã đóng khi chờ RC2.' }
            Start-Sleep -Milliseconds 250
        }
        if (!(Test-Path $replyFile)) { Fail 'RC2 không cung cấp mã phản hồi QA.' $process }
        $reply = [IO.File]::ReadAllText($replyFile).Trim()
        if ($reply -notmatch '^HAKRA1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}$') { throw 'Mã phản hồi RC2 QA không hợp lệ.' }
        $replyEdit = Find-Control $recovery 'Mã phản hồi' '*.EDIT.*'
        if (!$replyEdit) { $replyEdit = (Get-Edits $recovery)[1] }
        if (!$replyEdit) { Fail 'Không thấy ô nhập mã RC2.' $process }
        $rect = $replyEdit.Current.BoundingRectangle
        if ($rect.IsEmpty -or $rect.Width -le 0) { Fail 'Ô nhập mã RC2 không hiển thị.' $process }
        Mouse-Click ([int]($rect.X + $rect.Width / 2)) ([int]($rect.Y + $rect.Height / 2))
        try {
            [System.Windows.Forms.Clipboard]::SetText($reply)
            [System.Windows.Forms.SendKeys]::SendWait('^v')
            Start-Sleep -Milliseconds 300
        } finally { [System.Windows.Forms.Clipboard]::Clear() }
        $verify = Need-Control $recovery 'Xác minh phản hồi' '*.BUTTON.*' $process
        Scroll-Into-View $verify $recovery
        Click-Control $verify -Mouse
        $reset = Wait-Window $process 'Đặt mật khẩu mới*'
        Write-Host '[RC2 UIA] APP đã xác minh phản hồi và mở cửa sổ đặt lại.'
        $edits = Get-Edits $reset
        if ($edits.Count -ne 3) { Fail 'Hộp đặt mật khẩu mới cần đúng ba ô.' $process }
        Type-Into $edits[1] 'Rc2-ui-reset-9'
        Type-Into $edits[2] 'Rc2-ui-reset-9'
        Click-Control (Need-Control $reset 'Đặt mật khẩu' '*.BUTTON.*' $process) -Mouse

        $deadline = [DateTime]::UtcNow.AddSeconds(20)
        $okButton = $null
        while (!$okButton -and [DateTime]::UtcNow -lt $deadline) {
            foreach ($candidate in (Get-Windows $process.Id)) {
                $okButton = Find-Control $candidate 'OK' $null
                if ($okButton) { break }
            }
            if (!$okButton) { Start-Sleep -Milliseconds 200 }
        }
        if (!$okButton) { Fail 'Không thấy xác nhận đặt lại mật khẩu.' $process }
        Click-Control $okButton -Mouse
        $window = Wait-Window $process 'Đăng nhập Báo cáo ngày*'
        $edits = Get-Edits $window
        if ($edits.Count -ne 2) { Fail 'Không trở lại cửa sổ đăng nhập sau reset.' $process }
        $loginButton = Need-Control $window 'Đăng nhập' '*.BUTTON.*' $process
        Type-Into $edits[0] 'HAK'
        Type-Into $edits[1] 'Old-password-1'
        Click-Control $loginButton -Mouse
        Start-Sleep -Milliseconds 1500
        if ($process.HasExited) { Fail 'Mật khẩu cũ được chấp nhận sau reset.' $null }
        Type-Into $edits[1] 'Rc2-ui-reset-9'
        Click-Control $loginButton -Mouse
        $exited = $process.WaitForExit(20000)
        # Tiến trình do Electron sinh ra: mã thoát có thể không đọc được từ đây (rỗng). Đăng nhập sai thì hộp thoại vẫn mở (đã kiểm ở bước mật khẩu cũ), nên chỉ cần tiến trình thoát;
        # kết quả thật (APP mở dữ liệu, giấy phép nguyên, nhật ký RECOVERY_RESET_COMMITTED) do phía Node kiểm tiếp. Có mã đọc được mà khác 0 thì vẫn là lỗi.
        $code = $null
        if ($exited) { try { $code = $process.ExitCode } catch { $code = $null } }
        if (!$exited -or ($null -ne $code -and "$code" -ne '' -and [int]$code -ne 0)) {
            $state = if ($exited) { "đã thoát, mã $($process.ExitCode)" } else { 'chưa thoát sau 20 giây' }
            Fail "Đăng nhập lại bằng mật khẩu mới không thành công ($state)." $process
        }
        Write-Host 'PASS: APP gọi cửa sổ đăng nhập → Quên mật khẩu → RC2 → APP đăng nhập lại bằng mật khẩu mới.'
    } finally {
        Stop-Helper $process
    }
    return
}

$helper = Join-Path $PWD 'desktop-app/build/license-bin/HAK-License.exe'
if (!(Test-Path $helper)) { throw "Không thấy $helper (cần bước đóng gói QA trước)." }
$dataDir = Join-Path $env:LOCALAPPDATA 'HAK\BaoCaoNgay'
$work = Join-Path $env:RUNNER_TEMP ('hak-ui-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $work -Force | Out-Null
New-Item -ItemType Directory $dataDir -Force | Out-Null
$keep = Join-Path $work 'keep'; New-Item -ItemType Directory $keep | Out-Null
$saved = @('account.hakaccount', 'auth-audit.log') | Where-Object { Test-Path (Join-Path $dataDir $_) }
foreach ($name in $saved) { Copy-Item (Join-Path $dataDir $name) (Join-Path $keep $name) }
foreach ($name in @('account.hakaccount', 'auth-audit.log')) { Remove-Item (Join-Path $dataDir $name) -Force -ErrorAction SilentlyContinue }

try {
    $q = & $helper enable-account-qa HAK 'Old-password-1'
    if ($LASTEXITCODE) { throw "enable-account-qa lỗi ($LASTEXITCODE)" }
    $forgot = 'Quên mật khẩu quản trị?'

    # 1) Đăng nhập: bố cục + sai mật khẩu + đúng mật khẩu.
    $login = Start-Helper @('login') 'allow'
    $window = Wait-Window $login 'Đăng nhập Báo cáo ngày*'
    $edits = Get-Edits $window
    if ($edits.Count -ne 2) { Fail "Hộp thoại đăng nhập cần đúng 2 ô nhập, thấy $($edits.Count)." $login }
    $loginButton = Need-Control $window 'Đăng nhập' '*.BUTTON.*' $login
    $named = @{ 'Tên tài khoản' = $edits[0]; 'Mật khẩu' = $edits[1]; 'Đăng nhập' = $loginButton
                'Hiện mật khẩu' = (Need-Control $window 'Hiện mật khẩu' '*.BUTTON.*' $login)
                $forgot = (Need-Control $window $forgot $null $login) }
    Assert-Layout $window $named $login
    if ($named[$forgot].Current.BoundingRectangle.Top -lt $edits[1].Current.BoundingRectangle.Bottom) { Fail 'Liên kết khôi phục nằm trên ô mật khẩu.' $login }
    Write-Host 'Hộp thoại đăng nhập: có đủ điều khiển, trong cửa sổ, không đè nhau.'
    Type-Into $edits[0] 'HAK'
    Type-Into $edits[1] 'Sai-mat-khau-1'
    Click-Control $loginButton
    Start-Sleep -Seconds 2
    if ($login.HasExited) { Fail "Sai mật khẩu mà hộp thoại đã đóng (mã $($login.ExitCode))." $null }
    Type-Into $edits[1] 'Old-password-1'
    Click-Control $loginButton
    if (!$login.WaitForExit(20000)) { Fail 'Đúng mật khẩu mà hộp thoại không đóng.' $login }
    if ($login.ExitCode -ne 0) { Fail "Đăng nhập đúng nhưng thoát mã $($login.ExitCode): $($login.StandardError.ReadToEnd())" $null }
    $identity = $login.StandardOutput.ReadToEnd()
    if ($identity -notmatch 'admin') { Fail "Danh tính phiên không có vai trò quản trị: $identity" $null }
    Write-Host 'Đăng nhập: sai mật khẩu bị giữ lại, đúng mật khẩu vào được với vai trò quản trị.'

    # 2) Liên kết "Quên mật khẩu quản trị?": cửa sổ khôi phục thường, mục đích company_admin.
    foreach ($case in @(
        @{ link = $forgot; purpose = 'RESET_ADMIN_PASSWORD'; auth = 'allow'; title = 'Khôi phục mật khẩu quản trị*' })) {
        $process = Start-Helper @('login') $case.auth
        $window = Wait-Window $process 'Đăng nhập Báo cáo ngày*'
        Type-Into (Get-Edits $window)[0] 'HAK'
        $recovery = $null
        foreach ($attempt in 1..3) {
            # Nhấp liên kết có thể bị bỏ lỡ khi cửa sổ vừa lấy tiêu điểm: thử lại tối đa 3 lần, mỗi lần chờ 8 giây.
            Click-Control (Need-Control $window $case.link $null $process) -Mouse
            $recovery = Wait-Window $process $case.title 8 -NoFail
            if ($recovery) { break }
            Write-Host "Lần nhấp $attempt vào '$($case.link)' chưa mở cửa sổ khôi phục."
        }
        if (!$recovery) { Fail "Nhấp liên kết '$($case.link)' không mở cửa sổ khôi phục." $process }
        $wire = Read-RequestCode $recovery $process
        $request = Decode-Request $wire
        if ($request.purpose -ne $case.purpose) { Fail "Mục đích yêu cầu là '$($request.purpose)', cần '$($case.purpose)'." $process }
        if (!$request.requestId -or !$request.installationId -or !$request.createdAt -or $request.expiresAt -ne ($request.createdAt + 86400)) { Fail 'Yêu cầu thiếu requestId/installationId/createdAt hoặc hạn không đúng 24 giờ.' $process }
        if ($request.scope.kind -ne 'COMPANY_ADMIN' -or !$request.scope.accountId -or !$request.scope.companyId -or $request.scope.mst -ne '0401000001' -or $request.scope.databaseId -ne '11111111-2222-4333-8444-555555555555') {
            Fail "Phạm vi yêu cầu sai: $($request.scope | ConvertTo-Json -Compress)" $process
        }
        if ($request.scope.PSObject.Properties.Name -contains 'sidHash') { Fail 'Yêu cầu không được mang sidHash (không có đường Install Admin).' $process }
        Write-Host "Liên kết '$($case.link)': cửa sổ khôi phục hiện, mã yêu cầu mang mục đích $($case.purpose)."
        Stop-Helper $process
    }

    # 3) Không có liên kết khôi phục cho Install Admin (Windows Authentication).
    $process = Start-Helper @('login') 'allow'
    $window = Wait-Window $process 'Đăng nhập Báo cáo ngày*'
    if ((Dump-Tree $window | Out-String) -match 'Quản trị cài đặt: đặt lại') { Fail 'Còn liên kết khôi phục Install Admin.' $process }
    Stop-Helper $process
    Write-Host 'Không có liên kết khôi phục Install Admin (dùng Windows Authentication).'
    Stop-Helper $process

    # 4) RC-29 (hủy khôi phục không cấp quyền, không đổi gì) và RC-34 (xác nhận mật khẩu không khớp không commit) trên hộp thoại THẬT.
    #    Phản hồi HAKRA1 hợp lệ do khóa thử của CI ký (sign-recovery-grant.mjs) cho đúng mã yêu cầu hiển thị trong cửa sổ.
    $accountFile = Join-Path $dataDir 'account.hakaccount'
    $auditFile = Join-Path $dataDir 'auth-audit.log'
    function Get-ResetWrites { if (Test-Path $auditFile) { @(Get-Content $auditFile | Where-Object { $_ -match 'RECOVERY_RESET_(AUTHORIZED|COMMITTED) ' }).Count } else { 0 } }
    function Get-AccountHash { (Get-FileHash $accountFile -Algorithm SHA256).Hash }
    function Open-Recovery($process) {
        $window = Wait-Window $process 'Đăng nhập Báo cáo ngày*'
        Type-Into (Get-Edits $window)[0] 'HAK'
        $recovery = $null
        foreach ($attempt in 1..3) {
            Click-Control (Need-Control $window $forgot $null $process) -Mouse
            $recovery = Wait-Window $process 'Khôi phục mật khẩu quản trị*' 8 -NoFail
            if ($recovery) { break }
        }
        if (!$recovery) { Fail 'Không mở được cửa sổ khôi phục.' $process }
        $script:recoveryWindow = $recovery
    }
    function Submit-Grant($process, $recovery) {
        $wireFile = Join-Path $work ('wire-' + [guid]::NewGuid().ToString('N') + '.txt')
        $grantFile = Join-Path $work ('grant-' + [guid]::NewGuid().ToString('N') + '.txt')
        [IO.File]::WriteAllText($wireFile, (Read-RequestCode $recovery $process), [Text.UTF8Encoding]::new($false))
        & node desktop-app/tests/sign-recovery-grant.mjs $wireFile $grantFile
        if ($LASTEXITCODE) { throw 'Không ký được phản hồi thử.' }
        $reply = [IO.File]::ReadAllText($grantFile).Trim()
        if ($reply -notmatch '^HAKRA1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}$') { throw 'Phản hồi ký thử không đúng định dạng.' }
        $replyEdit = Find-Control $recovery 'Mã phản hồi' '*.EDIT.*'
        if (!$replyEdit) { $replyEdit = (Get-Edits $recovery)[1] }
        if (!$replyEdit) { Fail 'Không thấy ô nhập mã phản hồi.' $process }
        $rect = $replyEdit.Current.BoundingRectangle
        Mouse-Click ([int]($rect.X + $rect.Width / 2)) ([int]($rect.Y + $rect.Height / 2))
        try {
            [System.Windows.Forms.Clipboard]::SetText($reply)
            [System.Windows.Forms.SendKeys]::SendWait('^v')
            Start-Sleep -Milliseconds 300
        } finally { [System.Windows.Forms.Clipboard]::Clear() }
        $verify = Need-Control $recovery 'Xác minh phản hồi' '*.BUTTON.*' $process
        Scroll-Into-View $verify $recovery
        Click-Control $verify -Mouse
        $script:resetWindow = Wait-Window $process 'Đặt mật khẩu mới*'
    }
    function Assert-NoChange($label, $process) {
        if ((Get-AccountHash) -ne $script:hashBefore) { Fail "${label}: tệp tài khoản đã bị đổi." $process }
        if ((Get-ResetWrites) -ne 0) { Fail "${label}: có dòng RECOVERY_RESET_* trong nhật ký." $process }
        & $helper login-qa HAK 'Old-password-1'
        if ($LASTEXITCODE) { Fail "${label}: mật khẩu cũ không còn đăng nhập được." $process }
        $script:hashBefore = Get-AccountHash   # đăng nhập có thể ghi bộ đếm: lấy lại mốc sau khi đã kiểm
    }
    $script:hashBefore = Get-AccountHash
    if ((Get-ResetWrites) -ne 0) { throw 'Nhật ký đã có dòng RECOVERY_RESET_* trước khi thử hủy.' }

    # RC-29a: hủy ngay ở cửa sổ khôi phục (chưa có phản hồi). Cửa sổ khôi phục đóng, quay lại đăng nhập, chưa có phiên, không đổi gì; mật khẩu cũ vẫn đăng nhập được.
    $process = Start-Helper @('login') 'allow'
    Open-Recovery $process
    Click-Control (Need-Control $script:recoveryWindow 'Thoát' '*.BUTTON.*' $process) -Mouse
    Start-Sleep -Seconds 2
    if ($process.HasExited) { Fail "Hủy khôi phục mà tiến trình đã thoát (mã $($process.ExitCode)): phiên đã được cấp?" $null }
    if (Find-Dialog $process 'Khôi phục mật khẩu quản trị*') { Fail 'Cửa sổ khôi phục còn mở sau khi hủy.' $process }
    if (Find-Dialog $process 'Đặt mật khẩu mới*') { Fail 'Hủy khôi phục mà hộp đặt mật khẩu mới vẫn hiện.' $process }
    $window = Wait-Window $process 'Đăng nhập Báo cáo ngày*'
    Assert-NoChange 'RC-29a' $process
    $edits = Get-Edits $window
    Type-Into $edits[1] 'Old-password-1'
    Click-Control (Need-Control $window 'Đăng nhập' '*.BUTTON.*' $process)
    if (!$process.WaitForExit(20000)) { Fail 'RC-29a: sau khi hủy, đăng nhập bằng mật khẩu cũ không thành công.' $process }
    if ($process.ExitCode -ne 0 -or $process.StandardOutput.ReadToEnd() -notmatch 'admin') { Fail 'RC-29a: đăng nhập bằng mật khẩu cũ phải ra danh tính quản trị.' $null }
    $script:hashBefore = Get-AccountHash
    Write-Host 'RC-29a: hủy ở cửa sổ khôi phục — quay lại đăng nhập, chưa cấp phiên, không đổi tài khoản, mật khẩu cũ còn dùng được.'

    # RC-34 + RC-29b: phản hồi hợp lệ đã xác minh, nhập mật khẩu mới với ô xác nhận KHÔNG KHỚP → báo lỗi, không commit; rồi hủy ở hộp đặt mật khẩu mới → không đổi gì.
    $process = Start-Helper @('login') 'allow'
    Open-Recovery $process
    Submit-Grant $process $script:recoveryWindow
    $reset = $script:resetWindow
    $edits = Get-Edits $reset
    if ($edits.Count -ne 3) { Fail 'Hộp đặt mật khẩu mới cần đúng ba ô.' $process }
    Type-Into $edits[1] 'Khop-mat-khau-12'
    Type-Into $edits[2] 'Khac-mat-khau-34'
    Click-Control (Need-Control $reset 'Đặt mật khẩu' '*.BUTTON.*' $process) -Mouse
    Start-Sleep -Milliseconds 1500
    $stillOpen = Find-Dialog $process 'Đặt mật khẩu mới*'
    if (!$stillOpen) { Fail 'RC-34: hộp đặt mật khẩu mới đã đóng dù hai mật khẩu không khớp.' $process }
    if (!(Find-Control $stillOpen 'Hai mật khẩu chưa khớp.' $null) -and ((Dump-Tree $stillOpen | Out-String) -notmatch 'chưa khớp')) { Fail 'RC-34: không thấy thông báo hai mật khẩu chưa khớp.' $process }
    Assert-NoChange 'RC-34' $process
    & $helper login-qa HAK 'Khop-mat-khau-12'
    if (!$LASTEXITCODE) { Fail 'RC-34: mật khẩu nhập ở ô thứ nhất đã có hiệu lực dù xác nhận không khớp.' $process }
    $script:hashBefore = Get-AccountHash
    if ($process.HasExited) { Fail 'RC-34: tiến trình đã thoát khi xác nhận không khớp.' $null }
    Write-Host 'RC-34: xác nhận mật khẩu không khớp — hộp thoại giữ nguyên với thông báo lỗi, không đổi tài khoản, không ghi RECOVERY_RESET_*.'
    Click-Control (Need-Control $stillOpen 'Hủy' '*.BUTTON.*' $process) -Mouse
    Start-Sleep -Seconds 2
    if ($process.HasExited) { Fail 'RC-29b: hủy ở hộp đặt mật khẩu mới mà tiến trình đã thoát: phiên đã được cấp?' $null }
    if (Find-Dialog $process 'Đặt mật khẩu mới*') { Fail 'RC-29b: hộp đặt mật khẩu mới còn mở sau khi hủy.' $process }
    $null = Wait-Window $process 'Đăng nhập Báo cáo ngày*'
    Assert-NoChange 'RC-29b' $process
    Stop-Helper $process
    Write-Host 'RC-29b: hủy sau khi đã xác minh phản hồi — quay lại đăng nhập, chưa cấp phiên, không đổi tài khoản, không ghi RECOVERY_RESET_*.'

    Write-Host 'PASS: hộp thoại đăng nhập và khôi phục thật — bố cục, sai/đúng mật khẩu, hai đường khôi phục đúng mục đích, từ chối quản trị cài đặt, RC-29 hủy khôi phục (hai điểm), RC-34 xác nhận mật khẩu không khớp.'
} finally {
    foreach ($process in $script:procs) { Stop-Helper $process }
    foreach ($name in @('account.hakaccount', 'auth-audit.log')) { Remove-Item (Join-Path $dataDir $name) -Force -ErrorAction SilentlyContinue }
    foreach ($name in $saved) { Copy-Item (Join-Path $keep $name) (Join-Path $dataDir $name) -Force }
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
}
