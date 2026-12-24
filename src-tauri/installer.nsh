; HiveLens was called BSS Planner up to version 1.4. Its program is removed, its data is kept: both use the same data folder.
!macro NSIS_HOOK_PREINSTALL
  ReadRegStr $R8 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\BSS Planner" "InstallLocation"
  ${If} $R8 != ""
    StrCpy $R9 $R8 1
    ${If} $R9 == '"'
      StrCpy $R8 $R8 -1 1
    ${EndIf}
    ${If} ${FileExists} "$R8\uninstall.exe"
      ExecWait '"$R8\uninstall.exe" /S _?=$R8'
      Delete "$R8\uninstall.exe"
      RMDir "$R8"
    ${EndIf}
  ${EndIf}
!macroend
