# My TvBox

Launcher no estilo TV Box para Windows e Linux (Zorin/Ubuntu). Abre programas e sites em tela cheia, com teclado, joystick, controle de TV ou celular.

## Modos

- **Padrão:** todas as funções à vista.
- **Simples:** blocos grandes e QR Code fixo, para outras pessoas usarem. A tecla **F2** abre os ajustes.

O modo é escolhido na instalação (Windows) ou na primeira abertura (Linux). A troca em **Opções** vale na próxima abertura.

## Teclas

| Tecla | O que faz |
| --- | --- |
| Setas e Enter | Navegar e abrir |
| M | Editar o bloco (modo Padrão ou ajustes) |
| Ctrl + Alt + H | Voltar ao launcher |
| F2 | Abrir ou fechar os ajustes no modo Simples |

## Rodar pelo código

Precisa do Node.js 22 ou mais novo.

```
npm install
npm start
```

## Gerar os instaladores

Em um Linux com `nsis`, `dpkg-deb` e Python com Pillow:

1. Rode `npm install`.
2. Baixe `electron-v45.8.2-win32-x64.zip` das [versões do Electron](https://github.com/electron/electron/releases/tag/v45.8.2) para a pasta `dl`.
3. Rode `npm run build`. Os instaladores saem em `dist`.

Os instaladores não ficam no repositório, porque o do Windows passa do limite de 100 MB por arquivo do GitHub.

## Pastas

- `main.js`, `preload.js`: processo principal
- `src`: telas do launcher; `src/celular`: página do controle
- `sistema`: o que muda entre Windows e Linux, controle pelo celular e mouse virtual
- `ps`: scripts do Windows
- `build`: ícones e instaladores

## Segurança

- **Celular**: só controla a tela do launcher e os sites abertos por ele. Do resto do computador, alcança apenas volume e play/pausa. Não há mouse nem digitação fora do launcher.
- **Criptografia**: tudo entre o celular e o computador vai criptografado com a chave do QR Code, que nunca passa pela rede. Mensagens gravadas não podem ser repetidas. No modo Simples, o código muda a cada abertura.
- **Rede**: o launcher só responde a aparelhos da mesma rede, à própria página de controle e a um número limitado de conexões e comandos.
- **Sites**: rodam isolados, sem câmera, microfone, localização, notificações nem downloads quando abertos dentro do launcher; no navegador controlado, downloads também são bloqueados. Um site não consegue pedir nada ao launcher. Também não consegue acessar serviços deste computador nem aparelhos da casa (roteador, câmeras). Um endereço da rede de casa só pode ser adicionado no próprio computador.
- **Programas**: não há como adicionar programas pelo launcher nem por um arquivo de configuração. O celular não adiciona nada, nem sites.
- **Windows**: o instalador pede permissão uma vez para criar uma regra de firewall: só este programa, portas TCP 8770 a 8775, só em rede privada e só para aparelhos da mesma rede. O launcher se recusa a rodar como administrador quando o Windows permite reabrir como usuário comum.
- **Contas**: em Opções, "Sair das contas dos sites" apaga os logins. O desinstalador do Windows pergunta se deve apagar tudo.

### Limites conhecidos

- Quem tem o QR Code usa os sites com as contas que estiverem conectadas neles. Em computadores de outras pessoas, não deixe contas pessoais conectadas.
- A página do controle abre por http, porque a rede de casa não tem certificado. Alguém já dentro do seu Wi-Fi, com ferramentas de ataque, poderia trocar essa página no momento em que o celular a abre. Use uma rede sua, com senha, e não use em Wi-Fi público.
- Quando o navegador não aceita o canal interno (caso do Edge em alguns computadores), o controle usa uma porta que só o próprio computador enxerga. Outro programa rodando no mesmo computador poderia usá-la enquanto o site está aberto.
- Os instaladores não têm assinatura digital, por isso o Windows pode mostrar um aviso ou bloquear.

## Recursos

- **Logos**: Globoplay, HBO Max, Netflix, Prime Video, Spotify, YouTube, YouTube Music, Disney+ e Twitch usam o logo publicado pela própria empresa na App Store. Outros sites usam o maior ícone que o site oferece, e canais do YouTube usam a foto do canal. Os logos são renovados a cada 30 dias.
- **Programas no celular**: a aba "Programas" mostra os blocos da tela inicial. O celular só abre o que já está nela.
- **Controle dentro dos sites**: Globoplay, Spotify, HBO Max, Netflix e Prime Video abrem no Chrome, Edge, Brave, Vivaldi, Opera ou Chromium instalado, com perfil próprio do launcher. As setas, o OK, o Voltar e o texto do celular funcionam na página, e o celular mostra só os botões que o site tem naquele momento (Próxima, Curtir, Pular abertura, Ir para o ao vivo e outros). O launcher conversa com o navegador por um canal interno; se o navegador não aceitar, usa uma porta sorteada que só o próprio computador enxerga. Se nada disso der certo, o site abre sem as setas. Com o Firefox, os sites abrem, mas sem esse controle.
- **Menu no celular**: no modo Padrão, o celular abre Opções, minimiza e fecha o launcher. Ao minimizar ou fechar, ele é desconectado e só volta quando o launcher for aberto no computador. Adicionar e editar blocos, trocar o modo e desligar o computador são só no computador.
- **Descanso de tela**: relógio grande em fundo preto depois de 10 minutos na tela inicial. Ele desliza sem parar, para não marcar a TV. Dá para desligar em Opções.
- **Sair das contas dos sites**: apaga os logins feitos pelo launcher, sem mexer nos navegadores do dia a dia.
- **Copiar configuração**: salva os blocos e as opções em um arquivo para usar em outro computador. O arquivo não leva senhas nem o código do celular.

## Situação

Versão 2.8. Testada em Ubuntu 24.04 com páginas que imitam os sites; os botões de Globoplay e Spotify foram conferidos nas páginas reais, sem conta. O instalador do Windows, os players com conta e o joystick ainda precisam de teste em um computador real.
