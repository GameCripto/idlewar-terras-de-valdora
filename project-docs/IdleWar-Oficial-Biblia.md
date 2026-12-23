# Instruções permanentes — Idle War, servidor oficial (idlewarterrasdevaldora.tech)

Este documento é deste repositório (`GameCripto/idlewar-terras-de-valdora`) e do servidor oficial
(VPS Hostinger, `idlewarterrasdevaldora.tech`). **Não é a Bíblia do Render** — aquela fica em
`antattackgmg/project-docs/IdleWar-Biblia.md` e vale só para o ambiente de teste. Pedido do dono,
23/12/2026: manter o que acontece aqui registrado aqui, não lá.

1. Responder sempre em português e objetivamente.
2. **Destino deste repositório:** `GameCripto/idlewar-terras-de-valdora`, branch `main`. É o jogo que
   roda de verdade em produção, em `idlewarterrasdevaldora.tech`, servido por um VPS Hostinger
   (`srv2257232.hstgr.cloud`), não a Render. O Render (`antattackgmg`) é o ambiente de teste onde o
   jogo é atualizado e validado primeiro; só depois disso uma mudança aprovada chega aqui — nunca o
   contrário, e as duas sequências de versão são separadas (Render usa `0.13.x`; aqui usa `0.0x.x`,
   nunca comparar as duas).
3. **Dados reais, dinheiro real.** Diferente do Render (que só tem contas e saldos fictícios), aqui
   existem jogadores de verdade, depósitos reais em ANT (Polygon) e uma conta ADM real
   (`gamecriptonfts@gmail.com`). Nunca apagar jogador, sessão, depósito ou registro de auditoria sem
   autorização explícita e específica do dono. Qualquer alteração nos containers de produção
   (`idlewar-web`, `idlewar-api`, `idlewar-db`) ou no banco precisa de autorização explícita e fresca
   antes de executar — autorização para "trabalhar neste site" não é autorização automática para
   mexer no que já está no ar; cada troca real pede sua própria confirmação.
4. **Nunca publicar um sistema paralelo.** Até 23/12/2026 o site oficial rodava com imagens Docker
   (`ghcr.io/gamecripto/idlewar-hostinger-web`/`-api`) montadas manualmente, sem nenhum rastro em
   repositório — ver "Histórico" no Relatório. Isso está proibido: toda mudança no servidor oficial
   passa por este repositório, com `git` registrando o quê e quando. O deploy constrói as imagens
   localmente a partir deste código (`Dockerfile.api`, `Dockerfile.web`, `docker-compose.yml`), sem
   depender de publicar imagem em registro externo.
5. **Antes de trocar os containers de produção:** testar o build isolado no próprio VPS, ao lado do
   que já está no ar (outro nome de projeto Docker, outras portas, sem tocar nos containers/volumes
   reais), pelo menos uma vez com sucesso, antes de qualquer troca de verdade. Guardar o
   `docker-compose.yml` anterior como backup antes de sobrescrever. Preservar os nomes de container
   (`idlewar-web`, `idlewar-api`, `idlewar-db`) e o nome do volume do banco (`idlewar-db-data`, que
   vira `idlewar_idlewar-db-data` com o projeto `idlewar`) — é o que garante que os dados reais
   sobrevivem à troca.
6. **Acesso ao VPS:** este ambiente (sandbox na nuvem) não consegue SSH direto no servidor — só
   HTTPS, e mesmo assim restrito a uma lista de domínios liberados. O jeito que funciona: o dono
   conecta o app Claude Desktop (no computador dele) por SSH na VPS, abrindo uma sessão separada; o
   trabalho no servidor acontece ali, em instruções que esta sessão escreve e o dono cola na outra, e
   a resposta volta da mesma forma. As duas sessões não se enxergam diretamente.
7. **Autenticação dos jogadores (desde 23/12/2026):** duas portas de entrada — Google (OAuth2) e
   e-mail/senha (`scrypt`, colunas `password_salt`/`password_hash` já existentes desde antes). A
   carteira MetaMask (SIWE, rede Polygon) **fica guardada para depois, para usar de dentro do jogo**
   — pedido do dono, 23/12/2026 ("MetaMask por enquanto não, depois a gente mexe com isso aí"). As
   rotas de SIWE (`/api/auth/siwe/nonce`, `/api/auth/siwe/verify`) continuam no backend, prontas,
   mas não aparecem na tela de entrada. `requireGameAccess` exige **Google OU senha** (não as duas) e
   conta aprovada pelo ADM (`status='active'`) para jogar; toda conta nova nasce `pending`.
   `idlewar_players.wallet_address` deixou de ser obrigatório para aprovação.
8. Toda arte passa por crítica e aprovação do dono antes de integração. Não inventar revisão nem
   testes.
9. **Testar cada mudança rodando de verdade, pelo menos duas vezes, antes de pedir publicação** —
   igual à Bíblia do Render (lá, item 6). Isso inclui: `npm test`, `npm run check:publicacao`, e
   quando a mudança for de autenticação/tela de entrada, um teste de navegador de verdade (Playwright)
   contra a API real e um Postgres real, não só checar sintaxe.
10. Corrigir na fonte, sem sistemas paralelos. Scripts reutilizáveis em `scripts/`. Manter pastas
    limpas.
11. Build do site: `npm run build:monstrinhos`; fonte em `monstrinhos/`, saída em `dist/`. O build
    recusa sozinho se a versão não subiu, se achar segredo vazado em arquivo público, ou se achar
    arte publicada sobrescrita com o mesmo nome. `npm run check:publicacao` confirma as duas travas de
    novo, de forma explícita, depois do build.
12. Toda publicação precisa subir a versão em `monstrinhos/versao.json`
    (`npm run release:monstrinhos`) para o aviso de atualização aparecer aos jogadores.
13. **O aviso de atualização é automático na detecção, manual na troca de página** — mesmo mecanismo
    do Render (`game-update-notice.js`, raiz do repositório, carregado por
    `<script src="/game-update-notice.js">`): o jogo percebe sozinho que há versão nova e mostra um
    aviso, mas só troca de página quando o jogador clica em "Atualizar agora". Nunca recarregar a
    página sozinho sem clique, e nunca pedir F5/Ctrl+Shift+R ao dono ou ao jogador.
14. Registrar resultados na Bíblia e no Relatório **deste repositório** somente depois de concluir o
    trabalho com sucesso e com autorização do dono — nunca misturar com os documentos do Render.
15. Regras de jogo, economia e design vêm do dono. Não decidir sozinho para que serve uma mecânica,
    moeda ou recurso.
16. **Painel ADM:** `https://idlewarterrasdevaldora.tech/admin.html` (`admin.html` na raiz do
    repositório, copiado pro `dist/` no build, mas fora do versionamento do jogo em
    `monstrinhos/versao.json`). Entra só com a conta Google de `ADMIN_EMAIL`
    (hoje `gamecriptonfts@gmail.com`); sessão própria (`idlewar_admin_session`, path `/api/admin`),
    separada da sessão de jogador. Hoje faz: listar jogadores com status em destaque, ver estado do
    jogo salvo e atividade de cada um, aviso de possível multiconta (IP/navegador compartilhado nas
    últimas 24h), aprovar/recusar/suspender/arquivar/restaurar/revogar sessões/excluir conta, e ver o
    log de auditoria de toda ação do ADM. **Pedido do dono, 23/12/2026, ainda não implementado:** o
    ADM também deve conseguir "criar moeda, criar token, colocar token dentro de conta, criar
    torneio, fazer tudo" — mecânica de economia nova e de alto risco (mexe direto em saldo e
    dinheiro real), que a regra 15 (e a Bíblia do Render, item 12) manda desenhar com o dono antes —
    quanto de ANT/Ouro, limite, formato do torneio — e não inventar sozinho. Fica registrado aqui
    como pendência conhecida, não como decisão já tomada.

## Checklist de publicação (copiável)

1. Mudar o código-fonte, nunca `dist/` (gerado) nem sistema paralelo.
2. Subir a versão: `npm run release:monstrinhos`.
3. Buildar: `npm run build:monstrinhos`.
4. Rodar os testes automatizados: `npm test`.
5. Rodar `npm run check:publicacao` depois do build.
6. Testar rodando de verdade (Playwright contra API real + Postgres real), pelo menos duas vezes.
7. Remover `dist/` e parar qualquer servidor de teste que eu mesmo tenha iniciado.
8. Se a mudança tocar os containers de produção: testar o build isolado no VPS antes (item 5), pedir
   autorização explícita e fresca para a troca real, fazer backup do `docker-compose.yml` anterior.
9. Registrar na Bíblia e no Relatório deste repositório.
