; Laptops have two graphics chips and Windows gives programs the slow one. This is the same choice as
; Settings > System > Display > Graphics > High performance, made for this game only. An own choice is kept.
!define GPU_KEY "Software\Microsoft\DirectX\UserGpuPreferences"
!macro customInstall
  ReadRegStr $0 HKCU "${GPU_KEY}" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${if} $0 == ""
    WriteRegStr HKCU "${GPU_KEY}" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "GpuPreference=2;"
  ${endif}
!macroend
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "${GPU_KEY}" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${endif}
!macroend

; Closes the game if it is running, the same way as clicking the X. The standard check asks PowerShell, which some computers block.
!macro customCheckAppRunning
  Push $R8
  Push $R9
  StrCpy $R9 0
  ${do}
    FindWindow $R8 "Chrome_WidgetWin_1" "${PRODUCT_NAME}"
    ${if} $R8 == 0
      ${exitdo}
    ${endif}
    SendMessage $R8 16 0 0 /TIMEOUT=2000
    Sleep 1000
    IntOp $R9 $R9 + 1
  ${loopuntil} $R9 > 10
  Pop $R9
  Pop $R8
!macroend
