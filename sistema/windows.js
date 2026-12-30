const { spawn, execFile } = require('child_process');
const { shell } = require('electron');
const path = require('path');
const fs = require('fs');

// Sempre o caminho completo: só o nome deixaria um arquivo falso na pasta ser aberto no lugar do programa do Windows.
const sys = n => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', n);

module.exports = ({ pasta, dados, iniciar }) => {
  const alvoShell = i => i.tipo === 'app' ? 'shell:AppsFolder\\' + i.alvo : i.alvo;
  return {
    // Extrai os ícones para os arquivos indicados: [{ item, arquivo }]
    async extrairIcones() {},
    async abrirApp(item) {
      if (item.tipo === 'app') return iniciar(path.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'), [alvoShell(item)]);
      if (!fs.existsSync(item.alvo)) throw new Error('O arquivo não existe mais');
      const e = await shell.openPath(item.alvo);
      if (e) throw new Error(e);
    },
    // Descobre qual navegador está definido como padrão no Windows para links https://.
    navegadorPadrao: () => new Promise(ok => {
      execFile(sys('reg.exe'), ['query', 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice', '/v', 'ProgId'], { windowsHide: true, timeout: 5000 }, (e, out) => {
        if (e || !out) return ok(null);
        const m = /ProgId\s+REG_SZ\s+(\S+)/i.exec(out)?.[1] || '';
        const mapa = [
          [/^ChromeHTML/i, 'chrome'],
          [/^MSEdgeHTM/i, 'edge'],
          [/^BraveHTML/i, 'brave'],
          [/^VivaldiHTM/i, 'vivaldi'],
          [/^OperaGXStable/i, 'operagx'],
          [/^OperaStable/i, 'opera'],
          [/^FirefoxURL/i, 'firefox']
        ];
        const achado = mapa.find(([re]) => re.test(m));
        ok(achado ? achado[1] : null);
      });
    }),
    navegadores() {
      const bases = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
      return [
        ['chrome', 'Google Chrome', 'Google\\Chrome\\Application\\chrome.exe'],
        ['edge', 'Microsoft Edge', 'Microsoft\\Edge\\Application\\msedge.exe'],
        ['brave', 'Brave', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'],
        ['vivaldi', 'Vivaldi', 'Vivaldi\\Application\\vivaldi.exe'],
        ['opera', 'Opera', 'Programs\\Opera\\opera.exe'],
        ['operagx', 'Opera GX', 'Programs\\Opera GX\\opera.exe'],
        ['firefox', 'Firefox', 'Mozilla Firefox\\firefox.exe']
      ].flatMap(([id, nome, rel]) => {
        const exe = bases.map(b => path.join(b, rel)).find(p => fs.existsSync(p));
        return exe ? [{ id, nome, exe, perfil: path.join(dados, 'navegador-' + id) }] : [];
      });
    },
    administrador: () => new Promise(ok => execFile(sys('whoami.exe'), ['/groups'], { windowsHide: true, timeout: 5000 }, (e, t) => ok(!e && /S-1-16-(12288|16384)/.test(t)))),
    async voltarAoWindows() {
      const codigo = [
        "$ErrorActionPreference='Stop'",
        "$k='HKCU:\\Software\\MyTvBox\\Kiosk'",
        "$w='HKCU:\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon'",
        "$p=Get-ItemProperty -Path $k -ErrorAction SilentlyContinue",
        "if ($null -ne $p -and [int]$p.Ativo -eq 1) {",
        "  if ([int]$p.TinhaShell -eq 1) {",
        "    $s=[string]$p.ShellAnterior; if ([string]::IsNullOrWhiteSpace($s)) { $s='explorer.exe' }",
        "    New-Item -Path $w -Force | Out-Null; New-ItemProperty -Path $w -Name Shell -Value $s -PropertyType String -Force | Out-Null",
        "  } else { Remove-ItemProperty -Path $w -Name Shell -ErrorAction SilentlyContinue }",
        "  Remove-Item -Path $k -Recurse -Force -ErrorAction SilentlyContinue",
        "} else {",
        "  $atual=Get-ItemProperty -Path $w -Name Shell -ErrorAction SilentlyContinue",
        "  if ($null -ne $atual -and [string]$atual.Shell -match '(?i)My TvBox\\.exe') { New-Item -Path $w -Force | Out-Null; New-ItemProperty -Path $w -Name Shell -Value 'explorer.exe' -PropertyType String -Force | Out-Null }",
        "}"
      ].join('\r\n');
      await new Promise((ok, erro) => execFile(sys('WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(codigo, 'utf16le').toString('base64')], { windowsHide: true, timeout: 10000 }, e => e ? erro(e) : ok()));
      await new Promise((ok, erro) => {
        const explorer = spawn(sys('explorer.exe'), [], { detached: true, stdio: 'ignore' });
        explorer.once('error', erro);
        explorer.once('spawn', ok);
        explorer.unref();
      });
    },
    ajustarVolume: delta => new Promise((ok, erro) => {
      const tecla = delta > 0 ? 175 : 174;
      const codigo = `Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class TvBoxVolume { [DllImport("user32.dll")] public static extern void keybd_event(byte tecla, byte scan, uint flags, UIntPtr extra); }'; [TvBoxVolume]::keybd_event(${tecla}, 0, 0, [UIntPtr]::Zero); [TvBoxVolume]::keybd_event(${tecla}, 0, 2, [UIntPtr]::Zero)`;
      execFile(sys('WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(codigo, 'utf16le').toString('base64')], { windowsHide: true, timeout: 5000 }, e => e ? erro(e) : ok());
    }),
    fechar: pid => spawn(sys('taskkill.exe'), ['/PID', String(pid), '/T', '/F'], { windowsHide: true }).on('error', () => {}),
    desligar: () => spawn(sys('shutdown.exe'), ['/s', '/t', '0'], { windowsHide: true })
  };
};
