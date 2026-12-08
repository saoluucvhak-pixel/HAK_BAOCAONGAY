# Tự kiểm bộ nghiệm thu Windows (HAK_BAOCAONGAY_WINDOWS_QA) trên Windows CI: dương/âm cho kiểm bộ cài, kiểm tệp đã cài, so sánh dữ liệu, đóng gói bằng chứng (từ chối khi có mã cấp phép/khóa).
# Dữ liệu tổng hợp; không dùng giấy phép thật.
param([Parameter(Mandatory)][string]$PackageDir, [Parameter(Mandatory)][string]$Installer, [Parameter(Mandatory)][string]$PayloadDir)
$ErrorActionPreference = 'Stop'
$work = Join-Path $env:RUNNER_TEMP ('hak-qa-selftest-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $work | Out-Null
function Run([string]$Script, [string[]]$A) { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PackageDir $Script) @A 2>&1 | ForEach-Object { Write-Host "    $_" }; return $LASTEXITCODE }
function Expect([string]$Name, [int]$Actual, [int]$Expected) { if ($Actual -ne $Expected) { throw "${Name}: mã thoát $Actual, mong đợi $Expected" }; Write-Host "PASS: $Name (mã $Actual)" }
try {
  Copy-Item -LiteralPath $Installer -Destination (Join-Path $PackageDir (Split-Path -Leaf $Installer)) -Force
  $ev = Join-Path $work 'evidence'
  # 1) Môi trường
  Expect 'Env' (Run 'RUN_QA.ps1' @('-Phase', 'Env', '-NonInteractive', '-EvidenceDir', $ev)) 0
  if (-not (Test-Path (Join-Path $ev '00-moi-truong.json'))) { throw 'Thiếu 00-moi-truong.json' }
  # 2) Bộ cài đúng / sai
  Expect 'Installer đúng SHA-256' (Run 'VERIFY_INSTALLER.ps1' @('-EvidenceDir', $ev)) 0
  $bad = Join-Path $work 'bad'; New-Item -ItemType Directory $bad | Out-Null
  Copy-Item -LiteralPath (Join-Path $PackageDir 'MANIFEST.sha256.json') -Destination $bad
  foreach ($f in 'VERIFY_INSTALLER.ps1', 'QA_COMMON.ps1') { Copy-Item -LiteralPath (Join-Path $PackageDir $f) -Destination $bad }
  $tampered = Join-Path $bad 'Fake Setup 2.7.1.exe'; [IO.File]::WriteAllBytes($tampered, [byte[]](1..64))
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $bad 'VERIFY_INSTALLER.ps1') -Installer $tampered 2>&1 | Out-Null
  Expect 'Installer bị thay (SHA-256 sai) bị từ chối' $LASTEXITCODE 2
  # 3) Tệp đã cài khớp / không khớp (dùng payload giải nén làm "thư mục cài")
  Expect 'PostInstall khớp ứng viên' (Run 'RUN_QA.ps1' @('-Phase', 'PostInstall', '-InstallDir', $PayloadDir, '-NonInteractive', '-EvidenceDir', $ev)) 0
  $copy = Join-Path $work 'installed-tampered'; Copy-Item -LiteralPath $PayloadDir -Destination $copy -Recurse
  [IO.File]::AppendAllText((Join-Path $copy 'resources\app.asar'), 'x')
  Expect 'PostInstall: app.asar bị sửa bị phát hiện' (Run 'RUN_QA.ps1' @('-Phase', 'PostInstall', '-InstallDir', $copy, '-NonInteractive', '-EvidenceDir', (Join-Path $work 'ev2'))) 3
  # 4) Chụp và so sánh dữ liệu (dữ liệu tổng hợp)
  $data = Join-Path $work 'data'; New-Item -ItemType Directory (Join-Path $data 'A') | Out-Null
  Set-Content -LiteralPath (Join-Path $data 'A\company-config.json') -Value '{"a":1}'; Set-Content -LiteralPath (Join-Path $data 'A\license.haklic') -Value 'GIA-LAP-KHONG-PHAI-GIAY-PHEP'; Set-Content -LiteralPath (Join-Path $data 'A\du-lieu.txt') -Value 'so-lieu-1'
  Expect 'Snapshot truoc' (Run 'RUN_QA.ps1' @('-Phase', 'Snapshot', '-SnapshotName', 'truoc', '-SnapshotRoot', $data, '-NonInteractive', '-EvidenceDir', $ev)) 0
  $before = Get-Content (Join-Path $ev '04-anh-chup-truoc.json') -Raw
  if ($before -match 'GIA-LAP') { throw 'Ảnh chụp chứa nội dung giấy phép (sai).' }
  $lic = ($before | ConvertFrom-Json).cacTep | Where-Object { $_.tep -match 'license' }
  if ($lic.sha256 -ne '' -or -not $lic.nhayCam) { throw 'Tệp giấy phép phải được đánh dấu nhạy cảm và không băm.' }
  Remove-Item -LiteralPath (Join-Path $data 'A\license.haklic'); Add-Content -LiteralPath (Join-Path $data 'A\du-lieu.txt') -Value 'so-lieu-2'
  Expect 'Snapshot sau' (Run 'RUN_QA.ps1' @('-Phase', 'Snapshot', '-SnapshotName', 'sau', '-SnapshotRoot', $data, '-NonInteractive', '-EvidenceDir', $ev)) 0
  Expect 'Compare' (Run 'RUN_QA.ps1' @('-Phase', 'Compare', '-NonInteractive', '-EvidenceDir', $ev)) 0
  $cmp = Get-Content (Join-Path $ev '05-so-sanh-truoc-sau.json') -Raw | ConvertFrom-Json
  if (-not $cmp.giayPhepBiMat) { throw 'So sánh phải phát hiện giấy phép bị mất.' }
  if (@($cmp.doiNoiDung) -notcontains 'A\du-lieu.txt') { throw 'So sánh phải phát hiện tệp dữ liệu đổi.' }
  Write-Host 'PASS: So sánh phát hiện giấy phép mất và tệp dữ liệu đổi.'
  # 5) Đóng gói bằng chứng: sạch thì tạo zip; có mã cấp phép/khóa thì TỪ CHỐI
  Expect 'Collect (sạch)' (Run 'COLLECT_EVIDENCE.ps1' @('-EvidenceDir', $ev)) 0
  if (-not (Test-Path ($ev + '.zip'))) { throw 'Không tạo được .zip bằng chứng.' }
  Set-Content -LiteralPath (Join-Path $ev 'ghi-chu.txt') -Value 'HAKA4.QA-GIA-LAP-KHONG-PHAI-GIAY-PHEP-0123456789'
  Remove-Item -LiteralPath ($ev + '.zip') -Force
  Expect 'Collect từ chối khi có mã HAKA4 trong bằng chứng' (Run 'COLLECT_EVIDENCE.ps1' @('-EvidenceDir', $ev)) 4
  if (Test-Path ($ev + '.zip')) { throw 'Không được tạo .zip khi có dữ liệu nhạy cảm.' }
  Remove-Item -LiteralPath (Join-Path $ev 'ghi-chu.txt') -Force
  Set-Content -LiteralPath (Join-Path $ev 'a.haksetup') -Value 'x'
  Expect 'Collect từ chối khi có tệp .haksetup' (Run 'COLLECT_EVIDENCE.ps1' @('-EvidenceDir', $ev)) 4
  Write-Host 'PASS: bộ nghiệm thu Windows tự kiểm đạt.'
} finally {
  Remove-Item -LiteralPath (Join-Path $PackageDir (Split-Path -Leaf $Installer)) -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
exit 0
