# Nghiệm thu NÂNG CẤP TỪ BỘ CÀI PRODUCTION THẬT (TC-66 / RC-59) trên MÁY THỬ của chủ sở hữu hoặc runner có bộ cài 2.7.0 đã kích hoạt bằng phản hồi HAK hợp lệ.
# Không cần khóa riêng/vault của HAK; chỉ cần bộ cài 2.7.0 ĐÃ ĐƯỢC KÍCH HOẠT trên máy này (xem docs/PRODUCTION_UPGRADE_RUNBOOK.md).
#   ./verify-production-upgrade.ps1 -Candidate <Setup.exe> -ExpectedCandidateSha256 <sha256> -ExpectedSourceSha <commit> [-Silent]
# Kiểm: bản đang cài đúng phiên bản production; ghi nhận trạng thái trước (giấy phép, danh mục, dữ liệu từng công ty, tài khoản); cài đè ứng viên (tương tác hoặc silent);
# so sánh sau: giấy phép KHÔNG đổi, danh mục không đổi (trừ mốc dùng gần nhất), mọi tệp dữ liệu công ty và tài khoản giữ nguyên SHA-256, giấy phép còn hợp lệ, phiên bản mới đúng.
param(
  [Parameter(Mandatory)][string]$Candidate,
  [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$ExpectedCandidateSha256,
  [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{40}$')][string]$ExpectedSourceSha,
  [switch]$Silent,
  # Chỉ trên runner CI: dùng bộ cài dựng bằng KHÓA THỬ (không có BUILD_INFO chính thức). Kết quả TẬP DƯỢT, không dùng để đánh dấu đạt TC-66/RC-59.
  [switch]$Rehearsal,
  # Đường dẫn thư viện UI Automation (uia-lib.ps1): nếu có và không -Silent, script tự bấm các trang của trình cài tương tác.
  [string]$WizardDriver = '',
  [string]$ExpectedProductionVersion = '2.7.1',
  [string]$ExpectedCandidateVersion = '2.7.2',
  [string]$OutDir = (Join-Path $env:TEMP ('hak-upgrade-report-' + (Get-Date -Format 'yyyyMMdd-HHmmss')))
)
$ErrorActionPreference = 'Stop'
$Candidate = (Resolve-Path -LiteralPath $Candidate).Path
$candidateHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $Candidate).Hash.ToLowerInvariant()
$officialKey = 'aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E'
if ($Rehearsal) {
  if ($env:GITHUB_ACTIONS -ne 'true') { throw '-Rehearsal chỉ được dùng trên runner CI.' }
  Write-Host '=== TẬP DƯỢT (khóa thử): bỏ kiểm BUILD_INFO chính thức; kết quả KHÔNG dùng để đánh dấu đạt ca production ==='
  if ($candidateHash -ne $ExpectedCandidateSha256.ToLowerInvariant()) { throw 'SHA-256 của bộ cài tập dượt không khớp giá trị mong đợi.' }
  $buildInfo = [pscustomobject]@{ commit = $ExpectedSourceSha }
} else {
  $buildInfo = Get-Content -LiteralPath (Join-Path (Split-Path -Parent $Candidate) 'BUILD_INFO.json') -Raw | ConvertFrom-Json
  if ($candidateHash -ne $ExpectedCandidateSha256 -or $buildInfo.installer.sha256 -ne $candidateHash -or
      $buildInfo.commit -ne $ExpectedSourceSha -or $buildInfo.version -ne $ExpectedCandidateVersion -or
      $buildInfo.productId -ne 'com.hakgroup.baocaongay' -or $buildInfo.policy.qa -ne $false -or
      $buildInfo.policy.recovery -ne $false -or $buildInfo.policy.publicKeyX -ne $officialKey -or
      $buildInfo.checks.noQaEnvironment -ne $true) {
    throw 'Ứng viên không khớp SHA, phiên bản hoặc chính sách chính thức trong BUILD_INFO.json.'
  }
}
New-Item -ItemType Directory -Force $OutDir | Out-Null
$root = Join-Path $env:LOCALAPPDATA 'HAK\BaoCaoNgay'
function Installed() {
  $keys = @(
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall'
  )
  foreach ($key in $keys) {
    if (-not (Test-Path -LiteralPath $key)) { continue }
    $matchesFound = Get-ChildItem -LiteralPath $key |
      ForEach-Object { Get-ItemProperty -LiteralPath $_.PSPath } |
      Where-Object { $_.DisplayName -like 'Báo cáo ngày*' }
    foreach ($record in $matchesFound) {
      $location = $record.InstallLocation
      if (-not $location -and $record.UninstallString -match '^"([^"]+\.exe)"(?:\s|$)') {
        $uninstaller = $Matches[1]
        if ($uninstaller -match '^[A-Za-z]:\\' -and
            [IO.Path]::GetFileName($uninstaller) -like 'Uninstall *.exe') {
          $location = Split-Path -Parent $uninstaller
        }
      }
      if ($location -and $location -match '^[A-Za-z]:\\') {
        $exe = Join-Path $location 'Báo cáo ngày.exe'
        if (Test-Path -LiteralPath $exe -PathType Leaf) {
          return [pscustomobject]@{ DisplayVersion = $record.DisplayVersion; Executable = $exe }
        }
      }
    }
  }
  $null
}
function Hash($path) { if (Test-Path -LiteralPath $path -PathType Leaf) { (Get-FileHash -Algorithm SHA256 -LiteralPath $path).Hash } else { '' } }
function Tree($dir) {
  $map = [ordered]@{}
  if ($dir -and (Test-Path -LiteralPath $dir -PathType Container)) {
    Get-ChildItem -LiteralPath $dir -Recurse -File | Where-Object { $_.Name -notmatch '(^|\.)(log|tmp)$|^auth-audit|^Cache|lockfile|LOCK$|^LOG|journal' -and $_.FullName -notmatch '\\(Cache|Code Cache|GPUCache|DawnCache|blob_storage|Network|Crashpad)\\' } |
      ForEach-Object { $map[$_.FullName.Substring($dir.Length)] = (Get-FileHash -Algorithm SHA256 $_.FullName).Hash }
  }
  $map
}
function Snapshot() {
  $registryFile = Join-Path $root 'companies.json'
  $companies = @()
  if (Test-Path $registryFile) {
    $state = Get-Content $registryFile -Raw | ConvertFrom-Json
    foreach ($item in @($state.items)) { $companies += [pscustomobject]@{ id = $item.id; mst = $item.mst; databaseId = $item.databaseId; licenseDir = $item.licenseDir; dataDir = $item.dataDir; backupDir = $item.backupDir; backup = Tree $item.backupDir; license = Hash (Join-Path $item.licenseDir 'license.haklic'); accounts = Hash (Join-Path $item.licenseDir 'account.hakaccount'); data = Tree $item.dataDir } }
  }
  [pscustomobject]@{ defaultLicense = Hash (Join-Path $root 'license.haklic'); defaultAccount = Hash (Join-Path $root 'account.hakaccount'); installId = Hash (Join-Path $root 'install-id.hak'); registry = Hash $registryFile; companies = $companies; defaultData = Tree $root }
}
$before = Installed
if (-not $before) { throw 'Không thấy bản Báo cáo ngày đang cài trên máy này.' }
if ($before.DisplayVersion -ne $ExpectedProductionVersion) { throw "Bản đang cài là $($before.DisplayVersion), không phải bản production $ExpectedProductionVersion cần nâng cấp." }
$checkErr = Join-Path $OutDir 'kiem-tra-giay-phep-truoc.err'
$check = Start-Process -FilePath $before.Executable -ArgumentList '--hak-check-license' -Wait -PassThru -WindowStyle Hidden -RedirectStandardError $checkErr -RedirectStandardOutput (Join-Path $OutDir 'kiem-tra-giay-phep-truoc.out')
if ($check.ExitCode -ne 0) { throw "Bản production đang cài chưa có giấy phép hợp lệ (mã $($check.ExitCode): $((Get-Content $checkErr -ErrorAction SilentlyContinue) -join ' | ')). Kích hoạt bằng phản hồi HAK trước khi nâng cấp." }
$snapBefore = Snapshot
if (-not ($snapBefore.companies | Where-Object { $_.license -and $_.accounts -and $_.data.Count -and $_.backup.Count })) {
  throw 'Máy thử cần ít nhất một công ty có giấy phép, tài khoản, dữ liệu và bản sao lưu trước khi nâng cấp.'
}
$snapBefore | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $OutDir 'truoc.json') -Encoding UTF8
Write-Host "Trước nâng cấp: $($snapBefore.companies.Count) công ty; giấy phép mặc định $($snapBefore.defaultLicense.Substring(0, [Math]::Min(12, $snapBefore.defaultLicense.Length)))…"
$args = @(); if ($Silent) { $args = @('/S') }
if ($WizardDriver -and -not $Silent) {
  # Trình cài tương tác: nạp thư viện UI Automation và bấm lần lượt các trang tới khi trình cài thoát.
  . $WizardDriver
  $setup = Start-Process -FilePath $Candidate -PassThru
  Drive-Wizard $setup 240
  $setup.WaitForExit()
} else {
  $setup = Start-Process -FilePath $Candidate -ArgumentList $args -PassThru -Wait
}
if ($setup.ExitCode -eq 33) { throw 'Bộ cài từ chối vì ứng dụng/giao dịch đang ghi dữ liệu (mã 33). Đóng ứng dụng bình thường rồi thử lại.' }
if ($setup.ExitCode -ne 0) { throw "Bộ cài thoát với mã $($setup.ExitCode)." }
$after = Installed
if (-not $after -or $after.DisplayVersion -ne $ExpectedCandidateVersion) { throw "Phiên bản sau nâng cấp không khớp ứng viên ($($after.DisplayVersion))." }
$snapAfter = Snapshot
$snapAfter | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $OutDir 'sau.json') -Encoding UTF8
$problems = @()
if ($snapBefore.defaultLicense -ne $snapAfter.defaultLicense) { $problems += 'Giấy phép mặc định đã đổi (nâng cấp thông thường phải giữ nguyên).' }
if ($snapBefore.installId -ne $snapAfter.installId) { $problems += 'Mã bản cài (installation identity) đã đổi.' }
if ($snapBefore.defaultAccount -ne $snapAfter.defaultAccount) { $problems += 'Tài khoản mặc định đã đổi.' }
if ($snapBefore.companies.Count -ne $snapAfter.companies.Count) { $problems += 'Số công ty trong danh mục đã đổi.' }
foreach ($company in $snapBefore.companies) {
  $now = $snapAfter.companies | Where-Object { $_.id -eq $company.id }
  if (-not $now) { $problems += "Mất công ty $($company.id) khỏi danh mục."; continue }
  foreach ($field in @('mst', 'databaseId', 'licenseDir', 'dataDir', 'backupDir')) {
    if ($company.$field -ne $now.$field) { $problems += "Định danh/đường dẫn công ty $($company.id) đã đổi: $field." }
  }
  foreach ($file in $company.backup.Keys) {
    if (-not $now.backup.Contains($file) -or $now.backup[$file] -ne $company.backup[$file]) {
      $problems += "Tệp sao lưu công ty $($company.id) bị mất hoặc thay đổi: $file"
    }
  }
  if ($company.license -ne $now.license) { $problems += "Giấy phép công ty $($company.mst) đã đổi." }
  if ($company.accounts -ne $now.accounts) { $problems += "Tài khoản công ty $($company.mst) đã đổi." }
  foreach ($file in $company.data.Keys) { if (-not $now.data.Contains($file)) { $problems += "Mất tệp dữ liệu $($company.mst): $file" } elseif ($now.data[$file] -ne $company.data[$file]) { $problems += "Tệp dữ liệu $($company.mst) bị đổi: $file" } }
}
foreach ($file in $snapBefore.defaultData.Keys) { if ($file -match 'companies\.json') { continue }; if (-not $snapAfter.defaultData.Contains($file)) { $problems += "Mất tệp: $file" } elseif ($snapAfter.defaultData[$file] -ne $snapBefore.defaultData[$file]) { $problems += "Tệp bị đổi: $file" } }
$verifyErr = Join-Path $OutDir 'kiem-tra-giay-phep-sau.err'
$verify = Start-Process -FilePath $after.Executable -ArgumentList '--hak-check-license' -Wait -PassThru -WindowStyle Hidden -RedirectStandardError $verifyErr -RedirectStandardOutput (Join-Path $OutDir 'kiem-tra-giay-phep-sau.out')
if ($verify.ExitCode -ne 0) { $problems += "Giấy phép không hợp lệ sau nâng cấp (mã $($verify.ExitCode): $((Get-Content $verifyErr -ErrorAction SilentlyContinue) -join ' | '))." }
$report = [pscustomobject]@{ tapDuot = [bool]$Rehearsal; nguon = $before.DisplayVersion; dich = $after.DisplayVersion; silent = [bool]$Silent; candidateSha256 = $candidateHash; candidateSourceSha = $buildInfo.commit; vanDe = $problems; ketQua = $(if ($problems.Count) { 'FAIL' } else { 'PASS' }) }
$report | ConvertTo-Json -Depth 4 | Set-Content (Join-Path $OutDir 'bao-cao.json') -Encoding UTF8
Write-Host ($report | ConvertTo-Json -Depth 4)
if ($problems.Count) { throw "Nâng cấp từ production làm đổi dữ liệu/giấy phép: $($problems -join '; ')" }
Write-Host "PASS: nâng cấp $($before.DisplayVersion) → $($after.DisplayVersion) giữ nguyên giấy phép, danh mục, tài khoản và mọi tệp dữ liệu. Báo cáo: $OutDir"
