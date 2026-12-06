# Kiểm thử dương/âm cho cổng xuất báo cáo (export-gate.ps1): cổng phải bắt được FAIL, NOT_RUN, thiếu trạng thái, thiếu ca.
$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) 'export-gate.ps1')
function Case($name, $results, [bool]$expectPass) {
  $failures = @(Get-ExportGateFailures $results)
  $passed = ($failures.Count -eq 0)
  if ($passed -ne $expectPass) { throw "Cổng xuất sai ở ca '$name': mong $(if ($expectPass) { 'đạt' } else { 'chưa đạt' }), nhận $(if ($passed) { 'đạt' } else { 'chưa đạt: ' + ($failures -join '; ') })." }
}
function Ok { [ordered]@{ ca = [ordered]@{ 'ca1' = [ordered]@{ xuat = 'PASS' }; 'ca2' = [ordered]@{ xuat = 'PASS' } } } }
# Dương: cả hai ca PASS.
Case 'hai ca PASS' (Ok) $true
# Âm: từng kiểu lỗi phải làm cổng chưa đạt.
$r = Ok; $r.ca['ca2'].xuat = 'FAIL (mã 1)'; Case 'một ca FAIL' $r $false
$r = Ok; $r.ca['ca1'].xuat = 'NOT_RUN: không xuất được trước nâng cấp'; Case 'một ca NOT_RUN' $r $false
$r = Ok; $r.ca['ca1'].Remove('xuat'); Case 'thiếu trạng thái xuất' $r $false
$r = Ok; $r.xuat = 'NOT_RUN: Node-Data lỗi'; Case 'không xuất được trước nâng cấp' $r $false
Case 'không có ca nào' ([ordered]@{ ca = [ordered]@{} }) $false
Write-Host 'PASS: cổng xuất báo cáo đạt khi mọi ca PASS và bắt được FAIL, NOT_RUN, thiếu trạng thái, thiếu ca.'
