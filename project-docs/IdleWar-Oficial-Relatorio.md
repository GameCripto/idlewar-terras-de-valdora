# Relatório de Andamento — Idle War, servidor oficial (idlewarterrasdevaldora.tech)

Este relatório é deste repositório e do servidor oficial. **Não é o Relatório do Render** — aquele
fica em `antattackgmg/project-docs/IdleWar-Relatorio-de-Andamento.md`. Começa em 23/12/2026, quando
este trabalho começou; antes disso, tudo que existia sobre o site oficial estava perdido fora de
qualquer repositório (ver "Histórico" abaixo).

## 23/12/2026 — Resgate do servidor oficial para dentro do Git, e nova tela de entrada

### Histórico (achado nesta sessão)

Até 23/12/2026, `idlewarterrasdevaldora.tech` rodava de verdade (login Google/MetaMask, painel ADM,
depósito real em ANT) mas **nenhum repositório tinha o código** — nem este, que só continha uma
página "em breve" estática. Auditoria confirmou: 3 containers no VPS Hostinger
(`idlewar-web`/Caddy, `idlewar-api`/Node, `idlewar-db`/Postgres), imagens
`ghcr.io/gamecripto/idlewar-hostinger-{web,api}` publicadas manualmente (rótulo OCI confirma origem
em `antattackgmg`, mas nenhum workflow ou Dockerfile desse repositório gera essas imagens). O código
de `auth-idlewar.mjs` e `api-server.mjs` só existia dentro das camadas da imagem; `idlewar-deposito.mjs`
tinha uma diferença de uma linha (migração para apagar conta preservando histórico financeiro).

### O que foi feito

- **Resgate de código:** `auth-idlewar.mjs` e `api-server.mjs` copiados integralmente do container
  em produção (nunca existiam em repositório antes); `idlewar-deposito.mjs` recebeu a migração que
  faltava; `idlewar-service.mjs`, `monstrinhos/`, scripts de build e testes vieram da versão mais
  atual do Render (já com os 10 mapas e o raio de 3 léguas entre fortalezas).
- **Fim do sistema paralelo:** `Dockerfile.api`, `Dockerfile.web` e `docker-compose.yml` novos, que
  constroem tudo a partir deste repositório — sem imagem publicada por fora do Git. Mantidos os
  mesmos nomes de container e o mesmo nome de volume do banco (`idlewar-db-data`) do que já existia,
  então nenhum dado real foi perdido.
- **Correção de inicialização:** `depends_on` com `condition: service_healthy`, pra API não tentar
  migrar o banco antes do Postgres estar pronto (visto no teste no VPS, corrigido e confirmado).
- **Teste lado a lado no próprio VPS**, sem tocar nos containers de produção (outro projeto Docker,
  outras portas): build e subida saudável, duas rodadas completas. Depois, **troca real dos
  containers de produção**, autorizada explicitamente pelo dono, com backup do compose anterior em
  `/docker/idlewar-antigo-20261223`. `idlewar-db` não foi recriado — mesmo volume, dados intactos.
  Confirmado no ar: `/versao.json` → `0.00.11`, depois `0.01.0`.
- **Tela de entrada:** o jogo (copiado do Render) ainda chamava `/api/login`/`/api/register`
  (nickname+senha), rotas que **não existem** no servidor oficial — login estava quebrado desde
  sempre nessa tela. Substituído por uma tela real com duas opções, pedido do dono: **Google**
  (Google Identity Services) e **e-mail/senha** (novo: `/api/auth/password/register`,
  `/api/auth/password/login`, hash `scrypt`, reaproveitando as colunas `password_salt`/`password_hash`
  que já existiam). **MetaMask fica para depois**, pra usar de dentro do jogo — as rotas SIWE
  continuam prontas no backend, só não aparecem nesta tela. `requireGameAccess` e a aprovação do ADM
  passaram a exigir Google OU senha (não mais Google E carteira).
- **Testes:** suíte completa (138 casos, 137 passam, 1 pulado) rodada duas vezes, limpando o banco
  entre as rodadas. Teste de integração novo (`test/idlewar-auth.test.mjs`) sobe a API real contra
  Postgres real e cobre: cadastro por e-mail, conta pendente bloqueada do jogo (403) até aprovação,
  e-mail duplicado recusado, senha errada e e-mail inexistente com a mesma mensagem (sem vazar qual
  e-mail existe), login certo. Teste de navegador real (Playwright, duas rodadas, banco limpo em
  cada uma): tela de entrada carrega, aviso de "Google indisponível" aparece sem travar quando o
  script do Google não carrega, cadastro por e-mail leva à tela "aguardando aprovação", login de
  novo funciona, senha errada mostra erro na tela sem entrar. Build e `check:publicacao` passam.
- **Documentação:** esta Bíblia e este Relatório criados agora — antes deste dia, nada sobre o
  servidor oficial estava registrado em repositório nenhum.

## 23/12/2026 — "Fazer inscrição" e "Já tenho conta" já na página inicial — versão 0.01.1

A tela de entrada real só aparecia depois do portão "em breve" (`?acesso=alfa`), que o público nunca
vê. Pedido do dono: dois botões reais na própria página inicial — **"Fazer inscrição"** (Google ou
e-mail, cai pendente de aprovação do ADM) e **"Já tenho conta"** (login direto, Google ou e-mail) —
sem mexer no restante da página de apresentação nem no portão em si (ele continua existindo pra quem
chega sem clicar em nenhum dos dois). Testado rodando de verdade no navegador, duas vezes, banco
limpo em cada rodada: landing carrega com os dois botões, cada um leva à tela certa, inscrição e
login por e-mail funcionam ponta a ponta, sair volta pra landing sem travar. Publicado em produção;
só `idlewar-web` precisou ser recriado (a mudança foi só no front-end), `idlewar-api`/`idlewar-db`
seguiram rodando sem interrupção.

## 23/12/2026 — Painel ADM (admin.html) — versão 0.01.2

Nunca tinha existido uma página de admin — só as rotas da API (`/api/admin/*`). Pedido do dono:
"entrar na conta da pessoa" pra ver o que está acontecendo (anti-fraude, bot, multiconta) e aprovar
quem se inscreve. Construído `admin.html`, página estática separada do jogo (não entra no
versionamento `monstrinhos/versao.json` do jogo, só é copiada pro build): login com a conta Google
autorizada (`ADMIN_EMAIL`), lista de jogadores com status em destaque (pendente, ativo, recusado,
suspenso, arquivado), detalhe de cada um (estado do jogo salvo, atividade recente, e aviso quando o
jogador compartilha IP/navegador com outro nas últimas 24h — o sinal de multiconta que o backend já
calculava mas nunca tinha onde aparecer), e os botões Aprovar/Recusar/Suspender/Arquivar/
Restaurar/Revogar sessões/Excluir conta — todos já existiam na API, só faltava a tela.

**Dois bugs achados e corrigidos durante o teste:** (1) a consulta do painel ainda calculava "perfil
completo" exigindo Google E carteira (regra antiga, de antes da mudança de hoje pra Google OU
senha) — jogador cadastrado só por e-mail nunca podia ser aprovado; corrigido nas duas consultas
(`/api/admin/players` e `/api/admin/players/:id`). (2) a bolinha colorida de status nunca pegava
cor nenhuma — o código gerava a classe CSS em inglês (`active`/`pending`/...) mas o estilo só
existia em português (`.pill.ativo`/`.pill.pendente`/...); corrigido.

Testado rodando de verdade, duas vezes, banco limpo em cada rodada: sessão de admin inserida direto
no banco de teste (sem precisar de credencial Google real, que este sandbox não alcança), login
reconhecido, jogador pendente destacado, abrir detalhe, aprovar, e a auditoria registrando a ação —
tudo com a API e o Postgres reais, não simulado. Suíte completa (138 casos) e `check:publicacao`
também passam.

**Publicado em produção:** testado isolado no próprio VPS (ao lado do que já estava no ar), depois
trocado de verdade — `idlewar-db` não foi recriado, dados preservados. No ar:
`https://idlewarterrasdevaldora.tech/admin.html` responde 200, `versao.json` → `0.01.2`.

## 23/12/2026 — Removida a moeda de graça do início — versão 0.01.3

Dono notou que uma conta nova, recém-aprovada, já aparecia com `GMC 50` e `Ouro 300` sem ter
depositado ou feito nada. Isso vinha de `moedasIniciais` em `monstrinhos/regras.js`, um valor de
início de jogo que ninguém tinha pedido para existir. Pedido do dono: "pode tirar essa regra aí,
pode tirar do site também" e, ao perguntar o que de fato é de graça: "a única coisa que o jogo dá é
o comandante e os 10 guerreiros." Mudanças:

- `monstrinhos/regras.js`: `moedasIniciais` agora é `{ gmc: 0, ouro: 0, diamante: 0, ant: 0 }` — toda
  conta nova começa zerada em moeda.
- `monstrinhos/jogo.js` (página "em breve"): o texto do "Presente de início" não promete mais
  fortaleza de graça nem qualquer moeda — só o comandante sorteado e os 10 guerreiros, que é
  realmente o que o servidor concede no onboarding.
- Não mexi no saldo aleatório dos bots do mapa (`createBots` em `idlewar-service.mjs`) — isso é
  espólio de bases controladas pelo jogo que o jogador pode atacar, não presente de conta nova.
- Testes de `idlewar-engine.test.mjs` que dependiam do saldo inicial de 300 Ouro pra comprar algo
  (Loja, invocação, Sobreviva, Mercado) foram ajustados pra creditar a moeda que precisam antes da
  compra, simulando um jogador que já ganhou a moeda jogando — não revertem a regra nova.

Testado rodando a suíte completa duas vezes (banco limpo), build e `check:publicacao` — tudo verde.

**Publicado em produção:** testado isolado no VPS, depois trocado de verdade — `idlewar-db` não foi
recriado, dados preservados. No ar: `versao.json` → `0.01.3`.

### Pendente — pedido maior do dono (ainda não iniciado)

O dono pediu que o ADM também consiga "criar moeda, criar token, colocar token dentro de conta,
criar torneio, fazer tudo". Isso não existe em nenhuma parte do backend hoje (nem recuperado do
servidor, nem no Render) — é uma mecânica de economia nova, de alto risco (mexe direto em saldo e
dinheiro real), e pela Bíblia (item 15) regras de economia vêm do dono, com a proposta pesquisada
antes (padrão de jogos parecidos) e aprovada por ele antes de implementar. Fica registrado aqui como
próximo passo a desenhar com o dono, não como algo que já foi decidido sozinho.

### Pendências conhecidas

- MetaMask/SIWE: mecanismo pronto no backend, sem tela ainda — entra "de dentro do jogo" numa sessão
  futura, quando o dono pedir.
- Login Google real (ponta a ponta, com uma conta Google de verdade) não foi possível testar neste
  ambiente de sandbox (sem rede para `accounts.google.com`); testado apenas o comportamento de
  "indisponível" sem credencial e a validação do lado do servidor.
- Nenhuma conta de jogador foi aprovada pelo ADM nesta sessão — a aprovação é manual, pelo painel
  `/api/admin/players/:id/status`, decisão do dono.
