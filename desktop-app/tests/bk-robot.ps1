# Robot UI Automation nền cho ca BKX (xuất/nhập khóa sao lưu) trên runner CI: trả lời các hộp thoại THẬT theo kịch bản do trình điều khiển node ghi vào tệp điều khiển.
# Hộp thoại xử lý: (1) Windows Security/CredUI của xác thực quản trị bản cài; (2) hộp thoại Lưu / Mở tệp / Chọn thư mục native của Windows; (3) hộp thoại hỏi mật khẩu của HAK-License
# (WinForms); (4) hộp thoại con (xác nhận ghi đè, báo đường dẫn sai). KHÔNG sửa sản phẩm, KHÔNG có cổng gỡ lỗi: chỉ thao tác như người dùng qua UI Automation.
# Mật khẩu CredUI lấy từ biến môi trường HAK_CRED_PW (giá trị ngẫu nhiên dùng một lần của runner). Mật khẩu bảo vệ khóa do kịch bản đưa vào tệp điều khiển (ngẫu nhiên, dùng một lần).
# Sự kiện ghi vào tệp JSON-lines CHỈ gồm loại hộp thoại, hành động, số thứ tự, tên tệp — không bao giờ ghi mật khẩu hay nội dung khóa.
# Tệp điều khiển: { gen:<số>, cred:["answer"|"cancel"|"wrong",...], save:[{action:"path"|"cancel"|"invalid", path}], open:[...], folder:[...], prompt:[{action:"type"|"cancel", text, gate}] (gate = tệp do trình điều khiển tạo để thả; hộp biến mất trong lúc chờ → sự kiện prompt/window-gone), msgbox:[{action:"confirm"|"cancel"}], stepup:[{action:"type"|"cancel", text}], overwrite:"yes"|"no" }
# Mỗi phần tử hàng đợi dùng đúng một lần theo thứ tự; hết hàng đợi thì HỦY và ghi sự kiện "unexpected" (để ca nhận ra hộp thoại không mong đợi). Đổi gen = đặt lại hàng đợi.
param(
  [Parameter(Mandatory)][string]$Control,
  [Parameter(Mandatory)][string]$Events,
  [Parameter(Mandatory)][string]$StopFile,
  [string]$AppDir = ''
)
$ErrorActionPreference = 'Continue'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Chỉ chạy trên runner CI.' }
$credPassword = $env:HAK_CRED_PW
if (-not $credPassword) { throw 'Thiếu HAK_CRED_PW.' }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class BkMouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hWnd, uint gaFlags);
  public static void BmClick(IntPtr hWnd) {
    IntPtr root = GetAncestor(hWnd, 2);
    if (root != IntPtr.Zero) SetForegroundWindow(root);
    System.Threading.Thread.Sleep(80);
    SendMessage(hWnd, 0x00F5, IntPtr.Zero, IntPtr.Zero);
  }
  // Nút của hộp thoại file native: PostMessage (bất đồng bộ), vì BM_CLICK đồng bộ chặn tới khi hộp con (xác nhận ghi đè, đường dẫn sai) đóng mà chính robot phải đóng nó.
  public static void BmPost(IntPtr hWnd) {
    IntPtr root = GetAncestor(hWnd, 2);
    if (root != IntPtr.Zero) SetForegroundWindow(root);
    System.Threading.Thread.Sleep(80);
    PostMessage(hWnd, 0x00F5, IntPtr.Zero, IntPtr.Zero);
    System.Threading.Thread.Sleep(150);
  }
  public static void Click(int x, int y) { SetCursorPos(x, y); System.Threading.Thread.Sleep(150); mouse_event(2, 0, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(100); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
}
'@
$AE = [System.Windows.Automation.AutomationElement]; $TS = [System.Windows.Automation.TreeScope]; $PC = [System.Windows.Automation.PropertyCondition]
$CT = [System.Windows.Automation.ControlType]
$ANYC = [System.Windows.Automation.Condition]::TrueCondition
$script:gen = -1
$script:used = @{ cred = 0; save = 0; open = 0; folder = 0; prompt = 0; msgbox = 0; stepup = 0 }
$script:seq = 0
$script:dumped = @{}
$script:topDumped = $false
$promptTitles = @('Mật khẩu bảo vệ khóa', 'Nhập lại mật khẩu', 'Mật khẩu của tệp khóa')

function Log-Event([string]$kind, [string]$action, [hashtable]$extra = @{}) {
  $script:seq++
  $row = [ordered]@{ t = (Get-Date).ToUniversalTime().ToString('o'); seq = $script:seq; gen = $script:gen; kind = $kind; action = $action }
  foreach ($key in $extra.Keys) { $row[$key] = $extra[$key] }
  $line = ($row | ConvertTo-Json -Compress) + "`n"
  for ($i = 0; $i -lt 5; $i++) { try { [IO.File]::AppendAllText($Events, $line, [Text.UTF8Encoding]::new($false)); break } catch { Start-Sleep -Milliseconds 100 } }
  Write-Host ("[robot] {0} {1} {2}" -f $kind, $action, (($extra.Keys | ForEach-Object { "$_=$($extra[$_])" }) -join ' '))
}
function Dump-Tree($element, $depth = 0) {
  $i = $element.Current
  '{0}{1} [{2}] "{3}" id={4}' -f ('  ' * $depth), $i.ControlType.ProgrammaticName, $i.ClassName, $i.Name, $i.AutomationId
  if ($depth -lt 6) { foreach ($c in $element.FindAll($TS::Children, $ANYC)) { Dump-Tree $c ($depth + 1) } }
}
function Dump-Once([string]$key, $element) {
  if ($script:dumped[$key]) { return }
  $script:dumped[$key] = $true
  try { Write-Host ("[robot] cây hộp thoại '$key':`n" + ((Dump-Tree $element) -join "`n")) } catch { Write-Host "[robot] không in được cây ${key}: $($_.Exception.Message)" }
}
function Read-Control() {
  try {
    $ctl = Get-Content -LiteralPath $Control -Raw -ErrorAction Stop | ConvertFrom-Json
    if ($ctl.gen -ne $script:gen) { $script:gen = [int]$ctl.gen; foreach ($k in @($script:used.Keys)) { $script:used[$k] = 0 } }
    return $ctl
  } catch { return $null }
}
function Next-Action($ctl, [string]$kind) {
  # Luôn đọc lại tệp điều khiển ngay trước khi lấy hành động: nếu ca/kịch bản mới đã bắt đầu thì dùng hàng đợi của nó (Read-Control đặt lại bộ đếm khi gen đổi),
  # không dùng hàng đợi cũ đã đọc ở đầu vòng lặp (tránh 'unexpected index' khi hộp của kịch bản kế tiếp mở ngay sau hộp cũ).
  $fresh = Read-Control
  if ($fresh) { $ctl = $fresh; $script:ctl = $fresh }
  $queue = @($ctl.$kind)
  $index = $script:used[$kind]
  $script:used[$kind] = $index + 1
  if ($index -lt $queue.Count) { return $queue[$index] }
  Log-Event $kind 'unexpected' @{ index = $index }
  if ($kind -eq 'cred') { return 'cancel' }
  return [pscustomobject]@{ action = 'cancel' }
}
function App-Pids() {
  if (-not $AppDir) { return @() }
  @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($AppDir, [StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { $_.Id })
}
function Root-Children() { @($AE::RootElement.FindAll($TS::Children, $ANYC)) }
function Find-Titled([string]$title) {
  # Hộp thoại có thể là cửa sổ cấp trên hoặc nằm trong cây cửa sổ chính của app (cửa sổ được sở hữu).
  $pids = App-Pids
  foreach ($top in (Root-Children)) {
    if ($top.Current.Name -eq $title) { return $top }
    if ($pids -contains $top.Current.ProcessId) {
      $hit = $top.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, $title)))
      if ($hit) { return $hit }
    }
  }
  $null
}
function Click-Center($element) { $r = $element.Current.BoundingRectangle; [BkMouse]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)) }
function Win-Click($element) {
  $handle = $element.Current.NativeWindowHandle
  if ($handle) { [BkMouse]::BmPost([IntPtr]$handle) } else { Click-Center $element }
}
function Press($element) {
  if (-not $element) { return $false }
  $pattern = $null
  try { if ($element.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) { $pattern.Invoke(); return $true } } catch { }
  $handle = $element.Current.NativeWindowHandle
  if ($handle) { [BkMouse]::BmClick([IntPtr]$handle); return $true }
  Click-Center $element; return $true
}
function By-Id($root, [string]$id) { $root.FindFirst($TS::Descendants, (New-Object $PC($AE::AutomationIdProperty, $id))) }
function By-WinButton($root, [string]$id) {
  $cond = New-Object System.Windows.Automation.AndCondition(
    (New-Object $PC($AE::AutomationIdProperty, $id)),
    (New-Object $PC($AE::ClassNameProperty, 'Button'))
  )
  $hit = $root.FindFirst($TS::Descendants, $cond)
  if ($hit) { return $hit }
  $root.FindFirst($TS::Children, (New-Object $PC($AE::AutomationIdProperty, $id)))
}
function Nested-Button($root, [string]$n) {
  # Hộp con của Windows (CCPushButton) đặt mã là CommandButton_<n>; MessageBox cổ điển đặt mã là <n>.
  $b = By-Id $root $n
  if (-not $b) { $b = By-Id $root ('CommandButton_' + $n) }
  $b
}
function By-Name($root, [string]$name) { $root.FindFirst($TS::Descendants, (New-Object $PC($AE::NameProperty, $name))) }
function Escape-Keys([string]$text) { ($text.ToCharArray() | ForEach-Object { if ('+^%~(){}[]'.Contains([string]$_)) { '{' + $_ + '}' } else { [string]$_ } }) -join '' }

# ---------- CredUI ----------
function Handle-Cred() {
  $dialog = $null
  foreach ($w in (Root-Children)) { if ($w.Current.ClassName -eq 'Credential Dialog Xaml Host') { $dialog = $w; break } }
  if (-not $dialog) { return }
  $runtimeId = ($dialog.GetRuntimeId() -join '.')
  $action = [string](Next-Action $script:ctl 'cred')
  Start-Sleep -Milliseconds 1200
  Log-Event 'cred' $action
  if ($action -eq 'cancel') {
    $cancel = By-Id $dialog 'CancelButton'
    if (-not $cancel) { $cancel = By-Name $dialog 'Cancel' }
    if ($cancel) { [void](Press $cancel) } else { try { $dialog.SetFocus() } catch { }; [System.Windows.Forms.SendKeys]::SendWait('{ESC}') }
  } else {
    $box = $null
    $deadline = (Get-Date).AddSeconds(15)
    while (-not $box -and (Get-Date) -lt $deadline) {
      foreach ($e in $dialog.FindAll($TS::Descendants, $ANYC)) {
        $c = $e.Current
        if ($c.ControlType -eq $CT::Edit -or $c.AutomationId -like 'PasswordField*' -or $c.ClassName -eq 'PasswordBox') { $box = $e; break }
      }
      if (-not $box) { Start-Sleep -Milliseconds 400 }
    }
    if (-not $box) { Dump-Once 'cred' $dialog; Log-Event 'cred' 'no-password-box'; return }
    try { $box.SetFocus() } catch { Click-Center $box }
    Start-Sleep -Milliseconds 300
    $typed = if ($action -eq 'wrong') { 'Sai-' + [guid]::NewGuid().ToString('N').Substring(0, 12) + '-X1' } else { $credPassword }
    [System.Windows.Forms.SendKeys]::SendWait((Escape-Keys $typed))
    $ok = By-Id $dialog 'OkButton'
    if ($ok) { [void](Press $ok) } else { [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') }
  }
  # Chờ hộp thoại đóng (hộp thoại sai mật khẩu mở lại là một cửa sổ MỚI: do vòng lặp sau xử lý).
  $deadline = (Get-Date).AddSeconds(20)
  while ((Get-Date) -lt $deadline) {
    $still = $false
    foreach ($w in (Root-Children)) { if ($w.Current.ClassName -eq 'Credential Dialog Xaml Host' -and ($w.GetRuntimeId() -join '.') -eq $runtimeId) { $still = $true; break } }
    if (-not $still) { break }
    Start-Sleep -Milliseconds 250
  }
}

# ---------- hộp thoại tệp native (Lưu / Mở / Chọn thư mục) ----------
function Find-Nested($dialog, [string]$title) {
  # Hộp thoại con (xác nhận ghi đè, thông báo đường dẫn sai): cửa sổ #32770 KHÁC hộp thoại chính. Windows thường đặt tiêu đề hộp con TRÙNG tiêu đề hộp chính,
  # nên phân biệt bằng handle cửa sổ (không bằng tên). Nằm trong cây của hộp chính, trong cây cửa sổ chính của app, hoặc là cửa sổ cấp trên cùng tiến trình.
  $self = [int]$dialog.Current.NativeWindowHandle
  $same = { param($e) $h = [int]$e.Current.NativeWindowHandle; if ($self -ne 0 -and $h -ne 0) { $h -eq $self } else { $e.Current.Name -eq $title } }
  $pids = App-Pids
  foreach ($e in @($dialog.FindAll($TS::Descendants, (New-Object $PC($AE::ClassNameProperty, '#32770'))))) { if (-not (& $same $e)) { return $e } }
  foreach ($top in (Root-Children)) {
    if ($pids -notcontains $top.Current.ProcessId) { continue }
    if ($top.Current.ClassName -eq '#32770' -and -not (& $same $top)) { return $top }
    foreach ($e in @($top.FindAll($TS::Descendants, (New-Object $PC($AE::ClassNameProperty, '#32770'))))) { if (-not (& $same $e)) { return $e } }
  }
  $null
}
function Set-FileName($dialog, [string]$text) {
  # Ô tên tệp của hộp thoại chuẩn Windows: điều khiển có mã 1001 (Lưu/Mở) hoặc 1152 (Chọn thư mục); UIA có thể xếp loại Pane (lớp Edit) hoặc ComboBox chứa Edit.
  # TUYỆT ĐỐI không dùng "ô Edit đầu tiên" vì đó là ô Search Box của hộp thoại.
  # Không dùng ValuePattern.SetValue vì IFileDialog không cập nhật trạng thái chọn nội bộ nếu không có phím nhập thật.
  $edit = $null
  foreach ($id in @('1001', '1152', '1148')) {
    $candidate = By-Id $dialog $id
    if (-not $candidate) { continue }
    if ($candidate.Current.ControlType -eq $CT::Edit -or $candidate.Current.ClassName -eq 'Edit') { $edit = $candidate; break }
    $inner = $candidate.FindFirst($TS::Descendants, (New-Object $PC($AE::ControlTypeProperty, $CT::Edit)))
    if ($inner) { $edit = $inner; break }
    $edit = $candidate; break
  }
  if (-not $edit) { Dump-Once 'file-dialog-no-edit' $dialog; throw 'Không thấy ô tên tệp trong hộp thoại.' }
  $pattern = $null
  $hasVal = $edit.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)
  for ($try = 0; $try -lt 2; $try++) {
    Click-Center $edit; Start-Sleep -Milliseconds 350
    [System.Windows.Forms.SendKeys]::SendWait('^a')
    Start-Sleep -Milliseconds 100
    [System.Windows.Forms.SendKeys]::SendWait((Escape-Keys $text))
    Start-Sleep -Milliseconds 600
    if ($hasVal) {
      try {
        if ($pattern.Current.Value -eq $text) { return 'sendkeys-đã-đọc-lại-khớp' }
      } catch { }
    } else {
      return 'sendkeys'
    }
  }
  $verified = ''
  if ($hasVal) { try { $verified = if ($pattern.Current.Value -eq $text) { '-đã-đọc-lại-khớp' } else { '-ĐỌC-LẠI-KHÔNG-KHỚP' } } catch { } }
  'sendkeys' + $verified
}
function Handle-FileDialog([string]$kind, [string]$title) {
  $dialog = Find-Titled $title
  if (-not $dialog) { return }
  $action = Next-Action $script:ctl $kind
  Start-Sleep -Milliseconds 1000
  Dump-Once ($kind + '-first') $dialog
  Log-Event $kind $action.action @{ title = $title }
  if ($action.action -eq 'cancel') {
    $cancel = By-WinButton $dialog '2'
    if (-not $cancel) { $cancel = By-Name $dialog 'Cancel' }
    [void](Win-Click $cancel)
  } else {
    $text = if ($action.action -eq 'invalid') { 'Q:\khong-co-thu-muc\khong-ghi-duoc.hakbackupkey' } else { [string]$action.path }
    $how = Set-FileName $dialog $text
    Log-Event $kind 'file-name-set' @{ how = $how; name = (Split-Path $text -Leaf) }
    $accept = By-WinButton $dialog '1'
    if (-not $accept) { Dump-Once ($kind + '-no-accept') $dialog; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') } else { Win-Click $accept }
  }
  $deadline = (Get-Date).AddSeconds(25)
  $invalidSeen = $false
  $pressed = Get-Date
  $script:topDumped = $false
  $retriedEnter = $false
  while ((Get-Date) -lt $deadline) {
    $dialog = Find-Titled $title
    if (-not $dialog) { return }
    if ($kind -eq 'folder' -and -not $retriedEnter -and ((Get-Date) - $pressed).TotalSeconds -gt 5) {
      $retriedEnter = $true
      [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
      Start-Sleep -Milliseconds 600
      continue
    }
    if ($action.action -eq 'invalid' -and ((Get-Date) - $pressed).TotalSeconds -gt 7) {
      # Chốt an toàn: hộp thoại con có thể không lộ ra trong cây UIA; đóng bằng ESC rồi hủy hộp Lưu để không kẹt app.
      Log-Event $kind 'invalid-watchdog'
      [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 600
      $dialog = Find-Titled $title
      if ($dialog) { $cancel = By-WinButton $dialog '2'; if ($cancel) { [void](Win-Click $cancel) } }
      $pressed = Get-Date
    }
    if (((Get-Date) - $pressed).TotalSeconds -gt 3 -and -not $script:topDumped) {
      $script:topDumped = $true
      $pidsNow = App-Pids
      $rows = @(Root-Children | Where-Object { $pidsNow -contains $_.Current.ProcessId } | ForEach-Object { '[' + $_.Current.ClassName + '] "' + $_.Current.Name + '" pid=' + $_.Current.ProcessId })
      Log-Event $kind 'toplevel' @{ windows = ($rows -join ' | ') }
    }
    $nested = Find-Nested $dialog $title
    if ($nested) {
      Dump-Once ($kind + '-nested-' + $nested.Current.Name) $nested
      $yes = Nested-Button $nested '6'
      if ($yes) {
        $answer = if ($script:ctl.overwrite -eq 'no') { '7' } else { '6' }
        Log-Event $kind 'confirm-overwrite' @{ answer = $answer }
        [void](Press (Nested-Button $nested $answer))
      } else {
        Log-Event $kind 'nested-message' @{ nested = $nested.Current.Name }
        $okButton = Nested-Button $nested '1'
        if (-not $okButton) { $okButton = Nested-Button $nested '2' }
        if (-not $okButton) { $okButton = By-Name $nested 'OK' }
        if ($okButton) { [void](Press $okButton) } else { [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') }
        if ($action.action -eq 'invalid') { $invalidSeen = $true }
      }
      Start-Sleep -Milliseconds 800
      if ($invalidSeen) { $cancel = By-WinButton $dialog '2'; if ($cancel) { [void](Win-Click $cancel) }; $invalidSeen = $false }
    }
    Start-Sleep -Milliseconds 500
  }
  Log-Event $kind 'stuck' @{ title = $title }
}

# ---------- hộp thoại hỏi mật khẩu của HAK-License (WinForms) ----------
function Handle-Prompt() {
  $helpers = @(Get-Process -Name 'HAK-License*' -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  if (-not $helpers.Count) { return }
  $window = $null
  foreach ($top in (Root-Children)) { if ($helpers -contains $top.Current.ProcessId -and $promptTitles -contains $top.Current.Name) { $window = $top; break } }
  if (-not $window) { return }
  $title = $window.Current.Name
  $action = Next-Action $script:ctl 'prompt'
  Start-Sleep -Milliseconds 800
  Dump-Once 'prompt-first' $window
  Log-Event 'prompt' $action.action @{ title = $title }
  if ($action.gate) {
    $deadline = (Get-Date).AddSeconds(60)
    while (-not (Test-Path -LiteralPath $action.gate) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 100 }
    Log-Event 'prompt' 'gate-released' @{ ok = [bool](Test-Path -LiteralPath $action.gate) }
    # Trong lúc chờ cổng, hộp có thể đã biến mất (helper bị dừng đột ngột, app thoát): không thao tác trên cửa sổ đã chết.
    $stillThere = $false
    foreach ($top in (Root-Children)) { if ($top.Current.Name -eq $title -and (Get-Process -Id $top.Current.ProcessId -ErrorAction SilentlyContinue)) { $window = $top; $stillThere = $true; break } }
    if (-not $stillThere) { Log-Event 'prompt' 'window-gone' @{ title = $title }; return }
  }
  if ($action.action -eq 'cancel') {
    [void](Press (By-Name $window 'Hủy'))
  } else {
    $edit = @($window.FindAll($TS::Descendants, $ANYC) | Where-Object { $_.Current.ClassName -like '*.EDIT.*' } | Select-Object -First 1)
    if (-not $edit.Count) { Log-Event 'prompt' 'no-edit'; return }
    Click-Center $edit[0]; Start-Sleep -Milliseconds 300
    [System.Windows.Forms.SendKeys]::SendWait((Escape-Keys ([string]$action.text)))
    Start-Sleep -Milliseconds 300
    [void](Press (By-Name $window 'Xác nhận'))
  }
  $deadline = (Get-Date).AddSeconds(15)
  while ((Get-Date) -lt $deadline) {
    $still = $false
    foreach ($top in (Root-Children)) { if ($helpers -contains $top.Current.ProcessId -and $top.Current.Name -eq $title) { $still = $true; break } }
    if (-not $still) { break }
    Start-Sleep -Milliseconds 300
  }
}

# ---------- hộp xác nhận của app (dialog.showMessageBox) khi khôi phục ----------
$msgTitles = @('Xác nhận thay thế dữ liệu', 'Bản sao lưu cũ chưa xác minh được công ty')
function Handle-MsgBox() {
  $window = $null
  foreach ($title in $msgTitles) { $window = Find-Titled $title; if ($window) { break } }
  if (-not $window) { return }
  $title = $window.Current.Name
  $action = Next-Action $script:ctl 'msgbox'
  Start-Sleep -Milliseconds 800
  Dump-Once 'msgbox-first' $window
  Log-Event 'msgbox' $action.action @{ title = $title }
  $names = if ($action.action -eq 'confirm') { @('Thay thế dữ liệu', 'Tôi chắc chắn, tiếp tục') } else { @('Hủy') }
  $button = $null
  foreach ($name in $names) { $button = By-Name $window $name; if ($button) { break } }
  if ($button) { [void](Press $button) } else { Log-Event 'msgbox' 'no-button' }
  $deadline = (Get-Date).AddSeconds(15)
  while ((Get-Date) -lt $deadline -and (Find-Titled $title)) { Start-Sleep -Milliseconds 300 }
}

# ---------- hộp "Xác nhận quản trị" (step-up của vai trò admin, helper HAK-License, WinForms): ô tên tài khoản bị khóa, ô mật khẩu, nút Xác nhận/Hủy ----------
function Handle-StepUp() {
  $helpers = @(Get-Process -Name 'HAK-License*' -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  if (-not $helpers.Count) { return }
  $window = $null
  foreach ($top in (Root-Children)) { if ($helpers -contains $top.Current.ProcessId -and $top.Current.Name -eq 'Xác nhận quản trị') { $window = $top; break } }
  if (-not $window) { return }
  Start-Sleep -Milliseconds 800
  Dump-Once 'stepup-first' $window
  # Sai mật khẩu: hộp thoại GIỮ NGUYÊN (hiện thông báo lỗi), người dùng thử lại hoặc Hủy: xử lý từng hành động trong hàng đợi tới khi hộp đóng.
  for ($round = 0; $round -lt 6; $round++) {
    $still = $false
    foreach ($top in (Root-Children)) { if ($helpers -contains $top.Current.ProcessId -and $top.Current.Name -eq 'Xác nhận quản trị') { $window = $top; $still = $true; break } }
    if (-not $still) { return }
    # Đọc lại tệp điều khiển: nếu ca mới đã bắt đầu (hộp mới mở ngay sau hộp cũ) thì dùng hàng đợi hành động của ca mới, không dùng hàng đợi cũ.
    $fresh = Read-Control; if ($fresh) { $script:ctl = $fresh }
    $action = Next-Action $script:ctl 'stepup'
    Log-Event 'stepup' $action.action @{ round = $round }
    if ($action.action -eq 'cancel') {
      [void](Press (By-Name $window 'Hủy'))
      # Chờ hộp đóng hẳn (tối đa 10 giây) để không lấy nhầm thêm một hành động của ca kế tiếp khi hộp còn tồn tại thoáng chốc.
      $closeBy = (Get-Date).AddSeconds(10)
      do {
        Start-Sleep -Milliseconds 250
        $open = $false
        foreach ($top in (Root-Children)) { if ($helpers -contains $top.Current.ProcessId -and $top.Current.Name -eq 'Xác nhận quản trị') { $open = $true; break } }
      } while ($open -and (Get-Date) -lt $closeBy)
      continue
    }
    $edits = @($window.FindAll($TS::Descendants, $ANYC) | Where-Object { $_.Current.ClassName -like '*.EDIT.*' } | Sort-Object { $_.Current.BoundingRectangle.Top })
    if ($edits.Count -lt 2) { Log-Event 'stepup' 'no-edit'; return }
    Click-Center $edits[1]; Start-Sleep -Milliseconds 300
    [System.Windows.Forms.SendKeys]::SendWait('^a')
    [System.Windows.Forms.SendKeys]::SendWait((Escape-Keys ([string]$action.text)))
    Start-Sleep -Milliseconds 300
    [void](Press (By-Name $window 'Xác nhận'))
    Start-Sleep -Milliseconds 2000
  }
}

Log-Event 'robot' 'started'
while (-not (Test-Path -LiteralPath $StopFile)) {
  try {
    $script:ctl = Read-Control
    if ($script:ctl) {
      Handle-Cred
      Handle-FileDialog 'save' 'Lưu khóa nguồn gốc sao lưu'
      Handle-FileDialog 'open' 'Chọn tệp khóa nguồn gốc sao lưu'
      Handle-FileDialog 'folder' 'Chọn thư mục sao lưu'
      Handle-Prompt
      Handle-MsgBox
      Handle-StepUp
    }
  } catch { Log-Event 'robot' 'error' @{ message = ($_.Exception.Message -replace '[\r\n]+', ' ') } }
  Start-Sleep -Milliseconds 300
}
Log-Event 'robot' 'stopped'
