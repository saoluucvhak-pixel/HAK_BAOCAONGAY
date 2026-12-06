# Cổng nghiệm thu xuất báo cáo cho production-upgrade-flow.ps1.
# Trả về danh sách lý do KHÔNG ĐẠT. Rỗng nghĩa là mọi ca xuất bắt buộc đều PASS.
# Quy tắc: so sánh xuất Excel/Word/PDF trước/sau nâng cấp là bắt buộc cho từng ca; FAIL hoặc NOT_RUN (kể cả "không xuất được trước nâng cấp") đều là chưa đạt.
function Get-ExportGateFailures($results) {
  $failures = New-Object System.Collections.Generic.List[string]
  if ($null -ne $results.xuat -and "$($results.xuat)" -ne 'PASS') { $failures.Add("xuất trước nâng cấp: $($results.xuat)") }
  $cases = $results.ca
  if (-not $cases -or $cases.Count -eq 0) { $failures.Add('không có ca nâng cấp nào được ghi nhận') }
  else {
    foreach ($name in @($cases.Keys)) {
      $status = "$($cases[$name].xuat)"
      if ($status -ne 'PASS') { $failures.Add("ca ${name}: xuat = '$status'") }
    }
  }
  , $failures.ToArray()
}
