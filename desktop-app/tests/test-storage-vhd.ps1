# Rà soát nhóm A (docs/evidence/audit-A.md) — TC-18/TC-19 trên Ổ ĐĨA THẬT của runner Windows: hai ổ VHD NTFS nhỏ (diskpart, runner có quyền quản trị).
#  1) TC-19: test-storage-real-enospc.js chạy trên hai ổ NTFS nhỏ, LẤP ĐẦY đến ERROR_DISK_FULL (ENOSPC) thật rồi thử sao lưu và tạo hồ sơ công ty.
#  2) TC-18: test-storage-drive-removal.js — tạo hồ sơ trên ổ VHD, THÁO ổ (detach vdisk) khi ứng dụng vắng mặt, kiểm DATA_DIR_MISSING/không tạo dữ liệu trắng,
#     GẮN lại ổ và kiểm dữ liệu nguyên từng byte.
# Chạy trên CI: ./desktop-app/tests/test-storage-vhd.ps1   (cần PowerShell 7 + node + quyền Administrator). Không dùng dữ liệu thật; mọi dữ liệu là dữ liệu giả.
param([string]$Work = (Join-Path $env:RUNNER_TEMP 'hak-vhd'))
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
New-Item -ItemType Directory $Work -Force | Out-Null

function Invoke-DiskPart([string]$Script) {
  $file = Join-Path $Work ('dp-' + [guid]::NewGuid().ToString('N') + '.txt')
  Set-Content -Path $file -Value $Script -Encoding ASCII
  $out = (& diskpart.exe /s $file 2>&1 | Out-String)
  if ($LASTEXITCODE -ne 0 -or $out -match 'DiskPart has encountered an error') { throw "diskpart lỗi (mã $LASTEXITCODE): $out" }
  return $out
}
function Wait-Drive([string]$Letter, [bool]$Present, [int]$Seconds = 30) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) { if ((Test-Path "${Letter}:\") -eq $Present) { return } Start-Sleep -Milliseconds 500 }
  throw "Ổ ${Letter}: không $(if ($Present) { 'xuất hiện' } else { 'biến mất' }) sau $Seconds giây."
}
function New-SmallVolume([string]$Name, [string]$Letter, [int]$Megabytes) {
  if (Test-Path "${Letter}:\") { throw "Ký tự ổ ${Letter}: đã được dùng." }
  $vhd = Join-Path $Work "$Name.vhd"
  Invoke-DiskPart ("create vdisk file=`"$vhd`" maximum=$Megabytes type=fixed`nselect vdisk file=`"$vhd`"`nattach vdisk`ncreate partition primary`nformat fs=ntfs quick label=$Name`nassign letter=$Letter") | Out-Null
  Wait-Drive $Letter $true
  return [pscustomobject]@{ Vhd = $vhd; Letter = $Letter }
}
function Remove-Volume($Volume) {
  for ($attempt = 1; $attempt -le 5; $attempt++) {
    try { Invoke-DiskPart "select vdisk file=`"$($Volume.Vhd)`"`ndetach vdisk" | Out-Null; break } catch { if ($attempt -eq 5) { Write-Host "Cảnh báo: không tháo được $($Volume.Vhd): $_" } else { Start-Sleep -Seconds 2 } }
  }
}
function Invoke-Node([string[]]$Arguments, [hashtable]$Environment = @{}) {
  foreach ($key in $Environment.Keys) { Set-Item -Path "Env:$key" -Value $Environment[$key] }
  try {
    & node @Arguments
    if ($LASTEXITCODE -ne 0) { throw "node $($Arguments -join ' ') thoát mã $LASTEXITCODE" }
  } finally { foreach ($key in $Environment.Keys) { Remove-Item -Path "Env:$key" -ErrorAction SilentlyContinue } }
}

$volumes = @()
try {
  $used = (Get-PSDrive -PSProvider FileSystem).Name
  $free = @('Y', 'X', 'W', 'V', 'U') | Where-Object { $used -notcontains $_ }
  if ($free.Count -lt 2) { throw 'Không đủ ký tự ổ trống để tạo hai ổ thử.' }
  $one = New-SmallVolume 'HAKSMALL1' $free[0] 64; $volumes += $one
  $two = New-SmallVolume 'HAKSMALL2' $free[1] 64; $volumes += $two

  # ---- TC-19: đĩa đầy thật trên NTFS ----
  Invoke-Node @((Join-Path $here 'test-storage-real-enospc.js')) @{ HAK_REQUIRE_REAL_ENOSPC = '1'; HAK_SMALL_VOLUMES = "$($one.Letter):\;$($two.Letter):\" }
  Write-Host 'PASS: TC-19 trên NTFS — đĩa đầy thật (ERROR_DISK_FULL): sao lưu và tạo hồ sơ thất bại rõ ràng, giữ nguyên nguồn.'

  # ---- TC-18: tháo ổ thật ----
  $state = Join-Path $Work 'state'
  Remove-Item -Recurse -Force $state -ErrorAction SilentlyContinue
  New-Item -ItemType Directory $state | Out-Null
  $root = "$($one.Letter):\"
  Invoke-Node @((Join-Path $here 'test-storage-drive-removal.js'), 'prepare', $root, $state)
  Remove-Volume $one
  Wait-Drive $one.Letter $false
  Invoke-Node @((Join-Path $here 'test-storage-drive-removal.js'), 'missing', $root, $state)
  Invoke-DiskPart "select vdisk file=`"$($one.Vhd)`"`nattach vdisk" | Out-Null
  try { Wait-Drive $one.Letter $true 20 } catch {
    # Ký tự ổ không tự quay lại: gán lại cho phân vùng đầu tiên.
    Invoke-DiskPart "select vdisk file=`"$($one.Vhd)`"`nselect partition 1`nassign letter=$($one.Letter)" | Out-Null
    Wait-Drive $one.Letter $true
  }
  Invoke-Node @((Join-Path $here 'test-storage-drive-removal.js'), 'back', $root, $state)
  Write-Host 'PASS: TC-18 trên ổ VHD NTFS — tháo ổ thật: DATA_DIR_MISSING, không tạo dữ liệu trắng; gắn lại: dữ liệu nguyên từng byte.'
} finally {
  foreach ($volume in $volumes) { Remove-Volume $volume; Remove-Item -Force $volume.Vhd -ErrorAction SilentlyContinue }
}
