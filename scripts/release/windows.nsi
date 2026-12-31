Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "WordFunc.nsh"
!include "Sections.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"

!ifndef VERSION
  !error "Provide VERSION from package.json"
!endif
!define GAME_FILE "tidemark-expedition.exe"
!define TITLE "潮痕远征 ${VERSION}"
Name "${TITLE}"
InstallDir "$LOCALAPPDATA\Games\TidemarkExpedition"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${TITLE}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "FileDescription" "潮痕远征 · 离线安装程序"
VIAddVersionKey "LegalCopyright" "SuperdeMan and contributors"
!ifdef QA_FIXTURE
  OutFile "runtime-test.exe"
  Var CaseName
  Var Attempted
!else
  OutFile "tidemark-expedition-${VERSION}-x64-setup.exe"
!endif
RequestExecutionLevel user
SetCompressor zlib
ShowInstDetails show
!define MUI_ABORTWARNING
!define WVR_KEY "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!ifndef QA_FIXTURE
  !define MUI_FINISHPAGE_RUN "$INSTDIR\${GAME_FILE}"
  !define MUI_FINISHPAGE_RUN_NOTCHECKED
!endif
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Var Available
Var Result
Var Reason

; Compare both Evergreen registrations. A missing, empty or 0.0.0.0 value is not a runtime.
; https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution
Function DetectRuntime
  StrCpy $Available 0
  StrCpy $0 ""
  StrCpy $1 ""
!ifdef QA_FIXTURE
  ${If} $CaseName == "machine"
    StrCpy $0 "158.0.4370.61"
  ${ElseIf} $CaseName == "user"
    StrCpy $0 "0.0.0.0"
    StrCpy $1 "132.0.1.2"
  ${ElseIf} $CaseName == "zero"
    StrCpy $0 "0.0.0.0"
    StrCpy $1 "0.0.0.0"
  ${ElseIf} $CaseName == "installed"
  ${AndIf} $Attempted == 1
    StrCpy $1 "158.0.4370.61"
  ${EndIf}
!else
  ; NSIS runs in the 32-bit view. On x64 this addresses the WOW6432Node machine entry.
  SetRegView 32
  ReadRegStr $0 HKLM "${WVR_KEY}" "pv"
  ${If} ${RunningX64}
    SetRegView 64
  ${EndIf}
  ReadRegStr $1 HKCU "${WVR_KEY}" "pv"
  SetRegView 32
!endif
  ${If} $0 != ""
    ${VersionCompare} "$0" "0.0.0.0" $2
    ${If} $2 == 1
      StrCpy $Available 1
    ${EndIf}
  ${EndIf}
  ${If} $1 != ""
    ${VersionCompare} "$1" "0.0.0.0" $2
    ${If} $2 == 1
      StrCpy $Available 1
    ${EndIf}
  ${EndIf}
  ClearErrors
FunctionEnd

!macro StopSetup status message
  StrCpy $Reason "${message}"
  DetailPrint "$Reason"
  MessageBox MB_OK|MB_ICONSTOP "$Reason" /SD IDOK
  SetErrorLevel ${status}
  Quit
!macroend

Section "离线安装 WebView2 运行时（缺失时必需）" Browser
  SectionIn RO
  Call DetectRuntime
  ${If} $Available == 1
    Goto ready
  ${EndIf}
  ; A silent game-only check must never change the machine's runtime.
  ${If} ${Silent}
    ${GetParameters} $0
    ClearErrors
    ${GetOptions} "$0" "/InstallWebView2" $1
    ${If} ${Errors}
      !insertmacro StopSetup 20 "未检测到 WebView2。请打开安装界面确认安装内置运行时，或使用 /InstallWebView2 参数。"
    ${EndIf}
  ${EndIf}
  DetailPrint "正在安装内置 Microsoft Edge WebView2 运行时…"
  ClearErrors
!ifdef QA_FIXTURE
  StrCpy $Attempted 1
  StrCpy $Result 0
  ${If} $CaseName == "launch-error"
    SetErrors
  ${ElseIf} $CaseName == "installer-error"
    StrCpy $Result 87
  ${ElseIf} $CaseName == "reboot"
    StrCpy $Result 3010
  ${EndIf}
!else
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File "MicrosoftEdgeWebView2RuntimeInstaller.exe"
  ExecWait '"$PLUGINSDIR\MicrosoftEdgeWebView2RuntimeInstaller.exe" /silent /install' $Result
!endif
  ${If} ${Errors}
    !insertmacro StopSetup 21 "无法启动 WebView2 离线安装程序。请检查可用空间和安装权限后重试。"
  ${EndIf}
  ${If} $Result == 3010
    !insertmacro StopSetup 23 "WebView2 需要重启系统。请在重启后重新运行游戏安装程序。"
  ${ElseIf} $Result != 0
    !insertmacro StopSetup 22 "WebView2 安装失败，返回码 $Result。请完成运行时安装后重试。"
  ${EndIf}
  StrCpy $3 0
  retryCheck:
    Call DetectRuntime
    ${If} $Available == 1
      Goto ready
    ${EndIf}
    IntOp $3 $3 + 1
    ${If} $3 < 10
      Sleep 300
      Goto retryCheck
    ${EndIf}
    !insertmacro StopSetup 24 "安装程序已退出，但未检测到有效的 WebView2 运行时。请修复运行时后重试。"
  ready:
SectionEnd

Section "${TITLE}（必选）" Game
  SectionIn RO
  Call DetectRuntime
  ${If} $Available != 1
    !insertmacro StopSetup 25 "无法确认 WebView2 可用。请重新运行安装程序。"
  ${EndIf}
!ifdef QA_FIXTURE
  ${If} $CaseName == "installed"
    ${If} $Attempted != 1
      !insertmacro StopSetup 80 "测试未触发运行时安装"
    ${EndIf}
  ${ElseIf} $Attempted != 0
    !insertmacro StopSetup 81 "重复安装运行时"
  ${EndIf}
!else
  ; Leave other applications, saves and player-created files alone.
  IfFileExists "$INSTDIR\*.*" 0 fresh
  IfFileExists "$INSTDIR\tidemark-expedition.exe" fresh 0
  !insertmacro StopSetup 26 "请选择一个空目录或已有的潮痕远征程序目录。"
  fresh:
  SetOutPath "$INSTDIR"
  File "${GAME_FILE}"
  File "PLAY.txt"
  File "LICENSE"
  File "CONTENT.md"
  File "THIRD-PARTY-NOTICES.txt"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
!endif
SectionEnd

!ifndef QA_FIXTURE
Section "Uninstall"
  IfFileExists "$INSTDIR\tidemark-expedition.exe" 0 done
  Delete "$INSTDIR\tidemark-expedition.exe"
  IfFileExists "$INSTDIR\tidemark-expedition.exe" inuse 0
  Delete "$INSTDIR\PLAY.txt"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\CONTENT.md"
  Delete "$INSTDIR\THIRD-PARTY-NOTICES.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Goto done
  inuse:
  !insertmacro StopSetup 27 "请先退出游戏再卸载。"
  done:
SectionEnd
!endif

Function .onInit
!ifdef QA_FIXTURE
  StrCpy $Attempted 0
  ${GetParameters} $0
  ${GetOptions} "$0" "/Case=" $CaseName
!endif
  Call DetectRuntime
  ${If} $Available == 1
    SectionSetFlags ${Browser} ${SF_RO}
    SectionSetText ${Browser} "WebView2 运行时已就绪（跳过安装）"
  ${EndIf}
FunctionEnd
