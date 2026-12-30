# My TvBox

Transforme seu notebook antigo em uma TV Box controlada pelo celular.

## O que tem na tela inicial

- **Canais abertos**: Globo ao vivo (Globoplay) e SBT ao vivo.
- **Serviços de streaming**: Netflix, Amazon Prime, HBO Max e Disney+.

Todos abrem em tela cheia no navegador padrão do computador.

## Como usar pelo celular

1. Ligue o celular no mesmo Wi-Fi do computador.
2. Aponte a câmera para o **QR Code** no canto superior direito da tela.
3. Toque no link que aparecer — o celular vira o controle remoto (sem instalar nada).

No controle você pode navegar com as setas, abrir com **OK**, **Editar** blocos (mover ou remover), **Voltar**, ajustar volume/mídia e voltar para a tela inicial com **Início**.

## Como rodar pelo código

Precisa do [Node.js](https://nodejs.org/) 22 ou mais novo.

```powershell
npm.cmd install
npm.cmd start
```

## Estrutura do projeto

- `main.js`, `preload.js`: processo principal do Electron
- `src/`: interface da TV Box (`index.html`, `app.js`, `style.css`)
- `src/celular/`: página do controle remoto no celular
- `sistema/`: integração com Windows/Linux, rede, navegador padrão e controle
- `build/`: ícones e arquivos dos instaladores

## Segurança básica

- A comunicação entre o celular e o computador é criptografada com a chave do QR Code.
- O controle só funciona para aparelhos na mesma rede local.
- Ao iniciar pelo código, o app não configura a inicialização do Windows. O instalador em `instalador/` abre o My TvBox como shell da conta atual. Em **Energia > Voltar para o Windows**, o app restaura o shell anterior e abre o Explorer.
- O controle pelo celular fica limitado ao launcher e aos sites abertos nele; ele não move o mouse nem envia teclas para outros programas.
- Em **Opções**, você pode sair das contas dos sites abertos pelo launcher ou exportar/importar sua configuração.
