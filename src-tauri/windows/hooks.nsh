; Bloom hides the Windows taskbar and gives it back when it closes. Ending it by
; force, as the installer does, also ends the process that would give it back.
; So ask Bloom to close first, and give it up to six seconds.
!macro CLOSE_BLOOM
  nsExec::Exec '"$SYSDIR\taskkill.exe" /IM "${MAINBINARYNAME}.exe"'
  Pop $R0
  ${ForEach} $R1 1 24 + 1
    nsis_tauri_utils::FindProcessCurrentUser "${MAINBINARYNAME}.exe"
    Pop $R0
    ${If} $R0 <> 0
      ${Break}
    ${EndIf}
    Sleep 250
  ${Next}
!macroend

; Over an earlier version the template marks "Uninstall before installing": that
; opens the old uninstaller, which offers to delete the settings and turns off
; "Start with Windows". "Do not uninstall" comes marked instead, and whoever
; uninstalls anyway gets the startup back, in the folder it went to.
!define RUN_KEY "Software\Microsoft\Windows\CurrentVersion\Run"
!define MUI_CUSTOMFUNCTION_GUIINIT PrepareUpdate
Var StartupCommand

; Bloom starts with Windows through a task (startup.rs, which gives it this same
; name), or through the Run key where tasks can't be created. Leaves in $R0
; "0" if schtasks did what it was asked.
!macro STARTUP_TASK ACTION
  ReadEnvStr $R1 USERNAME
  nsExec::Exec '"$SYSDIR\schtasks.exe" ${ACTION} /TN "Bloom Plus ($R1)"'
  Pop $R0
!macroend

Function PrepareUpdate
  ReadRegStr $StartupCommand HKCU "${RUN_KEY}" "bloom"
  ${If} $StartupCommand == ""
    !insertmacro STARTUP_TASK "/Query"
    ${If} $R0 == "0"
      StrCpy $StartupCommand "task"
    ${EndIf}
  ${EndIf}
  Call MarkDoNotUninstall
FunctionEnd

; The template declares $ReinstallPageCheck after this file, so the function
; that sets it goes in with the page that follows. Over the same version the
; second choice is "Uninstall": there it stays as it is.
!macroundef MUI_PAGE_DIRECTORY
!macro MUI_PAGE_DIRECTORY
  Function MarkDoNotUninstall
    ReadRegStr $0 SHCTX "${UNINSTKEY}" "DisplayVersion"
    ${If} $0 != "${VERSION}"
      StrCpy $ReinstallPageCheck 2
    ${EndIf}
  FunctionEnd
  !insertmacro MUI_PAGE_INIT
  !insertmacro MUI_PAGEDECLARATION_DIRECTORY
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro CLOSE_BLOOM
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro CLOSE_BLOOM
  ${If} $UpdateMode <> 1
    !insertmacro STARTUP_TASK "/Delete /F"
  ${EndIf}
!macroend

; The product name stays "bloom" (its folder, its settings and the upgrade from
; earlier versions depend on it), but Windows lists it as what it is.
!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "${UNINSTKEY}" "DisplayName" "Bloom Plus"
  WriteRegStr SHCTX "${UNINSTKEY}" "Publisher" "Albeiro999"
  ; With the task gone, the Run key starts Bloom until it makes the task again.
  ${If} $StartupCommand != ""
    !insertmacro STARTUP_TASK "/Query"
    ${If} $R0 != "0"
      WriteRegStr HKCU "${RUN_KEY}" "bloom" "$INSTDIR\${MAINBINARYNAME}.exe"
    ${EndIf}
  ${EndIf}
!macroend
