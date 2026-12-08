# Đóng gói thư mục bằng chứng thành .zip để bạn gửi chủ sở hữu/KCS qua kênh riêng. KHÔNG tự gửi. Từ chối nếu phát hiện mã cấp phép, khóa hoặc token trong tệp văn bản.
param([Parameter(Mandatory)][string]$EvidenceDir)
. (Join-Path $PSScriptRoot 'QA_COMMON.ps1')
$dir = (Resolve-Path -LiteralPath $EvidenceDir).Path
$violations = @(); $include = @()
foreach ($file in Get-ChildItem -LiteralPath $dir -Recurse -File) {
  if ($file.Name -match $script:QaForbiddenNames) { $violations += "tên tệp nhạy cảm: $($file.Name)"; continue }
  if ($file.Extension -in @('.json', '.txt', '.md', '.log', '.csv', '.html')) {
    $text = [IO.File]::ReadAllText($file.FullName)
    $hit = Test-QaForbiddenText $text
    if ($hit) { $violations += "$($file.Name): chứa mẫu cấm ($hit)"; continue }
  }
  $include += $file.FullName
}
if ($violations.Count -gt 0) {
  Write-Host 'TỪ CHỐI đóng gói: phát hiện dữ liệu nhạy cảm trong thư mục bằng chứng. Hãy xóa các tệp sau rồi chạy lại:' -ForegroundColor Red
  $violations | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
  exit 4
}
$zip = $dir + '.zip'
if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force }
$stage = Join-Path ([IO.Path]::GetTempPath()) ('hakqa-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force $stage | Out-Null
try {
  foreach ($path in $include) { $relative = $path.Substring($dir.Length).TrimStart('\'); $target = Join-Path $stage $relative; New-Item -ItemType Directory -Force (Split-Path -Parent $target) | Out-Null; Copy-Item -LiteralPath $path -Destination $target }
  Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -Force
} finally { Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue }
Write-Host "Đã tạo: $zip" -ForegroundColor Green
Write-Host "SHA-256: $(Get-QaSha256 $zip)"
Write-Host 'Gửi tệp .zip này cho chủ sở hữu qua kênh riêng (KHÔNG đăng lên GitHub công khai). Bộ công cụ không tự gửi gì.'
exit 0
