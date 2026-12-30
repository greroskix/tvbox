const { app, BrowserWindow, ipcMain, dialog, shell, screen, globalShortcut, net, nativeImage, session } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const celular = require('./sistema/celular');
const site = require('./sistema/site');
const externo = require('./sistema/navegador');
const ativo = () => externo.aberto() ? externo : site;
const comSite = () => site.aberto() || externo.aberto();

// Mantém a leitura do joystick viva mesmo com outro app cobrindo a tela.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWindowOcclusion');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
if (process.env.TVBOX_DATA && !app.isPackaged) app.setPath('userData', process.env.TVBOX_DATA);
if (!app.requestSingleInstanceLock()) app.exit();
app.on('web-contents-created', (_e, c) => c.on('will-attach-webview', e => e.preventDefault()));

const WIN = process.platform === 'win32';
const pasta = app.isPackaged ? process.resourcesPath : __dirname;
const dados = app.getPath('userData');
fs.mkdirSync(dados, { recursive: true, mode: 0o700 });
if (!WIN) fs.chmodSync(dados, 0o700); // logins e chave do celular: só o dono da conta lê
fs.rmSync(path.join(dados, 'apps.json'), { force: true }); // lista de programas das versões antigas
const arqConfig = path.join(dados, 'config.json');
const dirIcones = path.join(dados, 'icones');
const sistema = require(WIN ? './sistema/windows' : './sistema/linux')({ pasta, dados, iniciar });

let win, config, siteAberto = null, noSite = false, abriuAlgo = false, lugar = 'launcher', senhaNoSite = false, shortsNoSite = false, videoNoSite = {}, modoAtual = null, atalhoOk = false, ultimoCelular = 0;
let loginEmCurso = false, avisoContaGoogle = false, pedidoLogin = 0;

const PADRAO = {
  versao: 12, sons: true, modo: 'padrao', wifi: '', tela: null, dicas: 'auto', descanso: true,
  celular: true, chave: '', padroes: 0,
itens: []
};
const CATEGORIAS = ['abertos', 'streaming', 'apps'];
// O que já vem na tela inicial, nesta ordem. Todos abrem no navegador padrão do usuário.
const PADROES = [
  { nome: 'Globo ao vivo', alvo: 'https://globoplay.globo.com/tv-globo/ao-vivo/6120663/', navegador: 'padrao', cheia: true, categoria: 'abertos' },
  { nome: 'SBT ao vivo', alvo: 'https://www.youtube.com/@sbt/live', navegador: 'padrao', cheia: true, categoria: 'abertos' },
  { nome: 'Netflix', programa: /^netflix$/i, alvo: 'https://www.netflix.com/', navegador: 'padrao', cheia: true, categoria: 'streaming' },
  { nome: 'Amazon Prime', programa: /^(amazon )?prime video( for windows| para windows)?$/i, alvo: 'https://www.primevideo.com/', navegador: 'padrao', cheia: true, categoria: 'streaming' },
  { nome: 'Pluto TV', alvo: 'https://pluto.tv/', navegador: 'padrao', cheia: true, categoria: 'streaming' },
  { nome: 'HBO Max', programa: /^(hbo )?max$/i, alvo: 'https://www.hbomax.com/', navegador: 'padrao', cheia: true, categoria: 'streaming' },
  { nome: 'Disney+', programa: /^disney(\+| plus)?$/i, alvo: 'https://www.disneyplus.com/', navegador: 'padrao', cheia: true, categoria: 'streaming' },
  { nome: 'YouTube', alvo: 'https://www.youtube.com/', navegador: 'padrao', cheia: true, categoria: 'apps' },
  { nome: 'Spotify', alvo: 'https://open.spotify.com/', navegador: 'padrao', cheia: true, categoria: 'apps' }
];
const categoriaDe = i => {
  if (CATEGORIAS.includes(i.categoria)) return i.categoria;
  const texto = `${i.nome || ''} ${i.alvo || ''}`;
  if (/globo.*ao vivo|globoplay\.globo\.com\/tv-globo\/ao-vivo|@sbt\/live|\bsbt\b/i.test(texto)) return 'abertos';
  if (/youtube\.com|open\.spotify\.com/i.test(i.alvo || '') || /youtube|spotify/i.test(i.nome || '')) return 'apps';
  if (/(netflix|primevideo|hbomax|disneyplus|pluto\.tv)\./i.test(i.alvo || '') || /netflix|amazon prime|prime video|hbo\s*max|disney\s*(\+|plus)|pluto\s*tv/i.test(i.nome || '')) return 'streaming';
  return null;
};
const protegido = u => { try { return /(^|\.)(globoplay\.globo|open\.spotify|hbomax|netflix|primevideo|disneyplus|pluto)\.(com|tv)$/.test(new URL(u).hostname); } catch { return false; } };
const MODOS = ['padrao', 'simples'];
function registrar(onde, e) {
  const arq = path.join(dados, 'registro.txt');
  try {
    if (fs.existsSync(arq) && fs.statSync(arq).size > 200000) fs.rmSync(arq);
    fs.appendFileSync(arq, `${new Date().toISOString()} ${onde}: ${e?.message || e}\n`);
  } catch { /* sem registro */ }
}
function carregar() {
  let lido = {};
  try { lido = JSON.parse(fs.readFileSync(arqConfig, 'utf8')); }
  catch { if (fs.existsSync(arqConfig)) fs.copyFileSync(arqConfig, arqConfig + '.defeito'); }
  config = { ...structuredClone(PADRAO), ...lido };
  delete config.iniciarComSistema;
  delete config.iniciarComWindows;
  if (lido.versao === 1) {
    delete config.iniciarComWindows; delete config.primeiraVez;
    config.itens.forEach(i => { if (i.tipo === 'site') { i.navegador ||= 'padrao'; i.cheia ??= false; } });
  }
  // O YouTube passa a abrir dentro do launcher, onde o celular consegue controlar.
  if (lido.versao && lido.versao < 4) for (const i of config.itens) if (i.tipo === 'site' && i.navegador === 'padrao' && !i.cheia && /^https:\/\/(www\.)?youtube\.com\//.test(i.alvo)) i.navegador = 'interno';
  delete config.sugeridos;
  // Estes serviços só tocam em um navegador completo, e pelo site o controle do celular funciona por inteiro.
  if (lido.versao && lido.versao < 6) for (const i of config.itens) {
    const p = PADROES.find(x => x.programa && i.tipo === 'app' && x.programa.test(i.nome.trim()));
    if (p) Object.assign(i, { tipo: 'site', alvo: p.alvo, navegador: 'padrao', cheia: true, icone: null });
    else if (i.tipo === 'site' && protegido(i.alvo)) { if (i.navegador === 'interno') i.navegador = 'padrao'; i.cheia = true; }
  }
  delete config.celularAdiciona; // adicionar é só no computador
  delete config.mouseJoystick;
  if (lido.versao && lido.versao < 8) for (const i of config.itens) {
    const cat = categoriaDe(i);
    if (cat) i.categoria = cat;
  }
  if (lido.versao && lido.versao < 9) config.celular = true;
  if (lido.versao && lido.versao < 10) for (const i of config.itens) if (i.tipo === 'site') { i.navegador = 'padrao'; i.cheia = true; }
  if ((lido.versao || 0) < 11) {
    const novos = PADROES.filter(p => ['Pluto TV', 'YouTube', 'Spotify'].includes(p.nome));
    for (const p of novos) {
      if (config.itens.some(i => i.nome.toLowerCase() === p.nome.toLowerCase() || i.tipo === 'site' && i.alvo === p.alvo)) continue;
      const item = { uid: crypto.randomUUID(), nome: p.nome, icone: null, tipo: 'site', alvo: p.alvo, navegador: p.navegador, cheia: p.cheia, categoria: p.categoria };
      if (p.nome === 'Pluto TV') {
        const max = config.itens.findIndex(i => /hbo\s*max/i.test(i.nome));
        config.itens.splice(max < 0 ? config.itens.length : max, 0, item);
      } else config.itens.push(item);
    }
  }
  config.versao = 12;
  config.modo = 'padrao';
  modoAtual = 'padrao';
  if (!config.chave) config.chave = celular.novaChave();
}
function salvar() {
  const tmp = arqConfig + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, arqConfig);
}
function iniciar(exe, args, env) {
  return new Promise((ok, erro) => {
    const p = spawn(exe, args, { detached: true, stdio: 'ignore', env: env || process.env });
    p.once('error', erro);
    p.once('spawn', () => { p.unref(); ok(p); });
  });
}

// Só a tela do launcher pode pedir coisas aqui. Um site aberto, mesmo invadido, é recusado.
const rota = (n, f) => ipcMain.handle(n, async (e, ...a) => {
  if (!win || e.sender !== win.webContents || e.senderFrame !== win.webContents.mainFrame) return { ok: false, erro: 'Recusado' };
  try { return { ok: true, valor: await f(...a) }; }
  catch (e) { registrar(n, e); return { ok: false, erro: e.message }; }
});

/* ---------- Programas e ícones ---------- */
const nomeIcone = c => path.join(dirIcones, crypto.createHash('sha1').update('2:' + c).digest('hex') + '.img');
function lerImagem(arq) {
  try {
    const b = fs.readFileSync(arq);
    if (!b.length) return null;
    const tipo = b[0] === 0x89 ? 'png' : b[0] === 0xFF ? 'jpeg' : b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : b[0] === 0 ? 'x-icon' : b.toString('latin1', 0, 3) === 'GIF' ? 'gif' : 'svg+xml';
    return `data:image/${tipo};base64,${b.toString('base64')}`;
  } catch { return null; }
}
const naPastaDeIcones = p => typeof p === 'string' && path.dirname(path.resolve(p)) === dirIcones;
// Confere cada bloco antes de guardar. Programas: só os que já estavam na tela inicial; não dá para criar um novo.
function limparItens(l) {
  if (!Array.isArray(l)) throw new Error('Lista inválida');
  return l.slice(0, 200).flatMap(i => {
    const nome = String(i?.nome || '').slice(0, 40), uid = String(i?.uid || '');
    if (!nome || !/^[\w-]{1,64}$/.test(uid)) return [];
    const base = { uid, tipo: i.tipo, nome, icone: naPastaDeIcones(i.icone) ? i.icone : null, ...(CATEGORIAS.includes(i.categoria) ? { categoria: i.categoria } : {}) };
    if (i.tipo === 'site') {
      let u; try { u = new URL(i.alvo); } catch { return []; }
      // Endereço da rede de casa só entra pelo computador, nunca por quem está com o celular.
      if (interno(u.hostname) && Date.now() - ultimoCelular < 2000 && !config.itens.some(x => x.uid === uid && x.alvo === u.href)) return [];
      return /^https?:$/.test(u.protocol) ? [{ ...base, alvo: u.href, navegador: /^[a-z]{1,12}$/.test(i.navegador) ? i.navegador : 'interno', cheia: !!i.cheia }] : [];
    }
    return config.itens.some(x => x.uid === uid && x.tipo === i.tipo && x.alvo === i.alvo) ? [{ ...base, alvo: i.alvo }] : [];
  });
}
async function iconesDe(itens) {
  fs.mkdirSync(dirIcones, { recursive: true });
  const falta = itens.map(item => ({ item, arquivo: nomeIcone(item.alvo) })).filter(f => !fs.existsSync(f.arquivo));
  if (falta.length) await sistema.extrairIcones(falta).catch(e => registrar('icones', e));
  return itens.map(i => lerImagem(nomeIcone(i.alvo)));
}
// Logos oficiais, em alta resolução, publicados pelas próprias empresas na App Store.
const LOJA = {
  'globoplay.globo.com': [536321738, /globoplay/i], 'hbomax.com': [1666653815, /hbo|max/i], 'play.hbomax.com': [1666653815, /hbo|max/i],
  'netflix.com': [363590051, /netflix/i], 'primevideo.com': [545519333, /prime/i], 'open.spotify.com': [324684580, /spotify/i],
  'youtube.com': [544007664, /youtube/i], 'music.youtube.com': [1017492454, /youtube/i], 'disneyplus.com': [1446075923, /disney/i], 'twitch.tv': [460177396, /twitch/i]
};
// Busca na internet com limite de tempo e de tamanho, e só http(s).
async function pegar(x, max = 3e6) {
  if (!/^https?:\/\//i.test(x)) throw new Error('endereço recusado');
  const r = await net.fetch(x, { signal: AbortSignal.timeout(7000), credentials: 'omit' }), partes = []; let tam = 0;
  for await (const p of r.body || []) { tam += p.length; if (tam > max) throw new Error('grande demais'); partes.push(p); }
  const b = Buffer.concat(partes);
  return { ok: r.ok, url: r.url, headers: r.headers, buffer: b, text: () => b.toString('utf8'), json: () => JSON.parse(b.toString('utf8')) };
}
// Um site da internet não pode mandar o launcher visitar aparelhos da sua casa (o roteador, por exemplo).
const interno = require('./sistema/rede').hostInterno;
const buscando = new Map();
function iconeSite(url) {
  const u = new URL(url), canal = /(^|\.)youtube\.com$/.test(u.hostname) && /^\/(@[^/]+|(?:channel|c|user)\/[^/]+)/.exec(u.pathname)?.[0];
  const arq = nomeIcone('logo:' + u.hostname + (canal || ''));
  const salvo = lerImagem(arq);
  // Guarda por 30 dias, porque as empresas trocam o logo. Sem internet, continua com o que tem.
  if (salvo && Date.now() - fs.statSync(arq).mtimeMs < 30 * 864e5) return Promise.resolve(salvo);
  if (!buscando.has(arq)) buscando.set(arq, baixarLogo(u, canal, arq).then(ok => ok ? lerImagem(arq) : salvo).finally(() => buscando.delete(arq)));
  return buscando.get(arq);
}
async function baixarLogo(u, canal, arq) {
  const candidatos = [], host = u.hostname.replace(/^www\./, '');
  if (canal) { // canal do YouTube: a foto do canal, não o logo do YouTube
    try {
      const html = await (await pegar(u.origin + canal)).text(), foto = /<meta property="og:image" content="(https:[^"]+)"/.exec(html)?.[1];
      if (foto) candidatos.push({ url: foto.replaceAll('&amp;', '&'), t: 900 });
    } catch (e) { registrar('foto do canal', e); }
  } else if (LOJA[host]) {
    try {
      const [id, confere] = LOJA[host], a = (await (await pegar(`https://itunes.apple.com/lookup?id=${id}&country=br`)).json()).results?.[0];
      if (a && confere.test(a.trackName) && /^https:/.test(a.artworkUrl512 || '')) candidatos.push({ url: a.artworkUrl512, t: 1000 });
    } catch (e) { registrar('logo oficial ' + host, e); }
  }
  const oficial = candidatos.length > 0;
  if (!oficial && !canal) try {
    const r = await pegar(u.origin), html = (await r.text()).slice(0, 400000), base = r.url || u.origin;
    const junta = (href, t) => { const x = new URL(href.trim().replaceAll('&amp;', '&'), base); if (/^https?:$/.test(x.protocol) && (x.hostname === u.hostname || !interno(x.hostname))) candidatos.push({ url: x.href, t }); };
    for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
      const at = n => new RegExp(`\\b${n}\\s*=\\s*["']?([^"'>]+)`, 'i').exec(tag)?.[1];
      const rel = at('rel') || '', href = at('href');
      if (!href) continue;
      if (/manifest/i.test(rel)) {
        try { const man = new URL(href, base); if (man.hostname !== u.hostname && interno(man.hostname)) continue; for (const k of (await (await pegar(man.href)).json()).icons || []) if (!/monochrome/.test(k.purpose || '')) junta(new URL(k.src, man).href, Math.min(parseInt(k.sizes) || 0, 512)); } catch { /* sem manifesto */ }
      } else if (/icon/i.test(rel) && !/mask-icon/i.test(rel)) junta(href, /apple/i.test(rel) ? 180 : /\.svg/i.test(href) ? 170 : parseInt(at('sizes')) || 16);
    }
  } catch (e) { registrar('icone do site', e); }
  candidatos.sort((a, b) => b.t - a.t);
  const lista = candidatos.filter(c => c.t >= 64).slice(0, 4).map(c => c.url).concat(`https://www.google.com/s2/favicons?sz=256&domain=${encodeURIComponent(u.hostname)}`);
  let melhor = null, tam = 0;
  for (const c of lista) {
    try {
      const r = await pegar(c);
      if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) continue;
      const b = r.buffer, svg = /svg/.test(r.headers.get('content-type')), t = svg ? 512 : nativeImage.createFromBuffer(b).getSize().width || 32;
      if (t > tam) { melhor = b; tam = t; }
      if (tam >= 128) break; // já está nítido
    } catch (e) { registrar('icone ' + u.hostname, e); }
  }
  if (!melhor) return false;
  fs.mkdirSync(dirIcones, { recursive: true }); fs.writeFileSync(arq, melhor);
  // Não deu para pegar o logo oficial agora: usa este e tenta o oficial de novo amanhã.
  if ((LOJA[host] || canal) && !oficial) { const d = new Date(Date.now() - 29 * 864e5); fs.utimesSync(arq, d, d); }
  return true;
}

/* ---------- Abrir ---------- */
let fechandoPerfil = Promise.resolve(), pedido = 0;
function fecharSite() {
  pedido++;
  site.fechar();
  const fechandoExt = externo.fechar().catch(() => {});
  noSite = false;
  if (siteAberto) {
    const alvo = siteAberto; siteAberto = null;
    if (sistema.fecharPerfil && alvo.perfil) fechandoPerfil = Promise.all([fechandoExt, sistema.fecharPerfil(alvo.perfil)]).then(() => {});
    else { sistema.fechar(alvo.pid); fechandoPerfil = fechandoExt; }
  } else {
    fechandoPerfil = fechandoExt;
  }
}
const esperar = ms => new Promise(r => setTimeout(r, ms));
function perfilEmUso(perfil) {
  const nomes = WIN ? ['lockfile'] : ['SingletonLock', 'lockfile'];
  return nomes.some(nome => { try { fs.lstatSync(path.join(perfil, nome)); return true; } catch { return false; } });
}
async function aguardarPerfil(perfil, uso, meu, limite = 0) {
  const comecou = Date.now();
  while (!saindo && meu === pedidoLogin) {
    if (perfilEmUso(perfil) === uso) return true;
    if (limite && Date.now() - comecou > limite) return false;
    await esperar(250);
  }
  return false;
}
async function avisarContaGoogle(item, pedidoSite = pedido) {
  if (avisoContaGoogle || loginEmCurso || pedidoSite !== pedido || !win) return;
  avisoContaGoogle = true;
  fecharSite(); await fechandoPerfil;
  noSite = false; irPara('launcher'); trazerLauncher(); contarLugar();
  win?.webContents.send('conta-google', item.uid);
}
async function entrarConta(uid) {
  const item = config.itens.find(i => i.uid === uid && i.tipo === 'site');
  if (!item) throw new Error('Este site não existe mais');
  if (loginEmCurso) return { aviso: 'A janela de login já está aberta.' };
  const meu = ++pedidoLogin;
  loginEmCurso = true; avisoContaGoogle = false; contarLugar();
  try {
    const todos = sistema.navegadores();
    const id = item.navegador === 'padrao' ? (sistema.navegadorPadrao ? await sistema.navegadorPadrao() : null) : item.navegador;
    const n = todos.find(x => x.id === id);
    if (n?.id === 'firefox') return { aviso: 'No Firefox, entre direto no site.' };
    if (item.navegador === 'interno') return { aviso: 'Neste modo, entre direto no site aberto pelo launcher.' };
    if (!item.cheia || !n) return { aviso: 'Abra o site direto para entrar na conta. O login separado está disponível em janela controlada.' };

    fecharSite(); await fechandoPerfil;
    // O login e o controle usam o mesmo perfil, sem manter o navegador remoto aberto.
    if (!await aguardarPerfil(n.perfil, false, meu)) return;
    fs.mkdirSync(n.perfil, { recursive: true });
    const args = ['--new-window', item.alvo, `--user-data-dir=${n.perfil}`];
    await iniciar(n.exe, args, sistema.ambiente?.());
    if (!await aguardarPerfil(n.perfil, true, meu, 20000)) throw new Error('A janela de login não abriu.');
    await aguardarPerfil(n.perfil, false, meu);
    if (meu !== pedidoLogin || saindo) return;
    loginEmCurso = false; contarLugar(); trazerLauncher();
    await abrir(item);
  } catch (e) {
    if (meu === pedidoLogin) {
      loginEmCurso = false; contarLugar(); trazerLauncher();
      celular.avisar({ aviso: `${item.nome}: não consegui abrir a janela de login.` });
    }
    throw e;
  } finally {
    if (meu === pedidoLogin && loginEmCurso && !saindo) { loginEmCurso = false; contarLugar(); }
  }
}
async function abrirSite(item) {
  const url = new URL(item.alvo);
  if (!/^https?:$/.test(url.protocol)) throw new Error('Endereço inválido');
  const meuPedido = pedido;
  senhaNoSite = shortsNoSite = false; videoNoSite = {};
  const avisos = {
    aoVideo: v => { videoNoSite = { video: v?.video === true, pular: v?.pular === true, botoes: Array.isArray(v?.botoes) ? v.botoes.filter(b => SITE.includes(b)) : [] }; contarLugar(); },
    aoShorts: v => { shortsNoSite = v; celular.avisar({ shorts: v }); },
    aoSenha: v => { senhaNoSite = v; celular.avisar({ senha: v }); },
    aoDigitar: () => celular.avisar({ digitar: true })
  };
  if (item.navegador === 'interno') {
    await externo.fechar();
    site.abrir(url.href, {
      limites: telaEscolhida().bounds, icone: path.join(__dirname, 'build', 'icon.png'), aoFocar: () => { if (site.aberto()) irPara('site'); }, aoGoogle: () => avisarContaGoogle(item, meuPedido),
      aoFechar: () => { if (win && !site.aberto()) { irPara('launcher'); win.show(); win.focus(); } }, ...avisos
    });
    irPara('site');
    return 'interno';
  }
  const todos = sistema.navegadores(), env = sistema.ambiente?.();
  if (item.cheia) {
    const idPadrao = item.navegador === 'padrao' && sistema.navegadorPadrao ? await sistema.navegadorPadrao() : null;
    const n = item.navegador === 'padrao'
      ? (idPadrao ? todos.find(x => x.id === idPadrao) : null)
      : todos.find(x => x.id === item.navegador);
    if (n) {
      fecharSite(); await fechandoPerfil;
      fs.mkdirSync(n.perfil, { recursive: true });
      const args = n.id === 'firefox' ? ['--new-instance', '--profile', n.perfil, '--kiosk', url.href]
        : [`--app=${url.href}`, '--start-fullscreen', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${n.perfil}`];
      if (n.id !== 'firefox') {
        const meu = pedido, cancelado = () => meu !== pedido;
        const comControle = await externo.abrir({ cancelado, exe: n.exe, args, env, url: url.href, perfil: n.perfil, fecharPerfil: sistema.fecharPerfil && (() => sistema.fecharPerfil(n.perfil)), registrar, aoGoogle: () => avisarContaGoogle(item, meu), ...avisos,
          aoFechar: () => { if (!comSite() && (lugar === 'site' || lugar === 'navegador')) { noSite = false; irPara('launcher'); trazerLauncher(); } } });
        if (cancelado()) return 'cancelado'; // apertou Início ou abriu outra coisa enquanto este abria
        if (comControle) { noSite = false; irPara('site'); return 'interno'; }
        // Este navegador não aceitou o controle: abre o site mesmo assim, só sem as setas.
        celular.avisar({ aviso: 'O site abriu, mas as setas não funcionam neste navegador. Toque em Início para sair.' });
      }
      const abriuEm = Date.now(), p = siteAberto = await iniciar(n.exe, args, env);
      p.perfil = n.perfil;
      p.once('exit', () => {
        if (siteAberto !== p || (p.perfil && WIN && Date.now() - abriuEm < 5000)) return; // o navegador trocou de processo ao abrir: a janela continua lá
        siteAberto = null; if (lugar === 'navegador') { irPara('launcher'); win?.focus(); }
      });
      noSite = true;
      return;
    }
  }
  const n = item.navegador === 'padrao' ? null : todos.find(x => x.id === item.navegador);
  if (n) await iniciar(n.exe, ['--new-window', url.href], env); else await shell.openExternal(url.href);
  noSite = true;
}
// Devolve como o que abriu é controlado: site interno, navegador remoto ou programa.
async function abrir(item) {
  if (loginEmCurso) return false;
  avisoContaGoogle = false;
  abriuAlgo = true;
  if (comSite() || siteAberto) { fecharSite(); await fechandoPerfil; }
  let jeito = item.tipo === 'site' ? 'externo' : false;
  try {
    if (item.tipo === 'site') jeito = await abrirSite(item) || jeito;
    else { noSite = false; await sistema.abrirApp(item); }
    if (jeito === 'cancelado') return false;
    if (jeito !== 'interno') irPara(item.tipo === 'site' ? 'navegador' : 'programa');
  } catch (e) { irPara('launcher'); throw e; }
  return jeito;
}
function trazerLauncher() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  else if (minimizada) { win.hide(); win.showInactive(); win.setFullScreen(true); } // Linux: esconder e mostrar tira do estado minimizado
  reaberta(true);
  win.setAlwaysOnTop(true, 'screen-saver'); win.show(); win.moveTop(); win.focus();
  // O sistema às vezes não deixa um programa passar na frente do outro: insiste e só depois solta.
  setTimeout(() => {
    if (!win || lugar !== 'launcher') return;
    if (!win.isFocused()) { if (WIN) { win.minimize(); win.restore(); } else { win.hide(); win.show(); } win.moveTop(); win.focus(); }
    setTimeout(() => win?.setAlwaysOnTop(false), 400);
  }, 250);
}
function voltarAoLauncher() {
  const temAberto = comSite() || !!siteAberto || noSite;
  // Já está na tela inicial sem nenhum site aberto: só garante que nada o cubra.
  if (!temAberto && win && lugar === 'launcher' && win.isVisible() && !minimizada && !win.isMinimized()) {
    contarLugar();
    if (!win.isFocused()) { win.setAlwaysOnTop(true); win.moveTop(); setTimeout(() => win?.setAlwaysOnTop(false), 200); }
    return;
  }
  fecharSite();
  irPara('launcher');
  trazerLauncher();
}

// No Linux, o sistema não informa quando uma janela em tela cheia foi minimizada: guarda aqui.
let minimizada = 0;
// Logo depois de minimizar, o Linux avisa "recebeu foco" por engano: nesse segundo, só vale quem pediu para abrir.
const reaberta = pediram => { if (pediram !== true && Date.now() - minimizada < 1000) return; minimizada = 0; celular.pausar(false); };
let saindoParaWindows = false;
async function energia(acao) {
  if (acao === 'windows') {
    if (saindoParaWindows) return;
    saindoParaWindows = true;
    celular.despedir('fechado'); fecharSite();
    try { if (WIN) await sistema.voltarAoWindows(); }
    catch (e) {
      saindoParaWindows = false;
      registrar('voltar ao Windows', e);
      dialog.showErrorBox('Não foi possível voltar ao Windows', 'O My TvBox continua aberto. Tente de novo ou use Restaurar-Desktop.bat na pasta do instalador.');
      return;
    }
    return setTimeout(() => app.quit(), 400);
  }
  if (acao === 'desligar' && !process.env.TVBOX_DATA) sistema.desligar();
}

/* ---------- Controle pelo celular ---------- */
const LAUNCHER = ['cima', 'baixo', 'esquerda', 'direita', 'ok', 'voltar', 'editar'];
const SITE = ['cima', 'baixo', 'esquerda', 'direita', 'ok', 'voltar', 'play', 'telacheia', 'pesquisar', 'teclado', 'fecharTeclado', 'proximo', 'anterior', 'curtir', 'comentarios', 'pular', 'avancar10', 'voltar10', 'aleatorio', 'repetir', 'abertura', 'episodio', 'legendas', 'aovivo'];
const navegar = c => win?.webContents.send('comando', c);
async function receber(m) {
  ultimoCelular = Date.now();
  if (loginEmCurso || avisoContaGoogle) {
    if (m.k === 'volume+' || m.k === 'volume-') {
      try { await sistema.ajustarVolume(m.k === 'volume+' ? 1 : -1); }
      catch { celular.avisar({ aviso: 'O volume não está disponível neste computador.' }); }
      return;
    }
    if (!loginEmCurso && avisoContaGoogle && m.k === 'fecharAviso') {
      avisoContaGoogle = false; win?.webContents.send('fechar-aviso-conta-google'); contarLugar();
    }
    return;
  }
  if (typeof m.t === 'string') {
    if (lugar === 'site') return ativo().texto(m.t.slice(0, 500).replace(/[\r\n]+/g, ' '), true);
    return;
  }
  if (typeof m.abrir === 'string') return abrirPeloCelular(m.abrir);
  if (typeof m.k !== 'string') return;
  if (m.k === 'inicio') { voltarAoLauncher(); return navegar('celular'); }
  if (lugar === 'site' && SITE.includes(m.k)) return ativo().comando(m.k);
  if (lugar === 'launcher' && LAUNCHER.includes(m.k)) return navegar(m.k);
  if (lugar === 'launcher') {
    if (m.k === 'opcoes' && modoAtual !== 'simples') return navegar('opcoes');
    if (m.k === 'windows') return energia('windows');
    if (m.k === 'desligar') return energia('desligar');
  }
  // Com um programa aberto (Spotify, por exemplo), as setas trazem a tela inicial de volta. O programa continua aberto.
  if (lugar === 'programa' && LAUNCHER.includes(m.k)) { voltarAoLauncher(); return navegar(['ok', 'voltar'].includes(m.k) ? 'celular' : m.k); }
}
// Onde a pessoa está: 'launcher', 'site' (dentro do launcher), 'navegador' (site em outro navegador) ou 'programa'.
// Não depende de qual janela está na frente, para o controle continuar valendo se outra janela roubar o foco.
const irPara = l => { lugar = l; contarLugar(); };
let catalogo = [];
const mandarProgramas = () => celular.avisar({ programas: catalogo });
rota('catalogo', l => { catalogo = l.slice(0, 60).map(p => ({ uid: String(p.uid), nome: String(p.nome).slice(0, 40), img: typeof p.img === 'string' && p.img.length < 40000 ? p.img : null })); mandarProgramas(); });
let abertoEm = 0;
async function abrirPeloCelular(uid) {
  const item = config.itens.find(i => i.uid === uid); // só o que já está na tela inicial
  if (!item || Date.now() - abertoEm < 1500) return;
  abertoEm = Date.now();
  if (comSite() || siteAberto) fecharSite();
  navegar('celular');
  try { navegar({ interno: 'abriu-interno', externo: 'abriu-externo' }[await abrir(item)] || 'abriu-programa'); }
  catch (e) { registrar('abrir pelo celular', e); celular.avisar({ aviso: `${item.nome} não abriu.` }); }
}
const contarLugar = () => celular.avisar({ lugar, senha: lugar === 'site' && senhaNoSite, escreve: lugar === 'site', shorts: lugar === 'site' && shortsNoSite, video: lugar === 'site' && !!videoNoSite.video, pular: lugar === 'site' && !!videoNoSite.pular, botoes: lugar === 'site' ? videoNoSite.botoes || [] : [], simples: modoAtual === 'simples', menu: lugar === 'launcher', login: loginEmCurso, contaGoogle: avisoContaGoogle });
async function ligarCelular() {
  await celular.ligar({ raiz: path.join(__dirname, 'src'), segredo: config.chave, receber,
    mudou: () => { win?.webContents.send('celulares', celular.conectados()); contarLugar(); mandarProgramas(); } });
}

/* ---------- Janela ---------- */
const telaEscolhida = () => screen.getAllDisplays().find(d => d.id === config.tela) || screen.getPrimaryDisplay();
function criarJanela() {
  win = new BrowserWindow({
    ...telaEscolhida().bounds, frame: false, fullscreen: true, show: false, backgroundColor: '#0B1526', title: 'My TvBox',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // No modo simples, Alt+F4 não fecha o launcher sem querer.
  win.webContents.on('before-input-event', (e, i) => { if (modoAtual === 'simples' && i.alt && i.key === 'F4') e.preventDefault(); });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('app-command', (e, c) => { if (c === 'browser-backward') win.webContents.send('comando', 'voltar-tv'); });
  win.on('restore', () => reaberta());
  win.on('focus', () => { if (!win.isMinimized()) reaberta(); if (!comSite() && !siteAberto) { noSite = false; irPara('launcher'); } });
  win.on('closed', () => { win = null; });
}
const executavel = () => (WIN ? process.execPath : '/usr/bin/minha-tv-box');

rota('estado', async () => {
  const navegadorPadrao = sistema.navegadorPadrao ? await sistema.navegadorPadrao() : null;
  return {
    config: { ...config, chave: undefined }, modo: modoAtual, atalhoOk, windows: WIN,
    navegadorPadrao,
    navegadores: sistema.navegadores().map(({ id, nome }) => ({ id, nome })),
    telas: screen.getAllDisplays().map((d, i) => ({ id: d.id, nome: `${i + 1}: ${d.label || 'Tela'} (${Math.round(d.size.width * d.scaleFactor)}×${Math.round(d.size.height * d.scaleFactor)})` })),
    telaAtual: telaEscolhida().id
  };
});
rota('salvarItens', itens => { config.itens = limparItens(itens); salvar(); return config.itens.map(i => i.uid); });
rota('sugerir', async () => {
  if (config.padroes >= 2) return [];
  const novos = [];
  const casa = u => { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + (x.hostname.endsWith('youtube.com') ? x.pathname : ''); } catch { return u; } };
  for (const p of PADROES) {
    if (config.itens.some(i => i.nome.toLowerCase() === p.nome.toLowerCase() || (p.alvo && i.tipo === 'site' && casa(i.alvo) === casa(p.alvo)))) continue;
        novos.push({ uid: crypto.randomUUID(), nome: p.nome, icone: null, tipo: 'site', alvo: p.alvo, navegador: p.navegador, cheia: p.cheia, categoria: p.categoria });
  }
  config.padroes = 2; salvar();
  return novos;
});
// O mouse passou pelo launcher: ele está à vista, então o controle volta a valer aqui.
rota('aqui', () => { reaberta(); if (lugar !== 'launcher' && !comSite()) irPara('launcher'); });
rota('salvarOpcao', (chave, valor) => {
  if (!['sons', 'tela', 'dicas', 'modo', 'wifi', 'descanso'].includes(chave)) throw new Error('Opção desconhecida');
  if (chave === 'modo' && !MODOS.includes(valor)) throw new Error('Modo desconhecido');
  config[chave] = valor; salvar();
  if (chave === 'tela') { win.setFullScreen(false); win.setBounds(telaEscolhida().bounds); win.setFullScreen(true); }
});
rota('iconeItem', async pedidoItem => {
  const i = config.itens.find(x => x.uid === pedidoItem?.uid); if (!i) return null;
  return naPastaDeIcones(i.icone) && lerImagem(i.icone) || (i.tipo === 'site' ? iconeSite(i.alvo) : (await iconesDe([i]))[0]);
});
rota('abrir', i => { const item = config.itens.find(x => x.uid === i?.uid); if (!item) throw new Error('Este bloco não existe mais'); return abrir(item); });
rota('entrarConta', uid => entrarConta(uid));
rota('fecharAvisoContaGoogle', () => { avisoContaGoogle = false; contarLugar(); });
rota('escolherImagem', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Escolha a imagem do bloco', properties: ['openFile'], filters: [{ name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg'] }] });
  if (r.canceled) return null;
  if (fs.statSync(r.filePaths[0]).size > 1e7) throw new Error('Imagem grande demais');
  fs.mkdirSync(dirIcones, { recursive: true });
  const dest = path.join(dirIcones, 'img-' + crypto.randomUUID());
  fs.copyFileSync(r.filePaths[0], dest);
  return dest;
});
// Só na primeira vez, quando o instalador não perguntou (Zorin).
rota('primeiroModo', async m => {
  if (modoAtual || !MODOS.includes(m)) throw new Error('Modo inválido');
  config.modo = modoAtual = m; salvar();
  if (m === 'simples') await ligarCelular();
  return m;
});
rota('reabrir', () => { app.relaunch(); app.quit(); });
rota('voltarAoLauncher', voltarAoLauncher);
let vistaEm = 0, publica = false;
async function redePublica() {
  if (sistema.redePublica && Date.now() - vistaEm > 30000) { vistaEm = Date.now(); publica = await sistema.redePublica(); }
  return publica;
}
rota('celular', async acao => {
  if (acao === 'ligar') { await ligarCelular(); config.celular = true; salvar(); }
  if (acao === 'desligar') { celular.desligar(); config.celular = false; salvar(); }
  if (acao === 'trocar') { celular.desligar(); config.chave = celular.novaChave(); salvar(); await ligarCelular(); }
  return { ...await celular.info(), redePublica: await redePublica() };
});
rota('navSite', k => { if (!ativo().emFoco()) return false; if (SITE.includes(k)) ativo().comando(k); return true; });
rota('usandoCelular', () => Date.now() - ultimoCelular < 1200);
// Sai das contas de todos os sites abertos por aqui. Não mexe nos navegadores do dia a dia.
rota('esquecerContas', async () => {
  fecharSite(); await externo.fechar();
  const s = session.fromPartition('persist:sites');
  await s.clearStorageData(); await s.clearCache();
  await new Promise(r => setTimeout(r, 1500));
  for (const n of sistema.navegadores()) fs.rmSync(n.perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
});
const COPIA = [{ name: 'Configuração do My TvBox', extensions: ['json'] }];
rota('exportar', async destino => {
  const r = destino && process.env.TVBOX_DATA && !app.isPackaged ? { filePath: destino } : await dialog.showSaveDialog(win, { title: 'Salvar configuração', defaultPath: 'My TvBox - configuracao.json', filters: COPIA });
  if (r.canceled || !r.filePath) return null;
  const itens = config.itens.map(({ uid, icone, ...i }) => ({ ...i, imagem: icone ? lerImagem(icone) : null }));
  const { modo, wifi, sons, dicas, descanso } = config;
  fs.writeFileSync(r.filePath, JSON.stringify({ tipo: 'minha-tv-box', versao: 1, opcoes: { modo, wifi, sons, dicas, descanso }, itens }, null, 1));
  return itens.length;
});
rota('importar', async origem => {
  const r = origem && process.env.TVBOX_DATA && !app.isPackaged ? { filePaths: [origem] } : await dialog.showOpenDialog(win, { title: 'Usar uma configuração salva', properties: ['openFile'], filters: COPIA });
  if (r.canceled || !r.filePaths?.[0]) return null;
  if (fs.statSync(r.filePaths[0]).size > 30e6) throw new Error('Arquivo grande demais');
  const d = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
  if (d?.tipo !== 'minha-tv-box' || !Array.isArray(d.itens)) throw new Error('Este arquivo não é uma configuração do My TvBox');
  const itens = [], fora = [], navs = ['interno', 'padrao', ...sistema.navegadores().map(n => n.id)];
  for (const i of d.itens.slice(0, 200)) {
    const nome = String(i?.nome || '').slice(0, 40), novo = { uid: crypto.randomUUID(), tipo: i?.tipo, nome, icone: null };
    if (!nome) continue;
    if (i.tipo === 'site') {
      let u; try { u = new URL(i.alvo); } catch { continue; }
      if (!/^https?:$/.test(u.protocol)) continue;
      Object.assign(novo, { alvo: u.href, navegador: navs.includes(i.navegador) ? i.navegador : 'padrao', cheia: !!i.cheia });
    } else { fora.push(nome); continue; } // programas não entram por arquivo: um arquivo falso poderia trazer um programa ruim com nome conhecido
    const img = /^data:image\/[\w+.-]+;base64,(.+)$/.exec(typeof i.imagem === 'string' && i.imagem.length < 5e6 ? i.imagem : '');
    if (img) { fs.mkdirSync(dirIcones, { recursive: true }); novo.icone = path.join(dirIcones, 'img-' + crypto.randomUUID()); fs.writeFileSync(novo.icone, Buffer.from(img[1], 'base64')); }
    itens.push(novo);
  }
  config.itens = itens; config.padroes = 1;
  const o = d.opcoes || {};
  if (MODOS.includes(o.modo)) config.modo = o.modo;
  if (typeof o.wifi === 'string') config.wifi = o.wifi.slice(0, 32);
  for (const k of ['sons', 'descanso']) if (typeof o[k] === 'boolean') config[k] = o[k];
  salvar();
  return { config: { ...config, chave: undefined }, fora };
});
rota('energia', acao => energia(acao));

app.on('second-instance', voltarAoLauncher);
app.on('window-all-closed', () => app.quit());
// Ao sair, fecha também o navegador aberto pelo launcher, para nada ficar controlável depois.
let saindo = false;
app.on('before-quit', e => {
  if (saindo) return;
  e.preventDefault(); saindo = true; pedidoLogin++; loginEmCurso = false; celular.desligar();
  if (siteAberto) fecharSite();
  Promise.race([Promise.all([externo.fechar(), fechandoPerfil]), new Promise(r => setTimeout(r, 5000))]).finally(() => app.quit());
});
app.on('will-quit', () => { globalShortcut.unregisterAll(); celular.desligar(); });
// Aberto como administrador (pelo instalador, por exemplo): reabre como usuário comum, pelo Explorer.
async function semAdministrador() {
  if (!WIN || !app.isPackaged || !await sistema.administrador()) return true;
  const marca = path.join(dados, 'reaberto');
  try { if (Date.now() - fs.statSync(marca).mtimeMs < 60000) { registrar('administrador', 'não deu para abrir como usuário comum'); return true; } } catch { /* primeira vez */ }
  fs.writeFileSync(marca, ''); app.releaseSingleInstanceLock();
  await iniciar(path.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'), [process.execPath]);
  return false;
}
app.whenReady().then(async () => {
  if (!await semAdministrador()) return app.exit();
  carregar(); salvar();
  if (!WIN && process.env.XDG_SESSION_TYPE === 'wayland') atalhoOk = await sistema.atalhoGnome(executavel());
  else atalhoOk = globalShortcut.register('Control+Alt+H', voltarAoLauncher);
  if (config.celular) ligarCelular().catch(e => registrar('celular', e));
  criarJanela();
  // Ao ligar o computador, outros programas abrem por cima; volta para a frente uma vez.
  if (process.argv.includes('--inicio')) setTimeout(() => { if (!abriuAlgo && win && !win.isFocused()) voltarAoLauncher(); }, 8000);
});
