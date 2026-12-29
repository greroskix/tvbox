const $ = s => document.querySelector(s);
const camada = $('#camada'), inicio = $('#inicio'), trilhos = { abertos: $('#abertos'), streaming: $('#streaming') };
let config, estado, movendo = null, dispositivo = 'teclado', joyTipo = 'xbox', pilha = [], ultimoUid = null, abrindo = 0;
let ajuste = false, escolhendo = null;
const simples = () => estado?.modo === 'simples' && !ajuste;
const infoIcones = new Map(); // uid -> {src, rgb, cheia}
const CATEGORIAS = [['abertos', 'Canais abertos'], ['streaming', 'Serviços de streaming']];
const grupo = i => {
  if (i?.categoria === 'abertos' || i?.categoria === 'streaming') return i.categoria;
  const texto = `${i?.nome || ''} ${i?.alvo || ''}`;
  if (/globo.*ao vivo|globoplay\.globo\.com\/tv-globo\/ao-vivo|@sbt\/live|\bsbt\b/i.test(texto)) return 'abertos';
  if (/(netflix|primevideo|hbomax|disneyplus)\./i.test(i?.alvo || '') || /netflix|amazon prime|prime video|hbo\s*max|disney\s*(\+|plus)/i.test(i?.nome || '')) return 'streaming';
  return null;
};
const itensVisiveis = () => config.itens.filter(i => grupo(i) !== null);
const blocoDe = uid => inicio.querySelector(`.bloco[data-uid="${uid}"]`);
const itemDe = b => config.itens.find(i => i.uid === b?.dataset.uid);

const chamar = async (n, ...a) => {
  const r = await tv[n](...a);
  if (!r.ok) throw new Error(r.erro);
  return r.valor;
};
function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v);
  e.append(...filhos.filter(f => f != null));
  return e;
}
let tAviso;
function avisar(t) {
  $('#aviso').textContent = t; $('#aviso').classList.add('on');
  clearTimeout(tAviso); tAviso = setTimeout(() => $('#aviso').classList.remove('on'), 3500);
}

/* ---------- Som ---------- */
let audio;
function som(freq, dur = .05, vol = .04) {
  if (!config?.sons) return;
  audio ||= new AudioContext();
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
}

/* ---------- Ícones: corta a borda vazia e descobre a cor principal ---------- */
function analisar(src) {
  return new Promise(ok => {
    const im = new Image();
    im.onerror = () => ok(null);
    im.onload = () => {
      if (src.startsWith('data:image/svg')) { // vetor: desenha grande para ficar nítido na TV
        const e = 512 / Math.max(im.width || 1, im.height || 1), g = el('canvas', { width: Math.round((im.width || 1) * e), height: Math.round((im.height || 1) * e) });
        g.getContext('2d').drawImage(im, 0, 0, g.width, g.height);
        return analisar(g.toDataURL()).then(ok);
      }
      const n = 128, k = Math.min(1, n / Math.max(im.width, im.height));
      const w = Math.max(1, Math.round(im.width * k)), h = Math.max(1, Math.round(im.height * k));
      const c = el('canvas', { width: w, height: h }), x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(im, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data, baldes = new Map();
      let x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 40) continue;
        const p = i / 4, px = p % w, py = (p / w) | 0;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
        const [r, g, b] = [d[i], d[i + 1], d[i + 2]], sat = Math.max(r, g, b) - Math.min(r, g, b);
        const key = (r >> 5) << 10 | (g >> 5) << 5 | b >> 5, q = baldes.get(key) || [0, 0, 0, 0, 0];
        q[0] += r; q[1] += g; q[2] += b; q[3]++; q[4] += 6 + sat; baldes.set(key, q);
      }
      if (x1 < 0) return ok(null);
      const m = [...baldes.values()].sort((a, b) => b[4] - a[4])[0];
      const rgb = [0, 1, 2].map(i => Math.round(m[i] / m[3]));
      const cw = (x1 - x0 + 1) / k, ch = (y1 - y0 + 1) / k, r = el('canvas', { width: Math.ceil(cw), height: Math.ceil(ch) });
      r.getContext('2d').drawImage(im, x0 / k, y0 / k, cw, ch, 0, 0, r.width, r.height);
      // Logo com fundo inteiro (como os de loja de aplicativos): arredonda os cantos.
      const canto = (a, b) => d[(b * w + a) * 4 + 3] > 230;
      if (x1 - x0 > w * .8 && canto(x0 + 1, y0 + 1) && canto(x1 - 1, y0 + 1) && canto(x0 + 1, y1 - 1) && canto(x1 - 1, y1 - 1)) {
        const g = r.getContext('2d'); g.globalCompositeOperation = 'destination-in'; g.beginPath(); g.roundRect(0, 0, r.width, r.height, Math.min(r.width, r.height) * .22); g.fill();
      }
      ok({ src: r.toDataURL(), rgb });
    };
    im.src = src;
  });
}
const PALETA = [[43, 108, 176], [24, 128, 116], [126, 82, 176], [178, 74, 96], [150, 100, 34], [58, 92, 190]];
const corNome = n => PALETA[[...n].reduce((s, c) => s + c.charCodeAt(0), 0) % PALETA.length];
// Fundo do bloco: a cor do logo misturada com o azul da sala, para o logo continuar aparecendo.
const mistura = (rgb, f) => `rgb(${rgb.map((v, i) => Math.round(v * f + [16, 30, 54][i] * (1 - f))).join(' ')})`;

/* ---------- Tela inicial ---------- */
function relogio() {
  const d = new Date();
  $('#hora').textContent = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const t = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  $('#data').textContent = t[0].toUpperCase() + t.slice(1);
}
function pintar(b, item) {
  const info = infoIcones.get(item.uid), capa = b.querySelector('.capa'), rgb = info?.rgb || corNome(item.nome);
  const claro = (.3 * rgb[0] + .59 * rgb[1] + .11 * rgb[2]) > 170;
  capa.style.setProperty('--c1', mistura(rgb, claro ? .3 : .5)); capa.style.setProperty('--c2', mistura(rgb, claro ? .12 : .2));
  capa.classList.toggle('cheia', !!info?.cheia);
  capa.replaceChildren(info?.src ? el('img', { src: info.src, alt: '' }) : el('b', { textContent: item.nome.trim()[0]?.toUpperCase() || '?' }));
  if (document.activeElement === b) destacar(b);
}
const tentando = new Set();
async function buscarIcone(item, forcar) {
  if ((infoIcones.has(item.uid) && !forcar) || tentando.has(item.uid)) return;
  tentando.add(item.uid);
  const src = await chamar('iconeItem', item).catch(() => null), a = src && await analisar(src);
  tentando.delete(item.uid);
  // Sem logo ainda (internet demorou, por exemplo): tenta de novo em 20 segundos.
  if (!a) return setTimeout(() => { if (config.itens.includes(item)) buscarIcone(item); }, 20000);
  infoIcones.set(item.uid, item.icone ? { src, rgb: a.rgb, cheia: true } : a);
  const b = blocoDe(item.uid);
  if (b) pintar(b, item);
  mandarCatalogo();
}
// O celular mostra os mesmos blocos, com o mesmo logo, em tamanho pequeno.
let tCatalogo;
const reduzir = src => new Promise(ok => { const im = new Image(); im.onerror = () => ok(null); im.onload = () => { const e = 96 / Math.max(im.width, im.height), c = el('canvas', { width: Math.max(1, Math.round(im.width * e)), height: Math.max(1, Math.round(im.height * e)) }); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL('image/webp', .9)); }; im.src = src; });
function mandarCatalogo() {
  clearTimeout(tCatalogo);
  tCatalogo = setTimeout(async () => chamar('catalogo', await Promise.all(itensVisiveis().map(async i => ({ uid: i.uid, nome: i.nome, img: infoIcones.has(i.uid) ? await reduzir(infoIcones.get(i.uid).src) : null })))).catch(() => {}), 300);
}
function novoBloco(item) {
  const b = el('button', { className: 'f bloco', onclick: () => movendo ? fimMover() : abrir(item), oncontextmenu: e => { e.preventDefault(); if (!movendo && !simples()) menuItem(item); } },
    el('div', { className: 'capa' }), el('span', { textContent: item.nome }));
  b.dataset.uid = item.uid;
  b.classList.toggle('movendo', movendo === item);
  pintar(b, item);
  return b;
}
function desenhar(focar) {
  mandarCatalogo();
  document.body.classList.toggle('simples', simples());
  $('#facil').hidden = !simples(); $('#bPronto').hidden = !ajuste;
  $('#grade').replaceChildren();
  const visiveis = itensVisiveis();
  if (simples()) {
    for (const t of Object.values(trilhos)) t.replaceChildren();
    $('#grade').replaceChildren(...(visiveis.length ? visiveis.map(novoBloco) : [el('p', { textContent: config.padroes ? 'Ainda não há nada aqui. Aperte F2 no teclado para adicionar sites.' : 'Preparando os programas…' })]));
    visiveis.forEach(i => buscarIcone(i));
    if (focar !== false) { const b = blocoDe(focar || ultimoUid) || inicio.querySelector('.bloco'); b?.focus({ preventScroll: true }); if (b) revelar(b); }
    return;
  }
  const rol = Object.values(trilhos).map(t => t.scrollLeft);
  for (const g of ['abertos', 'streaming']) {
    const blocos = visiveis.filter(i => grupo(i) === g).map(novoBloco);
    if (g === 'streaming') blocos.push(el('button', { className: 'f bloco mais', onclick: () => movendo ? fimMover() : telaSite() }, el('div', { className: 'capa' }, el('b', { textContent: '+' })), el('span', { textContent: 'Adicionar site' })));
    trilhos[g].replaceChildren(...blocos);
    trilhos[g].hidden = trilhos[g].previousElementSibling.hidden = !blocos.length;
  }
  Object.values(trilhos).forEach((t, i) => { t.scrollLeft = rol[i]; });
  visiveis.forEach(i => buscarIcone(i));
  if (focar !== false) {
    const b = blocoDe(focar || ultimoUid) || inicio.querySelector('.bloco');
    b.focus({ preventScroll: true }); revelar(b);
  }
}
const gravar = () => (async () => {
  mandarCatalogo();
  const enviados = config.itens.map(i => i.uid), aceitos = await chamar('salvarItens', config.itens), fora = enviados.filter(u => !aceitos.includes(u));
  if (!fora.length) return;
  config.itens = config.itens.filter(i => !fora.includes(i.uid)); desenhar(); mandarCatalogo();
  avisar('Este endereço não foi aceito. Os da sua rede de casa só podem ser adicionados no computador.');
})().catch(() => avisar('Não consegui salvar a mudança.'));
async function abrir(item) {
  if (Date.now() - abrindo < 1500) return; // evita abrir duas vezes no toque duplo
  abrindo = Date.now(); som(660, .12); avisar(`Abrindo ${item.nome}…`);
  try { siteAberto = await chamar('abrir', item) || false; }
  catch { avisar(`${item.nome} não abriu. ${item.tipo === 'site' ? 'Confira o link e o navegador em Editar bloco.' : 'Ele pode ter sido desinstalado ou mudado de lugar.'}`); }
}
function descricao(item) {
  if (item.tipo !== 'site') return 'Programa deste computador';
  if (item.navegador === 'interno') return new URL(item.alvo).hostname.replace(/^www\./, '');
  const n = estado.navegadores.find(x => x.id === item.navegador)?.nome || (item.cheia ? estado.navegadores[0]?.nome : 'navegador padrão') || 'navegador padrão';
  return `${new URL(item.alvo).hostname.replace(/^www\./, '')}, no ${n}${item.cheia ? ' em tela cheia' : ''}`;
}
// Mostra o app em foco no destaque e troca a luz do fundo.
let chaveFundo = '';
function destacar(b) {
  const item = itemDe(b), info = item && infoIcones.get(item.uid), rgb = info?.rgb || (item ? corNome(item.nome) : [60, 110, 190]);
  $('#nome').textContent = item ? item.nome : 'Adicionar site';
  $('#sobre').textContent = item ? descricao(item) : 'Crie um atalho com o nome e o link que quiser';
  $('#logo').replaceChildren(info?.src ? el('img', { src: info.src, alt: '' }) : el('b', { textContent: item ? item.nome.trim()[0].toUpperCase() : '+' }));
  const chave = (item?.uid || '+') + !!info;
  if (chave === chaveFundo) return;
  chaveFundo = chave;
  const f = el('div', {}, info?.src ? el('img', { src: info.src, alt: '' }) : null);
  f.style.setProperty('--luz', rgb.join(' '));
  const velhos = [...$('#fundo').children]; $('#fundo').append(f);
  f.offsetWidth; f.classList.add('on');
  velhos.forEach(v => { v.classList.remove('on'); setTimeout(() => v.remove(), 550); });
}
// Marca o item escolhido mesmo com outra janela na frente (o navegador esconde o :focus nesse caso).
let marcado = null;
function marcar() {
  const a = document.activeElement;
  if (a !== marcado) {
    marcado?.classList.remove('foco'); marcado = a; a?.classList.add('foco');
    const b = a?.closest?.('#inicio .bloco'); if (b) { ultimoUid = b.dataset.uid; destacar(b); }
  }
  requestAnimationFrame(marcar);
}
marcar();

/* ---------- Dicas: mudam conforme o que a pessoa está usando ---------- */
const BOTOES = {
  teclado: { ok: 'Enter', editar: 'M', voltar: 'Esc', casa: estado => estado.atalhoOk ? 'Ctrl + Alt + H' : null, setas: 'Setas' },
  mouse: { ok: 'Clique', editar: 'Botão direito', voltar: 'Clique fora', casa: estado => estado.atalhoOk ? 'Ctrl + Alt + H' : null, setas: 'Setas' },
  tv: { ok: 'OK', editar: 'Segure OK', voltar: 'Voltar', casa: () => null, setas: 'Setas' },
  celular: { ok: 'OK', editar: null, voltar: 'Voltar', casa: () => estado.modo === 'simples' ? 'Tela inicial' : 'Início', setas: 'Setas' },
  xbox: { ok: 'A', editar: 'Y', voltar: 'B', casa: () => 'Segure os 2 botões do meio', setas: 'Direcional' },
  play: { ok: '✕', editar: '△', voltar: '○', casa: () => 'Segure Create e Options', setas: 'Direcional' }
};
function usar(d) {
  if (config?.dicas && config.dicas !== 'auto') d = config.dicas;
  if (d === 'joystick') d = joyTipo;
  if (d !== dispositivo) { dispositivo = d; dicas(); }
}
function dicas() {
  const b = BOTOES[dispositivo], casa = b.casa(estado);
  const t = movendo ? [[b.setas, 'Mudar de lugar'], [b.ok, 'Pronto']]
    : pilha.length ? [[b.ok, 'Escolher'], [b.voltar, 'Voltar']]
    : simples() ? [[b.ok, 'Abrir'], casa ? [casa, 'Voltar para esta tela'] : null].filter(Boolean)
    : [[b.ok, 'Abrir'], b.editar && [b.editar, 'Editar bloco'], casa ? [casa, 'Voltar para cá de outro app'] : null].filter(Boolean);
  $('#dicas').replaceChildren(...t.map(([k, v]) => el('span', {}, el('kbd', { textContent: k, className: k.length === 1 && dispositivo !== 'teclado' ? 'bola' : '' }), v)));
}

/* ---------- Painéis ---------- */
function painel(titulo, ...filhos) {
  if (!pilha.length) pilha.volta = document.activeElement;
  else pilha.at(-1).foco = document.activeElement;
  const p = el('div', { className: 'painel', role: 'dialog' }, el('h1', { textContent: titulo }), ...filhos);
  pilha.push(p); camada.replaceChildren(p); camada.hidden = false; dicas();
  (p.querySelector('.campo') || p.querySelector('.f'))?.focus();
  return p;
}
function voltar() {
  if (escolhendo) return;
  if (movendo) return fimMover();
  if (!pilha.length) return;
  som(330);
  pilha.pop();
  if (pilha.length) { camada.replaceChildren(pilha.at(-1)); pilha.at(-1).foco?.focus(); }
  else fecharPaineis(false);
  dicas();
}
function fecharPaineis(redesenhar = true, uid) {
  pilha = Object.assign([], { volta: pilha.volta });
  camada.hidden = true; camada.replaceChildren();
  if (redesenhar) desenhar(uid); else pilha.volta?.focus();
  dicas();
}
camada.addEventListener('mousedown', e => { if (e.target === camada) voltar(); });
const linha = (texto, acao, { icone, valor, perigo, letra } = {}) => el('button', { className: 'f linha' + (perigo ? ' perigo' : ''), onclick: acao },
  icone ? el('img', { src: icone, alt: '' }) : letra ? el('i', { className: 'vazio', style: 'font-style:normal', textContent: texto[0].toUpperCase() }) : null,
  el('span', { textContent: texto }), valor != null ? el('em', { textContent: valor }) : null);
const lista = (...f) => el('div', { className: 'lista' }, ...f);

function incluir(dados) {
  const igual = config.itens.find(i => i.tipo === dados.tipo && i.alvo === dados.alvo && i.nome === dados.nome);
  if (igual) { avisar(`${igual.nome} já está na tela inicial.`); return fecharPaineis(true, igual.uid); }
  const item = { uid: crypto.randomUUID(), icone: null, ...dados };
  config.itens.push(item); gravar(); som(880, .12);
  fecharPaineis(true, item.uid); avisar(`${item.nome} adicionado.`);
}

/* Atalho de site: nome, link e navegador escolhidos pela pessoa. */
const SITES = [['YouTube', 'https://www.youtube.com/'], ['Google', 'https://www.google.com/'], ['Netflix', 'https://www.netflix.com/', 1], ['Prime Video', 'https://www.primevideo.com/', 1], ['Disney+', 'https://www.disneyplus.com/', 1], ['Globoplay', 'https://globoplay.globo.com/', 1], ['Twitch', 'https://www.twitch.tv/'], ['YouTube Music', 'https://music.youtube.com/']];
function telaSite(item) {
  const nome = el('input', { className: 'f campo', value: item?.nome || '', placeholder: 'Ex.: YouTube', maxLength: 40, spellcheck: false });
  const link = el('input', { className: 'f campo', value: item?.alvo || '', placeholder: 'Ex.: youtube.com', spellcheck: false });
  const navs = [{ id: 'interno', nome: 'No próprio launcher' }, { id: 'padrao', nome: 'Padrão do sistema' }, ...estado.navegadores];
  let nav = Math.max(0, navs.findIndex(n => n.id === item?.navegador)), cheia = !!item?.cheia;
  let cat = Math.max(0, CATEGORIAS.findIndex(c => c[0] === (item && grupo(item) || 'streaming')));
  const troca = (l, t) => { l.querySelector('em').textContent = t; };
  const lCat = linha('Categoria', () => { cat = (cat + 1) % CATEGORIAS.length; troca(lCat, CATEGORIAS[cat][1]); }, { valor: CATEGORIAS[cat][1] });
  const lNav = linha('Abrir o site', () => { nav = (nav + 1) % navs.length; troca(lNav, navs[nav].nome); explicar(); }, { valor: navs[nav].nome });
  const modo = () => cheia ? 'Tela cheia' : 'Janela normal';
  const ajuda = el('p'), explicar = () => {
    const interno = navs[nav].id === 'interno'; lModo.hidden = interno;
    ajuda.textContent = interno ? 'Setas, OK, voltar, texto e voz do celular funcionam no site.' : 'O celular só muda o volume, pausa e volta para o início. ' + (cheia ? 'Abre só o site, sem abas, com login separado.' : 'Abre com suas contas e senhas de sempre.');
  };
  const lModo = linha('Modo', () => { cheia = !cheia; troca(lModo, modo()); explicar(); }, { valor: modo() });
  explicar();
  const salvarSite = () => {
    let u; const t = link.value.trim();
    try { u = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t); if (!u.hostname.includes('.')) throw 0; } catch { link.focus(); return avisar('Esse link não parece um site. Confira e tente de novo.'); }
    const h = u.hostname.replace(/^www\./, '').split('.')[0], dados = { tipo: 'site', nome: nome.value.trim() || h[0].toUpperCase() + h.slice(1), alvo: u.href, navegador: navs[nav].id, cheia, categoria: CATEGORIAS[cat][0] };
    if (!item) return incluir(dados);
    if (item.alvo !== dados.alvo) infoIcones.delete(item.uid);
    Object.assign(item, dados); gravar(); fecharPaineis(true, item.uid); avisar(`${item.nome} atualizado.`);
  };
  for (const [c, prox] of [[nome, () => link.focus()], [link, salvarSite]]) c.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); prox(); } };
  const prontos = item ? null : linha('Usar um site pronto', () => painel('Sites prontos', lista(...SITES.map(([n, u, soNavegador]) => linha(n, () => { voltar(); nome.value = n; link.value = u; // filmes protegidos só tocam no navegador
    nav = soNavegador ? Math.min(2, navs.length - 1) : 0; cheia = !!soNavegador; troca(lNav, navs[nav].nome); troca(lModo, modo()); explicar(); salvo.focus(); }, { letra: true })))));
  const salvo = linha(item ? 'Salvar mudanças' : 'Adicionar à tela inicial', salvarSite);
  painel(item ? 'Editar site' : 'Adicionar site', el('label', { className: 'rotulo' }, 'Nome', nome), el('label', { className: 'rotulo' }, 'Link', link), lista(lCat, lNav, lModo, salvo, prontos), ajuda);
}
function menuItem(item) {
  painel(item.nome, lista(
    linha('Mudar de lugar', () => { movendo = item; fecharPaineis(true, item.uid); }),
    item.tipo === 'site' ? linha('Mudar nome, link ou navegador', () => telaSite(item)) : linha('Trocar o nome', () => {
      const c = el('input', { className: 'f campo', value: item.nome, maxLength: 40, spellcheck: false });
      const ok = () => { if (c.value.trim()) { item.nome = c.value.trim(); gravar(); fecharPaineis(true, item.uid); } };
      c.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); ok(); } };
      painel('Trocar o nome', c, lista(linha('Salvar nome', ok))); c.focus(); c.select();
    }),
    linha('Trocar a imagem', async () => {
      const a = await chamar('escolherImagem'); if (!a) return;
      item.icone = a; gravar(); await buscarIcone(item, true); fecharPaineis(true, item.uid);
    }),
    item.icone ? linha('Voltar à imagem original', async () => { item.icone = null; gravar(); infoIcones.delete(item.uid); fecharPaineis(true, item.uid); }) : null,
    linha('Tirar da tela inicial', () => {
      config.itens = config.itens.filter(i => i !== item); gravar(); fecharPaineis(); avisar(`${item.nome} saiu da tela inicial. ${item.tipo === 'site' ? '' : 'O programa continua instalado.'}`);
    }, { perigo: true })));
}
function mover(dir) {
  if (dir === 'ArrowUp' || dir === 'ArrowDown') return;
  const irmaos = config.itens.filter(i => grupo(i) === grupo(movendo)), alvo = irmaos[irmaos.indexOf(movendo) + (dir === 'ArrowLeft' ? -1 : 1)];
  if (!alvo) return;
  const a = config.itens.indexOf(movendo), b = config.itens.indexOf(alvo);
  [config.itens[a], config.itens[b]] = [alvo, movendo];
  som(440); desenhar(movendo.uid);
}
function fimMover() { const u = movendo.uid; movendo = null; gravar(); som(660); desenhar(u); dicas(); }

const DICAS = [['auto', 'Automático'], ['teclado', 'Teclado'], ['tv', 'Controle de TV'], ['celular', 'Celular'], ['xbox', 'Joystick Xbox'], ['play', 'Joystick PlayStation']];
function telaOpcoes() {
  const mudar = async (chave, v) => { try { await chamar('salvarOpcao', chave, v); config[chave] = v; } catch { avisar('Não consegui salvar a mudança.'); } };
  const liga = (rotulo, chave) => {
    const t = () => config[chave] ? 'Ligado' : 'Desligado';
    const l = linha(rotulo, async () => { await mudar(chave, !config[chave]); l.querySelector('em').textContent = t(); }, { valor: t() });
    return l;
  };
  const nomeTela = () => estado.telas.find(t => t.id === estado.telaAtual)?.nome || '';
  const tela = estado.telas.length > 1 ? linha('Mostrar na tela', async () => {
    const i = estado.telas.findIndex(t => t.id === estado.telaAtual), t = estado.telas[(i + 1) % estado.telas.length];
    await mudar('tela', t.id); estado.telaAtual = t.id; tela.querySelector('em').textContent = nomeTela();
  }, { valor: nomeTela() }) : null;
  const nomeDicas = () => DICAS.find(d => d[0] === config.dicas)?.[1];
  const lDicas = linha('Botões mostrados nas dicas', async () => {
    await mudar('dicas', DICAS[(DICAS.findIndex(d => d[0] === config.dicas) + 1) % DICAS.length][0]);
    lDicas.querySelector('em').textContent = nomeDicas(); usar(dispositivo); dicas();
  }, { valor: nomeDicas() });
  const MODO = { padrao: 'Padrão', simples: 'Simples' };
  const lReabrir = linha('Reabrir agora no novo modo', () => chamar('reabrir'));
  lReabrir.hidden = config.modo === estado.modo;
  const lModo = linha('Modo deste computador', async () => {
    await mudar('modo', config.modo === 'simples' ? 'padrao' : 'simples');
    lModo.querySelector('em').textContent = MODO[config.modo]; lReabrir.hidden = config.modo === estado.modo;
    if (!lReabrir.hidden) avisar(`O modo ${MODO[config.modo]} vale na próxima vez que o launcher abrir.`);
  }, { valor: MODO[config.modo] });
  const lWifi = estado.modo === 'simples' ? linha('Nome do Wi-Fi mostrado na tela', () => {
    const c = el('input', { className: 'f campo', value: config.wifi || '', placeholder: 'Ex.: Casa 5G', maxLength: 32, spellcheck: false });
    const ok = async () => { await mudar('wifi', c.value.trim()); lWifi.querySelector('em').textContent = config.wifi || 'Não informado'; voltar(); };
    c.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); ok(); } };
    painel('Nome do Wi-Fi', c, lista(linha('Salvar', ok)), el('p', { textContent: 'Aparece no cartão do código, para a pessoa saber em qual rede ligar o celular.' }));
  }, { valor: config.wifi || 'Não informado' }) : null;
  const lContas = linha('Sair das contas dos sites', () => { painel('Sair das contas dos sites?', el('p', { textContent: 'YouTube, Netflix e os outros sites abertos pelo launcher vão pedir login de novo. Seus navegadores do dia a dia não mudam.' }),
    lista(linha('Cancelar', voltar), linha('Sair de todas as contas', async () => {
      avisar('Saindo das contas…');
      try { await chamar('esquecerContas'); voltar(); avisar('Pronto. Nenhuma conta ficou conectada.'); } catch { avisar('Não consegui sair de todas. Feche os sites abertos e tente de novo.'); }
    }, { perigo: true }))).dataset.celular = 1; });
  const lCopiar = linha('Salvar esta configuração em um arquivo', async () => {
    try { if (await chamar('exportar')) avisar('Configuração salva. Leve o arquivo para o outro computador.'); } catch { avisar('Não consegui salvar o arquivo.'); }
  });
  const lUsar = linha('Usar uma configuração salva', async () => {
    try {
      const r = await chamar('importar'); if (!r) return;
      config = r.config; infoIcones.clear(); ultimoUid = null; fecharPaineis();
      avisar(r.fora.length ? `Configuração aplicada. Programas não entram por arquivo: ${r.fora.join(', ')}.` : 'Configuração aplicada.');
    } catch (e) { avisar(/não é uma configuração/.test(e.message) ? e.message + '.' : 'Não consegui ler esse arquivo.'); }
  });
  for (const l of [lModo, lReabrir, lWifi, lCopiar, lUsar]) if (l) l.dataset.soaqui = 1;
  painel('Opções', lista(lModo, lReabrir, lWifi, liga('Sons de navegação', 'sons'), liga('Abrir junto com o computador', 'iniciarComSistema'), lDicas, estado.windows ? liga('Joystick vira mouse nos sites', 'mouseJoystick') : null, liga('Descanso de tela depois de 10 minutos', 'descanso'), linha('Ver o descanso de tela agora', () => { fecharPaineis(false); descansar(); }), tela, lContas, lCopiar, lUsar),
    estado.atalhoOk ? null : el('p', { textContent: 'O atalho Ctrl + Alt + H não pôde ser ligado neste computador. Volte para cá pelo celular, pelo joystick ou abrindo o launcher de novo.' })).dataset.celular = 1;
}

/* ---------- Descanso de tela: evita marcar a TV quando ninguém está usando ---------- */
const PARADO = 10 * 60 * 1000;
let ultimoUso = Date.now(), descansando = false, comecou = 0;
function acordar() { // devolve true se o toque serviu só para acordar
  ultimoUso = Date.now();
  if (!descansando) return false;
  descansando = false; $('#descanso').hidden = true;
  return true;
}
// Troca só os números que mudaram: o velho sobe e o novo entra por baixo.
function relogioDescanso() {
  const h = $('#hora').textContent, r = $('#horaDescanso');
  $('#dataDescanso').textContent = $('#data').textContent;
  if (r.dataset.h === h) return;
  if (r.children.length !== h.length) r.replaceChildren(...[...h].map(c => el('span', { className: c === ':' ? 'pontos' : '' }, el('b', { textContent: c }))));
  else [...h].forEach((c, i) => {
    const s = r.children[i], velho = s.lastChild;
    if (velho.textContent === c) return;
    velho.className = 'sai';
    const novo = el('b', { className: 'entra', textContent: c });
    s.append(novo); setTimeout(() => velho.remove(), 1200);
  });
  r.dataset.h = h; r.setAttribute('aria-label', h);
}
function descansar() {
  descansando = true; comecou = Date.now();
  $('#qrDescanso').hidden = !(estado.modo === 'simples' && qrAtual);
  if (!$('#qrDescanso').hidden) $('#qrDescanso img').src = qrAtual;
  relogioDescanso(); $('#descanso').hidden = false;
}
function verDescanso() {
  if (descansando) relogioDescanso();
  else if (config?.descanso && !pilha.length && !movendo && !ajuste && Date.now() - ultimoUso > PARADO) descansar();
}
setInterval(verDescanso, 1000);

/* ---------- Modo simples ---------- */
// F2 abre os ajustes para quem cuida do computador; as outras pessoas só veem os blocos e o código.
function ajustar(liga) {
  ajuste = liga; desenhar(); dicas();
  if (liga) avisar('Ajustes abertos. Aperte F2 de novo para voltar à tela simples.');
}
$('#bPronto').onclick = () => ajustar(false);
const REDE_PUBLICA = 'Para o celular conectar, marque esta rede como Privada: Configurações do Windows, Rede e Internet, Propriedades.';
let qrAtual = null;
async function atualizarQr() {
  if (estado.modo !== 'simples') return;
  const i = await chamar('celular').catch(() => ({}));
  if (i.qr !== qrAtual || !$('#quadroQr').childNodes.length) {
    qrAtual = i.qr;
    $('#quadroQr').replaceChildren(i.qr ? el('img', { src: i.qr, alt: 'Código para usar o celular como controle' }) : i.rede === false ? 'Esperando a internet deste computador…' : 'Preparando o código…');
  }
  $('#passoWifi').textContent = config.wifi ? `Ligue o celular no Wi-Fi ${config.wifi}` : 'Ligue o celular no Wi-Fi daqui';
  $('#situacao').textContent = i.conectados ? 'Celular conectado' : i.redePublica ? REDE_PUBLICA : '';
  $('#situacao').className = i.conectados ? 'ok' : '';
}
function escolherModo() {
  return new Promise(ok => {
    const op = (m, t, d) => el('button', { className: 'f', onclick: async () => {
      try { await chamar('primeiroModo', m); } catch { return avisar('Não consegui salvar o modo. Tente de novo.'); }
      escolhendo.remove(); escolhendo = null; pilha = []; ok(m);
    } }, el('strong', { textContent: t }), el('span', { textContent: d }));
    escolhendo = el('div', { id: 'escolha' }, el('h1', { textContent: 'Como este computador vai ser usado?' }),
      el('div', {}, op('padrao', 'Padrão', 'Todas as funções à vista: adicionar sites, editar blocos, opções e controle pelo celular.'), op('simples', 'Simples', 'Para outras pessoas usarem. Blocos grandes e o código do celular sempre na tela, sem botões de ajuste.')),
      el('p', { textContent: 'O computador vai abrir sempre no modo escolhido. Você pode trocar depois em Opções.' }));
    document.body.insertBefore(escolhendo, $('#aviso')); pilha = [escolhendo]; escolhendo.querySelector('.f').focus(); dicas();
  });
}

/* ---------- Celular ---------- */
let painelCelular = null;
async function telaCelular() {
  const corpo = el('div', { style: 'display:contents' });
  painelCelular = painel('Usar o celular como controle', corpo); painelCelular.dataset.celular = 1; painelCelular.peloCelular = peloCelular;
  const mostrar = async acao => {
    let i;
    try { i = await chamar('celular', acao); }
    catch { corpo.replaceChildren(el('p', { textContent: 'Não consegui ligar o controle. Feche e abra o launcher e tente de novo.' })); return; }
    if (!i.ligado) {
      const b = linha('Ligar o controle pelo celular', () => mostrar('ligar'));
      corpo.replaceChildren(el('p', { textContent: 'O celular vira controle remoto do launcher e dos sites abertos nele. Não precisa instalar nada.' }), lista(b));
      return b.focus();
    }
    const desl = linha('Desligar o controle', () => mostrar('desligar')), nova = linha('Desconectar todos os celulares', () => mostrar('trocar').then(() => avisar('Pronto. Leia o novo código para conectar.')), { perigo: true });
    corpo.replaceChildren(...(i.rede ? [
      el('div', { className: 'qr' }, el('img', { src: i.qr, alt: 'Código para conectar o celular' }), el('ol', {},
        el('li', {}, 'Ligue o celular no ', el('strong', { textContent: 'mesmo Wi-Fi' }), ' (ou rede) deste computador.'),
        el('li', {}, 'Aponte a ', el('strong', { textContent: 'câmera' }), ' para o código e abra o link.'),
        el('li', {}, 'Use as setas e o ', el('strong', { textContent: 'OK' }), ' para escolher. ', el('strong', { textContent: 'Início' }), ' volta para cá.'))),
      el('p', { id: 'qtd', textContent: textoQtd(i.conectados) })] : [el('p', { textContent: 'Este computador está sem rede. Conecte no Wi-Fi ou no cabo e abra esta tela de novo.' })]),
      lista(desl, nova),
      el('p', { textContent: (i.redePublica && !i.conectados ? REDE_PUBLICA + ' ' : '') + 'Quem tiver o código controla só o launcher, os sites abertos nele e o volume.' }));
    desl.focus();
  };
  await mostrar();
}
const textoQtd = n => n ? `${n} ${n === 1 ? 'celular conectado' : 'celulares conectados'}` : 'Nenhum celular conectado ainda';
tv.aoCelulares(n => { const q = $('#qtd'); if (q) q.textContent = textoQtd(n); if (n && q) avisar('Celular conectado.'); if (estado) atualizarQr(); });

function telaSair() {
  const desligar = linha('Desligar o computador', () => painel('Desligar o computador?', el('p', { textContent: 'O que não foi salvo em outros programas será perdido.' }),
    lista(linha('Cancelar', voltar), linha('Desligar agora', () => chamar('energia', 'desligar'), { perigo: true }))), { perigo: true });
  desligar.dataset.soaqui = 1;
  painel('Sair', lista(
    linha('Minimizar', () => { fecharPaineis(false); chamar('energia', 'minimizar'); }),
    linha('Fechar o launcher', () => chamar('energia', 'fechar')), desligar),
    el('p', { textContent: 'Ao minimizar ou fechar, os celulares são desconectados. O controle volta quando o launcher for aberto neste computador.' })).dataset.celular = 1;
}
$('#bCelular').onclick = telaCelular; $('#bOpcoes').onclick = telaOpcoes; $('#bSair').onclick = telaSair;

/* ---------- Navegação por setas (teclado, controle remoto e joystick) ---------- */
function andar(dir, soBlocos) { // soBlocos: vindo do celular, pula o "+"
  if (movendo) return mover(dir);
  const raiz = pilha.at(-1) || inicio, todos = [...raiz.querySelectorAll('.f')].filter(e => e.offsetParent && (!soBlocos || itemDe(e) || (estado.modo !== 'simples' && e.closest('header')))), atual = document.activeElement;
  if (!todos.includes(atual)) return todos[0]?.focus();
  const a = atual.getBoundingClientRect(), hor = dir === 'ArrowLeft' || dir === 'ArrowRight', s = dir === 'ArrowRight' || dir === 'ArrowDown' ? 1 : -1;
  let melhor, nota = Infinity;
  const linhaDe = e => e.closest('header, .trilho, #grade') || e;
  for (const e of todos) {
    if (e === atual) continue;
    const b = e.getBoundingClientRect();
    const dx = b.x + b.width / 2 - a.x - a.width / 2, dy = b.y + b.height / 2 - a.y - a.height / 2;
    const frente = (hor ? dx : dy) * s;
    if (frente < 4) continue;
    if (hor && (Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) <= 0 || (!pilha.length && linhaDe(e) !== linhaDe(atual)))) continue;
    const n = hor ? frente : frente * 10 + Math.abs(dx); // subindo ou descendo, vai para a linha mais perto
    if (n < nota) { nota = n; melhor = e; }
  }
  if (!melhor) return;
  melhor.focus({ preventScroll: true }); revelar(melhor);
  som(520, .035, .025);
}
function revelar(e) {
  const t = e.closest('.trilho');
  if (!t) return e.closest('header') ? inicio.scrollTo({ top: 0, behavior: 'smooth' }) : e.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  const r = e.getBoundingClientRect(), m = innerWidth * .05, b = innerHeight * .1;
  if (r.left < m) t.scrollBy({ left: r.left - m, behavior: 'smooth' }); else if (r.right > innerWidth - m) t.scrollBy({ left: r.right - innerWidth + m, behavior: 'smooth' });
  if (r.bottom > innerHeight - b) inicio.scrollBy({ top: r.bottom - innerHeight + b, behavior: 'smooth' }); else if (r.top < b) inicio.scrollTo({ top: 0, behavior: 'smooth' });
}
function editar() { const i = itemDe(document.activeElement); if (i && !pilha.length && !movendo && !simples()) menuItem(i); }
const escolher = () => { const a = document.activeElement; if (a?.matches('input')) andar('ArrowDown'); else a?.click(); };

/* Teclado e controle de TV. Segurar OK/Enter edita o bloco, como nas TV Box.
   Um controle USB de TV se apresenta como teclado; as teclas abaixo só existem nele. */
const SO_TV = /^(BrowserBack|GoBack|BrowserHome|GoHome|Select|Accept|ChannelUp|ChannelDown|ColorF\d|Guide|Info|TV.*)$/;
const COMUNS = /^(Arrow.*|Enter|Backspace|ContextMenu|Media.*|AudioVolume.*|Unidentified)$/;
let segura = null, longo = false;
addEventListener('keydown', e => {
  if (acordar()) return e.preventDefault();
  if (SO_TV.test(e.key)) usar('tv'); else if (!(COMUNS.test(e.key) && dispositivo === 'tv')) usar('teclado');
  const digitando = e.target.matches('input');
  if (e.key === 'F2' && estado?.modo === 'simples' && !pilha.length && !movendo) { e.preventDefault(); return ajustar(!ajuste); }
  if (e.key.startsWith('Arrow')) {
    if (digitando && /Left|Right/.test(e.key)) return;
    e.preventDefault(); andar(e.key);
  } else if (e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'GoBack' || (e.key === 'Backspace' && !digitando)) { e.preventDefault(); voltar(); }
  else if (!digitando && (e.key === 'm' || e.key === 'M' || e.key === 'ContextMenu')) { e.preventDefault(); editar(); }
  else if (e.key === 'Tab') { e.preventDefault(); andar(e.shiftKey ? 'ArrowLeft' : 'ArrowRight'); }
  else if (!digitando && (e.key === 'Enter' || e.key === ' ' || e.key === 'Select' || e.key === 'Accept')) {
    e.preventDefault();
    if (e.repeat || segura) return;
    if (pilha.length || movendo || simples() || !itemDe(e.target)) return escolher();
    longo = false; segura = setTimeout(() => { longo = true; editar(); }, 600);
  }
});
addEventListener('keyup', e => {
  if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Select' && e.key !== 'Accept') return;
  if (e.target.matches('button')) e.preventDefault();
  if (!segura) return;
  clearTimeout(segura); segura = null;
  if (!longo) escolher();
});
addEventListener('blur', () => { clearTimeout(segura); segura = null; });
addEventListener('contextmenu', e => e.preventDefault());

let mexeu = 0;
addEventListener('mousemove', async e => {
  if (Math.abs(e.movementX) + Math.abs(e.movementY) < 3 || (descansando && Date.now() - comecou < 1200)) return;
  acordar();
  const agora = Date.now();
  if (agora - mexeu > 400) { mexeu = agora; if (!await chamar('usandoCelular').catch(() => false)) usar('mouse'); else usar('celular'); chamar('aqui').catch(() => {}); }
  const b = e.target.closest?.('.bloco');
  if (b && b !== document.activeElement && !movendo && !pilha.length) b.focus({ preventScroll: true });
});
for (const t of Object.values(trilhos)) t.addEventListener('wheel', e => { if (e.deltaY && !e.shiftKey) t.scrollLeft += e.deltaY; }, { passive: true });
addEventListener('focus', () => { if (estado && !document.activeElement?.matches('.f')) (pilha.at(-1)?.querySelector('.f') || blocoDe(ultimoUid) || inicio.querySelector('.bloco'))?.focus({ preventScroll: true }); });

/* Celular (e a tecla voltar de alguns controles de TV) */
// O celular usa a tela inicial, Celular, Opções e Sair. Adicionar, editar e o que mexe no computador ficam para quem está nele.
const SO_AQUI = 'Isso só dá para mudar no computador.';
const simplesNoCelular = () => estado?.modo === 'simples'; // vale mesmo com os ajustes (F2) abertos no computador
let peloCelular = false; // o clique que está acontecendo veio do celular
const clicarPeloCelular = e => { peloCelular = true; try { e.click(); } finally { peloCelular = false; } };
tv.aoComando(c => {
  if (c.startsWith('abriu-')) { siteAberto = { 'abriu-interno': 'interno', 'abriu-externo': 'externo' }[c] || false; acordar(); return; }
  if (c === 'limpar') { if (!escolhendo && !movendo) fecharPaineis(false); return; }
  if (acordar() && c !== 'celular') return;
  if (c === 'voltar-tv') { usar('tv'); return voltar(); }
  usar('celular');
  if (escolhendo) return;
  const seta = { cima: 'ArrowUp', baixo: 'ArrowDown', esquerda: 'ArrowLeft', direita: 'ArrowRight' }[c], atual = document.activeElement;
  if (pilha.length) {
    const p = pilha.at(-1);
    // O código estava na tela, aberto no computador: o celular conectou, então sai da frente.
    if (p === painelCelular && !p.peloCelular) fecharPaineis(false);
    else if (c === 'celular') return;
    else if (simplesNoCelular() || !p.dataset.celular) return avisar('Feche esta tela no computador para usar o celular.');
    else if (seta) return andar(seta);
    else if (c === 'voltar') return voltar();
    else if (c === 'ok') return !atual.matches('.f') ? p.querySelector('.f')?.focus() : atual.dataset.soaqui ? avisar(SO_AQUI) : clicarPeloCelular(atual);
    else return;
  }
  if (movendo || c === 'celular') return;
  if (c === 'opcoes') { if (!simplesNoCelular()) { peloCelular = true; telaOpcoes(); peloCelular = false; } return; }
  if (!itemDe(atual) && (simplesNoCelular() || !atual.closest('header') || !atual.matches('.f'))) { const b = [...inicio.querySelectorAll('.bloco[data-uid]:not([data-uid=undefined])')].at(atual.matches('.mais') ? -1 : 0); if (b) { b.focus({ preventScroll: true }); revelar(b); } return; }
  if (seta) andar(seta, true); else if (c === 'ok') itemDe(atual) ? abrir(itemDe(atual)) : clicarPeloCelular(atual);
});

/* Joystick. No launcher: A abre, B volta, Y edita. Em um site: analógico move o mouse, A clica.
   Segurar os dois botões do meio por 1 segundo traz o launcher de volta de qualquer lugar. */
let antes = {}, repete = {}, seguro = 0, okDesde = 0, siteAberto = false, sobraX = 0, sobraY = 0, sobraR = 0;
const curva = v => Math.abs(v) < .16 ? 0 : Math.sign(v) * ((Math.abs(v) - .16) / .84) ** 1.8;
function lerControles() {
  const agora = performance.now(), b = {}, eixo = [0, 0, 0];
  let combo = false;
  for (const g of navigator.getGamepads()) {
    if (!g || g.mapping !== 'standard') continue;
    const p = i => g.buttons[i]?.pressed, x = g.axes[0] || 0, y = g.axes[1] || 0;
    if (g.buttons.some(k => k.pressed)) joyTipo = /054c|dualsense|dualshock|playstation/i.test(g.id) ? 'play' : 'xbox';
    b.dCima ||= p(12); b.dBaixo ||= p(13); b.dEsq ||= p(14); b.dDir ||= p(15);
    b.ArrowUp ||= p(12) || y < -.6; b.ArrowDown ||= p(13) || y > .6; b.ArrowLeft ||= p(14) || x < -.6; b.ArrowRight ||= p(15) || x > .6;
    b.ok ||= p(0); b.voltar ||= p(1); b.enter ||= p(2); b.editar ||= p(3); combo ||= p(8) && p(9);
    if (Math.abs(x) + Math.abs(y) > Math.abs(eixo[0]) + Math.abs(eixo[1])) { eixo[0] = x; eixo[1] = y; }
    if (Math.abs(g.axes[3] || 0) > Math.abs(eixo[2])) eixo[2] = g.axes[3];
  }
  if (!combo) seguro = 0;
  else if (!seguro) seguro = agora;
  else if (seguro > 0 && agora - seguro > 1000) { seguro = -1; siteAberto = false; usar('joystick'); chamar('voltarAoLauncher').catch(() => {}); }
  const novo = k => b[k] && !antes[k];
  if (document.hasFocus() && Object.keys(b).some(k => b[k])) { if (acordar()) { antes = b; for (const k in b) repete[k] = agora + 500; return; } }
  if (document.hasFocus() && !combo) {
    for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      if (!novo(k) && !(b[k] && agora > repete[k])) continue;
      repete[k] = agora + (novo(k) ? 380 : 110); usar('joystick'); andar(k);
    }
    if (novo('ok')) { usar('joystick'); escolher(); }
    if (novo('voltar')) { usar('joystick'); voltar(); }
    if (novo('editar')) { usar('joystick'); editar(); }
  } else if (siteAberto === 'interno' && !combo) {
    let k = null;
    for (const [b1, t] of [['ArrowUp', 'cima'], ['ArrowDown', 'baixo'], ['ArrowLeft', 'esquerda'], ['ArrowRight', 'direita']]) if (novo(b1) || (b[b1] && agora > repete[b1])) { repete[b1] = agora + (novo(b1) ? 380 : 160); k = t; }
    if (novo('ok')) k = 'ok'; if (novo('voltar')) k = 'voltar'; if (novo('editar')) k = 'telacheia'; if (novo('enter')) k = 'play';
    if (k) chamar('navSite', k).catch(() => {});
  } else if (siteAberto && !combo) {
    // Só vale para sites abertos por aqui: dentro de um jogo o joystick continua sendo do jogo.
    const m = {};
    sobraX += curva(eixo[0]) * 17; sobraY += curva(eixo[1]) * 17; sobraR -= curva(eixo[2]) * 34;
    const X = Math.trunc(sobraX), Y = Math.trunc(sobraY), R = Math.trunc(sobraR); sobraX -= X; sobraY -= Y; sobraR -= R;
    if (X || Y) { m.x = X; m.y = Y; } if (R) m.r = R;
    if (!!b.ok !== !!antes.ok) m.b = b.ok ? 1 : 0;
    for (const [k, t] of [['voltar', 'voltar'], ['editar', 'telacheia'], ['enter', 'enter'], ['dCima', 'cima'], ['dBaixo', 'baixo'], ['dEsq', 'esquerda'], ['dDir', 'direita']]) if (novo(k)) m.k = t;
    if (Object.keys(m).length) chamar('joystick', m).then(v => { if (!v) siteAberto = false; }).catch(() => {});
  }
  antes = b;
}
setInterval(lerControles, 16);

/* ---------- Início ---------- */
(async () => {
  relogio(); setInterval(relogio, 1000);
  estado = await chamar('estado'); config = estado.config;
  if (!estado.modo) { usar('teclado'); estado.modo = await escolherModo(); config.modo = estado.modo; }
  usar('teclado'); desenhar(); dicas();
  if (estado.modo === 'simples') { atualizarQr(); setInterval(atualizarQr, 4000); }
  const novos = await chamar('sugerir').catch(() => []);
  config.padroes = 1;
  if (novos.length) { config.itens.push(...novos); await gravar(); }
  if (!pilha.length && !movendo) { if (novos.length && config.itens.length === novos.length) ultimoUid = config.itens[0].uid; desenhar(); }
})();
