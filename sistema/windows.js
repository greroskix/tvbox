const { spawn, execFile } = require('child_process');
const { shell } = require('electron');
const path = require('path');
const fs = require('fs');

function powershell(script, args) {
  return new Promise((ok, erro) => {
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    const p = spawn(exe, ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, ...args], { windowsHide: true });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('error', erro);
    p.on('close', c => c === 0 ? ok() : erro(new Error(err || 'código ' + c)));
  });
}

// Sempre o caminho completo: só o nome deixaria um arquivo falso na pasta ser aberto no lugar do programa do Windows.
const sys = n => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', n);

module.exports = ({ pasta, dados, iniciar }) => {
  const alvoShell = i => i.tipo === 'app' ? 'shell:AppsFolder\\' + i.alvo : i.alvo;
  return {
    // Extrai os ícones para os arquivos indicados: [{ item, arquivo }]
    async extrairIcones(lista) {
      const ent = path.join(dados, `icones-${process.hrtime.bigint()}.json`);
      fs.writeFileSync(ent, JSON.stringify(lista.map(l => ({ alvo: alvoShell(l.item), arquivo: l.arquivo }))));
      try { await powershell(path.join(pasta, 'ps', 'icons.ps1'), ['-Entrada', ent]); }
      finally { fs.rmSync(ent, { force: true }); }
    },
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
    // A permissão do instalador só vale em rede "Privada"; avisa quando o Windows marcou esta rede como "Pública".
    redePublica: () => new Promise(ok => {
      const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe');
      execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', '(Get-NetConnectionProfile).NetworkCategory'], { windowsHide: true, timeout: 15000 },
        (e, s) => ok(!e && /Public/.test(s) && !/Private|DomainAuthenticated/.test(s)));
    }),
    // Fecha o navegador que usa este perfil (o do launcher), nunca o do dia a dia. Pede com educação antes de encerrar, para não perder logins.
    fecharPerfil: perfil => new Promise(ok => {
      const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe');
      const achar = "function A { Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(chrome|msedge|brave|vivaldi|opera|firefox)\\.exe$' -and $_.CommandLine -and $_.CommandLine.IndexOf($env:TVBOX_PERFIL, [StringComparison]::OrdinalIgnoreCase) -ge 0 } }";
      execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', achar + "; $l = @(A); if ($l.Count) { foreach ($p in $l) { $x = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue; if ($x -and $x.MainWindowHandle -ne 0) { [void]$x.CloseMainWindow() } }; Start-Sleep -Milliseconds 800; A | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } }"],
        { windowsHide: true, timeout: 15000, env: { ...process.env, TVBOX_PERFIL: perfil } }, () => ok());
    }),
    // Rodando como administrador? O launcher nunca deve ficar assim, porque recebe comandos do celular e abre sites.
    administrador: () => new Promise(ok => execFile(sys('whoami.exe'), ['/groups'], { windowsHide: true, timeout: 5000 }, (e, t) => ok(!e && /S-1-16-(12288|16384)/.test(t)))),
    // Garante que o Explorer (área de trabalho normal do Windows) esteja rodando ao sair da TV Box.
    voltarParaWindows: () => {
      const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe');
      const explorer = path.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe');
      execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', "if (-not (Get-Process explorer -ErrorAction SilentlyContinue)) { Start-Process -FilePath $env:TVBOX_EXPLORER }"],
        { windowsHide: true, timeout: 5000, env: { ...process.env, TVBOX_EXPLORER: explorer } }, () => {});
    },
    fechar: pid => spawn(sys('taskkill.exe'), ['/PID', String(pid), '/T', '/F'], { windowsHide: true }).on('error', () => {}),
    desligar: () => spawn(sys('shutdown.exe'), ['/s', '/t', '0'], { windowsHide: true })
  };
};
