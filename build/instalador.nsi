Unicode true
SetCompressor /SOLID lzma
!include MUI2.nsh
!include nsDialogs.nsh
!include LogicLib.nsh
!define NOME "My TvBox"
!define CHAVE "Software\Microsoft\Windows\CurrentVersion\Uninstall\MyTvBox"
!define REGRA "My TvBox (controle pelo celular)"
!define INICIO "Software\Microsoft\Windows\CurrentVersion\Run"
Name "${NOME}"
OutFile "../dist/My-TvBox-Windows.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\${NOME}"
BrandingText " "
ManifestDPIAware true
!define MUI_ICON icon.ico
!define MUI_UNICON icon.ico
!define MUI_FINISHPAGE_RUN "$INSTDIR\${NOME}.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir o My TvBox agora"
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
  !insertmacro MUI_HEADER_TEXT "Como este computador vai ser usado?" "O launcher vai abrir sempre no modo escolhido."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateRadioButton} 0 8u 100% 12u "Modo padrão"
  Pop $RPadrao
  ${NSD_CreateLabel} 14u 22u 90% 24u "Todas as funções à vista: adicionar sites, editar blocos, opções e controle pelo celular."
  Pop $0
  ${NSD_CreateRadioButton} 0 56u 100% 12u "Modo simples"
  Pop $RSimples
  ${NSD_CreateLabel} 14u 70u 90% 24u "Para outras pessoas usarem. Blocos grandes e o código do celular sempre na tela, sem botões de ajuste."
  Pop $0
  ${NSD_CreateLabel} 0 100u 100% 40u "O launcher abre sozinho quando o Windows iniciar. Você pode trocar o modo depois, em Opções.$\r$\n$\r$\nNo final, o Windows vai pedir permissão: clique em Sim para o celular poder se conectar ao launcher. O firewall continua ligado."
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

Section
  nsExec::Exec '"$SYSDIR\taskkill.exe" /IM "${NOME}.exe" /F'
  Sleep 800
  RMDir /r "$LOCALAPPDATA\Programs\${NOME}\resources"
  SetOutPath "$INSTDIR"
  File /r "../dist/win-unpacked/*.*"
  FileOpen $0 "$INSTDIR\modo.txt" w
  FileWrite $0 $Modo
  FileClose $0
  WriteUninstaller "$INSTDIR\Desinstalar.exe"
  SetOutPath "$SYSDIR"
  ; Permite o controle pelo celular: só este programa, só estas portas, só em rede privada e só para aparelhos da mesma rede.
  ; Antes apaga as regras antigas deste mesmo programa, porque um bloqueio salvo venceria a permissão.
  DetailPrint "Pedindo permissão para o controle pelo celular..."
  ExecShellWait "runas" "$SYSDIR\cmd.exe" '/s /c ""$SYSDIR\netsh.exe" advfirewall firewall delete rule name=all program="$INSTDIR\${NOME}.exe" & "$SYSDIR\netsh.exe" advfirewall firewall add rule name="${REGRA}" dir=in action=allow program="$INSTDIR\${NOME}.exe" protocol=TCP localport=8770-8775 remoteip=localsubnet profile=private"' SW_HIDE
  SetOutPath "$INSTDIR"
  CreateShortCut "$DESKTOP\${NOME}.lnk" "$INSTDIR\${NOME}.exe"
  CreateShortCut "$SMPROGRAMS\${NOME}.lnk" "$INSTDIR\${NOME}.exe"
  WriteRegStr HKCU "${INICIO}" "MyTvBox" '"$INSTDIR\${NOME}.exe" --inicio'
  WriteRegStr HKCU "${CHAVE}" DisplayName "${NOME}"
  WriteRegStr HKCU "${CHAVE}" DisplayVersion "2.8.0"
  WriteRegStr HKCU "${CHAVE}" DisplayIcon "$INSTDIR\${NOME}.exe"
  WriteRegStr HKCU "${CHAVE}" UninstallString '"$INSTDIR\Desinstalar.exe"'
SectionEnd

Section Uninstall
  nsExec::Exec '"$SYSDIR\taskkill.exe" /IM "${NOME}.exe" /F'
  Sleep 800
  Delete "$DESKTOP\${NOME}.lnk"
  Delete "$SMPROGRAMS\${NOME}.lnk"
  DeleteRegValue HKCU "${INICIO}" "MyTvBox"
  ExecShellWait "runas" "$SYSDIR\netsh.exe" 'advfirewall firewall delete rule name="${REGRA}"' SW_HIDE
  DeleteRegKey HKCU "${CHAVE}"
  ; Caminho fixo: nunca apaga outra pasta.
  SetOutPath "$TEMP"
  RMDir /r "$LOCALAPPDATA\Programs\${NOME}"
  MessageBox MB_YESNO|MB_ICONQUESTION "Apagar também as contas conectadas nos sites e as configurações do launcher?" /SD IDNO IDNO fim
  RMDir /r "$APPDATA\${NOME}"
  fim:
SectionEnd
