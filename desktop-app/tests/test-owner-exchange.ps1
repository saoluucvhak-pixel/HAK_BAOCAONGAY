# Thử cơ chế trao đổi qua Issue bằng yêu cầu GIẢ (không có UI, không có giấy phép thật): đăng HAK-REQ giả, chờ HAK-RESP giả, kiểm tệp ghi ra.
# Dùng trên runner CI: ./test-owner-exchange.ps1 -Run <mã> -Issue <số> -Expect <chuỗi phản hồi mong đợi>
param([Parameter(Mandatory)][string]$Run, [Parameter(Mandatory)][string]$Issue, [Parameter(Mandatory)][string]$Expect, [int]$WaitMinutes = 15)
$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) 'owner-exchange.ps1')
$dir = Join-Path $env:RUNNER_TEMP ('hak-exchange-test-' + [guid]::NewGuid().ToString('N'))
$result = Get-OwnerApproval -Request 'HAK4.THU-NGHIEM-KHONG-PHAI-YEU-CAU-THAT' -Label 'thu-khan' -Run $Run -Issue $Issue -Dir $dir -WaitMinutes $WaitMinutes
if ($result.Response -ne $Expect) { throw "Phản hồi nhận được '$($result.Response)' khác mong đợi '$Expect'." }
$bytes = [IO.File]::ReadAllBytes($result.SetupFile)
if ($bytes.Length -eq 0) { throw 'Tệp .haksetup ghi ra rỗng.' }
Write-Host "PASS: trao đổi qua Issue chạy đúng: phản hồi khớp, tệp .haksetup $($bytes.Length) byte."
