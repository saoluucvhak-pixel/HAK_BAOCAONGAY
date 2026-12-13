# Luồng nghiệm thu NÂNG CẤP production trên runner CI (TC-66 / RC-59 / BC-30): cài bản nền bằng giao diện thật + kích hoạt, tạo dữ liệu qua giao diện,
# lưu trạng thái, rồi chạy HAI ca nâng cấp từ cùng một trạng thái (ca 1: trình cài tương tác; ca 2: cài im lặng /S), mỗi ca đối chiếu tệp (verify-production-upgrade.ps1)
# và đối chiếu từng dòng/tổng của báo cáo cùng kỳ trước/sau (production-upgrade-data.mjs).
#
# Hai chế độ cấp giấy phép cho bản nền:
#   -IssuerPem <pem>  : phản hồi thử bằng khóa thử (TẬP DƯỢT, chỉ để kiểm luồng; KHÔNG dùng để đánh dấu đạt ca production).
#   (không có)        : CHỦ SỞ HỮU cấp. Runner đăng yêu cầu HAK4 lên Issue; chủ sở hữu đăng phản hồi "HAK-RESP|<run>|<nhãn>|<HAKA4…>|<base64 của .haksetup>".
# Chỉ chạy trên runner CI.
param(
  [Parameter(Mandatory)][string]$BaseInstaller,
  [Parameter(Mandatory)][string]$Candidate,
  [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$ExpectedCandidateSha256,
  [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{40}$')][string]$ExpectedSourceSha,
  [string]$IssuerPem = '',
  [string]$ExchangeIssue = '',
  [string]$ExchangeRun = '',
  # Kênh RIÊNG cho giấy phép thật (không qua GitHub): -ExchangeMode Local + thư mục trao đổi cục bộ + định danh công khai và fingerprint của chủ sở hữu (xem owner-exchange.ps1).
  [ValidateSet('Issue', 'Local', 'IssueSealed')][string]$ExchangeMode = 'Issue',
  [string]$ExchangeDir = '',
  [string]$OwnerIdFile = '',
  [string]$ExpectOwnerFp = '',
  [string]$ExpectedProductionVersion = '2.7.1',
  [string]$ExpectedCandidateVersion = '2.7.2',
  [switch]$Rehearsal,
  [switch]$Fixtures,
  [string]$OutDir = ''
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI.' }
if ($ExchangeMode -eq 'IssueSealed') {
  if ($IssuerPem) { throw '-IssuerPem (khóa thử) không dùng với kênh gói mã hóa.' }
  if (-not $OwnerIdFile -or -not $ExpectOwnerFp -or -not $ExchangeRun -or -not $ExchangeIssue) { throw 'Kênh gói mã hóa cần -ExchangeIssue, -OwnerIdFile, -ExpectOwnerFp, -ExchangeRun.' }
  if (-not $ExchangeDir) { $ExchangeDir = Join-Path $env:RUNNER_TEMP ('hak-sealed-' + [guid]::NewGuid().ToString('N')) }
} elseif ($ExchangeMode -eq 'Local') {
  if ($IssuerPem) { throw '-IssuerPem (khóa thử) không dùng với kênh riêng.' }
  if (-not $ExchangeDir -or -not $OwnerIdFile -or -not $ExpectOwnerFp -or -not $ExchangeRun) { throw 'Kênh riêng cần -ExchangeDir, -OwnerIdFile, -ExpectOwnerFp, -ExchangeRun.' }
} elseif (-not $IssuerPem -and (-not $ExchangeIssue -or -not $ExchangeRun)) { throw 'Thiếu -IssuerPem (tập dượt) hoặc -ExchangeIssue/-ExchangeRun (chủ sở hữu cấp).' }
if ($IssuerPem -and -not $Rehearsal) { throw 'Khóa thử chỉ được dùng cùng -Rehearsal.' }
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $here 'export-gate.ps1')
$work = Join-Path $env:RUNNER_TEMP ('hak-upflow-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $work | Out-Null
if (-not $OutDir) { $OutDir = Join-Path $env:RUNNER_TEMP 'hak-upgrade-flow' }
New-Item -ItemType Directory -Force $OutDir | Out-Null
$installDir = Join-Path $work 'installed'
$dataRoot = Join-Path $env:LOCALAPPDATA 'HAK\BaoCaoNgay'
$roaming = Join-Path $env:APPDATA 'baocaongay-desktop'
$port = 9333
$env:HAK_FIXTURE_FILE = Join-Path $work 'fixtures.json'   # bộ dữ liệu thử cố định giữa trước/sau nâng cấp (chỉ dùng với -Fixtures)
$uiaLib = Join-Path $here 'uia-lib.ps1'
. $uiaLib
. (Join-Path $here 'owner-exchange.ps1')
$data = Join-Path $here 'production-upgrade-data.mjs'
# Bản production đòi xác thực quản trị Windows (CredUI) khi đổi thư mục sao lưu, sao lưu...: đặt mật khẩu ngẫu nhiên dùng một lần cho tài khoản runner
# (máy ảo dùng một lần, không in ra log) và chạy tiến trình nền trả lời hộp thoại đó.
$credPassword = 'Aa1' + (-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 20 | ForEach-Object { [char]$_ }))
net user $env:USERNAME $credPassword | Out-Null
if ($LASTEXITCODE) { throw 'Không đặt được mật khẩu thử cho tài khoản runner.' }
$credStop = Join-Path $work 'credui-stop.flag'
$env:HAK_CRED_PW = $credPassword
$credWatcher = Start-Process -FilePath 'pwsh' -ArgumentList @('-NoProfile', '-File', (Join-Path $here 'answer-credui.ps1'), '-StopFile', $credStop) -PassThru -RedirectStandardOutput (Join-Path $work 'credui.log')
Remove-Item Env:HAK_CRED_PW -ErrorAction SilentlyContinue
# LƯU Ý (đã gặp trên CI): `net user` ĐẶT LẠI mật khẩu từ bên ngoài nên Windows không còn mở được khóa DPAPI cũ của người dùng sau lần xác thực mật khẩu mới đầu tiên
# ("Key not valid for use in specified state", 0x8009000B) và mọi dữ liệu DPAPI tạo TRƯỚC lần xác thực đó (giấy phép, tài khoản) hỏng theo. Cách xử lý: thực hiện xác thực
# quản trị "hy sinh" ngay bây giờ (trước khi cài/kích hoạt bản nền) để dữ liệu mã hóa tạo sau đó dùng khóa đã đồng bộ với mật khẩu mới, rồi tự kiểm DPAPI qua hai lần xác thực.
$repoRoot = (Resolve-Path (Join-Path $here '..\..')).Path
$authHelper = Join-Path $repoRoot 'desktop-app\build\license-bin\HAK-License.exe'
function Step-Up([string]$label) {
  if (-not (Test-Path -LiteralPath $authHelper)) { throw "Không thấy $authHelper để thực hiện xác thực quản trị." }
  $p = Start-Process -FilePath $authHelper -ArgumentList 'install-auth', 'company.add' -PassThru -WindowStyle Hidden
  if (-not $p.WaitForExit(90000)) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; throw "Xác thực quản trị ($label) không kết thúc sau 90 giây." }
  if ($p.ExitCode -ne 0) { throw "Xác thực quản trị ($label) thất bại (mã $($p.ExitCode))." }
  Write-Host "[xác thực quản trị] $label : đạt"
}
function Dpapi-Selftest() {
  $file = Join-Path $work ('dpapi-' + [guid]::NewGuid().ToString('N') + '.bin')
  pwsh -NoProfile -Command "Add-Type -AssemblyName System.Security; [IO.File]::WriteAllBytes('$file', [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes('hak'), `$null, 'CurrentUser'))"
  if ($LASTEXITCODE) { throw 'DPAPI: không mã hóa được dữ liệu thử.' }
  Step-Up 'lần 2, giữa lúc mã hóa và giải mã'
  pwsh -NoProfile -Command "Add-Type -AssemblyName System.Security; [void][Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes('$file'), `$null, 'CurrentUser')"
  if ($LASTEXITCODE) { throw 'DPAPI: dữ liệu mã hóa trước lần xác thực thứ hai không giải mã được. Không thể dùng xác thực quản trị trong luồng này.' }
  Write-Host '[DPAPI] tự kiểm đạt: dữ liệu mã hóa vẫn giải mã được sau xác thực quản trị'
}
Step-Up 'hy sinh, đồng bộ khóa DPAPI với mật khẩu mới'
Dpapi-Selftest
$results = [ordered]@{ tapDuot = [bool]$Rehearsal; baseInstaller = [IO.Path]::GetFileName($BaseInstaller); candidateSha256 = $ExpectedCandidateSha256.ToLowerInvariant(); sourceSha = $ExpectedSourceSha; ca = [ordered]@{} }
function Save-Results() { $results | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $OutDir 'ket-qua.json') -Encoding UTF8 }

# ---------- cấp giấy phép ----------
function Get-Approval([string]$request, [string]$label) {
  $dir = Join-Path $work ('approval-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $dir | Out-Null
  if ($IssuerPem) {
    node (Join-Path $here 'make-approval.mjs') $IssuerPem $request $dir
    if ($LASTEXITCODE) { throw "${label}: không tạo được phản hồi thử." }
    return [pscustomobject]@{ Response = (Get-Content (Join-Path $dir 'response.txt') -Raw).Trim(); SetupFile = (Join-Path $dir 'approved.haksetup') }
  }
  # Chủ sở hữu cấp: đăng yêu cầu HAK4 lên Issue, chờ bình luận phản hồi (xem owner-exchange.ps1).
  if ($ExchangeMode -eq 'IssueSealed') { return Get-LocalApproval -Request $request -Label $label -Run $ExchangeRun -Dir $dir -ExchangeDir $ExchangeDir -OwnerIdFile $OwnerIdFile -ExpectOwnerFp $ExpectOwnerFp -Transport IssueSealed -Issue $ExchangeIssue -WaitMinutes 45 }
  if ($ExchangeMode -eq 'Local') { return Get-LocalApproval -Request $request -Label $label -Run $ExchangeRun -Dir $dir -ExchangeDir $ExchangeDir -OwnerIdFile $OwnerIdFile -ExpectOwnerFp $ExpectOwnerFp }
  return Get-OwnerApproval -Request $request -Label $label -Run $ExchangeRun -Issue $ExchangeIssue -Dir $dir
}

function Activate-Setup($setupProcess, [string]$label, [bool]$optional = $false) {
  $window = Find-Activation $(if ($optional) { 25 } else { 90 })
  if (-not $window -and $optional) { Write-Host "[$label] không yêu cầu kích hoạt lại (giữ giấy phép cũ)"; return }
  if (-not $window) { throw "${label}: không thấy cửa sổ kích hoạt HAK." }
  $request = $null
  foreach ($e in (Edits $window)) { $v = Value $e; if ($v -and $v.StartsWith('HAK4.')) { $request = $v.Trim(); break } }
  if (-not $request) { throw "${label}: không đọc được mã yêu cầu HAK4. Cây điều khiển:`n$(Dump-Tree $window | Out-String)" }
  Write-Host "[$label] đã đọc mã yêu cầu HAK4 ($($request.Length) ký tự)"
  $approval = Get-Approval $request $label
  $box = (Edits $window | Where-Object { -not (Value $_).StartsWith('HAK4.') } | Select-Object -First 1)
  if (-not $box) { throw "${label}: không thấy ô mã trả lời." }
  Click-Center $box; Start-Sleep -Milliseconds 300
  [System.Windows.Forms.SendKeys]::SendWait($approval.Response)
  Start-Sleep -Milliseconds 500
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
  Start-Sleep -Seconds 3
  Say-Texts $window "$label sau Enter (kiểm tra mã phản hồi)"
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
  Start-Sleep -Seconds 3
  [System.Windows.Forms.SendKeys]::SendWait($approval.SetupFile.Replace('{', '{{}').Replace('}', '{}}'))
  Start-Sleep -Milliseconds 400
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
  Start-Sleep -Seconds 3
}

function Install-Base() {
  $script:perUserChosen = $false
  $setup = Start-Process -FilePath $BaseInstaller -ArgumentList "/D=$installDir" -PassThru
  Activate-Setup $setup 'cai-nen'
  Choose-Mode
  Drive-Wizard $setup 120
  if ($setup.ExitCode -ne 0) { throw "Cài bản nền thoát với mã $($setup.ExitCode)." }
}

# ---------- tiện ích ứng dụng ----------
function App-Dir() { Resolve-InstallDir }
function App-Exe() {
  $exe = @(Get-ChildItem (App-Dir) -Filter '*.exe' | Where-Object { $_.Name -notmatch '^(uninstall|HAK-License)' })
  if ($exe.Count -ne 1) { throw "Cần đúng một tệp chạy chính trong $(App-Dir), thấy $($exe.Count)." }
  $exe[0].FullName
}
function App-Pids() { $dir = App-Dir; @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($dir, [StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { $_.Id }) }
function Start-App() {
  $null = Start-Process -FilePath (App-Exe) -ArgumentList '--hak-workspace=last', "--remote-debugging-port=$port" -PassThru
}
function Stop-App() {
  $dir = App-Dir
  $procs = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($dir, [StringComparison]::OrdinalIgnoreCase) })
  foreach ($p in $procs) { if ($p.MainWindowHandle -ne 0) { [void]$p.CloseMainWindow() } }
  $deadline = (Get-Date).AddSeconds(40)
  while ((Get-Date) -lt $deadline -and (App-Pids).Count) { Start-Sleep -Seconds 1 }
  if ((App-Pids).Count) { Write-Host '[đóng app] vẫn còn tiến trình sau 40 giây, buộc đóng.'; App-Pids | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }; Start-Sleep -Seconds 2 }
}
function Check-License([string]$label, [bool]$mustPass = $true) {
  # Chạy đúng lệnh kiểm tra giấy phép của ứng dụng và in thông báo lỗi (để biết giấy phép hỏng ở bước nào).
  $out = Join-Path $work ('check-' + [guid]::NewGuid().ToString('N') + '.txt')
  $p = Start-Process -FilePath (App-Exe) -ArgumentList '--hak-check-license' -Wait -PassThru -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError ($out + '.err')
  $msg = ((Get-Content ($out + '.err') -ErrorAction SilentlyContinue) -join ' | ')
  Write-Host "[giấy phép] $label : mã $($p.ExitCode) $msg"
  if ($mustPass -and $p.ExitCode -ne 0) { throw "Giấy phép không hợp lệ ($label), mã $($p.ExitCode): $msg" }
}
function Node-Data([string[]]$arguments) {
  $extra = @(); if ($Fixtures) { $extra += '--fixtures' }
  node $data @arguments @extra | Out-Host
  if ($LASTEXITCODE) { throw "production-upgrade-data.mjs $($arguments[0]) thất bại (mã $LASTEXITCODE)." }
}
function Find-FolderDialog([string]$title = 'Chọn thư mục sao lưu') {
  # Hộp thoại chọn thư mục của Windows là cửa sổ được sở hữu bởi cửa sổ chính nên nằm TRONG cây của cửa sổ chính (không phải con trực tiếp của màn hình): tìm cả hai nơi.
  foreach ($top in (Tops (App-Pids))) {
    if ($top.Current.Name -like "*$title*") { return $top }
    $hit = $top.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, $title)))
    if ($hit) { return $hit }
  }
  $null
}
function Choose-BackupFolder([string]$folder, [string]$title = 'Chọn thư mục sao lưu') {
  New-Item -ItemType Directory -Force $folder | Out-Null
  # Có thể có hộp thoại Windows Security (xác thực quản trị) trước; tiến trình nền answer-credui.ps1 trả lời nó.
  $deadline = (Get-Date).AddSeconds(120)
  $dialog = $null
  while ((Get-Date) -lt $deadline -and -not $dialog) {
    $dialog = Find-FolderDialog $title
    if (-not $dialog) { Start-Sleep -Milliseconds 500 }
  }
  if (-not $dialog) {
    $all = @($AE::RootElement.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition) | ForEach-Object { '"' + $_.Current.Name + '" (pid ' + $_.Current.ProcessId + ', ' + $_.Current.ClassName + ')' })
    try { node $data status "$port" } catch { Write-Host "[chẩn đoán] không đọc được trạng thái giao diện: $($_.Exception.Message)" }
    throw "Không thấy hộp thoại chọn thư mục sao lưu. Tiến trình app: $((App-Pids) -join ','). Mọi cửa sổ cấp trên: $($all -join ' ; ')"
  }
  Start-Sleep -Seconds 1
  $edit = $dialog.FindFirst($TS::Descendants, (New-Object $PC($AE::AutomationIdProperty, '1152')))
  if ($edit) { Click-Center $edit; Start-Sleep -Milliseconds 400 }
  [System.Windows.Forms.SendKeys]::SendWait($folder)
  Start-Sleep -Milliseconds 800
  $select = $dialog.FindFirst($TS::Descendants, (New-Object $PC($AE::AutomationIdProperty, '1')))
  if ($select) { Win-Click $select } else { [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') }
  $gone = $false
  for ($i = 0; $i -lt 20 -and -not $gone; $i++) { Start-Sleep -Seconds 1; $gone = -not (Find-FolderDialog $title) }
  if (-not $gone) { [System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep -Seconds 3; $gone = -not (Find-FolderDialog $title) }
  if (-not $gone) { throw "Hộp thoại chọn thư mục vẫn mở sau khi chọn. Cây:`
$(Dump-Tree (Find-FolderDialog $title) | Out-String)" }
  Write-Host "[thư mục sao lưu] đã chọn $folder"
}

# ---------- lưu / khôi phục trạng thái (cùng một bản sao cho cả hai ca) ----------
function Mirror([string]$from, [string]$to) {
  if (-not (Test-Path -LiteralPath $from)) { return }
  robocopy $from $to /MIR /COPY:DAT /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy $from → $to lỗi (mã $LASTEXITCODE)." }
  $global:LASTEXITCODE = 0
}
function Registry-Keys() {
  $keys = @()
  $uninstall = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
  if (Test-Path $uninstall) { $keys += @(Get-ChildItem $uninstall | Where-Object { (Get-ItemProperty $_.PSPath).DisplayName -like 'Báo cáo ngày*' } | ForEach-Object { $_.Name }) }
  $keys += @(Get-ChildItem 'HKCU:\Software' -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match 'baocaongay|hakgroup' } | ForEach-Object { $_.Name })
  $keys
}
function Save-State([string]$dest) {
  New-Item -ItemType Directory -Force $dest | Out-Null
  Mirror (App-Dir) (Join-Path $dest 'app')
  Mirror $dataRoot (Join-Path $dest 'dataRoot')
  Mirror $roaming (Join-Path $dest 'roaming')
  $i = 0
  foreach ($key in (Registry-Keys)) { $i++; reg export $key (Join-Path $dest "reg$i.reg") /y | Out-Null; if ($LASTEXITCODE) { throw "reg export $key lỗi." } }
  Write-Host "[trạng thái] đã lưu bản sao: chương trình, dữ liệu, giấy phép, $i khóa đăng ký."
}
function Restore-State([string]$src) {
  Stop-App
  $dir = App-Dir
  Mirror (Join-Path $src 'app') $dir
  Mirror (Join-Path $src 'dataRoot') $dataRoot
  Mirror (Join-Path $src 'roaming') $roaming
  foreach ($file in (Get-ChildItem $src -Filter 'reg*.reg')) { reg import $file.FullName | Out-Null; if ($LASTEXITCODE) { throw "reg import $($file.Name) lỗi." } }
  Write-Host '[trạng thái] đã khôi phục về bản nền trước nâng cấp (tệp + đăng ký).'
}

# ---------- chạy một ca nâng cấp ----------
# Lưu ý: lỗi ở bước xuất không dừng ca ngay (để còn so sánh nghiệp vụ), nhưng cổng xuất ở cuối làm cả lượt chưa đạt.
function Forestry-Export([string]$tag, [bool]$choose) {
  # So Excel/Word/PDF kiểm lâm (và toàn bộ nút xuất khi chạy -Fixtures) trước/sau nâng cấp (BC-30, EXPORT-WIN). Không làm hỏng kết luận hai ca: lỗi ở đây chỉ ghi vào báo cáo.
  $dir = Join-Path $OutDir ('xuat-' + $tag)
  if ($choose) {
    Node-Data @('fgen', "$port", '--choose')
    Choose-BackupFolder (Join-Path $work 'xuat-kiem-lam') 'Chọn thư mục lưu báo cáo kiểm lâm'
  } else { Node-Data @('fgen', "$port") }
  Node-Data @('fexp', "$port", $dir)
  if ($Fixtures) {
    Node-Data @('fgen', "$port", '--ptype', 'Q')
    Node-Data @('fexp', "$port", $dir, '--prefix', 'forestry-Q')
    Node-Data @('fgen', "$port", '--ptype', 'Y')
    Node-Data @('fexp', "$port", $dir, '--prefix', 'forestry-Y')
    Node-Data @('xexp', "$port", $dir, '--group', 'all')
  }
  $dir
}
function Run-Case([string]$name, [bool]$silent) {
  $caseDir = Join-Path $OutDir $name; New-Item -ItemType Directory -Force $caseDir | Out-Null
  $caseArgs = @('-NoProfile', '-File', (Join-Path $here 'verify-production-upgrade.ps1'), '-Candidate', $Candidate, '-ExpectedCandidateSha256', $ExpectedCandidateSha256,
    '-ExpectedSourceSha', $ExpectedSourceSha, '-ExpectedProductionVersion', $ExpectedProductionVersion, '-ExpectedCandidateVersion', $ExpectedCandidateVersion,
    '-OutDir', (Join-Path $caseDir 'tep'), '-WizardDriver', $uiaLib)
  if ($silent) { $caseArgs += '-Silent' }
  if ($Rehearsal) { $caseArgs += '-Rehearsal' }
  $entry = [ordered]@{ kieu = $(if ($silent) { 'cai-im-lang' } else { 'giao-dien' }); tep = 'chua-chay'; bao = 'chua-chay' }
  $results.ca[$name] = $entry
  & pwsh @caseArgs
  $code = $LASTEXITCODE
  Stop-App   # an toàn: đóng ứng dụng nếu trình cài tự mở trước khi mở lại với cổng gỡ lỗi
  $entry.tep = $(if ($code -eq 0) { 'PASS' } else { "FAIL (mã $code)" })
  Save-Results
  if ($code -ne 0) { throw "Ca ${name}: đối chiếu tệp/giấy phép sau nâng cấp thất bại." }
  # Mở lại app đã nâng cấp: cùng công ty, dữ liệu, báo cáo cùng kỳ.
  Start-App
  Node-Data @('snapshot', "$port", (Join-Path $caseDir 'sau.json'))
  if ($exportBefore) {
    try {
      $after = Forestry-Export ('sau-' + $name) $false
      if ($Fixtures) {
        node (Join-Path $here 'compare-exports.mjs') $exportBefore $after (Join-Path $caseDir 'so-sanh-xuat.json') --dirs --ignore-print-time | Tee-Object -FilePath (Join-Path $caseDir 'so-sanh-xuat.txt')
      } else {
        node (Join-Path $here 'compare-exports.mjs') $exportBefore $after (Join-Path $caseDir 'so-sanh-xuat.json') | Tee-Object -FilePath (Join-Path $caseDir 'so-sanh-xuat.txt')
      }
      $entry.xuat = $(if ($LASTEXITCODE -eq 0) { 'PASS' } else { "FAIL (mã $LASTEXITCODE)" })
    } catch { $entry.xuat = "NOT_RUN: $($_.Exception.Message)"; Write-Host "[xuất kiểm lâm] $($_.Exception.Message)" }
  } else { $entry.xuat = 'NOT_RUN: không xuất được trước nâng cấp' }
  Save-Results
  Stop-App
  node $data compare (Join-Path $OutDir 'truoc.json') (Join-Path $caseDir 'sau.json') | Tee-Object -FilePath (Join-Path $caseDir 'so-sanh.txt')
  $code = $LASTEXITCODE
  $entry.bao = $(if ($code -eq 0) { 'PASS' } else { "FAIL (mã $code)" })
  Save-Results
  if ($code -ne 0) { throw "Ca ${name}: báo cáo/khoản vay sau nâng cấp khác trước nâng cấp." }
}

try {
  # Báo cáo xuất mang NGÀY IN (hôm nay): so sánh "trước" và "sau" nâng cấp chỉ có nghĩa nếu cả hai xuất trong cùng một ngày theo giờ máy (runner dùng UTC).
  # Một lượt chạy vượt nửa đêm làm mọi PDF và ô ngày khác nhau dù sản phẩm không đổi (đã gặp: xuất trước 23:58Z, xuất sau 00:00Z). Không che ngày để cho qua:
  # nếu còn chưa đầy 35 phút đến nửa đêm thì chờ qua nửa đêm rồi mới bắt đầu (lượt chạy mất khoảng 30 phút; trần thời gian của bước/job trong ci.yml đã nới tương ứng).
  $minutesToMidnight = [int](([datetime]::Today.AddDays(1)) - (Get-Date)).TotalMinutes
  if ($minutesToMidnight -lt 35) {
    $waitMinutes = $minutesToMidnight + 1
    Write-Host "[ngày in] còn $minutesToMidnight phút đến nửa đêm: chờ $waitMinutes phút để cả hai lần xuất cùng một ngày."
    Start-Sleep -Seconds ($waitMinutes * 60)
  }
  $results.ngayBatDau = (Get-Date).ToString('yyyy-MM-dd'); Save-Results
  if ($Rehearsal) { Write-Host '=== TẬP DƯỢT bằng khóa thử: không dùng kết quả này để đánh dấu đạt TC-66/RC-59 ===' }
  # 0) Gỡ mọi bản "Báo cáo ngày" đã cài sẵn trên runner (theo chuỗi gỡ cài đặt trong sổ đăng ký) và xóa dữ liệu cũ.
  $uninstallRoot = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
  if (Test-Path $uninstallRoot) {
    foreach ($item in @(Get-ChildItem $uninstallRoot | ForEach-Object { Get-ItemProperty $_.PSPath } | Where-Object { $_.DisplayName -like 'Báo cáo ngày*' })) {
      if ($item.UninstallString -match '^"([^"]+\.exe)"') {
        $uninstaller = $Matches[1]
        $folder = Split-Path $uninstaller -Parent
        Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($folder, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $uninstaller) { Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait | Out-Null; Start-Sleep -Seconds 5; Write-Host "[dọn] đã gỡ bản cài cũ tại $folder" }
      }
    }
  }
  foreach ($dir in @($dataRoot, $roaming)) { Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue }
  # 1) Cài bản nền bằng giao diện thật và kích hoạt.
  Install-Base
  $dir = App-Dir
  Write-Host "[bản nền] đã cài tại $dir"
  Stop-App   # an toàn: nếu trình cài vẫn tự mở ứng dụng thì đóng trước khi mở lại với cổng gỡ lỗi
  Check-License 'ngay sau khi cài bản nền'
  # 2) Tạo dữ liệu, chọn thư mục sao lưu, sao lưu, chụp báo cáo "trước".
  Start-App
  Node-Data @('seed', "$port")
  Choose-BackupFolder (Join-Path $work 'sao-luu')
  Node-Data @('backup', "$port")
  Node-Data @('snapshot', "$port", (Join-Path $OutDir 'truoc.json'))
  $exportBefore = $null
  try { $exportBefore = Forestry-Export 'truoc' $true; Write-Host "[xuất kiểm lâm] đã xuất Excel/Word/PDF trước nâng cấp" }
  catch { $results.xuat = "NOT_RUN: $($_.Exception.Message)"; Write-Host "[xuất kiểm lâm] KHÔNG xuất được trước nâng cấp: $($_.Exception.Message)" }
  Stop-App
  Check-License 'sau khi tạo dữ liệu và đóng app'
  $results.nenDaCaiDat = $true; Save-Results
  # 3) Lưu trạng thái bản nền để cả hai ca xuất phát từ cùng một bản sao.
  $state = Join-Path $work 'trang-thai-nen'
  Save-State $state
  Check-License 'sau khi lưu trạng thái'
  # 4) Ca 1: trình cài tương tác. Ca 2: cài im lặng, từ bản sao khôi phục.
  Run-Case 'ca1-giao-dien' $false
  Restore-State $state
  Run-Case 'ca2-im-lang' $true
  # 5) Phục hồi: cài LẠI bản nền 2.7.0 (im lặng) đè lên bản 2.7.1 đã chạy trên dữ liệu đã nâng cấp. Kết quả ghi trung thực vào `phucHoi`
  #    (PASS / FAIL / bộ cài từ chối hạ cấp); không che lỗi và không dùng làm bằng chứng nâng cấp. Đây chỉ là bằng chứng tương thích ngược của dữ liệu.
  $results.phucHoi = [ordered]@{ kieu = "cai-lai-ban-nen-$ExpectedProductionVersion"; ketQua = 'chua-chay' }
  # Đo trên bản nền 2.7.0 (đối chứng 2.7.0 đè lên 2.7.0 im lặng cũng thoát mã 31; bản nền 2.7.1 trở đi CÓ keep-license nên kết quả có thể khác — ghi trung thực, không suy diễn): bộ cài 2.7.0 không có keep-license nên cài lại PHẢI kích hoạt lại (giao diện).
  $results.phucHoi.ghiChu = '(Đo trên bản nền 2.7.0) Bộ cài 2.7.0 đòi kích hoạt lại khi cài lại (cài im lặng thoát mã 31 kể cả đè lên 2.7.0); phục hồi dùng cài tương tác kèm giấy phép mới'
  try {
    Stop-App
    Install-Base   # tương tác: kích hoạt lại bằng phản hồi khóa thử, như người dùng thật phải làm với bộ cài 2.7.0
    Stop-App
    Check-License "sau khi cài lại $ExpectedProductionVersion đè lên $ExpectedCandidateVersion"
    Start-App
    $rbDir = Join-Path $OutDir "ca3-cai-lai-$ExpectedProductionVersion"; New-Item -ItemType Directory -Force $rbDir | Out-Null
    Node-Data @('snapshot', "$port", (Join-Path $rbDir 'sau.json'))
    Stop-App
    node $data compare (Join-Path $OutDir 'truoc.json') (Join-Path $rbDir 'sau.json') --exact | Tee-Object -FilePath (Join-Path $rbDir 'so-sanh.txt')
    if ($LASTEXITCODE -ne 0) { throw "Sau khi cài lại bản nền, dữ liệu/báo cáo khác trước nâng cấp (mã $LASTEXITCODE)." }
    $results.phucHoi.ketQua = 'PASS'
  } catch {
    $results.phucHoi.ketQua = 'FAIL'; $results.phucHoi.loi = $_.Exception.Message
    Write-Host "[phục hồi] CHƯA ĐẠT: $($_.Exception.Message)"
  }
  Save-Results
  Write-Host "[phục hồi] cài lại $ExpectedProductionVersion đè lên ${ExpectedCandidateVersion}: $($results.phucHoi.ketQua)"
  # Cổng xuất báo cáo (BC-30): mọi ca xuất bắt buộc phải PASS; FAIL/NOT_RUN làm cả lượt chưa đạt (không chỉ ghi vào JSON).
  $exportFailures = @(Get-ExportGateFailures $results)
  if ($exportFailures.Count -gt 0) { $results.xuatCong = 'FAIL'; throw ('Cổng xuất báo cáo chưa đạt: ' + ($exportFailures -join '; ')) }
  $results.xuatCong = 'PASS'
  $results.ketLuan = 'PASS'; Save-Results
  Write-Host ('PASS: hai ca nâng cấp giữ nguyên giấy phép, tài khoản, dữ liệu, khoản vay, bản sao lưu và từng dòng/tổng báo cáo.' + $(if ($Rehearsal) { ' (TẬP DƯỢT bằng khóa thử)' } else { '' }))
} catch {
  $results.ketLuan = 'FAIL'; $results.loi = $_.Exception.Message; Save-Results
  Write-Host "LỖI: $($_.Exception.Message)"
  try { foreach ($w in (Tops (@(HelperPids) + @(App-Pids)))) { Write-Host (Dump-Tree $w | Out-String) } } catch { Write-Host "[chẩn đoán] không in được cây cửa sổ: $($_.Exception.Message)" }
  throw
} finally {
  Set-Content -LiteralPath $credStop -Value 'stop'
  if ($credWatcher -and -not $credWatcher.WaitForExit(8000)) { Stop-Process -Id $credWatcher.Id -Force -ErrorAction SilentlyContinue }
  if (Test-Path (Join-Path $work 'credui.log')) { Write-Host ('[CredUI] ' + ((Get-Content (Join-Path $work 'credui.log') -ErrorAction SilentlyContinue) -join ' | ')) }
  Get-Process -Name HAK-License -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}
