const $ = s => document.querySelector(s);
// A chave vem depois do # do link; fica guardada para o atalho na tela inicial continuar funcionando.
let chave = location.hash.slice(1);
try { if (chave) localStorage.chave = chave; else chave = localStorage.chave || ''; } catch { /* navegação privada */ }

let ws, tentar, recusado = false, lugar = '', simples = false, login = false, contaGoogle = false, senha = false;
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
      estado({ launcher: 'Conectado à tela inicial', site: 'Conectado ao site', programa: 'Programa aberto. As setas voltam à tela inicial.', navegador: 'Aberto no navegador. Toque em Início para sair.' }[lugar]);
      $('#menu').hidden = !m.menu;
      $('[data-k=play]').disabled = lugar === 'launcher';
      $('#bEditar').hidden = lugar !== 'launcher';
      $('#aTeclado').hidden = lugar !== 'site';
      $('#bPesquisar').hidden = lugar !== 'site';
      if (lugar !== 'site' && !$('#teclado').hidden) aba(false);
      for (const b of document.querySelectorAll('#disco button, [data-k=voltar]')) b.disabled = lugar === 'navegador';
    }
    if (Array.isArray(m.programas)) listarProgramas(m.programas);
    for (const c of ['shorts', 'video']) if (c in m) document.querySelectorAll(`[data-se=${c}]`).forEach(e => { e.hidden = !m[c]; });
    if ('shorts' in m) $('[data-k=play]').parentElement.hidden = m.shorts; // nos Shorts, OK já pausa
    // Só aparecem os botões que o site aberto tem naquele momento.
    if (Array.isArray(m.botoes)) for (const f of document.querySelectorAll('[data-extras]')) { for (const b of f.children) b.hidden = !m.botoes.includes(b.dataset.k); f.hidden = [...f.children].every(b => b.hidden); }
    if ('pular' in m) $('#pular').hidden = !m.pular;
    if ('senha' in m) modoSenha(m.senha);
    if ('login' in m || 'contaGoogle' in m) {
      login = m.login === true; contaGoogle = m.contaGoogle === true;
      const restrito = login || contaGoogle;
      $('#abas').hidden = restrito; $('#programas').hidden = restrito || !$('#aProgramas').getAttribute('aria-selected')?.includes('true');
      $('#setas').hidden = restrito; $('#teclado').hidden = restrito || $('#teclado').hidden; $('#botoes').hidden = restrito; $('#login').hidden = !restrito;
      $('#loginTexto').textContent = login
        ? 'Use o teclado e o mouse no computador. Ao fechar a janela, o site volta com controle.'
        : 'O Google bloqueou o login na janela controlada. No computador, escolha “Entrar na conta” no menu do site.';
      $('#fecharAviso').hidden = !contaGoogle || login;
      if (login) estado('Login no computador · volume liberado');
      else if (contaGoogle) estado('Leia a explicação na tela do computador');
    }
    if (m.digitar && lugar === 'site') {
      aba('teclado');
      $('#texto').focus();
      estado(senha ? 'Digite a senha e toque em Enviar.' : 'Digite e toque em Enviar.');
    }
  };
  ws.onclose = e => {
    vivo = false;
    if (e.code === 4001) { recusado = true; return estado('Este código não vale mais. Leia o novo na tela do computador.', true); }
    if (e.code === 4002) despedida = e.reason;
    aba(false); $('#menu').hidden = true;
    for (const b of document.querySelectorAll('#disco button, footer button')) b.disabled = true;
    // Launcher fechado ou minimizado: desconectado de propósito. Volta sozinho quando ele for aberto no computador.
    if (despedida) { estado(despedida === 'minimizado' ? 'Launcher minimizado. O celular foi desconectado.' : 'Launcher fechado. O celular foi desconectado.'); tentar = setTimeout(conectar, 4000); return; }
    estado('Sem conexão. Confira se está no mesmo Wi-Fi e se o launcher está aberto.', true);
    tentar = setTimeout(conectar, 1500);
  };
}
addEventListener('visibilitychange', () => { if (!document.hidden && !recusado) conectar(); });

/* Aba Programas: tocar no logo já abre na TV. */
function aba(p) {
  const teclado = p === 'teclado', programas = p === true || p === 'programas';
  if (!teclado && document.activeElement === $('#texto')) $('#texto').blur();
  $('#programas').hidden = !programas; $('#setas').hidden = teclado || programas; $('#teclado').hidden = !teclado; $('#botoes').hidden = teclado || programas;
  $('#aProgramas').setAttribute('aria-selected', programas); $('#aSetas').setAttribute('aria-selected', !teclado && !programas); $('#aTeclado').setAttribute('aria-selected', teclado);
}
$('#aSetas').onclick = () => aba(false); $('#aProgramas').onclick = () => aba('programas');
$('#aTeclado').onclick = () => { if (lugar !== 'site') return; aba('teclado'); $('#texto').focus(); enviar({ k: 'teclado' }); };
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

// Botões: respondem no toque; setas e ações repetíveis continuam enquanto segurados.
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
    if (b.dataset.k === 'pesquisar') {
      if (lugar === 'site') { aba('teclado'); $('#texto').focus(); enviar({ k: 'pesquisar' }); }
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

function modoSenha(v) {
  v = v === true;
  if (v !== senha) { senha = v; $('#texto').value = ''; }
  $('#texto').type = senha ? 'password' : 'text';
  $('#texto').placeholder = senha ? 'Senha' : 'Digite no site';
  $('#texto').setAttribute('aria-label', senha ? 'Senha' : 'Texto para enviar ao site');
  $('#ajuda').hidden = !senha;
  $('#ajuda').textContent = senha ? 'O texto vai pelo controle protegido e não fica guardado neste celular.' : '';
}
$('#escrever').addEventListener('submit', e => {
  e.preventDefault();
  const t = $('#texto').value;
  if (!t || !vivo) return;
  enviar({ t }); vibrar(20); $('#texto').value = ''; $('#texto').focus();
});
$('#fecharTeclado').addEventListener('click', () => { enviar({ k: 'fecharTeclado' }); aba(false); });

addEventListener('contextmenu', e => { if (!e.target.matches('input')) e.preventDefault(); });
conectar();
