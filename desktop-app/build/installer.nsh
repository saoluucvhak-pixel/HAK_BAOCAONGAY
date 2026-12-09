!macro customInit
  InitPluginsDir
  File /oname=$PLUGINSDIR\HAK-License.exe "${BUILD_RESOURCES_DIR}\license-bin\HAK-License.exe"
  File /oname=$PLUGINSDIR\BouncyCastle.Cryptography.dll "${BUILD_RESOURCES_DIR}\license-bin\BouncyCastle.Cryptography.dll"
  ; Cổng an toàn dữ liệu: không cài khi ứng dụng/giao dịch đang ghi (journal chưa kết thúc, khóa danh mục, ứng dụng báo bận). Không ép đóng, không xóa dữ liệu.
  nsExec::ExecToStack /TIMEOUT=30000 '"$PLUGINSDIR\HAK-License.exe" install-guard'
  Pop $0
  Pop $1
  StrCmp $0 "0" hakGuardOkay
  IfSilent hakGuardBlocked
  MessageBox MB_OK|MB_ICONSTOP "Ung dung dang ghi du lieu hoac con giao dich chua ket thuc. Hay dong ung dung binh thuong (hoac mo lai de hoan tat) roi cai dat lai.$\r$\n$\r$\n$1"
hakGuardBlocked:
  SetErrorLevel 33
  Quit
hakGuardOkay:
  ; Hàng rào Setup↔APP: giữ system\setup.lock suốt lúc cập nhật (Setup thứ hai bị từ chối; APP không mở/ghi khi lock còn sống). Hết hiệu lực khi Setup kết thúc hoặc bị dừng.
  System::Call 'kernel32::GetCurrentProcessId() i .r2'
  nsExec::ExecToStack /TIMEOUT=30000 '"$PLUGINSDIR\HAK-License.exe" setup-fence acquire $2'
  Pop $0
  Pop $1
  StrCmp $0 "0" hakFenceOkay
  IfSilent hakFenceBlocked
  MessageBox MB_OK|MB_ICONSTOP "Co mot Setup khac dang cap nhat ung dung. Hay doi Setup do xong."
hakFenceBlocked:
  SetErrorLevel 34
  Quit
hakFenceOkay:
  ; Cập nhật thông thường: giữ giấy phép đang hợp lệ (không hỏi lại). Hỏng/hết hạn/sai ràng buộc thì rơi xuống luồng kích hoạt bên dưới.
  nsExec::ExecToStack /TIMEOUT=30000 '"$PLUGINSDIR\HAK-License.exe" keep-license'
  Pop $0
  Pop $1
  StrCmp $0 "0" hakLicenseOkay
  IfSilent hakSilent
  ; nsExec starts its child hidden. The interactive helper owns a WinForms dialog.
  ClearErrors
  ExecWait '"$PLUGINSDIR\HAK-License.exe" enroll-install' $0
  IfErrors hakLaunchFailed
  Goto hakVerifyResponse
hakSilent:
  nsExec::ExecToStack /TIMEOUT=45000 '"$PLUGINSDIR\HAK-License.exe" accept-install-qa "$EXEDIR\HAK-CaiDat.haksetup" "$EXEDIR\HAK-PhanHoi.txt"'
  Pop $0
  Pop $1
hakVerifyResponse:
  StrCmp $0 "0" hakLicenseOkay
  Goto hakLicenseFailed
hakLaunchFailed:
  MessageBox MB_OK|MB_ICONSTOP "Khong mo duoc cong cu kich hoat HAK. May can Windows 10 ban 1903 tro len hoac .NET Framework 4.8."
hakLicenseFailed:
  ; Từ chối giấy phép: nhả hàng rào Setup↔APP đã giữ ở trên trước khi thoát (không để lại khóa).
  nsExec::ExecToStack /TIMEOUT=30000 '"$PLUGINSDIR\HAK-License.exe" setup-fence release $2'
  Pop $0
  Pop $1
  SetErrorLevel 31
  Quit
hakLicenseOkay:
!macroend

!macro customInstall
  ; Hết cập nhật: nhả hàng rào để APP mở lại được.
  System::Call 'kernel32::GetCurrentProcessId() i .r2'
  nsExec::ExecToStack /TIMEOUT=30000 '"$PLUGINSDIR\HAK-License.exe" setup-fence release $2'
  Pop $0
  Pop $1
!macroend

; Người dùng bấm Hủy/đóng cửa sổ giữa wizard, hoặc cài đặt thất bại: nhả hàng rào Setup↔APP đã giữ ở customInit
; để không để lại system\setup.lock mồ côi. Gọi nhả khi chưa giữ khóa là vô hại (chỉ nhả khóa đúng pid này).
; Template electron-builder (app-builder-lib/templates/nsis) KHÔNG định nghĩa .onUserAbort/MUI_ABORTWARNING. Để không đụng tên với MUI2
; nếu sau này bật MUI_ABORTWARNING (MUI2 tự sinh .onUserAbort và gọi MUI_CUSTOMFUNCTION_ABORT), ta dùng đúng cơ chế hook của MUI2
; và chỉ tự định nghĩa .onUserAbort khi MUI_ABORTWARNING chưa bật. warningsAsErrors giữ nguyên.
!ifndef BUILD_UNINSTALLER
Function hakReleaseFenceOnAbort
  System::Call 'kernel32::GetCurrentProcessId() i .r2'
  nsExec::ExecToStack /TIMEOUT=30000 '"$PLUGINSDIR\HAK-License.exe" setup-fence release $2'
  Pop $0
  Pop $1
FunctionEnd

!define MUI_CUSTOMFUNCTION_ABORT hakReleaseFenceOnAbort
!ifndef MUI_ABORTWARNING
Function .onUserAbort
  Call hakReleaseFenceOnAbort
FunctionEnd
!endif

Function .onInstFailed
  Call hakReleaseFenceOnAbort
FunctionEnd
!endif
