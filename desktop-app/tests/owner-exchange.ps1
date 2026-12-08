# Trao đổi giấy phép với CHỦ SỞ HỮU qua bình luận Issue (đã được đồng ý cho mã một lần đi qua GitHub Actions ở lần nghiệm thu này):
#   runner đăng:   HAK-REQ|<mã lượt chạy>|<nhãn>|<yêu cầu HAK4…>
#   chủ sở hữu trả: HAK-RESP|<mã lượt chạy>|<nhãn>|<phản hồi HAKA4…>|<base64 của tệp .haksetup>
# Chỉ chạy trên runner CI, cần GH_TOKEN có quyền issues: write. Dùng: . ./owner-exchange.ps1
function Get-OwnerApproval {
  param(
    [Parameter(Mandatory)][string]$Request, [Parameter(Mandatory)][string]$Label, [Parameter(Mandatory)][string]$Run,
    [Parameter(Mandatory)][string]$Issue, [Parameter(Mandatory)][string]$Dir, [int]$WaitMinutes = 50
  )
  if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI.' }
  New-Item -ItemType Directory -Force $Dir | Out-Null
  $since = (Get-Date).ToUniversalTime().AddMinutes(-1).ToString('yyyy-MM-ddTHH:mm:ssZ')
  Write-Host "::notice title=HAK-REQ $Label::$Request"
  gh api -X POST "repos/$env:GITHUB_REPOSITORY/issues/$Issue/comments" -f body="HAK-REQ|$Run|$Label|$Request" | Out-Null
  if ($LASTEXITCODE) { throw "${Label}: không đăng được yêu cầu lên Issue #$Issue." }
  $prefix = "HAK-RESP|$Run|$Label|"
  $deadline = (Get-Date).AddMinutes($WaitMinutes)
  while ((Get-Date) -lt $deadline) {
    $found = gh api "repos/$env:GITHUB_REPOSITORY/issues/$Issue/comments?per_page=100&since=$since" --jq ".[] | select(.body | startswith(`"$prefix`")) | .body" 2>$null | Select-Object -First 1
    if ($found) {
      $parts = $found.Trim() -split '\|'
      if ($parts.Count -ge 5 -and $parts[3].Trim().Length -gt 0 -and $parts[4].Trim().Length -gt 0) {
        $setup = Join-Path $Dir 'approved.haksetup'
        [IO.File]::WriteAllBytes($setup, [Convert]::FromBase64String($parts[4].Trim()))
        return [pscustomobject]@{ Response = $parts[3].Trim(); SetupFile = $setup }
      }
      Write-Host "[trao đổi] phản hồi sai định dạng, tiếp tục chờ: cần HAK-RESP|<lượt>|<nhãn>|<HAKA4…>|<base64>"
    }
    Start-Sleep -Seconds 15
  }
  throw "${Label}: hết $WaitMinutes phút chưa nhận phản hồi giấy phép."
}

# ---------------------------------------------------------------------------------------------------------------------------------------------
# KÊNH RIÊNG (không qua GitHub) cho giấy phép THẬT: dùng công cụ trao đổi mã hóa + xác thực hai bên (tests/exchange). Chạy trên máy Windows QA có kiểm soát
# (self-hosted runner hoặc chạy trực tiếp). Runner ghi gói yêu cầu ĐÃ MÃ HÓA + KÝ vào thư mục trao đổi cục bộ; người vận hành chuyển gói cho chủ sở hữu NGOÀI GitHub
# (USB, thư mục chia sẻ, kênh nội bộ); chủ sở hữu mở bằng hak-owner-exchange.html (offline), cấp HAKA4/.haksetup bằng issuer chính thức, đóng gói phản hồi và trả lại.
# Chỉ fingerprint (công khai theo thiết kế) được in ra màn hình/log. Không in mã yêu cầu, HAKA4, .haksetup hay khóa.
# Phản hồi giải mã gồm hai dòng: HAKA4.… rồi base64 của tệp .haksetup.
$global:HAK_EXCHANGE_CLI = Join-Path $PSScriptRoot 'exchange\exchange-cli.mjs'
function Invoke-ExchangeCli {
  param([Parameter(Mandatory)][string[]]$CliArgs)
  $output = & node $global:HAK_EXCHANGE_CLI @CliArgs 2>&1
  if ($LASTEXITCODE) { throw ("exchange-cli $($CliArgs[0]) thất bại: " + (($output | ForEach-Object { "$_" }) -join ' ')) }
  return ($output | ForEach-Object { "$_" })
}

function Get-LocalApproval {
  param(
    [Parameter(Mandatory)][string]$Request, [Parameter(Mandatory)][ValidatePattern('^[a-z0-9-]{1,40}$')][string]$Label, [Parameter(Mandatory)][string]$Run,
    [Parameter(Mandatory)][string]$Dir, [Parameter(Mandatory)][string]$ExchangeDir, [Parameter(Mandatory)][string]$OwnerIdFile,
    [Parameter(Mandatory)][string]$ExpectOwnerFp, [double]$WaitMinutes = 14, [int]$PollSeconds = 5,
    [string]$Product = 'com.hakgroup.baocaongay', [string]$Purpose = 'qa-upgrade-2.7.0-to-2.7.1',
    # Dir: gói chuyển ngoài GitHub qua thư mục cục bộ. IssueSealed: CHỈ gói đã mã hóa+ký (không bao giờ HAK4/HAKA4/.haksetup dạng rõ) được đăng/đọc dưới dạng bình luận Issue; cần chủ sở hữu cho phép riêng.
    [ValidateSet('Dir', 'IssueSealed')][string]$Transport = 'Dir', [string]$Issue = ''
  )
  New-Item -ItemType Directory -Force $Dir, $ExchangeDir | Out-Null
  $requestText = Join-Path $Dir 'request.txt'; $meta = Join-Path $Dir 'req.meta.json'; $ledger = Join-Path $Dir 'runner.ledger'
  $requestPacket = Join-Path $ExchangeDir "request-$Label.hakx"; $responsePacket = Join-Path $ExchangeDir "response-$Label.hakx"
  $decoded = Join-Path $Dir 'response.dec'
  Remove-Item -LiteralPath $responsePacket -Force -ErrorAction SilentlyContinue
  try {
    Invoke-ExchangeCli @('keygen', '--dir', $Dir, '--name', 'runner') | Out-Null
    $runnerFp = @(Invoke-ExchangeCli @('fingerprint', '--id', (Join-Path $Dir 'runner.id')))[0].Trim()
    [IO.File]::WriteAllText($requestText, $Request)
    Invoke-ExchangeCli @('seal-request', '--to', $OwnerIdFile, '--expect-fp', $ExpectOwnerFp, '--key', (Join-Path $Dir 'runner.key'), '--in', $requestText, '--out', $requestPacket,
      '--meta-out', $meta, '--product', $Product, '--run', $Run, '--attempt', '1', '--session', $Label, '--purpose', $Purpose, '--ttl', '900') | Out-Null
    Remove-Item -LiteralPath $requestText -Force
    Set-Content -LiteralPath (Join-Path $ExchangeDir "request-$Label.fp") -Value $runnerFp -Encoding ascii
    Write-Host "[$Label] Đã tạo gói yêu cầu mã hóa: $requestPacket"
    if ($Transport -eq 'IssueSealed') {
      if (-not $Issue) { throw 'Transport IssueSealed cần -Issue.' }
      $packetText = [IO.File]::ReadAllText($requestPacket).Trim()
      if ($packetText -match 'HAK4\.|HAKA4\.') { throw 'Gói yêu cầu không được chứa mã dạng rõ.' }
      $body = "HAK-SEALED-REQ|$Run|$Label|$runnerFp`n$packetText"
      gh api -X POST "repos/$env:GITHUB_REPOSITORY/issues/$Issue/comments" -f body="$body" | Out-Null
      if ($LASTEXITCODE) { throw "${Label}: không đăng được gói yêu cầu (đã mã hóa) lên Issue #$Issue." }
      $sealedSince = (Get-Date).ToUniversalTime().AddMinutes(-1).ToString('yyyy-MM-ddTHH:mm:ssZ')
      Write-Host "[$Label] Đã đăng GÓI MÃ HÓA lên Issue #$Issue (nội dung không đọc được nếu không có khóa của chủ sở hữu)."
    }
    Write-Host "[$Label] Fingerprint khóa phiên của runner (công khai; đọc cho chủ sở hữu qua kênh KHÁC): $runnerFp"
    Write-Host "[$Label] Chờ gói phản hồi tại: $responsePacket (tối đa $WaitMinutes phút; gói yêu cầu hết hạn sau 15 phút)"
    $deadline = (Get-Date).AddMinutes($WaitMinutes)
    $lastError = ''
    $seenSealed = @{}
    while ((Get-Date) -lt $deadline) {
      if ($Transport -eq 'IssueSealed' -and -not (Test-Path -LiteralPath $responsePacket)) {
        $prefix = "HAK-SEALED-RESP|$Run|$Label"
        $foundB64 = gh api "repos/$env:GITHUB_REPOSITORY/issues/$Issue/comments?per_page=100&since=$sealedSince" --jq ".[] | select(.body | startswith(`"$prefix`")) | .body | @base64" 2>$null | Select-Object -First 1
        if ($foundB64 -and -not $seenSealed.ContainsKey($foundB64)) {
          $seenSealed[$foundB64] = 1
          $found = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($foundB64.Trim()))
          $lines = @(($found -replace "`r", '') -split "`n" | Where-Object { $_.Trim().Length -gt 0 })
          # Gói là MỘT dòng JSON (dòng thứ hai); bỏ mọi dòng sau (ví dụ chân trang do công cụ đăng bình luận tự thêm).
          if ($lines.Count -ge 2) { [IO.File]::WriteAllText($responsePacket, $lines[1].Trim()) }
        }
      }
      if (Test-Path -LiteralPath $responsePacket) {
        try {
          Invoke-ExchangeCli @('open-response', '--key', (Join-Path $Dir 'runner.key'), '--expect-fp', $runnerFp, '--expect-sender-fp', $ExpectOwnerFp, '--meta', $meta,
            '--ledger', $ledger, '--in', $responsePacket, '--out', $decoded) | Out-Null
          $lines = @([IO.File]::ReadAllLines($decoded) | Where-Object { $_.Trim().Length -gt 0 })
          if ($lines.Count -lt 2 -or $lines[0].Trim() -notmatch '^HAKA4\.' ) { throw 'Phản hồi giải mã không đúng định dạng (cần dòng HAKA4… rồi dòng base64 của .haksetup).' }
          $setup = Join-Path $Dir 'approved.haksetup'
          [IO.File]::WriteAllBytes($setup, [Convert]::FromBase64String($lines[1].Trim()))
          if ((Get-Item -LiteralPath $setup).Length -eq 0) { throw 'Tệp .haksetup trong phản hồi rỗng.' }
          Write-Host "[$Label] Đã nhận và xác minh chữ ký phản hồi của chủ sở hữu (nội dung không in ra)."
          return [pscustomobject]@{ Response = $lines[0].Trim(); SetupFile = $setup }
        } catch {
          # Phản hồi sai phiên/nhãn/Run/hết hạn/bị sửa/dùng lại: KHÔNG chấp nhận; báo lý do (không chứa bí mật) và tiếp tục chờ gói đúng.
          $reason = ($_.Exception.Message -replace 'HAKA4\.[A-Za-z0-9_\-\.]+', 'HAKA4.<ẩn>')
          if ($reason -ne $lastError) { Write-Host "[$Label] Từ chối gói phản hồi: $reason"; $lastError = $reason }
          Remove-Item -LiteralPath $responsePacket -Force -ErrorAction SilentlyContinue
        }
      }
      Start-Sleep -Seconds $PollSeconds
    }
    throw "${Label}: hết $WaitMinutes phút chưa nhận được gói phản hồi hợp lệ."
  } finally {
    foreach ($leftover in @('runner.key', 'request.txt', 'response.dec', 'runner.ledger')) { Remove-Item -LiteralPath (Join-Path $Dir $leftover) -Force -ErrorAction SilentlyContinue }
  }
}
