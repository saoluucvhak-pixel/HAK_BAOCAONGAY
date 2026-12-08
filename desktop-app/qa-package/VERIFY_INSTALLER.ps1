# Kiểm tra TÍNH TOÀN VẸN bộ cài (SHA-256 so với manifest), chữ ký Authenticode, dấu tải về (Mark-of-the-Web). Không cài gì, không gửi gì.
# Phân biệt: (1) toàn vẹn  (2) chữ ký Authenticode  (3) uy tín SmartScreen (không đo được bằng script; xem QA_CHECKLIST)  (4) mã độc (Defender, nếu bạn quét)  (5) khả năng cài/chạy.
param([string]$Installer = '', [string]$EvidenceDir = '')
. (Join-Path $PSScriptRoot 'QA_COMMON.ps1')
$manifest = Read-QaManifest
if (-not $Installer) {
  $found = @(Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*Setup*.exe' -ErrorAction SilentlyContinue)
  if ($found.Count -ne 1) { throw "Hãy đặt ĐÚNG MỘT bộ cài (*Setup*.exe) cạnh VERIFY_INSTALLER.ps1 hoặc truyền -Installer. Thấy $($found.Count) tệp. Tải bộ cài theo README_QA_VI.md." }
  $Installer = $found[0].FullName
}
if (-not (Test-Path -LiteralPath $Installer)) { throw "Không thấy bộ cài: $Installer" }
$actual = Get-QaSha256 $Installer
$expected = ([string]$manifest.installer.sha256).ToLowerInvariant()
$signature = Get-AuthenticodeSignature -LiteralPath $Installer
$zone = $null
try { $zone = Get-Content -LiteralPath $Installer -Stream Zone.Identifier -ErrorAction Stop | Out-String } catch { $zone = $null }
$result = [ordered]@{
  tep = (Split-Path -Leaf $Installer)
  kichThuoc = (Get-Item -LiteralPath $Installer).Length
  sha256ThucTe = $actual
  sha256MongDoi = $expected
  toanVen = ($actual -eq $expected)
  authenticode = [string]$signature.Status
  authenticodeNguoiKy = $(if ($signature.SignerCertificate) { $signature.SignerCertificate.Subject } else { '' })
  daTaiTuInternet_MarkOfTheWeb = [bool]$zone
  phienBan = $manifest.version
  commitNguon = $manifest.sourceCommit
  luuY = 'Authenticode NotSigned nghĩa là bộ cài chưa có chữ ký số nhà phát hành; đây KHÔNG phải kết luận có mã độc. SmartScreen có thể cảnh báo vì chưa có uy tín. Tính toàn vẹn được xác định bằng SHA-256 khớp manifest.'
}
if ($EvidenceDir) { Save-QaJson $result (Join-Path $EvidenceDir '01-installer.json') }
Write-Host ''
Write-Host "Bộ cài        : $($result.tep)"
Write-Host "SHA-256 thực tế: $actual"
Write-Host "SHA-256 mong đợi: $expected"
if ($result.toanVen) { Write-Host 'TOÀN VẸN: ĐẠT (khớp manifest).' -ForegroundColor Green } else { Write-Host 'TOÀN VẸN: KHÔNG ĐẠT. Dừng, không cài bộ cài này. Tải lại từ nguồn chính thức.' -ForegroundColor Red }
Write-Host "Authenticode  : $($result.authenticode)"
Write-Host "Dấu tải về    : $(if ($result.daTaiTuInternet_MarkOfTheWeb) { 'có (Windows có thể hiện SmartScreen khi mở)' } else { 'không' })"
if (-not $result.toanVen) { exit 2 }
exit 0
