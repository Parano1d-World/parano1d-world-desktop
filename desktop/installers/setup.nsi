; Parano1d World Desktop Wallet: one-file Windows Setup (owner, 11 Dec 2026). A normal installer window with a progress
; bar; per-user (no administrator); it runs the same checked Install.ps1 hidden, which fetches the official Electron
; runtime and the on-device verifier, checks every SHA-256, makes the Start menu and Desktop shortcuts and the
; Settings > Apps entry. The app is started on its own at the end (never tied to a console window).
; Built by tools/build-desktop.mjs with makensis; values in !define come from the build.
Unicode true
SetCompressor /SOLID lzma
RequestExecutionLevel user
!include "MUI2.nsh"
!define NAME "Parano1d World Wallet"
Name "${NAME}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Parano1dWorldWallet"
Icon "${SRC}\icon.ico"
UninstallIcon "${SRC}\icon.ico"
BrandingText "Parano1d World · Desktop Wallet ${VERSION}"
VIProductVersion "${VIVERSION}"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "FileDescription" "${NAME} Setup"
VIAddVersionKey "CompanyName" "Parano1d World"
VIAddVersionKey "LegalCopyright" "Parano1d World"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
!define MUI_ICON "${SRC}\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install ${NAME}"
!define MUI_WELCOMEPAGE_TEXT "This installs the Parano1d World Desktop Wallet ${VERSION} for your Windows user. No administrator is needed.$\r$\n$\r$\nSetup downloads the official app runtime and the on-device verifier (about 230 MB) and checks every file before installing. Your wallet stays on this computer, encrypted with your password.$\r$\n$\r$\nTo update later, run the newest Setup: your wallet is kept."
!define MUI_FINISHPAGE_TITLE "${NAME} is installed"
!define MUI_FINISHPAGE_TEXT "Open it any time from the Start menu or the icon on your Desktop.$\r$\n$\r$\nBack up your master key when the wallet asks: nobody can recover it for you."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Open ${NAME} now"
!define MUI_FINISHPAGE_RUN_FUNCTION OpenApp
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_LANGUAGE "English"
ShowInstDetails hide

Section "Install"
  SetDetailsPrint both
  DetailPrint "Preparing..."
  InitPluginsDir
  SetOutPath "$PLUGINSDIR\p1w"
  File "${SRC}\Install.ps1"
  File "${SRC}\Uninstall.ps1"
  File "${SRC}\app.asar"
  File "${SRC}\icon.ico"
  SetDetailsPrint listonly
  nsExec::ExecToLog 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\p1w\Install.ps1" -Quiet'
  Pop $0
  SetDetailsPrint both
  SetOutPath "$TEMP"
  StrCmp $0 "0" done
    DetailPrint "Setup stopped (code $0). Nothing was changed if this was an update."
    MessageBox MB_ICONSTOP|MB_OK "Setup could not finish. Click Show details to see why, then run Setup again. If it keeps stopping, send the details to Parano1d World support."
    Abort
  done:
  DetailPrint "Installed."
SectionEnd

Function OpenApp
  ; Through the Start menu shortcut, so the app runs on its own.
  ExecShell "open" "$SMPROGRAMS\${NAME}.lnk"
FunctionEnd
