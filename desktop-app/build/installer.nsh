!macro customInit
  InitPluginsDir
  File /oname=$PLUGINSDIR\HAK-License.exe "${BUILD_RESOURCES_DIR}\license-bin\HAK-License.exe"
  File /oname=$PLUGINSDIR\BouncyCastle.Cryptography.dll "${BUILD_RESOURCES_DIR}\license-bin\BouncyCastle.Cryptography.dll"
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
  SetErrorLevel 31
  Quit
hakLicenseOkay:
!macroend
