const { contextBridge, ipcRenderer } = require('electron');
const nomes = ['estado', 'sugerir', 'aqui', 'catalogo', 'esquecerContas', 'exportar', 'importar', 'salvarItens', 'salvarOpcao', 'iconeItem', 'abrir', 'entrarConta', 'escolherImagem', 'voltarAoLauncher', 'primeiroModo', 'reabrir', 'celular', 'navSite', 'usandoCelular', 'energia'];
const api = Object.fromEntries(nomes.map(n => [n, (...a) => ipcRenderer.invoke(n, ...a)]));
api.aoComando = f => ipcRenderer.on('comando', (_e, c) => f(c));
api.aoCelulares = f => ipcRenderer.on('celulares', (_e, n) => f(n));
api.aoContaGoogle = f => ipcRenderer.on('conta-google', (_e, uid) => f(uid));
api.aoFecharAvisoContaGoogle = f => ipcRenderer.on('fechar-aviso-conta-google', f);
contextBridge.exposeInMainWorld('tv', api);


