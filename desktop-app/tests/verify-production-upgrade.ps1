# Nghiệm thu NÂNG CẤP TỪ BỘ CÀI PRODUCTION THẬT (TC-66 / RC-59) trên MÁY THỬ của chủ sở hữu hoặc runner có bộ cài 2.7.0 đã kích hoạt bằng phản hồi HAK hợp lệ.
# Không cần khóa riêng/vault của HAK; chỉ cần bộ cài 2.7.0 ĐÃ ĐƯỢC KÍCH HOẠT trên máy này (xem docs/PRODUCTION_UPGRADE_RUNBOOK.md).
#   ./verify-production-upgrade.ps1 -Candidate <Báo cáo ngày Setup 2.7.x.exe> [-Silent] [-ExpectedProductionVersion 2.7.0] [-OutDir <thư mục báo cáo>]
# Kiểm: bản đang cài đúng phiên bản production; ghi nhận trạng thái trước (giấy phép, danh mục, dữ liệu từng công ty, tài khoản); cài đè ứng viên (tương tác hoặc silent);
# so sánh sau: giấy phép KHÔNG đổi, danh mục không đổi (trừ mốc dùng gần nhất), mọi tệp dữ liệu công ty và tài khoản giữ nguyên SHA-256, giấy phép còn hợp lệ, phiên bản mới đúng.
param([Parameter(Mandatory)][string]$Candidate, [switch]$Silent, [string]$ExpectedProductionVersion = '2.7.0', [string]$OutDir = (Join-Path $env:TEMP ('hak-upgrade-report-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))))
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $OutDir | Out-Null
$root = Join-Path $env:LOCALAPPDATA 'HAK\BaoCaoNgay'
function Installed() {
  foreach ($hive in @('HKCU:', 'HKLM:')) {
    $key = "$hive\Software\Microsoft\Windows\CurrentVersion\Uninstall"
    if (Test-Path $key) {
      $hit = Get-ChildItem $key -ErrorAction SilentlyContinue | ForEach-Object { Get-ItemProperty $_.PSPath } | Where-Object { $_.DisplayName -like 'Báo cáo ngày*' } | Select-Object -First 1
      if ($hit) { return $hit }
    }
  }
  $null
}
function Hash($path) { if (Test-Path $path -PathType Leaf) { (Get-FileHash -Algorithm SHA256 $path).Hash } else { '' } }
function Tree($dir) {
  $map = [ordered]@{}
  if (Test-Path $dir) {
    Get-ChildItem $dir -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch '(^|\.)(log|tmp)$|^auth-audit|^Cache|lockfile|LOCK$|^LOG|journal' -and $_.FullName -notmatch '\\(Cache|Code Cache|GPUCache|DawnCache|blob_storage|Network|Crashpad)\\' } |
      ForEach-Object { $map[$_.FullName.Substring($dir.Length)] = (Get-FileHash -Algorithm SHA256 $_.FullName).Hash }
  }
  $map
}
function Snapshot() {
  $registryFile = Join-Path $root 'companies.json'
  $companies = @()
  if (Test-Path $registryFile) {
    $state = Get-Content $registryFile -Raw | ConvertFrom-Json
    foreach ($item in @($state.items)) { $companies += [pscustomobject]@{ id = $item.id; mst = $item.mst; licenseDir = $item.licenseDir; dataDir = $item.dataDir; license = Hash (Join-Path $item.licenseDir 'license.haklic'); accounts = Hash (Join-Path $item.licenseDir 'account.hakaccount'); data = Tree $item.dataDir } }
  }
  [pscustomobject]@{ defaultLicense = Hash (Join-Path $root 'license.haklic'); defaultAccount = Hash (Join-Path $root 'account.hakaccount'); installId = Hash (Join-Path $root 'install-id.hak'); registry = Hash $registryFile; companies = $companies; defaultData = Tree $root }
}
$before = Installed
if (-not $before) { throw 'Không thấy bản Báo cáo ngày đang cài trên máy này.' }
if ($before.DisplayVersion -ne $ExpectedProductionVersion) { throw "Bản đang cài là $($before.DisplayVersion), không phải bản production $ExpectedProductionVersion cần nâng cấp." }
$exe = Join-Path $before.InstallLocation 'Báo cáo ngày.exe'
$check = Start-Process -FilePath (Get-ChildItem $before.InstallLocation -Filter '*.exe' | Where-Object { $_.Name -notmatch '^(uninstall|HAK-License)' } | Select-Object -First 1).FullName -ArgumentList '--hak-check-license' -Wait -PassThru -WindowStyle Hidden
if ($check.ExitCode -ne 0) { throw "Bản production đang cài chưa có giấy phép hợp lệ (mã $($check.ExitCode)). Kích hoạt bằng phản hồi HAK trước khi nâng cấp." }
$snapBefore = Snapshot
$snapBefore | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $OutDir 'truoc.json') -Encoding UTF8
Write-Host "Trước nâng cấp: $($snapBefore.companies.Count) công ty; giấy phép mặc định $($snapBefore.defaultLicense.Substring(0, [Math]::Min(12, $snapBefore.defaultLicense.Length)))…"
$args = @(); if ($Silent) { $args = @('/S') }
$setup = Start-Process -FilePath $Candidate -ArgumentList $args -PassThru -Wait
if ($setup.ExitCode -eq 33) { throw 'Bộ cài từ chối vì ứng dụng/giao dịch đang ghi dữ liệu (mã 33). Đóng ứng dụng bình thường rồi thử lại.' }
if ($setup.ExitCode -ne 0) { throw "Bộ cài thoát với mã $($setup.ExitCode)." }
$after = Installed
if (-not $after -or $after.DisplayVersion -eq $before.DisplayVersion) { throw "Phiên bản sau nâng cấp không đổi ($($after.DisplayVersion))." }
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
  if ($company.license -ne $now.license) { $problems += "Giấy phép công ty $($company.mst) đã đổi." }
  if ($company.accounts -ne $now.accounts) { $problems += "Tài khoản công ty $($company.mst) đã đổi." }
  foreach ($file in $company.data.Keys) { if (-not $now.data.Contains($file)) { $problems += "Mất tệp dữ liệu $($company.mst): $file" } elseif ($now.data[$file] -ne $company.data[$file]) { $problems += "Tệp dữ liệu $($company.mst) bị đổi: $file" } }
}
foreach ($file in $snapBefore.defaultData.Keys) { if ($file -match 'companies\.json') { continue }; if (-not $snapAfter.defaultData.Contains($file)) { $problems += "Mất tệp: $file" } elseif ($snapAfter.defaultData[$file] -ne $snapBefore.defaultData[$file]) { $problems += "Tệp bị đổi: $file" } }
$newExe = (Get-ChildItem $after.InstallLocation -Filter '*.exe' | Where-Object { $_.Name -notmatch '^(uninstall|HAK-License)' } | Select-Object -First 1).FullName
$verify = Start-Process -FilePath $newExe -ArgumentList '--hak-check-license' -Wait -PassThru -WindowStyle Hidden
if ($verify.ExitCode -ne 0) { $problems += "Giấy phép không hợp lệ sau nâng cấp (mã $($verify.ExitCode))." }
$report = [pscustomobject]@{ nguon = $before.DisplayVersion; dich = $after.DisplayVersion; silent = [bool]$Silent; candidateSha256 = (Get-FileHash -Algorithm SHA256 $Candidate).Hash; vanDe = $problems; ketQua = $(if ($problems.Count) { 'FAIL' } else { 'PASS' }) }
$report | ConvertTo-Json -Depth 4 | Set-Content (Join-Path $OutDir 'bao-cao.json') -Encoding UTF8
Write-Host ($report | ConvertTo-Json -Depth 4)
if ($problems.Count) { throw "Nâng cấp từ production làm đổi dữ liệu/giấy phép: $($problems -join '; ')" }
Write-Host "PASS: nâng cấp $($before.DisplayVersion) → $($after.DisplayVersion) giữ nguyên giấy phép, danh mục, tài khoản và mọi tệp dữ liệu. Báo cáo: $OutDir"
