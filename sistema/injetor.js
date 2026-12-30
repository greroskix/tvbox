// Teclas de volume e mídia, e ponteiro global do Windows controlado pelo touchpad do celular.
// Só entram aqui nomes desta lista e números: nenhum texto vindo do celular chega ao sistema.
const { spawn, execFile } = require('child_process');
const path = require('path');
const WIN = process.platform === 'win32';
const T = {
  cima: 0x26, baixo: 0x28, esquerda: 0x25, direita: 0x27, enter: 0x0D, alt: 0x12, f11: 0x7A,
  volmais: 0xAF, volmenos: 0xAE, mudo: 0xAD, play: 0xB3
};
const COMBOS = { voltar: ['alt', 'esquerda'], telacheia: ['f11'] };
let proc = null, pronto = null;

exports.ligar = pasta => {
  if (!WIN) return Promise.resolve(true);
  if (pronto) return pronto;
  pronto = new Promise(ok => {
    const p = proc = spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(pasta, 'ps', 'injetor.ps1')], { windowsHide: true });
    const falha = () => { if (proc === p) { proc = null; pronto = null; } ok(false); };
    p.on('error', falha); p.on('exit', falha);
    p.stdin.on('error', () => {}); p.stderr.resume();
    p.stdout.on('data', d => { if (String(d).includes('pronto')) ok(true); });
  });
  return pronto;
};
exports.desligar = () => { proc?.stdin.end(); proc = null; pronto = null; };
const enviar = l => { if (proc?.stdin.writable) proc.stdin.write(l + '\n'); };

// Linux: usa os comandos de som do próprio sistema, sem criar teclado ou mouse virtual.
const rodar = (c, a) => new Promise((ok, erro) => execFile(c, a, { timeout: 3000 }, (e, s) => e ? erro(e) : ok(s)));
async function teclaLinux(n) {
  if (n === 'play') {
    const nomes = (await rodar('/usr/bin/gdbus', ['call', '--session', '--dest', 'org.freedesktop.DBus', '--object-path', '/org/freedesktop/DBus', '--method', 'org.freedesktop.DBus.ListNames'])).match(/org\.mpris\.MediaPlayer2\.[\w.-]+/g) || [];
    if (nomes[0]) await rodar('/usr/bin/gdbus', ['call', '--session', '--dest', nomes[0], '--object-path', '/org/mpris/MediaPlayer2', '--method', 'org.mpris.MediaPlayer2.Player.PlayPause']);
    return;
  }
  const s = '@DEFAULT_AUDIO_SINK@', w = { volmais: ['set-volume', '-l', '1.0', s, '5%+'], volmenos: ['set-volume', s, '5%-'], mudo: ['set-mute', s, 'toggle'] }[n];
  if (!w) return;
  try { await rodar('/usr/bin/wpctl', w); }
  catch {
    if (n === 'volmais' && +/(\d+)%/.exec(await rodar('/usr/bin/pactl', ['get-sink-volume', '@DEFAULT_SINK@']))?.[1] >= 100) return;
    await rodar('/usr/bin/pactl', { volmais: ['set-sink-volume', '@DEFAULT_SINK@', '+5%'], volmenos: ['set-sink-volume', '@DEFAULT_SINK@', '-5%'], mudo: ['set-sink-mute', '@DEFAULT_SINK@', 'toggle'] }[n]);
  }
}
exports.tecla = n => {
  if (!Object.hasOwn(T, n) && !Object.hasOwn(COMBOS, n)) return;
  if (!WIN) return teclaLinux(n).catch(() => {});
  const c = COMBOS[n] || [n];
  c.forEach(k => enviar(`k ${T[k]} 1`));
  [...c].reverse().forEach(k => enviar(`k ${T[k]} 0`));
};
exports.mover = (x, y) => enviar(`m ${x | 0} ${y | 0}`);
exports.rolar = v => enviar(`w ${v | 0}`);
exports.botao = (b, v) => { if (b === 'l' || b === 'r') enviar(`b ${b} ${v ? 1 : 0}`); };
