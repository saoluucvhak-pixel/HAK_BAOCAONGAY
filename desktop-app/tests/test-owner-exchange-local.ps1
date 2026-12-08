# P0-03/P0-04: kiểm thử kênh trao đổi RIÊNG (không qua GitHub) bằng dữ liệu QA vô hại. Mô phỏng chủ sở hữu bằng exchange-cli (cùng giao thức với hak-owner-exchange.html).
# Dương: phản hồi đúng phiên được nhận. Âm: sai nhãn, sai Run ID, hết hạn, bị sửa, dùng lại phản hồi cũ cho yêu cầu mới. Log và thư mục trao đổi không chứa dữ liệu nhạy cảm.
# KHÔNG phải kích hoạt production; mọi giá trị là tổng hợp, không phải giấy phép.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $here 'owner-exchange.ps1')
$cli = Join-Path $here 'exchange\exchange-cli.mjs'
$base = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { $env:TEMP }
$root = Join-Path $base ('hak-local-exchange-' + [guid]::NewGuid().ToString('N'))
$ownerDir = Join-Path $root 'owner'; $exchange = Join-Path $root 'exchange'
New-Item -ItemType Directory -Force $ownerDir, $exchange | Out-Null
$FAKE_REQUEST = 'HAK4.QA-SYNTHETIC-REQUEST-NOT-REAL'
$FAKE_RESPONSE = 'HAKA4.QA-SYNTHETIC-NOT-A-LICENSE'
$FAKE_SETUP = 'QA-SYNTHETIC-HAKSETUP-CONTENT'
$FAKE_SETUP_B64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($FAKE_SETUP))
$run = '777001'
function Invoke-QaCli { param([string[]]$A) $o = & node $cli @A 2>&1; if ($LASTEXITCODE) { throw ("cli $($A[0]): " + ($o -join ' ')) }; $o }

try {
  Invoke-QaCli @('keygen', '--dir', $ownerDir, '--name', 'owner') | Out-Null
  $ownerFp = @(Invoke-QaCli @('fingerprint', '--id', (Join-Path $ownerDir 'owner.id')))[0].Trim()

  # Mô phỏng chủ sở hữu: đọc fingerprint runner (ngoài kênh), mở yêu cầu, cấp phản hồi tổng hợp theo kịch bản.
  $ownerScript = {
    param($cli, $ownerDir, $exchange, $ownerFp, $label, $run, $mode, $respText, $savedPacket)
    $ErrorActionPreference = 'Stop'
    $deadline = (Get-Date).AddSeconds(90)
    $reqPacket = Join-Path $exchange "request-$label.hakx"; $fpFile = Join-Path $exchange "request-$label.fp"
    while (-not ((Test-Path $reqPacket) -and (Test-Path $fpFile)) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 300 }
    if (-not (Test-Path $reqPacket)) { throw 'chủ sở hữu mô phỏng: không thấy gói yêu cầu' }
    Start-Sleep -Milliseconds 500
    $runnerFp = (Get-Content $fpFile -Raw).Trim()
    $ledger = Join-Path $ownerDir "owner-$label.ledger"; $decoded = Join-Path $ownerDir "req-$label.dec"; $meta = Join-Path $ownerDir "owner-$label.meta.json"
    $purpose = 'qa-upgrade-2.7.0-to-2.7.1'
    & node $cli open-request --key (Join-Path $ownerDir 'owner.key') --expect-fp $ownerFp --expect-sender-fp $runnerFp --ledger $ledger --in $reqPacket --out $decoded --meta-out $meta `
      --product com.hakgroup.baocaongay --run $run --attempt 1 --session $label --purpose $purpose | Out-Null
    if ($LASTEXITCODE) { throw 'chủ sở hữu mô phỏng: mở yêu cầu thất bại' }
    $plain = Join-Path $ownerDir "resp-$label.txt"; [IO.File]::WriteAllText($plain, $respText)
    $out = Join-Path $exchange "response-$label.hakx"; $staging = Join-Path $ownerDir "staging-$label.hakx"
    if ($mode -eq 'replay') { Copy-Item -LiteralPath $savedPacket -Destination $out -Force; return }
    $m = Get-Content $meta -Raw | ConvertFrom-Json
    if ($mode -eq 'wrong-run') { $m.runId = 'run-khac' }
    if ($mode -eq 'wrong-label') { $m.sessionId = 'nhan-khac' }
    $m | ConvertTo-Json -Compress | Set-Content -LiteralPath $meta -Encoding utf8
    $ttl = if ($mode -eq 'expired') { '1' } else { '300' }
    & node $cli seal-response --key (Join-Path $ownerDir 'owner.key') --meta $meta --expect-fp $runnerFp --in $plain --out $staging --ttl $ttl | Out-Null
    if ($LASTEXITCODE) { throw 'chủ sở hữu mô phỏng: seal-response thất bại' }
    if ($mode -eq 'expired') { Start-Sleep -Seconds 4 }
    if ($mode -eq 'tamper') {
      $text = [IO.File]::ReadAllText($staging); $i = [Math]::Floor($text.Length / 2)
      $swap = if ($text[$i] -eq 'A') { 'B' } else { 'A' }
      [IO.File]::WriteAllText($staging, $text.Substring(0, $i) + $swap + $text.Substring($i + 1))
    }
    Move-Item -LiteralPath $staging -Destination $out -Force
  }

  function Invoke-Round {
    param([string]$Label, [string]$Mode, [double]$Wait, [string]$Saved = '')
    $respText = $FAKE_RESPONSE + "`n" + $FAKE_SETUP_B64 + "`n"
    $job = Start-Job -ScriptBlock $ownerScript -ArgumentList $cli, $ownerDir, $exchange, $ownerFp, $Label, $run, $Mode, $respText, $Saved
    $dir = Join-Path $root ("runner-$Label")
    $threw = $null; $result = $null
    $captured = & {
      try { $script:r = Get-LocalApproval -Request $FAKE_REQUEST -Label $Label -Run $run -Dir $dir -ExchangeDir $exchange -OwnerIdFile (Join-Path $ownerDir 'owner.id') -ExpectOwnerFp $ownerFp -WaitMinutes $Wait -PollSeconds 1 }
      catch { $script:t = $_.Exception.Message }
    } *>&1
    $script:lastResult = $script:r; $script:lastThrow = $script:t; $script:r = $null; $script:t = $null
    $text = ($captured | ForEach-Object { "$_" }) -join "`n"
    Wait-Job $job -Timeout 120 | Out-Null
    $jobOut = Receive-Job $job -ErrorAction SilentlyContinue 2>&1 | Out-String
    Remove-Job $job -Force
    return [pscustomobject]@{ Text = $text; Dir = $dir; JobOut = $jobOut }
  }
  function Assert-NoSecrets { param([string]$Text, [string]$Where)
    foreach ($secret in @($FAKE_REQUEST, $FAKE_RESPONSE, $FAKE_SETUP_B64, $FAKE_SETUP)) { if ($Text.Contains($secret)) { throw "$Where chứa dữ liệu nhạy cảm tổng hợp: $secret" } } }

  # 1) Dương
  $script:lastResult = $null; $script:lastThrow = $null
  $round = Invoke-Round -Label 'cai-nen' -Mode 'ok' -Wait 2
  if ($script:lastThrow) { throw "Ca dương thất bại: $($script:lastThrow)`n$($round.Text)`n$($round.JobOut)" }
  if ($script:lastResult.Response -ne $FAKE_RESPONSE) { throw 'Ca dương: HAKA4 nhận về sai.' }
  if ([Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($script:lastResult.SetupFile)) -ne $FAKE_SETUP) { throw 'Ca dương: nội dung .haksetup nhận về sai.' }
  Assert-NoSecrets -Text $round.Text -Where 'Log ca dương'
  $packet = [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes((Join-Path $exchange 'request-cai-nen.hakx')))
  Assert-NoSecrets -Text $packet -Where 'Gói yêu cầu (phải được mã hóa)'
  $savedOk = Join-Path $root 'saved-ok.hakx'; Copy-Item -LiteralPath (Join-Path $exchange 'response-cai-nen.hakx') -Destination $savedOk -ErrorAction SilentlyContinue
  if ($round.Dir -and (Test-Path (Join-Path $round.Dir 'runner.key'))) { throw 'Khóa runner còn sót sau phiên.' }
  Write-Host 'PASS: kênh riêng — ca dương (phản hồi đúng phiên được nhận; gói yêu cầu mã hóa; log sạch; khóa runner đã xóa).'

  # 2) Âm: mỗi ca phải KHÔNG được chấp nhận
  foreach ($case in @(@('wrong-run', 'sai Run ID'), @('wrong-label', 'sai nhãn/phiên'), @('tamper', 'gói bị sửa'), @('expired', 'phản hồi hết hạn'))) {
    $script:lastResult = $null; $script:lastThrow = $null
    $label = 'am-' + $case[0]
    $round = Invoke-Round -Label $label -Mode $case[0] -Wait 0.2
    if ($script:lastResult) { throw "Ca âm '$($case[1])' bị chấp nhận (sai)." }
    if (-not ($script:lastThrow -match 'hết')) { throw "Ca âm '$($case[1])' phải kết thúc bằng hết thời gian chờ, thực tế: $($script:lastThrow)" }
    if (-not ($round.Text -match 'Từ chối gói phản hồi')) { throw "Ca âm '$($case[1])': không thấy ghi nhận từ chối.`n$($round.Text)" }
    Assert-NoSecrets -Text $round.Text -Where "Log ca âm '$($case[1])'"
    Write-Host "PASS: kênh riêng — ca âm: $($case[1]) bị từ chối."
  }
  # Dùng lại phản hồi cũ cho yêu cầu mới (ref khác)
  if (Test-Path $savedOk) {
    $script:lastResult = $null; $script:lastThrow = $null
    $round = Invoke-Round -Label 'am-replay' -Mode 'replay' -Wait 0.2 -Saved $savedOk
    if ($script:lastResult) { throw 'Ca âm dùng lại phản hồi cũ bị chấp nhận (sai).' }
    Assert-NoSecrets -Text $round.Text -Where 'Log ca dùng lại'
    Write-Host 'PASS: kênh riêng — ca âm: dùng lại phản hồi cũ cho yêu cầu mới bị từ chối.'
  } else { Write-Host 'Bỏ qua ca dùng lại: không còn gói phản hồi ca dương (đã được runner xóa) — ca được Node kiểm riêng (test-exchange.mjs).' }


  # 4) Chế độ IssueSealed: chỉ GÓI MÃ HÓA đi qua "Issue" (giả lập bằng tệp, không gọi GitHub thật). Dương + âm; Issue/log không chứa mã dạng rõ.
  $store = Join-Path $root 'issue-store.json'; Set-Content -LiteralPath $store -Value '[]'
  $env:GITHUB_REPOSITORY = 'test/test'; $env:HAK_TEST_STORE = $store
  function gh {
    $a = @($args)
    $store = $env:HAK_TEST_STORE
    $items = @(Get-Content -LiteralPath $store -Raw | ConvertFrom-Json)
    if ($a -contains 'POST') {
      $body = $a[[array]::IndexOf($a, '-f') + 1] -replace '^body=', ''
      $items += [pscustomobject]@{ body = $body }
      ConvertTo-Json -InputObject @($items) -Depth 4 | Set-Content -LiteralPath $store
      $global:LASTEXITCODE = 0; return
    }
    $jq = [string]($a | Where-Object { ([string]$_).StartsWith('.[]') } | Select-Object -First 1)
    if ($jq -match 'startswith\("([^"]*)"\)') { $prefix = $Matches[1]; foreach ($item in $items) { if ($item.body.StartsWith($prefix)) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($item.body)) } } }
    $global:LASTEXITCODE = 0
  }
  $sealedOwner = {
    param($cli, $ownerDir, $store, $ownerFp, $label, $run, $mode)
    $ErrorActionPreference = 'Stop'
    $deadline = (Get-Date).AddSeconds(90); $req = $null
    while (-not $req -and (Get-Date) -lt $deadline) {
      $items = @(Get-Content -LiteralPath $store -Raw | ConvertFrom-Json)
      $req = $items | Where-Object { $_.body.StartsWith("HAK-SEALED-REQ|$run|$label|") } | Select-Object -First 1
      if (-not $req) { Start-Sleep -Milliseconds 400 }
    }
    if (-not $req) { throw 'chủ sở hữu mô phỏng: không thấy gói yêu cầu trên Issue giả lập' }
    $head, $packet = ($req.body -split "`n", 2); $runnerFp = ($head -split '\|')[3].Trim()
    $reqFile = Join-Path $ownerDir "sealed-req-$label.hakx"; [IO.File]::WriteAllText($reqFile, $packet.Trim())
    $dec = Join-Path $ownerDir "sealed-req-$label.dec"; $meta = Join-Path $ownerDir "sealed-owner-$label.meta.json"
    & node $cli open-request --key (Join-Path $ownerDir 'owner.key') --expect-fp $ownerFp --expect-sender-fp $runnerFp --ledger (Join-Path $ownerDir "sealed-$label.ledger") --in $reqFile --out $dec --meta-out $meta `
      --product com.hakgroup.baocaongay --run $run --attempt 1 --session $label --purpose qa-upgrade-2.7.0-to-2.7.1 | Out-Null
    if ($LASTEXITCODE) { throw 'chủ sở hữu mô phỏng: mở yêu cầu thất bại' }
    $plain = Join-Path $ownerDir "sealed-resp-$label.txt"; [IO.File]::WriteAllText($plain, "HAKA4.QA-SYNTHETIC-NOT-A-LICENSE`n" + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('QA-SYNTHETIC-HAKSETUP-CONTENT')) + "`n")
    $m = Get-Content $meta -Raw | ConvertFrom-Json
    if ($mode -eq 'wrong-run') { $m.runId = 'run-khac' }
    $m | ConvertTo-Json -Compress | Set-Content -LiteralPath $meta -Encoding utf8
    $out = Join-Path $ownerDir "sealed-resp-$label.hakx"
    & node $cli seal-response --key (Join-Path $ownerDir 'owner.key') --meta $meta --expect-fp $runnerFp --in $plain --out $out --ttl 300 | Out-Null
    if ($LASTEXITCODE) { throw 'chủ sở hữu mô phỏng: seal-response thất bại' }
    $items = @(Get-Content -LiteralPath $store -Raw | ConvertFrom-Json)
    $items += [pscustomobject]@{ body = "HAK-SEALED-RESP|$run|$label`n" + [IO.File]::ReadAllText($out).Trim() + "`n`n---`n_Generated by [Claude Code](https://claude.ai/code)_`n" }   # chân trang tự thêm: runner phải bỏ qua
    ConvertTo-Json -InputObject @($items) -Depth 4 | Set-Content -LiteralPath $store
  }
  foreach ($case in @(@('ok', 'ca dương'), @('wrong-run', 'ca âm: phản hồi sai Run ID'))) {
    $label = 'sealed-' + $case[0]
    $job = Start-Job -ScriptBlock $sealedOwner -ArgumentList $cli, $ownerDir, $store, $ownerFp, $label, $run, $case[0]
    $dir = Join-Path $root ("runner-$label"); $script:r = $null; $script:t = $null
    $captured = & {
      try { $script:r = Get-LocalApproval -Request $FAKE_REQUEST -Label $label -Run $run -Dir $dir -ExchangeDir $exchange -OwnerIdFile (Join-Path $ownerDir 'owner.id') -ExpectOwnerFp $ownerFp -WaitMinutes $(if ($case[0] -eq 'ok') { 2 } else { 0.4 }) -PollSeconds 1 -Transport IssueSealed -Issue '36' }
      catch { $script:t = $_.Exception.Message }
    } *>&1
    Wait-Job $job -Timeout 120 | Out-Null; $jobOut = Receive-Job $job -ErrorAction SilentlyContinue 2>&1 | Out-String; Remove-Job $job -Force
    $text = ($captured | ForEach-Object { "$_" }) -join "`n"
    Assert-NoSecrets -Text $text -Where "Log IssueSealed ($label)"
    if ($case[0] -eq 'ok') {
      if ($script:t) { throw "IssueSealed ca dương thất bại: $($script:t)`n$text`n$jobOut" }
      if ($script:r.Response -ne $FAKE_RESPONSE) { throw 'IssueSealed ca dương: HAKA4 sai.' }
    } else {
      if ($script:r) { throw 'IssueSealed ca âm (sai Run ID) bị chấp nhận (sai).' }
      if (-not ($text -match 'Từ chối gói phản hồi')) { throw "IssueSealed ca âm: không thấy ghi nhận từ chối.`n$text" }
    }
    Write-Host "PASS: kênh IssueSealed — $($case[1])."
  }
  $storeText = Get-Content -LiteralPath $store -Raw
  Assert-NoSecrets -Text $storeText -Where 'Issue giả lập (chỉ được chứa gói mã hóa)'
  Write-Host 'PASS: nội dung đăng lên Issue (giả lập) không chứa HAK4/HAKA4/.haksetup dạng rõ.'

  # 3) Thư mục trao đổi không chứa khóa riêng/bản rõ
  foreach ($file in Get-ChildItem -LiteralPath $exchange -File) { if ($file.Extension -notin @('.hakx', '.fp')) { throw "Thư mục trao đổi có tệp lạ: $($file.Name)" } }
  Write-Host 'PASS: thư mục trao đổi chỉ chứa gói mã hóa và fingerprint công khai.'
} finally { Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue }
exit 0
