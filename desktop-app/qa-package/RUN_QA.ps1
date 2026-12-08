# Bộ nghiệm thu Windows Desktop cho HAK Báo cáo ngày 2.7.1 — chạy TẠI MÁY CỦA BẠN, không cần GitHub, không cần môi trường lập trình, không gửi gì đi.
# Không tắt Defender/SmartScreen/UAC; không cần quyền Administrator (trừ khi bộ cài tự yêu cầu). Chỉ ĐỌC dữ liệu để lập bằng chứng (tên tệp, kích thước, SHA-256); KHÔNG đọc nội dung giấy phép/tài khoản.
param(
  [ValidateSet('Menu', 'Env', 'Installer', 'SmartScreen', 'PostInstall', 'Snapshot', 'Compare', 'Collect')][string]$Phase = 'Menu',
  [string]$Installer = '', [string]$InstallDir = '', [string]$EvidenceDir = '', [string]$SnapshotName = '', [string]$SnapshotRoot = '', [switch]$NonInteractive
)
. (Join-Path $PSScriptRoot 'QA_COMMON.ps1')
$manifest = Read-QaManifest
$evidence = New-QaEvidenceDir $EvidenceDir

function Ask([string]$Prompt, [string]$Default = '') {
  if ($NonInteractive) { return $Default }
  $answer = Read-Host $Prompt
  if ([string]::IsNullOrWhiteSpace($answer)) { return $Default }
  return $answer.Trim()
}

function Invoke-Env {
  $os = Get-CimInstance Win32_OperatingSystem
  $defender = $null
  try { $mp = Get-MpComputerStatus -ErrorAction Stop; $defender = [ordered]@{ realTimeProtection = $mp.RealTimeProtectionEnabled; antivirusEnabled = $mp.AntivirusEnabled; signatureUpdated = [string]$mp.AntivirusSignatureLastUpdated } } catch { $defender = 'không đọc được (không sao)' }
  $smart = @{}
  foreach ($entry in @(@('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer', 'SmartScreenEnabled'), @('HKLM:\SOFTWARE\Policies\Microsoft\Windows\System', 'EnableSmartScreen'))) {
    try { $smart[$entry[1]] = [string](Get-ItemProperty -LiteralPath $entry[0] -Name $entry[1] -ErrorAction Stop).($entry[1]) } catch { $smart[$entry[1]] = 'không đặt' }
  }
  $uac = 'không đọc được'
  try { $uac = [string](Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -Name EnableLUA -ErrorAction Stop).EnableLUA } catch { }
  $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
  $drive = Get-PSDrive -Name ($env:SystemDrive.TrimEnd(':'))
  $info = [ordered]@{
    thoiGianUtc = (Get-Date).ToUniversalTime().ToString('o'); windows = $os.Caption; phienBanWindows = $os.Version; build = $os.BuildNumber; kienTruc = $os.OSArchitecture
    laWindowsDesktop = ($os.Caption -notmatch 'Server'); powershell = $PSVersionTable.PSVersion.ToString(); chayVoiQuyenQuanTri = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    defender = $defender; smartScreenCauHinh = $smart; uacEnableLUA = $uac; oDiaHeThongConTrongGB = [math]::Round($drive.Free / 1GB, 1)
    phienBanUngDungMongDoi = $manifest.version; commitNguon = $manifest.sourceCommit
  }
  Save-QaJson $info (Join-Path $evidence '00-moi-truong.json')
  Write-Host "Windows: $($os.Caption) ($($os.Version)); Desktop: $($info.laWindowsDesktop)" -ForegroundColor Cyan
  if (-not $info.laWindowsDesktop) { Write-Host 'Lưu ý: đây là Windows Server — kết quả không thay thế bằng chứng SmartScreen trên Windows Desktop.' -ForegroundColor Yellow }
}

function Invoke-InstallerCheck {
  $params = @{ EvidenceDir = $evidence }
  if ($Installer) { $params.Installer = $Installer }
  & (Join-Path $PSScriptRoot 'VERIFY_INSTALLER.ps1') @params
  if ($LASTEXITCODE -eq 2) { Write-Host 'Dừng: bộ cài không toàn vẹn.' -ForegroundColor Red; exit 2 }
}

function Invoke-SmartScreen {
  Write-Host ''
  Write-Host 'BƯỚC SMARTSCREEN (làm bằng tay, công cụ chỉ ghi nhận):' -ForegroundColor Cyan
  Write-Host ' 1) Nháy đúp bộ cài (hoặc chạy lại nếu đã tải về trình duyệt).'
  Write-Host ' 2) Nếu hiện "Windows protected your PC"/"Windows đã bảo vệ PC của bạn": chụp ảnh màn hình (Win+Shift+S) và lưu vào thư mục bằng chứng:'
  Write-Host "      $evidence"
  Write-Host ' 3) Đây là cảnh báo CHƯA CÓ UY TÍN/chưa ký số, không phải kết luận có mã độc. Bạn quyết định có tiếp tục ("More info" > "Run anyway") hay không. Công cụ KHÔNG tắt SmartScreen.'
  $seen = Ask 'SmartScreen có hiện cảnh báo không? (c = có, k = không)' 'k'
  $text = ''; $action = ''
  if ($seen -eq 'c') { $text = Ask 'Chép lại nội dung cảnh báo (nhà phát hành hiển thị là gì?)' ''; $action = Ask 'Bạn đã chọn gì? (tiep-tuc / dung)' '' }
  Save-QaJson ([ordered]@{ hienCanhBao = ($seen -eq 'c'); noiDung = $text; luaChon = $action; ghiChu = 'Ảnh chụp (nếu có) đặt trong thư mục bằng chứng.' }) (Join-Path $evidence '02-smartscreen.json')
}

function Invoke-PostInstall {
  $dir = Find-QaInstallDir $InstallDir
  if (-not $dir) { throw 'Không tìm thấy thư mục cài. Truyền -InstallDir "<thư mục cài>" (thư mục chứa resources\app.asar).' }
  $rows = @(); $allOk = $true
  foreach ($property in $manifest.payload.PSObject.Properties) {
    $relative = $property.Name -replace '/', '\'
    $path = Join-Path $dir $relative
    $exists = Test-Path -LiteralPath $path
    $actual = ''; if ($exists) { $actual = Get-QaSha256 $path }
    $match = ($exists -and $actual -eq ([string]$property.Value).ToLowerInvariant())
    if (-not $match) { $allOk = $false }
    $rows += [ordered]@{ tep = $property.Name; tonTai = $exists; sha256ThucTe = $actual; sha256MongDoi = $property.Value; khop = $match }
  }
  $mainExe = Get-ChildItem -LiteralPath $dir -Filter '*.exe' -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch '^(Uninstall|HAK-License)' } | Select-Object -First 1
  $version = ''; if ($mainExe) { $version = $mainExe.VersionInfo.ProductVersion }
  $data = Get-QaDataRoot
  $dataInfo = [ordered]@{ thuMucDuLieu = $data; tonTai = (Test-Path -LiteralPath $data) }
  if ($dataInfo.tonTai) { $lic = Get-ChildItem -LiteralPath $data -Recurse -Filter 'license.haklic' -ErrorAction SilentlyContinue | Select-Object -First 1; $dataInfo.coTepGiayPhep = [bool]$lic; if ($lic) { $dataInfo.kichThuocGiayPhep = $lic.Length } }
  Save-QaJson ([ordered]@{ thuMucCai = $dir; phienBanUngDung = $version; phienBanMongDoi = $manifest.version; tatCaTepKhopManifest = $allOk; cacTep = $rows; duLieu = $dataInfo }) (Join-Path $evidence '03-sau-cai-dat.json')
  foreach ($row in $rows) { Write-Host ("{0,-45} {1}" -f $row.tep, $(if ($row.khop) { 'KHỚP' } else { 'KHÔNG KHỚP' })) -ForegroundColor $(if ($row.khop) { 'Green' } else { 'Red' }) }
  Write-Host "Phiên bản ứng dụng: $version (mong đợi $($manifest.version))"
  if (-not $allOk) { Write-Host 'Có tệp không khớp manifest: bản đã cài KHÁC ứng viên.' -ForegroundColor Red; exit 3 }
}

function Invoke-Snapshot {
  if (-not $SnapshotName) { $SnapshotName = Ask 'Tên ảnh chụp dữ liệu (truoc hoặc sau nâng cấp/rollback)' 'truoc' }
  $root = $SnapshotRoot; if (-not $root) { $root = Get-QaDataRoot }
  if (-not (Test-Path -LiteralPath $root)) { throw "Chưa có thư mục dữ liệu: $root" }
  $skip = '\\(Cache|Code Cache|GPUCache|DawnGraphiteCache|DawnWebGPUCache|GrShaderCache|ShaderCache|Crashpad|blob_storage|Shared Dictionary|DIPS|Network|Session Storage|Local State)(\\|$)'
  $files = @()
  foreach ($file in Get-ChildItem -LiteralPath $root -Recurse -File -ErrorAction SilentlyContinue) {
    $relative = $file.FullName.Substring($root.Length).TrimStart('\')
    if (('\' + $relative) -match $skip -or $file.Name -in @('lockfile', 'DevToolsActivePort')) { continue }
    $sensitive = ($file.Name -match $script:QaForbiddenNames)
    $hash = ''; if (-not $sensitive) { try { $hash = Get-QaSha256 $file.FullName } catch { $hash = 'không đọc được' } }
    $files += [ordered]@{ tep = $relative; kichThuoc = $file.Length; sha256 = $hash; nhayCam = $sensitive }
  }
  # Tệp nhạy cảm (giấy phép, tài khoản…): chỉ ghi tồn tại + kích thước (không băm, không nội dung).
  Save-QaJson ([ordered]@{ ten = $SnapshotName; thoiGianUtc = (Get-Date).ToUniversalTime().ToString('o'); soTep = $files.Count; cacTep = $files }) (Join-Path $evidence ("04-anh-chup-$SnapshotName.json"))
  Write-Host "Đã chụp $($files.Count) tệp dữ liệu (chỉ tên, kích thước, SHA-256) vào 04-anh-chup-$SnapshotName.json"
}

function Invoke-Compare {
  $beforeFile = Join-Path $evidence '04-anh-chup-truoc.json'
  $afterName = Ask 'So với ảnh chụp nào? (sau = sau nâng cấp, rollback = sau rollback)' 'sau'
  $afterFile = Join-Path $evidence ("04-anh-chup-$afterName.json")
  if (-not (Test-Path -LiteralPath $beforeFile) -or -not (Test-Path -LiteralPath $afterFile)) { throw 'Thiếu ảnh chụp: chạy Snapshot "truoc" rồi "sau" (cùng thư mục bằng chứng).' }
  $a = Get-Content -LiteralPath $beforeFile -Raw -Encoding UTF8 | ConvertFrom-Json; $b = Get-Content -LiteralPath $afterFile -Raw -Encoding UTF8 | ConvertFrom-Json
  $mapA = @{}; foreach ($f in $a.cacTep) { $mapA[$f.tep] = $f }; $mapB = @{}; foreach ($f in $b.cacTep) { $mapB[$f.tep] = $f }
  $mat = @(); $doi = @(); $moi = @()
  foreach ($k in $mapA.Keys) { if (-not $mapB.ContainsKey($k)) { $mat += $k } elseif ($mapA[$k].sha256 -ne $mapB[$k].sha256 -or $mapA[$k].kichThuoc -ne $mapB[$k].kichThuoc) { $doi += $k } }
  foreach ($k in $mapB.Keys) { if (-not $mapA.ContainsKey($k)) { $moi += $k } }
  $giayPhepMat = @($mat | Where-Object { $_ -match 'license\.haklic$' })
  Save-QaJson ([ordered]@{ truoc = 'truoc'; sau = $afterName; matTep = $mat; doiNoiDung = $doi; tepMoi = $moi; giayPhepBiMat = ($giayPhepMat.Count -gt 0); ghiChu = 'Tệp đổi nội dung có thể hợp lệ (nhật ký, bộ nhớ đệm, thời gian). Người nghiệm thu đối chiếu: dữ liệu nghiệp vụ, tài khoản, giấy phép KHÔNG được mất.' }) (Join-Path $evidence ("05-so-sanh-truoc-$afterName.json"))
  Write-Host "Mất: $($mat.Count) | Đổi: $($doi.Count) | Mới: $($moi.Count) | Giấy phép bị mất: $($giayPhepMat.Count -gt 0)"
  if ($mat.Count -gt 0) { Write-Host 'Tệp bị mất:' -ForegroundColor Red; $mat | ForEach-Object { Write-Host "  $_" } }
}

function Invoke-Collect { & (Join-Path $PSScriptRoot 'COLLECT_EVIDENCE.ps1') -EvidenceDir $evidence }

function Show-Menu {
  Write-Host ''
  Write-Host "Thư mục bằng chứng: $evidence" -ForegroundColor Cyan
  Write-Host ' 1  Thông tin máy (Windows, Defender, SmartScreen, UAC)'
  Write-Host ' 2  Kiểm tra bộ cài (SHA-256, chữ ký) — làm TRƯỚC khi cài'
  Write-Host ' 3  Ghi nhận SmartScreen khi mở bộ cài'
  Write-Host ' 4  Sau khi cài: so tệp đã cài với ứng viên'
  Write-Host ' 5  Chụp dữ liệu (trước/sau nâng cấp, sau rollback)'
  Write-Host ' 6  So sánh ảnh chụp trước/sau'
  Write-Host ' 7  Đóng gói bằng chứng để gửi chủ sở hữu (không chứa giấy phép/khóa)'
  Write-Host ' 0  Thoát'
  Write-Host 'Thứ tự khuyến nghị và cách nhập giấy phép: đọc README_QA_VI.md / QA_CHECKLIST.html'
}

switch ($Phase) {
  'Env' { Invoke-Env } 'Installer' { Invoke-InstallerCheck } 'SmartScreen' { Invoke-SmartScreen } 'PostInstall' { Invoke-PostInstall }
  'Snapshot' { Invoke-Snapshot } 'Compare' { Invoke-Compare } 'Collect' { Invoke-Collect }
  default {
    Invoke-Env
    while ($true) {
      Show-Menu
      $choice = Ask 'Chọn' '0'
      try {
        switch ($choice) { '1' { Invoke-Env } '2' { Invoke-InstallerCheck } '3' { Invoke-SmartScreen } '4' { Invoke-PostInstall } '5' { $SnapshotName = ''; Invoke-Snapshot } '6' { Invoke-Compare } '7' { Invoke-Collect } '0' { exit 0 } default { Write-Host 'Lựa chọn không hợp lệ.' } }
      } catch { Write-Host ('LỖI: ' + $_.Exception.Message) -ForegroundColor Red }
      if ($NonInteractive) { break }
    }
  }
}
