# TC-28: cài NSIS (tương tác đã chạy ở bước trước; ở đây là SILENT /S) không để lộ mật khẩu, mã phản hồi, token hay khóa bí mật, và không vượt qua xác thực bắt buộc.
# Cách làm: đặt các giá trị CANARY (chuỗi ngẫu nhiên, nhận diện được) vào môi trường của bộ cài và mọi tiến trình con, rồi quét
#   stdout/stderr, dòng lệnh của mọi tiến trình trong lúc cài, tệp mới trong %TEMP% và %LOCALAPPDATA%, thư mục cài và nhật ký bộ cài.
# Có ĐỐI CHỨNG DƯƠNG: cùng bộ quét phải bắt được canary khi nó bị cố ý ghi vào tệp, dòng lệnh và stdout (chứng minh cơ chế phát hiện hoạt động).
# Không dùng khóa/mật khẩu thật: toàn bộ canary được sinh tại chỗ và bỏ đi.
param([Parameter(Mandatory)][string]$Installer)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI.' }
$rand = { -join ((1..24) | ForEach-Object { 'abcdefghijklmnopqrstuvwxyz0123456789'[(Get-Random -Maximum 36)] }) }
$canaries = [ordered]@{
  HAK_QA_LOGIN_PASSWORD = 'CANARY-PW-' + (& $rand)
  HAK_CANARY_TOKEN      = 'CANARY-TOKEN-' + (& $rand)
  HAK_CANARY_HAKA4      = 'HAKA4.CANARY' + (& $rand)
  HAK_CANARY_BACKUPKEY  = 'CANARY-BKKEY-' + (& $rand)
  HAK_CANARY_PRIVATE    = 'CANARY-PRIV-' + (& $rand)
}
$values = @($canaries.Values)
function Test-Bytes([byte[]]$bytes, [string]$needle) {
  foreach ($enc in @([Text.Encoding]::ASCII, [Text.Encoding]::Unicode)) {
    $n = $enc.GetBytes($needle)
    for ($i = 0; $i -le $bytes.Length - $n.Length; $i++) {
      if ($bytes[$i] -ne $n[0]) { continue }
      $ok = $true; for ($j = 1; $j -lt $n.Length; $j++) { if ($bytes[$i + $j] -ne $n[$j]) { $ok = $false; break } }
      if ($ok) { return $true }
    }
  }
  $false
}
function Find-InText([string]$text) { @($values | Where-Object { $text -and $text.Contains($_) }) }
function Find-InFiles([string[]]$files) {
  $hits = @()
  foreach ($file in $files) {
    try {
      $item = Get-Item -LiteralPath $file -Force -ErrorAction Stop
      if ($item.PSIsContainer -or $item.Length -eq 0 -or $item.Length -gt 80MB) { continue }
      $text = [Text.Encoding]::GetEncoding(28591).GetString([IO.File]::ReadAllBytes($file))
      $wide = [Text.Encoding]::Unicode.GetString([IO.File]::ReadAllBytes($file))
      foreach ($v in $values) { if ($text.Contains($v) -or $wide.Contains($v)) { $hits += "$file :: $($v.Substring(0, 12))…" } }
    } catch { }
  }
  $hits
}
function List-Files([string[]]$roots) { foreach ($r in $roots) { if (Test-Path $r) { Get-ChildItem $r -Recurse -File -Force -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName } } } }
$scanRoots = @($env:TEMP, (Join-Path $env:LOCALAPPDATA 'HAK'), (Join-Path $env:APPDATA 'HAK'))

# --- Đối chứng dương: bộ quét PHẢI bắt được canary ---
$probeDir = Join-Path $env:RUNNER_TEMP ('canary-probe-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory $probeDir | Out-Null
try {
  [IO.File]::WriteAllText((Join-Path $probeDir 'leak.log'), "mật khẩu=$($canaries.HAK_QA_LOGIN_PASSWORD)")
  [IO.File]::WriteAllBytes((Join-Path $probeDir 'leak16.bin'), [Text.Encoding]::Unicode.GetBytes($canaries.HAK_CANARY_TOKEN))
  if ((Find-InFiles @(Get-ChildItem $probeDir -File | ForEach-Object FullName)).Count -ne 2) { throw 'Đối chứng dương thất bại: bộ quét tệp không bắt được canary ASCII/UTF-16.' }
  $spy = Start-Process -FilePath cmd.exe -ArgumentList @('/c', 'ping', '-n', '4', '127.0.0.1', '>nul', "&rem $($canaries.HAK_CANARY_HAKA4)") -PassThru -WindowStyle Hidden
  Start-Sleep -Milliseconds 800
  $seen = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and (Find-InText $_.CommandLine).Count })
  try { $spy.Kill() } catch { }
  if ($seen.Count -lt 1) { throw 'Đối chứng dương thất bại: bộ quét dòng lệnh không bắt được canary.' }
  Write-Host 'Đối chứng dương đạt: bộ quét bắt được canary trong tệp (ASCII, UTF-16) và dòng lệnh.'
} finally { Remove-Item $probeDir -Recurse -Force -ErrorAction SilentlyContinue }

# --- Trạng thái trước ---
$licenseGlob = { @(Get-ChildItem (Join-Path $env:LOCALAPPDATA 'HAK') -Recurse -Filter 'license.haklic*' -File -Force -ErrorAction SilentlyContinue | Sort-Object FullName | ForEach-Object { $_.FullName + '|' + (Get-FileHash $_.FullName -Algorithm SHA256).Hash }) }
$licensesBefore = & $licenseGlob
$before = @(List-Files $scanRoots)
$installDir = Join-Path $env:RUNNER_TEMP ('canary-install-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$out = Join-Path $env:RUNNER_TEMP 'canary-setup-out.txt'; $err = Join-Path $env:RUNNER_TEMP 'canary-setup-err.txt'
foreach ($name in $canaries.Keys) { [Environment]::SetEnvironmentVariable($name, $canaries[$name], 'Process') }
$cmdlines = New-Object System.Collections.Generic.List[string]
try {
  $setup = Start-Process -FilePath $Installer -ArgumentList @('/S', "/D=$installDir") -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
  $deadline = (Get-Date).AddSeconds(240)
  while (-not $setup.HasExited -and (Get-Date) -lt $deadline) {
    foreach ($p in @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue)) { if ($p.CommandLine) { $cmdlines.Add($p.CommandLine) } }
    Start-Sleep -Milliseconds 150
  }
  if (-not $setup.HasExited) { try { $setup.Kill() } catch { }; throw 'Cài silent không kết thúc trong 240 giây.' }
  $setupCode = $setup.ExitCode
  Write-Host "Cài silent kết thúc với mã $setupCode"
} finally { foreach ($name in $canaries.Keys) { [Environment]::SetEnvironmentVariable($name, $null, 'Process') } }
Start-Sleep -Seconds 3
try {
  $fails = @()
  $stdout = ((Get-Content $out -Raw -ErrorAction SilentlyContinue) + (Get-Content $err -Raw -ErrorAction SilentlyContinue))
  $fails += @(Find-InText $stdout | ForEach-Object { "stdout/stderr :: $($_.Substring(0, 12))…" })
  $fails += @(Find-InText ($cmdlines -join "`n") | ForEach-Object { "dòng lệnh tiến trình :: $($_.Substring(0, 12))…" })
  $after = @(List-Files $scanRoots)
  $new = @($after | Where-Object { $before -notcontains $_ })
  $fails += Find-InFiles $new
  if (Test-Path $installDir) { $fails += Find-InFiles @(Get-ChildItem $installDir -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object { $_.Extension -notin '.exe', '.dll', '.pak', '.bin', '.dat' } | ForEach-Object FullName) }
  $logs = @(Get-ChildItem $env:TEMP -Recurse -Include '*.log', '*nsis*', '*setup*' -File -Force -ErrorAction SilentlyContinue | ForEach-Object FullName)
  $fails += Find-InFiles $logs
  Write-Host "Đã quét: $($cmdlines.Count) dòng lệnh, $($new.Count) tệp mới, $($logs.Count) nhật ký, thư mục cài."
  if ($fails.Count) { throw ("Rò rỉ canary: `n" + (($fails | Select-Object -Unique) -join "`n")) }
  # Không vượt xác thực bắt buộc: cài silent (không có người dùng, không có xác thực Windows tương tác) không được tạo/thay giấy phép hay kích hoạt.
  $licensesAfter = & $licenseGlob
  if (($licensesBefore -join ';') -ne ($licensesAfter -join ';')) { throw "Cài silent làm đổi giấy phép (bỏ qua kích hoạt/xác thực). Trước: $($licensesBefore -join ';') Sau: $($licensesAfter -join ';')" }
  Write-Host "PASS: cài silent không lộ canary (stdout/stderr, dòng lệnh, tệp tạm/dữ liệu, thư mục cài, nhật ký) và không đổi giấy phép; mã thoát $setupCode."
} finally {
  if (Test-Path $installDir) {
    $un = Get-ChildItem $installDir -Filter 'Uninstall*.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($un) { Start-Process -FilePath $un.FullName -ArgumentList @('/S') -Wait | Out-Null; Start-Sleep -Seconds 3 }
    Remove-Item $installDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
