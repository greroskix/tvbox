const $ = s => document.querySelector(s);
// A chave vem depois do # do link; fica guardada para o atalho na tela inicial continuar funcionando.
let chave = location.hash.slice(1);
try { if (chave) localStorage.chave = chave; else chave = localStorage.chave || ''; } catch { /* navegação privada */ }

let ws, tentar, recusado = false, lugar = '', simples = false, mouseGlobal = false;
const estado = (t, ruim) => { $('#estado').textContent = t; $('#estado').classList.toggle('ruim', !!ruim); };
/* Mensagens criptografadas com a chave do QR Code. A chave em si nunca passa pela rede. */
const cofre = nacl.hash(new TextEncoder().encode('minha-tv-box:' + chave)).subarray(0, 32);
const b64 = u => { let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
const de64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let desafio = null, numero = 0, despedida = null, vivo = false;
const enviar = m => {
  if (ws?.readyState !== 1 || !desafio) return;
  const n = nacl.randomBytes(24), t = nacl.secretbox(new TextEncoder().encode(JSON.stringify({ de: 'cel', s: desafio, n: ++numero, m })), n, cofre), j = new Uint8Array(24 + t.length);
  j.set(n); j.set(t, 24); ws.send(b64(j));
};
function decifrar(d) {
  try {
    const b = de64(d), t = nacl.secretbox.open(b.subarray(24), b.subarray(0, 24), cofre), p = t && JSON.parse(new TextDecoder().decode(t));
    return p && p.de === 'pc' && p.s === desafio ? p.m : null;
  } catch { return null; }
}
const vibrar = ms => navigator.vibrate?.(ms);
function conectar() {
  clearTimeout(tentar);
  if (!chave) return estado('Leia de novo o código na tela do computador.', true);
  if (ws && ws.readyState < 2) return;
  ws = new WebSocket(`ws://${location.host}`);
  desafio = null; numero = 0;
  ws.onmessage = e => {
    if (!desafio) { desafio = JSON.parse(e.data).desafio; return enviar({ oi: 1 }); }
    const m = decifrar(e.data); if (!m) return;
    if (despedida !== null || !vivo) { despedida = null; vivo = true; for (const b of document.querySelectorAll('footer button, #ok')) b.disabled = false; }
    if (m.aviso) estado(m.aviso, true);
    if ('simples' in m) { simples = m.simples; document.body.classList.toggle('simples', simples); $('[data-k=inicio]').textContent = simples ? 'Tela inicial' : 'Início'; }
    if (m.lugar) {
      lugar = m.lugar;
      mouseGlobal = m.mouseGlobal === true;
      estado({ launcher: 'Conectado à tela inicial', site: 'Conectado ao site', programa: 'Programa aberto. As setas voltam à tela inicial.', navegador: 'Aberto no navegador. Toque em Início para sair.' }[lugar]);
      $('#texto').disabled = $('#falar').disabled = !m.escreve; $('#escrever').hidden = !m.escreve; $('#menu').hidden = !m.menu;
      $('[data-k=play]').disabled = lugar === 'launcher';
      $('#bEditar').hidden = lugar !== 'launcher';
      $('#bPesquisar').hidden = lugar !== 'site';
      $('#cliqueEsq').disabled = $('#cliqueDir').disabled = !vivo || !mouseGlobal;
      $('#touchpad').setAttribute('aria-disabled', !vivo || !mouseGlobal);
      $('#mouseStatus').textContent = mouseGlobal ? 'Move o ponteiro em qualquer tela do computador.' : 'O touchpad global está disponível no Windows.';
      for (const b of document.querySelectorAll('#disco button, [data-k=voltar]')) b.disabled = lugar === 'navegador';
    }
    if (Array.isArray(m.programas)) listarProgramas(m.programas);
    for (const c of ['shorts', 'video']) if (c in m) document.querySelectorAll(`[data-se=${c}]`).forEach(e => { e.hidden = !m[c]; });
    if ('shorts' in m) $('[data-k=play]').parentElement.hidden = m.shorts; // nos Shorts, OK já pausa
    // Só aparecem os botões que o site aberto tem naquele momento.
    if (Array.isArray(m.botoes)) for (const f of document.querySelectorAll('[data-extras]')) { for (const b of f.children) b.hidden = !m.botoes.includes(b.dataset.k); f.hidden = [...f.children].every(b => b.hidden); }
    if ('pular' in m) $('#pular').hidden = !m.pular;
    if ('senha' in m) modoSenha(m.senha);
    if (m.digitar) { aba('mouse'); $('#texto').focus(); estado('Escreva ou fale, e toque em Enviar'); }
  };
  ws.onclose = e => {
    vivo = false;
    if (e.code === 4001) { recusado = true; return estado('Este código não vale mais. Leia o novo na tela do computador.', true); }
    if (e.code === 4002) despedida = e.reason;
    aba(false); $('#menu').hidden = $('#escrever').hidden = true;
    for (const b of document.querySelectorAll('#disco button, footer button, #cliqueEsq, #cliqueDir')) b.disabled = true;
    // Launcher fechado ou minimizado: desconectado de propósito. Volta sozinho quando ele for aberto no computador.
    if (despedida) { estado(despedida === 'minimizado' ? 'Launcher minimizado. O celular foi desconectado.' : 'Launcher fechado. O celular foi desconectado.'); tentar = setTimeout(conectar, 4000); return; }
    estado('Sem conexão. Confira se está no mesmo Wi-Fi e se o launcher está aberto.', true);
    tentar = setTimeout(conectar, 1500);
  };
}
addEventListener('visibilitychange', () => { if (!document.hidden && !recusado) conectar(); });

/* Aba Programas: tocar no logo já abre na TV. */
function aba(p) {
  const mouse = p === 'mouse', programas = p === true || p === 'programas';
  $('#programas').hidden = !programas; $('#setas').hidden = mouse || programas; $('#mouse').hidden = !mouse; $('#botoes').hidden = mouse || programas;
  $('#aProgramas').setAttribute('aria-selected', programas); $('#aSetas').setAttribute('aria-selected', !mouse && !programas); $('#aMouse').setAttribute('aria-selected', mouse);
}
$('#aSetas').onclick = () => aba(false); $('#aProgramas').onclick = () => aba('programas'); $('#aMouse').onclick = () => aba('mouse');
function listarProgramas(l) {
  $('#programas').replaceChildren(...l.map(p => {
    const b = document.createElement('button'), n = document.createElement('span');
    n.textContent = p.nome;
    if (p.img && p.img.startsWith('data:image/')) { const i = document.createElement('img'); i.src = p.img; i.alt = ''; b.append(i); }
    else { const i = document.createElement('i'); i.textContent = p.nome[0]?.toUpperCase() || '?'; b.append(i); }
    b.append(n);
    b.onclick = () => { vibrar(20); enviar({ abrir: p.uid }); estado(`Abrindo ${p.nome}…`); aba(false); };
    return b;
  }));
}

// Botões: respondem no toque; setas, volume e apagar repetem enquanto segurados.
for (const b of document.querySelectorAll('[data-k]')) {
  let t;
  const parar = () => { clearTimeout(t); clearInterval(t); b.classList.remove('on'); };
  let armado = 0;
  const agir = () => {
    // Sair pede dois toques, para não fechar sem querer.
    if (b.dataset.confirma && Date.now() - armado > 3000) {
      const nome = b.textContent; armado = Date.now(); b.textContent = b.dataset.confirma; b.classList.add('armado');
      setTimeout(() => { b.textContent = nome; b.classList.remove('armado'); armado = 0; }, 3000);
      return;
    }
    enviar({ k: b.dataset.k });
  };
  b.addEventListener('pointerdown', e => {
    e.preventDefault(); b.classList.add('on'); vibrar(12); agir();
    if ('rep' in b.dataset) t = setTimeout(() => { t = setInterval(agir, 110); }, 380);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, parar);
  b.addEventListener('click', e => { if (e.detail === 0) agir(); }); // leitor de tela e teclado
}
$('#ok').addEventListener('pointerdown', e => { e.preventDefault(); vibrar(12); enviar({ k: 'ok' }); });
$('#ok').addEventListener('click', e => { if (e.detail === 0) enviar({ k: 'ok' }); });

// O touchpad move o ponteiro real do Windows, em qualquer aplicativo.
let arrastando = false, ultimoMov = 0, pontoAnterior = null, deltaX = 0, deltaY = 0;
const pad = $('#touchpad');
pad.addEventListener('pointerdown', e => {
  if (!vivo || !mouseGlobal) return;
  e.preventDefault(); arrastando = true; pontoAnterior = { x: e.clientX, y: e.clientY }; deltaX = deltaY = 0;
  try { pad.setPointerCapture(e.pointerId); } catch { /* alguns navegadores móveis já capturam o toque */ }
});
function enviarMovimento() {
  const dx = Math.max(-120, Math.min(120, Math.round(deltaX * 2.7))), dy = Math.max(-120, Math.min(120, Math.round(deltaY * 2.7)));
  if (dx || dy) enviar({ mouse: { dx, dy, acao: 'mover' } });
  deltaX = deltaY = 0; ultimoMov = Date.now();
}
pad.addEventListener('pointerup', () => { if (vivo && mouseGlobal && (deltaX || deltaY)) enviarMovimento(); arrastando = false; pontoAnterior = null; });
pad.addEventListener('pointercancel', () => { if (vivo && mouseGlobal && (deltaX || deltaY)) enviarMovimento(); arrastando = false; pontoAnterior = null; });
pad.addEventListener('pointermove', e => {
  if (!arrastando || !vivo || !mouseGlobal || !pontoAnterior) return;
  const now = Date.now(), dx = e.clientX - pontoAnterior.x, dy = e.clientY - pontoAnterior.y;
  pontoAnterior = { x: e.clientX, y: e.clientY };
  deltaX += dx; deltaY += dy;
  if (now - ultimoMov >= 35 && (Math.abs(deltaX) >= 1 || Math.abs(deltaY) >= 1)) enviarMovimento();
});
$('#cliqueEsq').onclick = () => { if (vivo && mouseGlobal) enviar({ mouse: { acao: 'esquerdo' } }); };
$('#cliqueDir').onclick = () => { if (vivo && mouseGlobal) enviar({ mouse: { acao: 'direito' } }); };

/* Texto e voz. O navegador não libera o microfone numa página da rede de casa (sem https),
   então a voz usa o microfone do próprio teclado do celular. */
let falando = false, pausa, senha = false;
const mostrar = v => { $('#texto').type = senha && !v ? 'password' : 'text'; $('#olho').textContent = v ? 'Esconder' : 'Mostrar'; };
// Quando o campo do site é de senha, o do celular também esconde o que é digitado.
function modoSenha(v) {
  if (v !== senha) { senha = v; $('#texto').value = ''; }
  mostrar(false);
  $('#olho').hidden = !v; $('#falar').hidden = v;
  $('#texto').placeholder = v ? 'Senha' : 'Pesquisar'; $('#texto').setAttribute('aria-label', v ? 'Senha' : 'Pesquisar no site');
  $('#ajuda').hidden = !v; $('#ajuda').textContent = v ? 'A senha vai criptografada e não fica guardada neste celular.' : '';
}
$('#olho').addEventListener('click', () => { mostrar($('#texto').type === 'password'); $('#texto').focus(); });
const mandar = () => {
  clearTimeout(pausa);
  const t = senha ? $('#texto').value : $('#texto').value.trim();
  if (t) { enviar({ t }); vibrar(20); }
  $('#texto').value = ''; if (senha) mostrar(false); $('#texto').blur();
};
$('#falar').addEventListener('click', () => { $('#texto').value = ''; $('#texto').focus(); falando = true; $('#voz').hidden = false; });
$('#texto').addEventListener('input', () => { if ($('#texto').value) $('#voz').hidden = true; clearTimeout(pausa); if (falando && $('#texto').value.trim()) pausa = setTimeout(mandar, 2000); });
$('#texto').addEventListener('focus', () => document.body.classList.add('digitando'));
$('#texto').addEventListener('blur', () => { document.body.classList.remove('digitando'); setTimeout(() => { if (document.activeElement !== $('#texto')) { falando = false; clearTimeout(pausa); $('#voz').hidden = true; } }, 150); });
$('#escrever').addEventListener('submit', e => { e.preventDefault(); mandar(); });
addEventListener('contextmenu', e => { if (!e.target.matches('input')) e.preventDefault(); });
conectar();
