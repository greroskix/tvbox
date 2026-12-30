// Globoplay, Spotify, Netflix e outros usam vídeo ou música protegidos, que só tocam em um navegador completo.
// Aqui o launcher abre esse navegador com perfil próprio e o comanda por um canal particular entre os dois
// programas. Se o navegador não aceitar, usa uma porta sorteada, visível só neste computador. As mesmas setas, o OK e os botões do celular funcionam na página.
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const { hostInterno } = require('./rede');
// Endereços deste computador e da casa: os sites abertos por aqui não podem visitar.
const DE_CASA = ['localhost', '*.localhost', '*.local', '0.', '10.', '127.', '169.254.', '192.168.', '[', ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.`)].map(h => ({ urlPattern: `http*://${h}*` }));
const MUNDO = 'minha-tv-box';
const CODIGO = `(() => { if (globalThis.__tvbox) return; const f = {}; globalThis.__tvbox = (c, ...a) => f[c]?.(null, ...a);
const require = () => ({ ipcRenderer: { send: (...a) => tvboxEnviar(JSON.stringify(a)), on: (c, g) => { f[c] = g; } } });
${fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'navegar.js'), 'utf8')}
})()`;
let nav = null;
const http = u => /^https?:/.test(u || '');
async function clicar(s, x, y, direito = false) {
  const n = nav;
  if (!n || !Number.isFinite(x) || !Number.isFinite(y)) return;
  await n.envia('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, s.id);
  const button = direito ? 'right' : 'left';
  for (const type of ['mousePressed', 'mouseReleased']) await n.envia('Input.dispatchMouseEvent', { type, x, y, button, buttons: type === 'mousePressed' ? (direito ? 2 : 1) : 0, clickCount: 1 }, s.id);
}

exports.aberto = () => !!nav?.pronto;
const esperar = ms => new Promise(r => setTimeout(r, ms));
let jeitos = ['canal', 'porta']; // o que falhar sai da lista até o launcher reiniciar
// Devolve true se o navegador abriu com controle. Se não der, devolve false e quem chamou abre o site sem controle.
exports.abrir = async o => {
  await exports.fechar();
  // Sobrou um navegador do launcher aberto de outra vez: fecha antes, senão o novo só repassa o pedido e sai.
  if (o.fecharPerfil && fs.existsSync(path.join(o.perfil, 'lockfile'))) await o.fecharPerfil();
  for (const jeito of [...jeitos]) {
    if (o.cancelado()) break;
    try { if (await tentar(o, jeito)) return true; } catch (e) { o.registrar('controle por ' + jeito, e); }
    if (o.cancelado()) break;
    jeitos = jeitos.filter(x => x !== jeito);
    await exports.fechar();
  }
  return false;
};
async function tentar({ exe, args, env, url, perfil, fecharPerfil, registrar, aoFechar, aoDigitar, aoSenha, aoShorts, aoVideo }, jeito) {
  const canal = jeito === 'canal', arqPorta = path.join(perfil, 'DevToolsActivePort'), inicio = Date.now();
  if (!canal) fs.rmSync(arqPorta, { force: true });
  const p = spawn(exe, [...args, canal ? '--remote-debugging-pipe' : '--remote-debugging-port=0'], { env, detached: process.platform !== 'win32', stdio: canal ? ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] : 'ignore' });
  const n = nav = { p, url, fecharPerfil, pronto: false, vivo: true, seq: 0, espera: new Map(), paginas: [], texto: null };
  let falhou = false;
  const fim = new Promise(r => {
    p.once('error', e => { n.vivo = false; r(e.message); });
    p.once('exit', (cod, sinal) => { n.vivo = false; falhou = cod !== 0; r(`saiu com código ${cod ?? sinal} em ${Date.now() - inicio} ms`); });
  });
  let mandar;
  if (canal) { n.saiu = fim; mandar = t => p.stdio[3].write(t + '\0'); }
  else {
    // O primeiro processo pode sair e deixar outro no lugar: o que vale é a porta que o navegador anota no perfil dele.
    let linhas;
    for (const limite = inicio + 8000; !linhas && nav === n; await esperar(150)) {
      try { const l = fs.readFileSync(arqPorta, 'utf8').split('\n'); if (l.length > 1 && /^\d+$/.test(l[0])) linhas = l; } catch { /* ainda abrindo */ }
      if (!linhas && (Date.now() > limite || (falhou && Date.now() - inicio > 1200))) throw new Error(n.vivo ? 'não respondeu' : await fim);
    }
    if (nav !== n) return false;
    if (!/^\/devtools\/browser\/[\w-]+$/.test(linhas[1].trim())) throw new Error('endereço inesperado');
    const ws = new WebSocket(`ws://127.0.0.1:${linhas[0]}${linhas[1].trim()}`, { perMessageDeflate: false, maxPayload: 64e6 });
    n.saiu = new Promise(r => ws.once('close', () => r('conexão fechada')));
    await new Promise((ok, erro) => { ws.once('open', ok); ws.once('error', erro); });
    ws.on('error', () => {}); ws.on('message', d => { try { chegou(JSON.parse(d)); } catch (e) { registrar('navegador', e); } });
    mandar = t => { if (ws.readyState === 1) ws.send(t); };
  }
  const envia = (method, params = {}, sessionId) => new Promise((ok, erro) => {
    const id = ++n.seq; n.espera.set(id, { ok, erro });
    mandar(JSON.stringify({ id, method, params, sessionId }));
    setTimeout(() => { if (n.espera.delete(id)) erro(new Error('sem resposta: ' + method)); }, 8000);
  });
  n.envia = envia;
  if (canal) for (const s of [p.stdio[3], p.stdio[4]]) s.on('error', () => {});
  const recados = {
    'site-voltar': async s => {
      const h = await envia('Page.getNavigationHistory', {}, s.id), a = h.entries[h.currentIndex - 1];
      if (a && http(a.url)) return envia('Page.navigateToHistoryEntry', { entryId: a.id }, s.id);
      if (n.paginas.length > 1) return envia('Target.closeTarget', { targetId: s.alvo });
      exports.fechar();
    },
    'site-clicar': (s, x, y, direito) => clicar(s, x, y, direito),
    'site-mover': (s, x, y) => Number.isFinite(x) && Number.isFinite(y) && envia('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, s.id),
    'site-tecla': (s, t) => TECLAS[t] && tecla(s, t),
    'site-video': (_s, v) => aoVideo(v), 'site-shorts': (_s, v) => aoShorts(v === true), 'site-senha': (_s, v) => aoSenha(v === true), 'site-digitar': () => aoDigitar(),
    'texto-pronto': async (s, ok) => {
      const t = n.texto; n.texto = null;
      if (!ok || !t) return;
      if (t.t) await envia('Input.insertText', { text: t.t }, s.id);
      if (t.enter) await tecla(s, 'Enter');
    }
  };
  async function preparar(sessionId, info) {
    const s = { id: sessionId, alvo: info.targetId };
    n.paginas.push(s);
    await envia('Page.enable', {}, sessionId);
    await envia('Fetch.enable', { patterns: DE_CASA }, sessionId);
    await envia('Runtime.enable', {}, sessionId);
    await envia('Runtime.addBinding', { name: 'tvboxEnviar', executionContextName: MUNDO }, sessionId);
    await envia('Page.addScriptToEvaluateOnNewDocument', { source: `if (window.top === window) ${CODIGO}`, worldName: MUNDO, runImmediately: true }, sessionId);
    envia('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId).catch(() => {});
  }
  function chegou(m) {
    if (m.id) { const e = n.espera.get(m.id); n.espera.delete(m.id); return e && (m.error ? e.erro(new Error(m.error.message)) : e.ok(m.result)); }
    const q = m.params || {}, s = n.paginas.find(x => x.id === m.sessionId);
    if (m.method === 'Target.attachedToTarget') {
      const seguir = () => envia('Runtime.runIfWaitingForDebugger', {}, q.sessionId).catch(() => {});
      if (q.targetInfo.type === 'page' && /^(https?:|about:blank$|$)/.test(q.targetInfo.url)) return preparar(q.sessionId, q.targetInfo).catch(e => registrar('navegador', e)).then(seguir);
      return seguir();
    }
    if (m.method === 'Target.detachedFromTarget') { n.paginas = n.paginas.filter(x => x.id !== q.sessionId); return; }
    if (m.method === 'Fetch.requestPaused') {
      let h = 'localhost'; try { h = new URL(q.request.url).hostname; } catch { /* endereço estranho: recusa */ }
      const recusa = hostInterno(h) && h !== new URL(n.url).hostname;
      return envia(recusa ? 'Fetch.failRequest' : 'Fetch.continueRequest', { requestId: q.requestId, ...(recusa ? { errorReason: 'BlockedByClient' } : {}) }, m.sessionId).catch(() => {});
    }
    if (m.method === 'Runtime.executionContextCreated' && s && q.context.name === MUNDO && q.context.auxData?.frameId === s.alvo) s.ctx = q.context.id;
    else if (m.method === 'Runtime.executionContextDestroyed' && s && s.ctx === q.executionContextId) s.ctx = null;
    else if (m.method === 'Runtime.bindingCalled' && s && q.executionContextId === s.ctx && s === n.paginas.at(-1)) {
      let a; try { a = JSON.parse(q.payload); } catch { return; }
      if (Array.isArray(a) && Object.hasOwn(recados, a[0])) Promise.resolve(recados[a[0]](s, ...a.slice(1))).catch(e => registrar('navegador ' + a[0], e));
    }
  }
  let resto = Buffer.alloc(0);
  if (canal) p.stdio[4].on('data', d => {
    resto = Buffer.concat([resto, d]);
    for (let i; (i = resto.indexOf(0)) >= 0; resto = resto.subarray(i + 1)) { try { chegou(JSON.parse(resto.toString('utf8', 0, i))); } catch (e) { registrar('navegador', e); } }
  });
  n.saiu.then(motivo => { for (const e of n.espera.values()) e.erro(new Error(motivo)); n.espera.clear(); if (nav === n) nav = null; if (n.pronto && !n.trocando) aoFechar(); });
  // Sem downloads: quem está com o celular não consegue baixar arquivos para este computador.
  await envia('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(e => registrar('bloqueio de downloads', e));
  await envia('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  if (nav !== n) return false;
  n.pronto = true;
  return true;
}
const TECLAS = { ArrowRight: 39, ArrowLeft: 37, Escape: 27, Enter: 13, ' ': 32, f: 70, Backspace: 8 };
async function tecla(s, key) {
  const c = { key, code: key === ' ' ? 'Space' : key === 'f' ? 'KeyF' : key, windowsVirtualKeyCode: TECLAS[key], nativeVirtualKeyCode: TECLAS[key] }, text = { Enter: '\r', ' ': ' ', f: 'f' }[key];
  await nav?.envia('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...c }, s.id);
  await nav?.envia('Input.dispatchKeyEvent', { type: 'keyUp', ...c }, s.id);
}
const atual = () => nav?.paginas.at(-1);
const rodar = (expression, naPagina) => { const s = atual(); if (s && (naPagina || s.ctx)) return nav.envia('Runtime.evaluate', { expression, userGesture: true, ...(naPagina ? {} : { contextId: s.ctx }) }, s.id).catch(() => {}); };
exports.comando = k => rodar(`__tvbox('comando', ${JSON.stringify(k)})`);
exports.mover = async (x, y) => {
  const s = atual(); if (!s) return;
  const r = await nav.envia('Runtime.evaluate', { expression: '({w:innerWidth,h:innerHeight})', returnByValue: true }, s.id).catch(() => null);
  if (!r?.result?.value) return;
  const px = x * r.result.value.w, py = y * r.result.value.h;
  await nav.envia('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px, y: py }, s.id).catch(() => {});
};
exports.clicar = async (x, y, direito = false) => { const s = atual(); if (!s) return; const r = await nav.envia('Runtime.evaluate', { expression: '({w:innerWidth,h:innerHeight})', returnByValue: true }, s.id).catch(() => null); if (r?.result?.value) { const { w, h } = r.result.value; await clicar(s, x * w, y * h, direito); } };
exports.texto = (t, enter) => { if (nav) { nav.texto = { t, enter }; rodar(`__tvbox('preparar-texto')`); } };
exports.apagar = () => { const s = atual(); if (s) tecla(s, 'Backspace').catch(() => {}); };
exports.emFoco = () => !!nav?.pronto;
// Fecha de verdade: pede para sair e, se demorar, encerra o navegador do launcher (nunca o do dia a dia).
let fechando = Promise.resolve();
exports.fechar = () => { fechando = Promise.all([fechando, encerrar()]).then(() => {}); return fechando; };
async function encerrar() {
  const n = nav; if (!n) return;
  nav = null; n.trocando = true; n.saiu ||= Promise.resolve();
  n.envia?.('Browser.close').catch(() => {});
  await Promise.race([n.saiu, new Promise(r => setTimeout(r, 1200))]);
  if (n.fecharPerfil) await n.fecharPerfil().catch(() => {});
  else try { process.kill(-n.p.pid, 'SIGKILL'); } catch { /* já fechou */ }
  await Promise.race([n.saiu, new Promise(r => setTimeout(r, 1000))]);
}
