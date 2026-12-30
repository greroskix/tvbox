const { spawn, execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const HOME = os.homedir();
const DADOS_XDG = [...new Set([
  process.env.XDG_DATA_HOME || path.join(HOME, '.local/share'),
  path.join(HOME, '.local/share/flatpak/exports/share'),
  ...(process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').filter(Boolean),
  '/usr/share', '/var/lib/flatpak/exports/share', '/var/lib/snapd/desktop'
].map(p => p.replace(/\/+$/, '')))];

function lerDesktop(arq) {
  let dentro = false; const r = {};
  for (const l of fs.readFileSync(arq, 'utf8').split('\n')) {
    if (l.startsWith('[')) { if (dentro) break; dentro = l.trim() === '[Desktop Entry]'; continue; }
    const i = l.indexOf('=');
    if (dentro && i > 0) r[l.slice(0, i).trim()] = l.slice(i + 1).trim();
  }
  return r;
}

let indice = null; // nome do ícone -> melhor arquivo, dos temas instalados
function indexarIcones() {
  indice = new Map();
  const nota = p => {
    if (p.endsWith('.svg')) return p.includes('symbolic') ? 1 : 900;
    const m = /(\d+)x\d+/.exec(p); return m ? Math.min(+m[1], 512) : 40;
  };
  const guardar = (p, bonus) => {
    const e = path.extname(p); if (e !== '.png' && e !== '.svg') return;
    const n = path.basename(p, e), v = nota(p) + bonus, a = indice.get(n);
    if (!a || v > a.v) indice.set(n, { p, v });
  };
  const andar = (d, bonus, prof) => {
    let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      const p = path.join(d, e.name);
      if (/\.(png|svg)$/.test(e.name)) guardar(p, bonus);
      else if (prof && (e.isDirectory() || e.isSymbolicLink()) && !/^(actions|status|mimetypes|places|emblems|animations|panel|symbolic)$/.test(e.name)) andar(p, bonus, prof - 1);
    }
  };
  for (const b of DADOS_XDG) {
    // hicolor guarda o ícone oficial que veio com o próprio programa: tem prioridade.
    andar(path.join(b, 'icons/hicolor'), 2000, 3);
    andar(path.join(b, 'pixmaps'), 500, 0);
    let temas = []; try { temas = fs.readdirSync(path.join(b, 'icons')); } catch { /* sem temas */ }
    for (const t of temas) if (t !== 'hicolor') andar(path.join(b, 'icons', t), 0, 3);
  }
}
function acharIcone(nome) {
  if (!nome) return null;
  if (nome.startsWith('/')) return fs.existsSync(nome) ? nome : null;
  if (!indice) indexarIcones();
  return (indice.get(nome) || indice.get(nome.replace(/\.(png|svg|xpm)$/, '')))?.p || null;
}

function limpo() { const e = { ...process.env }; delete e.CHROME_DESKTOP; delete e.ELECTRON_RUN_AS_NODE; return e; }
const noPath = n => (process.env.PATH || '/usr/bin').split(':').concat('/snap/bin').map(d => path.join(d, n)).find(p => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } });
const gio = arq => new Promise((ok, erro) => execFile('/usr/bin/gio', ['launch', arq], { env: limpo() }, (e, _s, err) => e ? erro(new Error(err || e.message)) : ok()));

module.exports = ({ dados, iniciar }) => ({
  async extrairIcones(lista) {
    for (const { item, arquivo } of lista) {
      try {
        const p = item.alvo.endsWith('.desktop') ? acharIcone(lerDesktop(item.alvo).Icon) : null;
        if (p) fs.copyFileSync(p, arquivo);
      } catch { /* fica com a letra */ }
    }
  },
  async abrirApp(item) {
    if (!fs.existsSync(item.alvo)) throw new Error('O arquivo não existe mais');
    if (item.alvo.endsWith('.desktop')) return gio(item.alvo);
    fs.accessSync(item.alvo, fs.constants.X_OK);
    return iniciar(item.alvo, [], limpo());
  },
  navegadores() {
    return [
      ['chrome', 'Google Chrome', ['google-chrome-stable', 'google-chrome'], 'com.google.Chrome'],
      ['brave', 'Brave', ['brave-browser', 'brave'], 'com.brave.Browser'],
      ['edge', 'Microsoft Edge', ['microsoft-edge-stable', 'microsoft-edge'], 'com.microsoft.Edge'],
      ['chromium', 'Chromium', ['chromium', 'chromium-browser'], 'org.chromium.Chromium'],
      ['vivaldi', 'Vivaldi', ['vivaldi-stable', 'vivaldi'], 'com.vivaldi.Vivaldi'],
      ['opera', 'Opera', ['opera'], 'com.opera.Opera'],
      ['firefox', 'Firefox', ['firefox'], 'org.mozilla.firefox']
    ].flatMap(([id, nome, cmds, flat]) => {
      const exe = cmds.map(noPath).find(Boolean);
      if (exe) {
        // Navegador snap só escreve dentro da própria pasta.
        const snap = exe.startsWith('/snap/') && path.join(HOME, 'snap', path.basename(exe), 'common', 'minha-tv-box');
        return [{ id, nome, exe, perfil: snap || path.join(dados, 'navegador-' + id) }];
      }
      const fp = ['/var/lib/flatpak/exports/bin/', path.join(HOME, '.local/share/flatpak/exports/bin/')].map(b => b + flat).find(p => fs.existsSync(p));
      return fp ? [{ id, nome, exe: fp, perfil: path.join(HOME, '.var/app', flat, 'data/minha-tv-box') }] : [];
    });
  },
  ambiente: limpo,
  async ajustarVolume(delta) {
    const tentativas = [
      ['/usr/bin/wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', delta > 0 ? '5%+' : '5%-']],
      ['/usr/bin/pactl', ['set-sink-volume', '@DEFAULT_SINK@', delta > 0 ? '+5%' : '-5%']]
    ];
    let ultimo;
    for (const [exe, args] of tentativas) try {
      await new Promise((ok, erro) => execFile(exe, args, { timeout: 3000 }, e => e ? erro(e) : ok()));
      return;
    } catch (e) { ultimo = e; }
    throw ultimo || new Error('Controle de volume indisponível');
  },
  fechar: pid => { try { process.kill(-pid, 'SIGTERM'); } catch { /* já fechou */ } },
  desligar: () => spawn('/usr/bin/systemctl', ['poweroff']),
  // No Zorin/GNOME o atalho é registrado no próprio sistema, porque no Wayland um app não pode capturar teclas dos outros.
  atalhoGnome(exe) {
    const base = 'org.gnome.settings-daemon.plugins.media-keys';
    const cam = '/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/minha-tv-box/';
    const gs = (...a) => new Promise((ok, erro) => execFile('/usr/bin/gsettings', a, (e, s) => e ? erro(e) : ok(s.trim())));
    return (async () => {
      const atual = await gs('get', base, 'custom-keybindings');
      if (!atual.includes(cam)) {
        const lista = [...atual.matchAll(/'([^']+)'/g)].map(m => m[1]).concat(cam);
        const s = `${base}.custom-keybinding:${cam}`;
        await gs('set', s, 'name', 'Minha TV Box');
        await gs('set', s, 'command', exe);
        await gs('set', s, 'binding', '<Control><Alt>h');
        await gs('set', base, 'custom-keybindings', `[${lista.map(l => `'${l}'`).join(', ')}]`);
      }
      return true;
    })().catch(() => false);
  }
});
