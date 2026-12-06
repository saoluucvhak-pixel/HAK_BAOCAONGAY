# Ca BKX-Q (vai trò admin/entry/view và A→B) trên bản đóng gói QA: khởi chạy robot UI Automation nền (bk-robot.ps1) rồi chạy test-backup-key-roles.mjs.
# Bản QA thay hộp thoại Windows Security bằng HAK_QA_INSTALL_AUTH nên robot không cần mật khẩu Windows (HAK_CRED_PW chỉ là giá trị giữ chỗ ngẫu nhiên).
param([Parameter(Mandatory)][string]$OutDir, [Parameter(Mandatory)][string]$SourceSha, [int]$MaxMinutes = 25)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI.' }
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = (Resolve-Path (Join-Path $here '..\..')).Path
$work = Join-Path $env:RUNNER_TEMP ('hak-bkxq-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $work | Out-Null
New-Item -ItemType Directory -Force $OutDir | Out-Null
$control = Join-Path $work 'robot-control.json'; $events = Join-Path $work 'robot-events.jsonl'; $stop = Join-Path $work 'robot-stop.flag'
New-Item -ItemType File -Force $events | Out-Null
$env:HAK_CRED_PW = 'giu-cho-' + [guid]::NewGuid().ToString('N')
$appDir = Join-Path $repoRoot 'desktop-app\release\win-unpacked'
$robot = Start-Process -FilePath 'pwsh' -ArgumentList @('-NoProfile', '-File', (Join-Path $here 'bk-robot.ps1'), '-Control', $control, '-Events', $events, '-StopFile', $stop, '-AppDir', ('"' + $appDir + '"')) `
  -PassThru -RedirectStandardOutput (Join-Path $work 'robot.log') -RedirectStandardError (Join-Path $work 'robot.err')
Remove-Item Env:HAK_CRED_PW -ErrorAction SilentlyContinue
$exitCode = 1
try {
  Start-Sleep -Seconds 2
  if ($robot.HasExited) { throw 'Robot UIA thoát ngay: ' + ((Get-Content (Join-Path $work 'robot.err') -ErrorAction SilentlyContinue) -join ' | ') }
  $nodeArgs = @((Join-Path $here 'test-backup-key-roles.mjs'), '--out', $OutDir, '--control', $control, '--events', $events, '--source-sha', $SourceSha) | ForEach-Object { '"' + $_ + '"' }
  $node = Start-Process -FilePath 'node' -ArgumentList $nodeArgs -PassThru -NoNewWindow -WorkingDirectory $repoRoot
  $deadline = (Get-Date).AddMinutes($MaxMinutes)
  while (-not $node.WaitForExit(30000)) {
    Write-Host '[bkx-q ps] nhịp tim: node vẫn chạy'
    if ((Get-Date) -gt $deadline) { Stop-Process -Id $node.Id -Force -ErrorAction SilentlyContinue; Write-Host "[bkx-q ps] QUÁ HẠN $MaxMinutes phút"; break }
  }
  $exitCode = if ($node.HasExited) { $node.ExitCode } else { 1 }
} finally {
  Set-Content -LiteralPath $stop -Value 'stop' -ErrorAction SilentlyContinue
  if ($robot -and -not $robot.WaitForExit(10000)) { Stop-Process -Id $robot.Id -Force -ErrorAction SilentlyContinue }
  foreach ($name in @('robot.log', 'robot.err', 'robot-events.jsonl')) { if (Test-Path (Join-Path $work $name)) { Copy-Item (Join-Path $work $name) $OutDir -Force } }
  if (Test-Path (Join-Path $work 'robot.log')) { Write-Host '----- robot.log -----'; Get-Content (Join-Path $work 'robot.log') -ErrorAction SilentlyContinue | Out-Host }
  Get-Process -Name 'HAK-License*' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}
if ($exitCode -ne 0) { throw "Ca BKX-Q không đạt (mã $exitCode). Xem ket-qua-bkx-q.json trong $OutDir." }
Write-Host 'PASS: mọi ca BKX-Q đạt.'
