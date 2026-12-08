# P0-06: cài IM LẶNG khi chưa có giấy phép hợp lệ PHẢI bị từ chối (mã 31) và KHÔNG cài gì. Không bypass giấy phép; không cần khóa/giấy phép thật.
param([Parameter(Mandatory)][string]$Installer)
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:RUNNER_TEMP ('hak-silent-unlicensed-' + [guid]::NewGuid().ToString('N'))
$dest = Join-Path $root 'install'
$profileDir = Join-Path $root 'localappdata'
New-Item -ItemType Directory -Force $profileDir | Out-Null
$savedLocal = $env:LOCALAPPDATA
try {
    # Hồ sơ trống: không có giấy phép cũ để "keep-license" giữ lại; thư mục chứa bộ cài không có HAK-CaiDat.haksetup / HAK-PhanHoi.txt.
    $env:LOCALAPPDATA = $profileDir
    $setup = Start-Process -FilePath $Installer -ArgumentList @('/S', "/D=$dest") -Wait -PassThru
    if ($setup.ExitCode -ne 31) { throw "Cài im lặng khi chưa có giấy phép phải thoát mã 31, thực tế $($setup.ExitCode)." }
    $installed = @(Get-ChildItem -LiteralPath $dest -Recurse -Filter 'app.asar' -ErrorAction SilentlyContinue)
    if ($installed.Count) { throw 'Cài bị từ chối (31) nhưng vẫn có app.asar trong thư mục cài.' }
    $licenses = @(Get-ChildItem -LiteralPath $profileDir -Recurse -Filter 'license.haklic' -ErrorAction SilentlyContinue)
    if ($licenses.Count) { throw 'Cài bị từ chối nhưng vẫn tạo license.haklic.' }
    Write-Host 'PASS: cài im lặng khi chưa kích hoạt thoát mã 31, không cài chương trình, không tạo giấy phép (cơ chế bảo vệ giữ nguyên).'
} finally {
    $env:LOCALAPPDATA = $savedLocal
    Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
}
