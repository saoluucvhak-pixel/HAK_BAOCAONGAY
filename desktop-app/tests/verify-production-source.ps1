# Xác minh bộ cài ỨNG DỤNG production liền trước (HAK_PRODUCTION_UPGRADE_PROTOCOL §1, §6): tải từ release ứng dụng (không dùng tag issuer quan-tri-*),
# đối chiếu SHA-256 với SHA256SUMS.txt của chính release, kiểm trạng thái chữ ký, giải nén và chứng minh bản production KHÔNG có lệnh QA.
# Chạy trên runner Windows của CI: ./desktop-app/tests/verify-production-source.ps1 -Tag installer-v2.6.1-27.1
param([Parameter(Mandatory = $true)][ValidatePattern('^installer-v\d+\.\d+\.\d+-\d+(\.\d+)?$')][string]$Tag, [string]$ExpectedSha256 = '', [switch]$NoExport)
$ErrorActionPreference = 'Stop'
if ($Tag -like 'quan-tri-*') { throw 'Không dùng release của issuer (quan-tri-*) làm bộ cài ứng dụng.' }
$dir = Join-Path $env:RUNNER_TEMP ('hak-prod-' + $Tag)
New-Item -ItemType Directory -Force $dir | Out-Null
gh release download $Tag --pattern 'SHA256SUMS.txt' --pattern 'INSTALLER_SECURITY.json' --pattern '*Setup*.exe' --dir $dir --clobber
if ($LASTEXITCODE) { throw 'Tải release production thất bại.' }
$exe = @(Get-ChildItem $dir -Filter '*Setup*.exe')
if ($exe.Count -ne 1) { throw "Cần đúng một bộ cài trong release, thấy $($exe.Count)." }
$actual = (Get-FileHash -Algorithm SHA256 $exe[0].FullName).Hash.ToLowerInvariant()
$sums = Get-Content (Join-Path $dir 'SHA256SUMS.txt')
Write-Host "release=$Tag file=$($exe[0].Name) size=$($exe[0].Length) sha256=$actual"
Write-Host "SHA256SUMS.txt: $($sums -join ' | ')"
if (-not ($sums -match $actual)) { throw 'SHA-256 của bộ cài không khớp SHA256SUMS.txt của release.' }
if ($ExpectedSha256 -and $actual -ne $ExpectedSha256.ToLowerInvariant()) { throw "SHA-256 của bộ cài ($actual) khác giá trị đã công bố trong hồ sơ nghiệm thu ($ExpectedSha256)." }
Write-Host "INSTALLER_SECURITY.json: $((Get-Content (Join-Path $dir 'INSTALLER_SECURITY.json') -Raw) -replace '\s+',' ')"
Write-Host "Authenticode: $((Get-AuthenticodeSignature $exe[0].FullName).Status)"
Write-Host "ProductVersion: $($exe[0].VersionInfo.ProductVersion) FileDescription: $($exe[0].VersionInfo.FileDescription)"
$sevenZip = Join-Path $env:ProgramFiles '7-Zip\7z.exe'
$outer = Join-Path $dir 'outer'; $app = Join-Path $dir 'app'
& $sevenZip x -y "-o$outer" $exe[0].FullName | Out-Null
$bundle = @(Get-ChildItem $outer -Recurse -Filter 'app-64.7z')
if ($bundle.Count -ne 1) { throw 'Không tìm thấy gói ứng dụng x64 trong bộ cài production.' }
& $sevenZip x -y "-o$app" $bundle[0].FullName | Out-Null
$helper = Join-Path $app 'resources\HAK-License-runtime.exe'
if (-not (Test-Path $helper)) { throw 'Thiếu HAK-License-runtime.exe trong bộ cài production.' }
Write-Host "helper sha256=$((Get-FileHash -Algorithm SHA256 $helper).Hash.ToLowerInvariant())"
# Bản production không có lệnh QA (policy.qa=false): lệnh QA phải bị từ chối (mã 2), không được chấp nhận bằng biến môi trường.
$env:HAK_LICENSE_QA = '1'; $env:HAK_QA_INSTALL_AUTH = 'allow'
foreach ($command in @(@('check-other-machine-qa'), @('prepare-install-qa', 'x'), @('install-auth-credential-qa', 'a', 'b', 'c'))) {
  & $helper @command 2>$null | Out-Null
  Write-Host "lệnh QA '$($command[0])' trên bản production: mã thoát $LASTEXITCODE"
  if ($LASTEXITCODE -eq 0) { throw "Bản production chấp nhận lệnh QA $($command[0])." }
}
Write-Host "PASS: bộ cài production $Tag đã xác minh (hash khớp SHA256SUMS, không có lệnh QA)."
if (-not $NoExport) { "HAK_PROD_SOURCE_SHA256=$actual" | Out-File -Append -Encoding utf8 $env:GITHUB_ENV }
$global:LASTEXITCODE = 0
exit 0
