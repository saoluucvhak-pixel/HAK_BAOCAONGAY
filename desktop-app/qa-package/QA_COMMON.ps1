# Hàm dùng chung cho bộ nghiệm thu Windows. Không gửi dữ liệu ra ngoài; không thay đổi cài đặt bảo mật của Windows.
$ErrorActionPreference = 'Stop'
function Get-QaSha256([string]$Path) { (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
function Save-QaJson($Object, [string]$Path) {
  $dir = Split-Path -Parent $Path
  if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force $dir | Out-Null }
  $json = $Object | ConvertTo-Json -Depth 8
  [IO.File]::WriteAllText($Path, $json, (New-Object Text.UTF8Encoding($false)))
}
function Read-QaManifest {
  $path = Join-Path $PSScriptRoot 'MANIFEST.sha256.json'
  if (-not (Test-Path -LiteralPath $path)) { throw 'Thiếu MANIFEST.sha256.json trong thư mục gói QA.' }
  return (Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json)
}
function New-QaEvidenceDir([string]$Requested) {
  if ($Requested) { $dir = $Requested } else { $dir = Join-Path $PSScriptRoot ('QA_EVIDENCE_' + (Get-Date -Format 'yyyyMMdd-HHmmss')) }
  New-Item -ItemType Directory -Force $dir | Out-Null
  return (Resolve-Path -LiteralPath $dir).Path
}
# Mẫu dữ liệu KHÔNG được xuất hiện trong bằng chứng: mã yêu cầu/phản hồi cấp phép, khóa riêng, token.
$script:QaForbiddenPatterns = @('HAK4\.[A-Za-z0-9_\-\.]{8,}', 'HAKA4\.[A-Za-z0-9_\-\.]{8,}', 'BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY', 'ghp_[A-Za-z0-9]{20,}', 'github_pat_[A-Za-z0-9_]{20,}', '"privateKey"\s*:')
$script:QaForbiddenNames = '\.haklic$|\.haksetup$|\.hakaccount$|\.key$|\.hakx$|\.pem$|\.pfx$'
function Test-QaForbiddenText([string]$Text) {
  foreach ($pattern in $script:QaForbiddenPatterns) { if ($Text -match $pattern) { return $pattern } }
  return $null
}
function Get-QaDataRoot { Join-Path $env:LOCALAPPDATA 'HAK\BaoCaoNgay' }
function Find-QaInstallDir([string]$Requested) {
  if ($Requested) { return (Resolve-Path -LiteralPath $Requested).Path }
  foreach ($hive in @('HKCU:', 'HKLM:')) {
    foreach ($sub in @('Software\Microsoft\Windows\CurrentVersion\Uninstall', 'Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall')) {
      $key = Join-Path $hive $sub
      if (-not (Test-Path -LiteralPath $key)) { continue }
      foreach ($item in Get-ChildItem -LiteralPath $key -ErrorAction SilentlyContinue) {
        $p = Get-ItemProperty -LiteralPath $item.PSPath -ErrorAction SilentlyContinue
        if ($p -and $p.DisplayName -like '*cáo ngày*' -and $p.InstallLocation -and (Test-Path -LiteralPath $p.InstallLocation)) { return $p.InstallLocation }
      }
    }
  }
  foreach ($candidate in @((Join-Path $env:LOCALAPPDATA 'Programs\baocaongay-desktop'), (Join-Path $env:LOCALAPPDATA 'Programs\Báo cáo ngày'))) { if (Test-Path -LiteralPath $candidate) { return $candidate } }
  return $null
}
