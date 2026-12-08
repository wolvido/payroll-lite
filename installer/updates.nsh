!macro customInit
  # An older Payroll Lite updater passes /S. Show progress for those upgrades too.
  ${If} ${isUpdated}
  ${AndIf} ${isForceRun}
    SetSilent normal
  ${EndIf}
!macroend

!macro customInstallMode
  ${If} ${isUpdated}
  ${AndIf} ${isForceRun}
    ${If} $hasPerUserInstallation == "1"
    ${AndIf} $hasPerMachineInstallation == "0"
      StrCpy $isForceCurrentInstall "1"
    ${ElseIf} $hasPerMachineInstallation == "1"
    ${AndIf} $hasPerUserInstallation == "0"
      StrCpy $isForceMachineInstall "1"
    ${EndIf}
  ${EndIf}
!macroend

!macro customPageAfterChangeDir
  Function PayrollLiteShowUpdateProgress
    ${If} ${isUpdated}
    ${AndIf} ${isForceRun}
      !insertmacro MUI_HEADER_TEXT "Updating Payroll Lite" "Payroll Lite will reopen when the update is complete."
    ${EndIf}
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_SHOW PayrollLiteShowUpdateProgress
!macroend

!macro customFinishPage
  Function PayrollLiteFinishUpdate
    ${If} ${isUpdated}
    ${AndIf} ${isForceRun}
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "--updated"
      ${If} $0 == "ok"
      ${OrIf} $0 == "fallback"
        Abort # Skip the Finish page after the app has been launched.
      ${EndIf}
      MessageBox MB_OK|MB_ICONINFORMATION "Payroll Lite was updated. Open it again from the Start menu."
    ${EndIf}
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_PRE PayrollLiteFinishUpdate
  !insertmacro MUI_PAGE_FINISH
!macroend
