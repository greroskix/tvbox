Unicode true
SetCompressor /SOLID zlib
!include MUI2.nsh
!include nsDialogs.nsh
!include LogicLib.nsh
!cd ".."

!define NOME "My TvBox"
!define VERSAO "2.8.0"
!define CHAVE "Software\Microsoft\Windows\CurrentVersion\Uninstall\MyTvBox"
!define CHAVE_KIOSK "Software\MyTvBox\Kiosk"
!define CHAVE_WINLOGON "Software\Microsoft\Windows NT\CurrentVersion\Winlogon"

Name "${NOME}"
OutFile "instalador\My TvBox Instalador ${VERSAO}.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\${NOME}"
BrandingText " "
ManifestDPIAware true
!define MUI_ICON "build\icon.ico"
!define MUI_UNICON "build\icon.ico"
!define MUI_FINISHPAGE_TEXT "O My TvBox foi instalado. O computador sera reiniciado em ate 60 segundos. Salve seus arquivos abertos. Depois do proximo login nesta conta, o My TvBox abrira no lugar da area de trabalho. A tela de login do Windows continuara ativa."

Var Modo
Var RPadrao
Var RSimples

Page custom PaginaModo SairModo
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE PortugueseBR

Function .onInit
  StrCpy $Modo "padrao"
  ${If} ${FileExists} "$INSTDIR\modo.txt"
    FileOpen $0 "$INSTDIR\modo.txt" r
    FileRead $0 $1
    FileClose $0
    ${If} $1 == "simples"
      StrCpy $Modo "simples"
    ${EndIf}
  ${EndIf}
FunctionEnd

Function PaginaModo
  !insertmacro MUI_HEADER_TEXT "Como este computador sera usado?" "Apos instalar, o PC reiniciara e esta conta abrira direto no My TvBox."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateRadioButton} 0 8u 100% 12u "Modo padrao"
  Pop $RPadrao
  ${NSD_CreateLabel} 14u 22u 90% 24u "Todas as funcoes a vista: adicionar sites, editar blocos, opcoes e controle pelo celular."
  Pop $0
  ${NSD_CreateRadioButton} 0 56u 100% 12u "Modo simples"
  Pop $RSimples
  ${NSD_CreateLabel} 14u 70u 90% 24u "Para outras pessoas usarem. Blocos grandes e o codigo do celular sempre na tela, sem botoes de ajuste."
  Pop $0
  ${If} $Modo == "simples"
    ${NSD_Check} $RSimples
  ${Else}
    ${NSD_Check} $RPadrao
  ${EndIf}
  nsDialogs::Show
FunctionEnd

Function SairModo
  ${NSD_GetState} $RSimples $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $Modo "simples"
  ${Else}
    StrCpy $Modo "padrao"
  ${EndIf}
FunctionEnd

Section "Instalar"
  SetOutPath "$INSTDIR"
  File /r "dist\win-unpacked\*.*"
  FileOpen $0 "$INSTDIR\modo.txt" w
  FileWrite $0 $Modo
  FileClose $0
  File /oname=Restaurar-Desktop.bat "instalador\Restaurar-Desktop.bat"
  WriteUninstaller "$INSTDIR\Desinstalar.exe"
  CreateShortCut "$DESKTOP\${NOME}.lnk" "$INSTDIR\${NOME}.exe"
  CreateShortCut "$SMPROGRAMS\${NOME}.lnk" "$INSTDIR\${NOME}.exe"
  WriteRegStr HKCU "${CHAVE}" DisplayName "${NOME}"
  WriteRegStr HKCU "${CHAVE}" DisplayVersion "${VERSAO}"
  WriteRegStr HKCU "${CHAVE}" DisplayIcon "$INSTDIR\${NOME}.exe"
  WriteRegStr HKCU "${CHAVE}" UninstallString '"$INSTDIR\Desinstalar.exe"'

  ; Guarda o shell atual só na primeira instalação e mantém a cópia em atualizações.
  ReadRegDWORD $0 HKCU "${CHAVE_KIOSK}" Ativo
  ${If} $0 != 1
    ClearErrors
    ReadRegStr $1 HKCU "${CHAVE_WINLOGON}" Shell
    ${If} ${Errors}
      WriteRegDWORD HKCU "${CHAVE_KIOSK}" TinhaShell 0
      DeleteRegValue HKCU "${CHAVE_KIOSK}" ShellAnterior
    ${Else}
      WriteRegDWORD HKCU "${CHAVE_KIOSK}" TinhaShell 1
      WriteRegStr HKCU "${CHAVE_KIOSK}" ShellAnterior "$1"
    ${EndIf}
  ${EndIf}

  StrCpy $0 '"$INSTDIR\${NOME}.exe"'
  WriteRegStr HKCU "${CHAVE_WINLOGON}" Shell "$0"
  WriteRegDWORD HKCU "${CHAVE_KIOSK}" Ativo 1

  ; Reinicia sem forçar o fechamento de programas abertos; o usuário pode cancelar com shutdown /a.
  ExecWait '"$SYSDIR\shutdown.exe" /r /t 60 /c "My TvBox iniciara apos o proximo login do Windows."'
SectionEnd

Section Uninstall
  ReadRegDWORD $0 HKCU "${CHAVE_KIOSK}" Ativo
  ${If} $0 == 1
    ReadRegDWORD $0 HKCU "${CHAVE_KIOSK}" TinhaShell
    ${If} $0 == 1
      ReadRegStr $1 HKCU "${CHAVE_KIOSK}" ShellAnterior
      WriteRegStr HKCU "${CHAVE_WINLOGON}" Shell "$1"
    ${Else}
      DeleteRegValue HKCU "${CHAVE_WINLOGON}" Shell
    ${EndIf}
    DeleteRegKey HKCU "${CHAVE_KIOSK}"
  ${EndIf}

  Delete "$DESKTOP\${NOME}.lnk"
  Delete "$SMPROGRAMS\${NOME}.lnk"
  DeleteRegKey HKCU "${CHAVE}"
  SetOutPath "$TEMP"
  RMDir /r "$LOCALAPPDATA\Programs\${NOME}"
  MessageBox MB_YESNO|MB_ICONQUESTION "Apagar tambem as contas conectadas nos sites e as configuracoes do launcher?" /SD IDNO IDNO fim
  RMDir /r "$APPDATA\${NOME}"
  fim:
SectionEnd
