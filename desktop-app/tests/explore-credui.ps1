# THĂM DÒ (không phải cổng nghiệm thu): chạy `install-auth` KHÔNG qua lối tắt QA để hộp thoại CredUI thật hiện ra trên runner,
# in cây UI Automation của mọi cửa sổ cấp cao để biết cách điều khiển CredUI (ô tên/mật khẩu, nút OK/Cancel). Hủy bằng cách kết thúc tiến trình.
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$TS = [System.Windows.Automation.TreeScope]
function Dump-Tree($element, $depth = 0) {
  $i = $element.Current
  '{0}{1} [{2}] "{3}" id={4} {5}' -f ('  ' * $depth), $i.ControlType.ProgrammaticName, $i.ClassName, $i.Name, $i.AutomationId, $i.BoundingRectangle
  if ($depth -lt 7) { foreach ($c in $element.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) { Dump-Tree $c ($depth + 1) } }
}
$helper = Join-Path $PWD 'desktop-app/build/license-bin/HAK-License.exe'
Remove-Item Env:HAK_QA_INSTALL_AUTH -ErrorAction SilentlyContinue
$p = Start-Process -FilePath $helper -ArgumentList @('install-auth', 'company.add') -PassThru
Start-Sleep -Seconds 12
Write-Host "helper pid=$($p.Id) exited=$($p.HasExited)"
$root = [System.Windows.Automation.AutomationElement]::RootElement
foreach ($w in $root.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) {
  $i = $w.Current
  Write-Host ("TOP: [{0}] ""{1}"" pid={2} {3}" -f $i.ClassName, $i.Name, $i.ProcessId, $i.BoundingRectangle)
  if ($i.Name -match 'Windows Security|Bảo mật|Credential|HAK|Xác thực|Báo cáo' -or $i.ClassName -match 'Credential|#32770') { Write-Host (Dump-Tree $w | Out-String) }
}
if (-not $p.HasExited) { $p.Kill() }
Get-Process | Where-Object { $_.ProcessName -match 'CredentialUIBroker|consent' } | ForEach-Object { Write-Host "broker: $($_.ProcessName) $($_.Id)" }
exit 0
