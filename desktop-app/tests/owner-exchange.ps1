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
