const { contextBridge, ipcRenderer } = require('electron');
const nomes = ['estado', 'sugerir', 'aqui', 'catalogo', 'esquecerContas', 'exportar', 'importar', 'salvarItens', 'salvarOpcao', 'iconeItem', 'abrir', 'escolherImagem', 'voltarAoLauncher', 'primeiroModo', 'reabrir', 'celular', 'navSite', 'usandoCelular', 'energia'];
const api = Object.fromEntries(nomes.map(n => [n, (...a) => ipcRenderer.invoke(n, ...a)]));
api.aoComando = f => ipcRenderer.on('comando', (_e, c) => f(c));
api.aoCelulares = f => ipcRenderer.on('celulares', (_e, n) => f(n));
contextBridge.exposeInMainWorld('tv', api);
