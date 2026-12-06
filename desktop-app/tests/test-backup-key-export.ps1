# Ca BKX "Xuất khóa sao lưu" trên ỨNG DỤNG ĐÃ CÀI (runner Windows CI): cài bộ cài production-mode bằng giao diện thật + kích hoạt bằng khóa phát hành THỬ của CI,
# rồi chạy test-backup-key-export.mjs với robot UI Automation nền (bk-robot.ps1) trả lời hộp thoại thật (CredUI, Lưu/Mở/Chọn thư mục, hỏi mật khẩu).
# Không sửa lõi production-upgrade-flow.ps1 (nhóm khác đang sửa): hàm cài/kích hoạt được viết lại ở đây, dùng chung uia-lib.ps1 và answer-credui.ps1.
# Nhãn bằng chứng: "EXE production-mode đóng gói (policy.qa=false), cài bằng trình cài thật, giấy phép khóa THỬ do CI sinh" — KHÔNG phải giấy phép production thật.
# Chỉ chạy trên runner CI. Không in khóa sao lưu/mật khẩu; xóa dữ liệu thử cuối job.
param(
  [Parameter(Mandatory)][string]$Candidate,
  [Parameter(Mandatory)][string]$IssuerPem,
  [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$ExpectedCandidateSha256,
  [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{40}$')][string]$ExpectedSourceSha,
  [string]$OutDir = '',
  [int]$MaxMinutes = 40
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI.' }
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = (Resolve-Path (Join-Path $here '..\..')).Path
$work = Join-Path $env:RUNNER_TEMP ('hak-bkx-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $work | Out-Null
if (-not $OutDir) { $OutDir = Join-Path $env:RUNNER_TEMP 'hak-bkx-out' }
New-Item -ItemType Directory -Force $OutDir | Out-Null
$installDir = Join-Path $work 'installed'
$dataRoot = Join-Path $env:LOCALAPPDATA 'HAK\BaoCaoNgay'
$roaming = Join-Path $env:APPDATA 'baocaongay-desktop'
$port = 9333
$env:HAK_FIXTURE_FILE = Join-Path $work 'fixtures.json'
. (Join-Path $here 'uia-lib.ps1')
$stamp = { (Get-Date).ToString('HH:mm:ss') }
function Say([string]$message) { Write-Host ("[bkx-ps " + (& $stamp) + "] " + $message) }

# Kiểm hash bộ cài ứng viên TRƯỚC khi dùng: bằng chứng chỉ có nghĩa nếu đúng bộ cài đã khai báo.
$actualSha = (Get-FileHash -Algorithm SHA256 -LiteralPath $Candidate).Hash.ToLowerInvariant()
if ($actualSha -ne $ExpectedCandidateSha256.ToLowerInvariant()) { throw "SHA-256 bộ cài ($actualSha) khác khai báo ($ExpectedCandidateSha256)." }
Say "bộ cài ứng viên: $([IO.Path]::GetFileName($Candidate)) SHA-256=$actualSha; nguồn=$ExpectedSourceSha"

# ---------- mật khẩu Windows dùng một lần cho tài khoản runner + xác thực "hy sinh" (đồng bộ khóa DPAPI) ----------
$credPassword = 'Aa1' + (-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 20 | ForEach-Object { [char]$_ }))
net user $env:USERNAME $credPassword | Out-Null
if ($LASTEXITCODE) { throw 'Không đặt được mật khẩu thử cho tài khoản runner.' }
$authHelper = Join-Path $repoRoot 'desktop-app\build\license-bin\HAK-License.exe'
$credStop = Join-Path $work 'credui-stop.flag'
$env:HAK_CRED_PW = $credPassword
$credWatcher = Start-Process -FilePath 'pwsh' -ArgumentList @('-NoProfile', '-File', (Join-Path $here 'answer-credui.ps1'), '-StopFile', $credStop) -PassThru -RedirectStandardOutput (Join-Path $work 'credui-bootstrap.log')
$robot = $null
$robotStop = Join-Path $work 'robot-stop.flag'
function Step-Up([string]$label) {
  if (-not (Test-Path -LiteralPath $authHelper)) { throw "Không thấy $authHelper để thực hiện xác thực quản trị." }
  $p = Start-Process -FilePath $authHelper -ArgumentList 'install-auth', 'company.add' -PassThru -WindowStyle Hidden
  if (-not $p.WaitForExit(90000)) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; throw "Xác thực quản trị ($label) không kết thúc sau 90 giây." }
  if ($p.ExitCode -ne 0) { throw "Xác thực quản trị ($label) thất bại (mã $($p.ExitCode))." }
  Say "xác thực quản trị $label : đạt"
}
function Dpapi-Selftest() {
  $file = Join-Path $work ('dpapi-' + [guid]::NewGuid().ToString('N') + '.bin')
  pwsh -NoProfile -Command "Add-Type -AssemblyName System.Security; [IO.File]::WriteAllBytes('$file', [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes('hak'), `$null, 'CurrentUser'))"
  if ($LASTEXITCODE) { throw 'DPAPI: không mã hóa được dữ liệu thử.' }
  Step-Up 'lần 2, giữa lúc mã hóa và giải mã'
  pwsh -NoProfile -Command "Add-Type -AssemblyName System.Security; [void][Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes('$file'), `$null, 'CurrentUser')"
  if ($LASTEXITCODE) { throw 'DPAPI: dữ liệu mã hóa trước lần xác thực thứ hai không giải mã được.' }
  Say 'DPAPI tự kiểm đạt'
}

function App-Dir() { Resolve-InstallDir }
function App-Exe() {
  $exe = @(Get-ChildItem (App-Dir) -Filter '*.exe' | Where-Object { $_.Name -notmatch '^(uninstall|HAK-License)' })
  if ($exe.Count -ne 1) { throw "Cần đúng một tệp chạy chính trong $(App-Dir), thấy $($exe.Count)." }
  $exe[0].FullName
}
function App-Pids() { $dir = App-Dir; @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($dir, [StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { $_.Id }) }
function Stop-App() {
  $dir = App-Dir
  foreach ($p in @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($dir, [StringComparison]::OrdinalIgnoreCase) })) { if ($p.MainWindowHandle -ne 0) { [void]$p.CloseMainWindow() } }
  $deadline = (Get-Date).AddSeconds(40)
  while ((Get-Date) -lt $deadline -and (App-Pids).Count) { Start-Sleep -Seconds 1 }
  if ((App-Pids).Count) { App-Pids | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }; Start-Sleep -Seconds 2 }
}
function Check-License([string]$label) {
  $out = Join-Path $work ('check-' + [guid]::NewGuid().ToString('N') + '.txt')
  $p = Start-Process -FilePath (App-Exe) -ArgumentList '--hak-check-license' -Wait -PassThru -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError ($out + '.err')
  $msg = ((Get-Content ($out + '.err') -ErrorAction SilentlyContinue) -join ' | ')
  Say "giấy phép $label : mã $($p.ExitCode) $msg"
  if ($p.ExitCode -ne 0) { throw "Giấy phép không hợp lệ ($label), mã $($p.ExitCode): $msg" }
}
function Activate-Setup($setupProcess, [string]$label) {
  $window = Find-Activation 90
  if (-not $window) { throw "${label}: không thấy cửa sổ kích hoạt HAK." }
  $request = $null
  foreach ($e in (Edits $window)) { $v = Value $e; if ($v -and $v.StartsWith('HAK4.')) { $request = $v.Trim(); break } }
  if (-not $request) { throw "${label}: không đọc được mã yêu cầu HAK4. Cây điều khiển:`n$(Dump-Tree $window | Out-String)" }
  $dir = Join-Path $work ('approval-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $dir | Out-Null
  node (Join-Path $here 'make-approval.mjs') $IssuerPem $request $dir
  if ($LASTEXITCODE) { throw "${label}: không tạo được phản hồi thử." }
  $response = (Get-Content (Join-Path $dir 'response.txt') -Raw).Trim()
  $setupFile = Join-Path $dir 'approved.haksetup'
  $box = (Edits $window | Where-Object { -not (Value $_).StartsWith('HAK4.') } | Select-Object -First 1)
  if (-not $box) { throw "${label}: không thấy ô mã trả lời." }
  Click-Center $box; Start-Sleep -Milliseconds 300
  [System.Windows.Forms.SendKeys]::SendWait($response)
  Start-Sleep -Milliseconds 500
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
  Start-Sleep -Seconds 3
  Say-Texts $window "$label sau Enter (kiểm tra mã phản hồi)"
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
  Start-Sleep -Seconds 3
  [System.Windows.Forms.SendKeys]::SendWait($setupFile.Replace('{', '{{}').Replace('}', '{}}'))
  Start-Sleep -Milliseconds 400
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
  Start-Sleep -Seconds 3
}

$exitCode = 1
try {
  Step-Up 'hy sinh, đồng bộ khóa DPAPI với mật khẩu mới'
  Dpapi-Selftest
  Set-Content -LiteralPath $credStop -Value 'stop'
  if ($credWatcher -and -not $credWatcher.WaitForExit(8000)) { Stop-Process -Id $credWatcher.Id -Force -ErrorAction SilentlyContinue }

  # 0) Gỡ bản "Báo cáo ngày" có sẵn và xóa dữ liệu cũ.
  $uninstallRoot = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
  if (Test-Path $uninstallRoot) {
    foreach ($item in @(Get-ChildItem $uninstallRoot | ForEach-Object { Get-ItemProperty $_.PSPath } | Where-Object { $_.DisplayName -like 'Báo cáo ngày*' })) {
      if ($item.UninstallString -match '^"([^"]+\.exe)"') {
        $uninstaller = $Matches[1]; $folder = Split-Path $uninstaller -Parent
        Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($folder, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $uninstaller) { Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait | Out-Null; Start-Sleep -Seconds 5; Say "đã gỡ bản cài cũ tại $folder" }
      }
    }
  }
  foreach ($dir in @($dataRoot, $roaming)) { Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue }

  # 1) Cài bộ ứng viên bằng giao diện thật, kích hoạt bằng khóa phát hành thử, chọn "Một người sử dụng".
  $script:perUserChosen = $false
  $setup = Start-Process -FilePath $Candidate -ArgumentList "/D=$installDir" -PassThru
  Activate-Setup $setup 'cai-ung-vien'
  Choose-Mode
  Drive-Wizard $setup 120
  if ($setup.ExitCode -ne 0) { throw "Cài bộ ứng viên thoát với mã $($setup.ExitCode)." }
  Say "đã cài tại $(App-Dir)"
  Stop-App
  Check-License 'ngay sau khi cài'
  $exe = App-Exe
  $exeSha = (Get-FileHash -Algorithm SHA256 -LiteralPath $exe).Hash.ToLowerInvariant()
  Say "EXE đã cài: $([IO.Path]::GetFileName($exe)) SHA-256=$exeSha"

  # 2) Robot UI Automation nền (chạy tới khi có tệp dừng); tệp điều khiển do node ghi.
  $control = Join-Path $work 'robot-control.json'; $events = Join-Path $work 'robot-events.jsonl'
  New-Item -ItemType File -Force $events | Out-Null
  $robot = Start-Process -FilePath 'pwsh' -ArgumentList @('-NoProfile', '-File', (Join-Path $here 'bk-robot.ps1'), '-Control', $control, '-Events', $events, '-StopFile', $robotStop, '-AppDir', ('"' + (App-Dir) + '"')) `
    -PassThru -RedirectStandardOutput (Join-Path $work 'robot.log') -RedirectStandardError (Join-Path $work 'robot.err')
  Remove-Item Env:HAK_CRED_PW -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
  if ($robot.HasExited) { throw 'Robot UIA thoát ngay sau khi chạy: ' + ((Get-Content (Join-Path $work 'robot.err') -ErrorAction SilentlyContinue) -join ' | ') }

  # 3) Chạy các ca BKX (có giới hạn thời gian tổng).
  $label = 'EXE production-mode đóng gói (policy.qa=false), cài bằng trình cài thật; giấy phép khóa phát hành THỬ do CI sinh (KHÔNG phải giấy phép production thật)'
  $nodeArgs = @((Join-Path $here 'test-backup-key-export.mjs'), '--exe', $exe, '--port', "$port", '--out', $OutDir, '--work', $work, '--control', $control, '--events', $events,
    '--source-sha', $ExpectedSourceSha, '--exe-sha', $exeSha, '--label', $label) | ForEach-Object { '"' + $_ + '"' }   # Start-Process không tự bao dấu nháy: đường dẫn/nhãn có khoảng trắng
  $node = Start-Process -FilePath 'node' -ArgumentList $nodeArgs -PassThru -NoNewWindow -WorkingDirectory $repoRoot
  $deadline = (Get-Date).AddMinutes($MaxMinutes)
  while (-not $node.WaitForExit(30000)) {
    Say 'nhịp tim: node ca BKX vẫn chạy'
    if ((Get-Date) -gt $deadline) { Stop-Process -Id $node.Id -Force -ErrorAction SilentlyContinue; Say "QUÁ HẠN $MaxMinutes phút: dừng node (kết quả đã ghi tới ca cuối)"; break }
  }
  $exitCode = if ($node.HasExited) { $node.ExitCode } else { 1 }
  Say "node ca BKX kết thúc, mã $exitCode"
} catch {
  Say "LỖI: $($_.Exception.Message)"
  try { foreach ($w in (Tops (@(HelperPids) + @(App-Pids)))) { Write-Host (Dump-Tree $w | Out-String) } } catch { Say "không in được cây cửa sổ: $($_.Exception.Message)" }
  $exitCode = 1
} finally {
  Set-Content -LiteralPath $robotStop -Value 'stop' -ErrorAction SilentlyContinue
  Set-Content -LiteralPath $credStop -Value 'stop' -ErrorAction SilentlyContinue
  if ($robot -and -not $robot.WaitForExit(10000)) { Stop-Process -Id $robot.Id -Force -ErrorAction SilentlyContinue }
  if ($credWatcher -and -not $credWatcher.HasExited) { Stop-Process -Id $credWatcher.Id -Force -ErrorAction SilentlyContinue }
  foreach ($name in @('robot.log', 'robot.err', 'robot-events.jsonl', 'credui-bootstrap.log')) { if (Test-Path (Join-Path $work $name)) { Copy-Item (Join-Path $work $name) $OutDir -Force } }
  if (Test-Path (Join-Path $work 'robot.log')) { Write-Host '----- robot.log -----'; Get-Content (Join-Path $work 'robot.log') -ErrorAction SilentlyContinue | Out-Host }
  if (Test-Path (Join-Path $work 'robot.err')) { Write-Host '----- robot.err -----'; Get-Content (Join-Path $work 'robot.err') -ErrorAction SilentlyContinue | Out-Host }
  try { Stop-App } catch { }
  Get-Process -Name 'HAK-License*' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  # Xóa dữ liệu thử (khóa nguồn gốc của kho, bản sao lưu, giấy phép thử): máy ảo dùng một lần nhưng không để lại gì.
  foreach ($dir in @($dataRoot, $roaming, (Join-Path $work 'sao-luu'), (Join-Path $work 'khoa-xuat'))) { Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue }
  Remove-Item -Force $env:HAK_FIXTURE_FILE -ErrorAction SilentlyContinue
}
if ($exitCode -ne 0) { throw "Ca BKX không đạt (mã $exitCode). Xem ket-qua-bkx.json trong $OutDir." }
Say 'PASS: mọi ca BKX đạt.'
