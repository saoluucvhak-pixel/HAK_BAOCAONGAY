# Đường xác thực quản trị cài đặt (LogonUser + tách "MAY\nguoidung") với TÀI KHOẢN WINDOWS THẬT trên runner CI.
# Tạo một tài khoản cục bộ tạm, chạy bản QA của HAK-License.exe DƯỚI tài khoản đó (xác thực chỉ chấp nhận đúng tài khoản đang chạy),
# rồi thử các dạng tên mà hộp thoại thông tin đăng nhập Windows thường trả về. Dùng cùng hàm InstallAuth.CheckLogon với hộp thoại thật.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI (tạo và xóa tài khoản Windows tạm).' }
$helperDir = Join-Path $PWD 'desktop-app/build/license-bin'
if (!(Test-Path (Join-Path $helperDir 'HAK-License.exe'))) { throw "Không thấy bản QA của HAK-License.exe trong $helperDir." }
$user = 'hakqa' + (Get-Random -Minimum 1000 -Maximum 9999)
$password = 'Hak-' + [guid]::NewGuid().ToString('N').Substring(0, 12) + '!aB1'
$public = 'C:\Users\Public\hak-auth-test-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
$secure = ConvertTo-SecureString $password -AsPlainText -Force
$created = $false
try {
    New-LocalUser -Name $user -Password $secure -PasswordNeverExpires -AccountNeverExpires | Out-Null
    $created = $true
    New-Item -ItemType Directory $public -Force | Out-Null
    Copy-Item (Join-Path $helperDir '*') $public -Recurse -Force
    icacls $public /grant "${user}:(OI)(CI)RX" /T | Out-Null
    $credential = New-Object System.Management.Automation.PSCredential(".\$user", $secure)
    $machine = $env:COMPUTERNAME
    function Invoke-Check([string]$userField, [string]$domainField, [string]$pass) {
        $out = Join-Path $public ('out-' + [guid]::NewGuid().ToString('N') + '.txt')
        $err = Join-Path $public ('err-' + [guid]::NewGuid().ToString('N') + '.txt')
        $process = Start-Process -FilePath (Join-Path $public 'HAK-License.exe') `
            -ArgumentList @('install-auth-credential-qa', "`"$userField`"", "`"$domainField`"", "`"$pass`"") `
            -Credential $credential -WorkingDirectory $public -LoadUserProfile -PassThru `
            -RedirectStandardOutput $out -RedirectStandardError $err
        if (!$process.WaitForExit(60000)) { try { $process.Kill() } catch { }; throw "Hết giờ khi kiểm tra '$userField'." }
        $code = $process.ExitCode
        $text = (Get-Content $err -Raw -ErrorAction SilentlyContinue)
        [pscustomobject]@{ Code = $code; Error = $text }
    }
    # Đúng tài khoản và mật khẩu, mọi dạng tên thường gặp: phải qua (mã 0).
    foreach ($case in @(
        @{ label = 'MAY\nguoidung, ô domain trống'; user = "$machine\$user"; domain = '-' },
        @{ label = 'nguoidung, ô domain trống'; user = $user; domain = '-' },
        @{ label = 'nguoidung, domain = tên máy'; user = $user; domain = $machine },
        @{ label = '.\nguoidung, ô domain trống'; user = ".\$user"; domain = '-' })) {
        $result = Invoke-Check $case.user $case.domain $password
        if ($result.Code -ne 0) { throw "Dạng '$($case.label)' phải được chấp nhận (đúng mật khẩu) nhưng mã thoát là $($result.Code). $($result.Error)" }
        Write-Host "Chấp nhận: $($case.label)"
    }
    # Sai mật khẩu, mật khẩu trống, tên không có thật: phải bị từ chối (mã 1).
    foreach ($case in @(
        @{ label = 'sai mật khẩu'; user = "$machine\$user"; domain = '-'; pass = 'Sai-mat-khau-1!' },
        @{ label = 'mật khẩu trống'; user = "$machine\$user"; domain = '-'; pass = '' },
        @{ label = 'tên không tồn tại'; user = "$machine\khong-co-" + $user; domain = '-'; pass = $password })) {
        $result = Invoke-Check $case.user $case.domain $case.pass
        if ($result.Code -ne 1) { throw "Trường hợp '$($case.label)' phải bị từ chối (mã 1), nhận mã $($result.Code). $($result.Error)" }
        Write-Host "Từ chối: $($case.label)"
    }
    # Đúng mật khẩu của tài khoản KHÁC với tài khoản đang chạy ứng dụng: phải bị từ chối (chỉ đúng người dùng đang chạy app).
    $otherName = 'hakqb' + (Get-Random -Minimum 1000 -Maximum 9999)
    $otherPassword = 'Hak-' + [guid]::NewGuid().ToString('N').Substring(0, 12) + '!cD2'
    New-LocalUser -Name $otherName -Password (ConvertTo-SecureString $otherPassword -AsPlainText -Force) -PasswordNeverExpires | Out-Null
    try {
        $result = Invoke-Check "$machine\$otherName" '-' $otherPassword
        if ($result.Code -ne 1) { throw "Tài khoản khác (đúng mật khẩu) phải bị từ chối vì không phải người đang chạy ứng dụng; nhận mã $($result.Code)." }
        Write-Host 'Từ chối: đúng mật khẩu nhưng là tài khoản khác với người đang chạy ứng dụng'
    } finally { Remove-LocalUser -Name $otherName -ErrorAction SilentlyContinue }
    Write-Host 'PASS: xác thực quản trị cài đặt với tài khoản Windows thật — các dạng tên, sai/trống/khác tài khoản.'
} finally {
    if ($created) { Remove-LocalUser -Name $user -ErrorAction SilentlyContinue }
    Remove-Item $public -Recurse -Force -ErrorAction SilentlyContinue
}
