// Idle War — telas do jogo (servidor oficial). Regras em regras.js; fonte das decisões:
// project-docs/IdleWar-Oficial-Biblia.md (deste servidor, não o do Render).
// O navegador apresenta a partida; conta, progresso, relógio e resultados vêm da API do servidor.
import * as R from './regras.js';
const P = R.PROVISORIO;

const ART = n => 'assets/idlewar/' + n + '.webp';
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');

/* ---------- trilha da introdução ---------- */
const VERSAO_JOGO = $('meta[name="game-version"]')?.content || '0.00.0';
const MUSICA_INTRO_SRC = `/assets/idlewar/musica-intro.mp3?v=${encodeURIComponent(VERSAO_JOGO)}`;
const VOLUME_MUSICA_INTRO = 0.4;
let musicaIntro = null, musicaIntroTocando = false, fadeMusicaIntro = null, musicaIntroMensagem = '';

function atualizarStatusMusicaIntro() {
  const status = $('#som-intro-status');
  if (status) status.textContent = musicaIntroMensagem;
}

function registrarFalhaMusicaIntro(error, origem = 'reproducao') {
  musicaIntroTocando = false;
  if (error?.name === 'NotAllowedError') {
    musicaIntroMensagem = 'O navegador bloqueou o som. O jogo tentará novamente quando você avançar.';
  } else if (origem === 'arquivo') {
    musicaIntroMensagem = 'A música não carregou. Confira a conexão; o jogo tentará novamente quando você avançar.';
  } else {
    musicaIntroMensagem = 'O som não iniciou. O jogo tentará novamente quando você avançar.';
  }
  console.warn('A música da introdução não pôde ser reproduzida.', error);
  atualizarStatusMusicaIntro();
}

function criarMusicaIntro() {
  if (!musicaIntro) {
    musicaIntro = new Audio(new URL(MUSICA_INTRO_SRC, window.location.origin).href);
    musicaIntro.loop = true;
    musicaIntro.preload = 'auto';
    musicaIntro.volume = VOLUME_MUSICA_INTRO;
    musicaIntro.addEventListener('playing', () => {
      musicaIntroTocando = true;
      musicaIntroMensagem = '';
      atualizarStatusMusicaIntro();
    });
    musicaIntro.addEventListener('error', () => {
      registrarFalhaMusicaIntro(musicaIntro.error, 'arquivo');
    });
  }
  return musicaIntro;
}

function tocarMusicaIntro() {
  const a = criarMusicaIntro();
  if (fadeMusicaIntro !== null) { clearInterval(fadeMusicaIntro); fadeMusicaIntro = null; }
  if (musicaIntroTocando && !a.paused) { atualizarStatusMusicaIntro(); return; }
  musicaIntroMensagem = '';
  musicaIntroTocando = true;
  a.volume = VOLUME_MUSICA_INTRO;
  try { a.currentTime = 0; } catch { /* o áudio ainda pode estar carregando */ }
  let reproducao;
  try { reproducao = a.play(); }
  catch (error) { registrarFalhaMusicaIntro(error); return; }
  reproducao?.then?.(() => {
    if (a.paused) return;
    musicaIntroTocando = true;
    musicaIntroMensagem = '';
    atualizarStatusMusicaIntro();
  }).catch(error => registrarFalhaMusicaIntro(error));
  atualizarStatusMusicaIntro();
}

function pararMusicaIntro() {
  const a = musicaIntro;
  if (!a || (!musicaIntroTocando && a.paused)) { atualizarStatusMusicaIntro(); return; }
  musicaIntroTocando = false;
  if (fadeMusicaIntro !== null) clearInterval(fadeMusicaIntro);
  const volumeInicial = a.volume;
  const inicio = performance.now();
  fadeMusicaIntro = setInterval(() => {
    const progresso = Math.min(1, (performance.now() - inicio) / 600);
    a.volume = Math.max(0, volumeInicial * (1 - progresso));
    if (progresso >= 1) {
      clearInterval(fadeMusicaIntro);
      fadeMusicaIntro = null;
      a.pause();
      try { a.currentTime = 0; } catch { /* mantém o fim normal do áudio */ }
      a.volume = VOLUME_MUSICA_INTRO;
      atualizarStatusMusicaIntro();
    }
  }, 50);
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const agora = () => Date.now();
const MAPA_PROP = 1672 / 941;
let E = null, terra = null, currentUser = null, stateRevision = '0', testMode = false, actionPending = false, syncPending = false;
let mercadoDados = [], mercadoAba = 'comprar', mercadoCategoria = 'todos', mercadoBusca = '', mercadoOrdem = 'recentes', mercadoSelecionado = '', mercadoCarregando = false, mercadoErro = '';

/* ---------- -1. portão "Em breve": bloqueia entrar/cadastrar para o público enquanto o jogo
   ainda não abriu a Fase Alfa. Quem já tem sessão válida (cookie) continua jogando normalmente;
   isto só intercepta quem ainda não está autenticado. ---------- */
const JOGO_ABERTO_AO_PUBLICO = false; // regra do dono, 20/12/2026: travar entrar/cadastrar até a Fase Alfa abrir
const PARAM_ACESSO_ANTECIPADO = 'alfa';
const CHAVE_ACESSO_ANTECIPADO = 'idlewar-acesso-antecipado';
function acessoAntecipadoLiberado() {
  try {
    const params = new URLSearchParams(location.search);
    if (params.get('acesso') === PARAM_ACESSO_ANTECIPADO) { localStorage.setItem(CHAVE_ACESSO_ANTECIPADO, '1'); return true; }
    return localStorage.getItem(CHAVE_ACESSO_ANTECIPADO) === '1';
  } catch { return false; }
}
function telaEntrada(mode = 'entrar', message = '') {
  if (JOGO_ABERTO_AO_PUBLICO || acessoAntecipadoLiberado()) telaAcesso(mode, message);
  else telaEmBreve();
}
/* Página "Em breve": mesma estrutura de uma landing de jogo (cabeçalho, hero com mockup,
   "como se joga", raridades, comandantes, linha do tempo, token, criadores, CTA final, rodapé),
   só trocando as imagens e os textos pelos do Idle War. Entrar/Criar conta ficam bloqueados
   em toda a página (mesmo toast de aviso). */
function telaEmBreve() {
  const avisar = () => toast('Em breve — a Fase Alfa ainda não abriu.');
  const botaoBloqueado = (id, texto, classe = 'bt') => `<button class="${classe}" id="${id}">${texto}</button>`;

  const cardsComoJoga = [
    ['Escolha seu ofício', 'Madeira, pedra, ferro, tecido, couro ou diversos: escolha o que suas terras vão produzir. Ninguém em Valdora produz tudo.'],
    ['Receba seu comandante', 'Um comandante comum, sorteado entre onze tipos, assume sua tropa assim que você ergue a fortaleza.'],
    ['Monte sua tropa', 'Invoque mercenários na Loja, escolha até 10 para a formação e equipe o seu comandante.'],
    ['Marche para a guerra', 'Ataque outro senhor no mapa, duele comandante contra comandante ou desça na Caçada para farmar.'],
  ].map(([t, p], i) => `<div class="eb-card"><span class="eb-num">${i + 1}</span><h3>${esc(t)}</h3><p>${esc(p)}</p><span class="eb-pill" style="margin-top:10px;background:#e4dcc4">IDLE WAR</span></div>`).join('');

  const cardsRaridade = R.MERC_RARIDADES.map(nome =>
    `<div class="eb-rarity-card" style="--cor:${R.MERC_COR[nome]}"><i></i><b>${esc(nome)}</b></div>`).join('');

  const cardsComandantes = R.COMANDANTES.map(c => {
    const arte = 'comandante-' + String(c.n).padStart(2, '0') + '-est1';
    const img = EXISTE?.has(arte) ? ART(arte) : ART('card-comandante');
    return `<div class="eb-cmd-card" style="border-color:${c.cor}33"><img src="${img}" alt=""><b>${esc(c.nome)}</b></div>`;
  }).join('');

  const cardsMonstros = R.CACADA_MONSTROS.map(m => {
    const arte = 'monstro-' + String(m.n).padStart(2, '0') + '-d01';
    const img = EXISTE?.has(arte) ? ART(arte) : ART('card-atacar');
    return `<div class="eb-cmd-card"><img src="${img}" alt=""><b>${esc(m.nome)}</b></div>`;
  }).join('');

  const faixaComandantes = R.COMANDANTES.slice(0, 6).map(c => {
    const arte = 'comandante-' + String(c.n).padStart(2, '0') + '-est1';
    return EXISTE?.has(arte) ? `<img src="${ART(arte)}" alt="">` : '';
  }).join('');

  const hora = new Date().getHours();
  const saudacao = hora < 6 ? 'Boa madrugada' : hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';

  app.innerHTML = `<section class="tela em-breve">
  <nav class="eb-nav">
    <span class="eb-logo"><img src="${ART('emblema-coroa')}" alt="">Idle War</span>
    <div class="eb-navlinks">
      <a href="#eb-como">Jogo</a><a href="#eb-comandantes">Comandantes</a><a href="#eb-caminho">Novidades</a><a href="#eb-token">Token</a>
    </div>
    <span class="eb-pill ouro">Alfa em breve</span>
  </nav>

  <div class="eb-hero">
    <div class="eb-hero-grid">
      <div>
        <span class="eb-pill">✦ Idle War · direto no navegador</span>
        <h1 class="eb-title">IDLE WAR<b>TERRAS DE VALDORA</b></h1>
        <span class="eb-pill verm">⏳ Alfa em breve</span>
        <p style="font:800 19px Fredoka,system-ui,sans-serif;color:#fff;margin:12px 0 6px">Um reino partido chama por um novo senhor.</p>
        <p>Escolha seu ofício, monte sua tropa e marche contra os outros senhores de Valdora — ou enfrente Vorthak, o Dragão das Cinzas, se tiver coragem.</p>
        <p style="margin:10px 0 0;font-size:13.5px;opacity:.9">A Fase Alfa está em teste fechado: inscreva-se por Google ou e-mail e aguarde a liberação do ADM.</p>
        <div class="rod" style="margin-top:14px"><button class="bt" id="eb-inscrever">Fazer inscrição</button><button class="bt sec" id="eb-ja-tenho">Já tenho conta</button></div>
      </div>
      <div style="position:relative">
        <div class="eb-frame"><img src="${ART('mapa-valdora')}" alt=""></div>
        <span class="eb-badge" style="top:-14px;right:10px">★ 11 comandantes</span>
        <span class="eb-badge" style="bottom:-14px;left:10px">🎁 1 comandante grátis</span>
      </div>
    </div>
    <div class="eb-strip">${faixaComandantes}</div>
  </div>

  <section class="eb-sec" id="eb-como">
    <h2>Da fortaleza à guerra.</h2>
    <p class="eb-sub">Tudo começa com uma fortaleza, um ofício e um comandante sorteado. Veja o que você faz em Valdora.</p>
    <div class="eb-cards4">${cardsComoJoga}</div>
    <div class="eb-gift">
      <img src="${ART('base-1')}" alt="">
      <div class="eb-gg"><span class="eb-pill ouro">Presente de início</span><h3 style="margin:8px 0 4px">Um comandante e 10 guerreiros, sem custo.</h3>
      <p style="margin:0;font-size:13.5px">Ao criar conta, você recebe um comandante comum sorteado e 10 guerreiros — essa é a única coisa que o jogo dá de graça.</p></div>
      <span class="eb-pill">Em breve</span>
    </div>
  </section>

  <section class="eb-sec">
    <h2>Seis raridades. Do Comum ao Mítico.</h2>
    <p class="eb-sub">Os mercenários da sua tropa têm uma raridade. Quanto mais rara, maior o bônus de batalha que ela dá.</p>
    <div class="eb-rarity-grid">${cardsRaridade}</div>
  </section>

  <section class="eb-sec" id="eb-comandantes">
    <h2>Escolha quem vai com você.</h2>
    <p class="eb-sub">Dez comandantes lendários aceitam servir a quem for digno. Cada um lidera a sua própria tropa.</p>
    <div class="eb-cmd-grid">${cardsComandantes}</div>
    <h3 style="color:#fff;text-align:center;margin:30px 0 14px">Monstros da Caçada</h3>
    <div class="eb-cmd-grid">${cardsMonstros}</div>
    <div class="eb-info">Em desenvolvimento: a Caçada e o duelo de comandante contra comandante já rodam no servidor de testes. O ataque de tropas em massa contra outro jogador ainda está sendo desenhado.</div>
  </section>

  <section class="eb-sec" id="eb-caminho">
    <h2>O caminho até aqui.</h2>
    <p class="eb-sub">O jogo está crescendo aos poucos, com o dono acompanhando cada etapa.</p>
    <div class="eb-timeline">
      <div class="eb-status ok"><span class="eb-pill">Em teste</span><h3>Caçada</h3><p>A dungeon de farm já roda no servidor de testes, com monstros, chefes e recompensas.</p></div>
      <div class="eb-status ok"><span class="eb-pill">Em teste</span><h3>PvP de comandantes</h3><p>Duelo comandante contra comandante, com baú e saque, já funciona no servidor de testes.</p></div>
      <div class="eb-status em"><span class="eb-pill">Em breve</span><h3>Ataque em massa</h3><p>Enviar a tropa inteira contra outro jogador ainda está sendo desenhado.</p></div>
      <div class="eb-status em"><span class="eb-pill">Em breve</span><h3>Inscrições</h3><p>A Fase Alfa ainda não abriu ao público.</p></div>
    </div>
  </section>

  <section class="eb-sec" id="eb-token">
    <h2>Token do jogo</h2>
    <p class="eb-sub">Em breve, venda antecipada. Por enquanto, existe somente o token ANT fictício dentro do jogo, usado só para jogar e testar.</p>
    <div class="eb-token-cards">
      <div class="eb-token-card"><small>Hoje</small><b>Token fictício, só dentro do jogo</b></div>
      <div class="eb-token-card"><small>Venda antecipada</small><b>Em breve <span class="eb-pill ouro">Em breve</span></b></div>
    </div>
    <div class="eb-warn"><b>Atenção a golpes.</b> Ainda não há venda do token em nenhum lugar. O Idle War nunca pede sua frase de recuperação nem sua senha. Avisaremos aqui, neste site, quando a venda antecipada abrir.</div>
  </section>

  <section class="eb-sec">
    <div class="eb-creators">
      <span class="eb-creators-icon">▶</span>
      <div style="flex:1;min-width:220px">
        <span class="eb-pill ouro">Criadores de conteúdo</span>
        <h3 style="margin:10px 0 6px;font-size:20px">Quer mostrar o jogo no seu canal?</h3>
        <p style="margin:0 0 12px;font-size:13.5px">Se você faz vídeos sobre jogos, fale com a gente. Conte qual é o seu conteúdo.</p>
        <div class="rod">${botaoBloqueado('eb-parceiro', 'Quero ser parceiro', 'bt verm')}${botaoBloqueado('eb-canal', 'Ver nosso canal', 'bt sec')}</div>
      </div>
    </div>
  </section>

  <div class="eb-closing">
    <span class="eb-pill">${saudacao}, senhor de Valdora</span>
    <h2 style="margin:12px 0">Sua guerra está prestes a começar.</h2>
    <p class="eb-sub" style="margin-bottom:0">Em breve, abriremos a Fase Alfa. Prepare-se para erguer sua fortaleza.</p>
    <div class="rod" style="justify-content:center;margin-top:16px"><span class="eb-pill ouro">⏳ Alfa em breve</span></div>
    <div class="eb-social">${['Discord', 'YouTube', 'X', 'Telegram'].map(n => `<button class="eb-soc" data-n="${n}">${n}</button>`).join('')}</div>
  </div>

  <div class="eb-footer">
    Game Crypto GMC é o CEO do Idle War — Terras de Valdora.<br>
    O jogo, as batalhas e outros sistemas continuam evoluindo.
    <div class="eb-fine">© ${new Date().getFullYear()} Game Crypto. Todos os direitos reservados.</div>
  </div>
  </section>`;

  app.querySelectorAll('#eb-parceiro, #eb-canal, .eb-soc').forEach(b => { b.onclick = avisar; });
  $('#eb-inscrever').onclick = () => telaAcesso('criar');
  $('#eb-ja-tenho').onclick = () => telaAcesso('entrar');
  app.querySelectorAll('.eb-navlinks a').forEach(a => { a.onclick = e => { e.preventDefault(); $(a.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth' }); }; });
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options,
    headers: { ...(options.body ? { 'content-type': 'application/json' } : {}), ...(options.headers || {}) } });
  let data = {};
  try { data = await response.json(); } catch { }
  if (!response.ok) throw Object.assign(new Error(data.error || 'O servidor não concluiu a operação.'), { status: response.status });
  return data;
}
let avisoBolsaEm = 0; // no máximo um aviso de bolsa cheia por minuto
function applyServerState(data) {
  if (!data?.state || !/^\d+$/.test(String(data.revision))) throw new Error('O servidor retornou um estado inválido.');
  const incoming = BigInt(data.revision), current = BigInt(stateRevision || '0');
  if (incoming >= current) {
    const antes = E?.inventario?.aviso?.n || 0, tinhaEstado = !!E;
    E = data.state; stateRevision = String(data.revision);
    const aviso = E.inventario?.aviso;
    if (tinhaEstado && aviso?.n > antes && Date.now() - avisoBolsaEm > 60000) {
      avisoBolsaEm = Date.now(); toast(`Bolsa cheia: ${R.ITENS_MERCADO[aviso.item]?.nome || 'um item'} não entrou.`, 5000);
    }
  }
}
async function syncServerState() {
  if (!currentUser || syncPending) return false;
  syncPending = true;
  try {
    const priorPhase = E?.fase;
    applyServerState(await apiRequest('/api/idlewar/state'));
    if (priorPhase && E.fase !== priorPhase) rotear();
    return true;
  } catch (error) {
    if (error.status === 401) { currentUser = null; E = null; stateRevision = '0'; telaEntrada('entrar', error.message); }
    else console.error('idlewar_sync_error', error.message);
    return false;
  } finally { syncPending = false; }
}
async function executarAcao(action, payload = {}) {
  if (actionPending) return false;
  actionPending = true;
  try {
    const data = await apiRequest('/api/idlewar/action', { method: 'POST', body: JSON.stringify({ requestId: crypto.randomUUID(), action, payload }) });
    applyServerState(data);
    return true;
  } catch (error) {
    if (error.status === 401) { currentUser = null; E = null; stateRevision = '0'; telaEntrada('entrar', error.message); }
    else toast(error.message);
    if (error.status !== 401) void syncServerState();
    return false;
  } finally { actionPending = false; }
}
// Acesso real do Idle War: Google ou e-mail/senha (pedido do dono, 23/12/2026 — "Google, ou mesmo
// do e-mail com senha... deixa essas duas opções por enquanto"). A carteira MetaMask fica para
// depois, de dentro do jogo. As duas CTAs de entrada ("Fazer inscrição" / "Já tenho conta") levam
// às mesmas opções; o backend já decide sozinho se é cadastro novo ou login (pelo Google) e usa
// e-mail/senha dedicado para a outra opção.
let configIdleWar = null;
async function carregarConfigIdleWar() {
  if (configIdleWar) return configIdleWar;
  try { configIdleWar = await apiRequest('/api/config'); } catch { configIdleWar = { googleClientId: '', publicOrigin: location.origin, walletChainId: 137 }; }
  return configIdleWar;
}
function esperarGoogleIdentity(prazoMs = 4000) {
  return new Promise(resolve => {
    const pronto = () => window.google?.accounts?.id;
    if (pronto()) { resolve(true); return; }
    const inicio = Date.now();
    const intervalo = setInterval(() => {
      if (pronto()) { clearInterval(intervalo); resolve(true); }
      else if (Date.now() - inicio > prazoMs) { clearInterval(intervalo); resolve(false); }
    }, 100);
  });
}
async function entrarAposLogin() {
  try {
    stateRevision = '0';
    const me = await apiRequest('/api/me'); currentUser = me.user; testMode = !!me.testMode;
    applyServerState(await apiRequest('/api/idlewar/state')); rotear();
  } catch (error) {
    if (error.status === 403) telaAguardandoAprovacao(error.message);
    else throw error;
  }
}
function telaAguardandoAprovacao(message) {
  app.innerHTML = `<section class="tela material" style="align-items:center;justify-content:center;padding:18px">
    <div class="pn" style="width:min(440px,100%);padding:24px;background:var(--pap);color:var(--tin);text-align:center">
      <h1 class="tt" style="font-size:26px">Quase lá!</h1>
      <p style="margin:10px 0 18px">${esc(message || 'Sua conta aguarda liberação do ADM.')}</p>
      <button class="bt sec" id="auth-sair" type="button">Sair</button>
    </div></section>`;
  $('#auth-sair').onclick = sairDaConta;
}
function telaAcesso(mode = 'entrar', message = '') {
  app.innerHTML = `<section class="tela material" style="align-items:center;justify-content:center;padding:18px;overflow:auto">
    <div class="pn" style="width:min(440px,100%);padding:24px;background:var(--pap);color:var(--tin)">
      <h1 class="tt" style="font-size:28px;text-align:center">${mode === 'entrar' ? 'Entrar em Valdora' : 'Criar conta de jogo'}</h1>
      <p style="text-align:center;margin:8px 0 16px">Seu progresso fica salvo na conta do servidor.</p>
      <div id="auth-error" role="alert" class="info alerta" ${message ? '' : 'hidden'}>${esc(message)}</div>
      <div id="g-id-area" style="display:flex;justify-content:center;min-height:44px;align-items:center"><span class="ajuda">Carregando o login do Google…</span></div>
      <div style="display:flex;align-items:center;gap:10px;margin:16px 0;color:#8a7a63">
        <span style="flex:1;height:1px;background:#d8c9a6"></span><span style="font-size:12px">ou com e-mail</span><span style="flex:1;height:1px;background:#d8c9a6"></span>
      </div>
      <form id="auth-form" style="display:grid;gap:10px">
        <label>E-mail <input name="email" type="email" required maxlength="254" autocomplete="email" style="display:block;width:100%;padding:12px;border:2px solid var(--tin);border-radius:10px;font:700 16px Nunito,system-ui"></label>
        <label>Senha <input name="password" required minlength="10" maxlength="256" type="password" autocomplete="${mode === 'entrar' ? 'current-password' : 'new-password'}" style="display:block;width:100%;padding:12px;border:2px solid var(--tin);border-radius:10px;font:700 16px Nunito,system-ui"></label>
        <button class="bt" id="auth-submit" type="submit">${mode === 'entrar' ? 'Entrar' : 'Criar conta e jogar'}</button>
      </form>
      <button class="bt sec" id="auth-toggle" type="button" style="width:100%;margin-top:12px">${mode === 'entrar' ? 'Ainda não tenho conta' : 'Já tenho conta'}</button>
      <p class="ajuda" style="text-align:center;margin-top:14px">A senha precisa ter ao menos 10 caracteres.</p>
    </div></section>`;
  const errorBox = $('#auth-error');
  const mostrarErro = msg => { errorBox.textContent = msg; errorBox.hidden = false; };

  $('#auth-toggle').onclick = () => telaAcesso(mode === 'entrar' ? 'criar' : 'entrar');
  $('#auth-form').onsubmit = async event => {
    event.preventDefault(); const button = $('#auth-submit'); button.disabled = true; errorBox.hidden = true;
    const form = new FormData(event.currentTarget);
    const endpoint = mode === 'entrar' ? '/api/auth/password/login' : '/api/auth/password/register';
    try {
      await apiRequest(endpoint, { method: 'POST', body: JSON.stringify({ email: form.get('email'), password: form.get('password') }) });
      await entrarAposLogin();
    } catch (error) { mostrarErro(error.message); }
    finally { button.disabled = false; }
  };

  void (async () => {
    const [config, pronto] = await Promise.all([carregarConfigIdleWar(), esperarGoogleIdentity()]);
    const area = $('#g-id-area'); if (!area) return;
    if (!config.googleClientId || !pronto) { area.innerHTML = '<span class="ajuda">Login com Google indisponível no momento.</span>'; return; }
    area.innerHTML = '';
    try {
      window.google.accounts.id.initialize({ client_id: config.googleClientId, callback: async resposta => {
        errorBox.hidden = true;
        try { await apiRequest('/api/auth/google', { method: 'POST', body: JSON.stringify({ credential: resposta.credential }) }); await entrarAposLogin(); }
        catch (error) { mostrarErro(error.message); }
      } });
      window.google.accounts.id.renderButton(area, { theme: 'outline', size: 'large', text: mode === 'entrar' ? 'signin_with' : 'signup_with', width: 300 });
    } catch { area.innerHTML = '<span class="ajuda">Login com Google indisponível no momento.</span>'; }
  })();
}
async function sairDaConta() {
  try { await apiRequest('/api/logout', { method: 'POST', body: '{}' }); } catch { }
  currentUser = null; E = null; stateRevision = '0'; testMode = false; telaEntrada('entrar');
}

/* ---------- imagens ---------- */
const imgs = {};
function img(n) { if (!imgs[n]) { const i = new Image(); i.src = ART(n); imgs[n] = i; } return imgs[n]; }

/* ---------- mapa: terreno de leitura para apontar o lugar; servidor valida a posição final ---------- */
async function carregarTerra() {
  if (terra) return terra;
  // Dono, 23/12/2026: "eu não consigo colocar a minha base no mapa, mesmo estando vazio" — causa real:
  // essa busca não tinha nova tentativa nem aviso; se falhasse uma vez (rede lenta, por exemplo), `terra`
  // ficava null pra sempre naquela aba, e `ehTerra` (abaixo) trata null como "não é terra" em QUALQUER
  // ponto — todo clique, em qualquer lugar do mapa, passava a dar bloqueado, sem diferença nenhuma do
  // bloqueio por estar perto de outra fortaleza. Agora tenta de novo (até 3x) antes de desistir.
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    try {
      const resp = await fetch(ART('mapa-terra').replace('.webp', '.json'));
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      terra = await resp.json();
      return terra;
    } catch (error) {
      if (tentativa === 3) throw error;
      await new Promise(r => setTimeout(r, 400 * tentativa));
    }
  }
}
function ehTerra(x, y) { if (!terra) return false; const cx = Math.floor(x * terra.w), cy = Math.floor(y * terra.h); return cx >= 0 && cy >= 0 && cx < terra.w && cy < terra.h && terra.terra[cy * terra.w + cx] === '1'; }
// Dono, 23/12/2026: "o bloqueio tem que ser mínimo, só para não colocar uma em cima da outra... reduz" —
// 7 léguas criava uma zona de exclusão grande demais (perto das pontes, onde várias fortalezas já
// existiam, as áreas se somavam e bloqueavam uma faixa enorme). O ícone da fortaleza tem 56px e o mapa
// costuma renderizar entre ~1200 e ~1800px de largura (100 léguas), ou seja, 1 légua ≈ 12–18px — then
// 3 léguas (~36–54px) já é suficiente pra duas fortalezas nunca ficarem com os ícones sobrepostos, sem
// criar uma zona de exclusão grande ao redor de cada uma.
const ESPACO = 3;
function lugarLivre(x, y, ignorar, extras = [], mapaMundo = 1) {
  if (!ehTerra(x, y)) return false;
  // Dono, 23/12/2026: mapas diferentes nunca colidem entre si (ver MAPAS_MUNDO) — por isso os bots e a
  // própria base só contam se estiverem no MESMO mapaMundo que está sendo escolhido agora.
  const todos = [...(E.bots || []), ...extras, ...(E.base ? [{ id: 'eu', ...E.base }] : [])];
  return todos.every(b => b.id === ignorar || mapaMundoDe(b) !== mapaMundo || R.distanciaLeguas({ x, y }, b, MAPA_PROP) >= ESPACO);
}
const nomeBem = k => { if (k === 'usd') return 'US$'; const m = R.MOEDAS.find(x => x[0] === k); return m ? m[1] : (R.ITENS_MERCADO[k]?.nome || k); };
const fmtQuantidade = value => { const n = Math.round((Number(value) || 0) * 100) / 100; return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, ''); };
const textoBens = b => { const e = Object.entries(b || {}).filter(([, v]) => v > 0); return e.length ? e.map(([k, v]) => fmtQuantidade(v) + ' ' + nomeBem(k)).join(', ') : 'nada'; };
const material = id => R.MATERIAIS.find(m => m.id === id);
const cmd = n => R.COMANDANTES.find(c => c.n === n);

function toast(t, ms = 3200) { const el = $('#toast'); el.textContent = t; el.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => el.style.display = 'none', ms); }
function fmtTempo(s) { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60), r = s % 60; return m ? m + ' min' + (r ? ' ' + r + ' s' : '') : r + ' s'; }
function fmtData(t) { const d = new Date(t); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
/* ---------- 0. aviso inicial: o áudio é opcional e só começa após o clique.
   A ausência do módulo de música nunca pode bloquear o início da apresentação. ---------- */
function telaBoasVindas() {
  img('intro-1-reino-partido');
  app.innerHTML = `<section class="tela intro boasvindas"><img src="${ART('intro-1-reino-partido')}" alt="">
  ${controleMusicaIntroHtml()}
  <div class="caixa pn"><h2>Valdora espera por você</h2><p>Saiba a história do nosso jogo antes de erguer sua fortaleza.</p>
  <div class="rod"><button class="bt" id="comecar">Vamos começar a aventura</button></div></div></section>`;
  atualizarStatusMusicaIntro();
  $('#comecar').onclick = async () => { tocarMusicaIntro(); if (await executarAcao('intro.start')) rotear(); };
}

function controleMusicaIntroHtml() {
  return '<div class="som-intro-status" id="som-intro-status" role="status" aria-live="polite"></div>';
}

/* ---------- 1. apresentação ---------- */
const INTRO = [
  ['intro-1-reino-partido', 'O Reino Partido', 'Há muito tempo, as Terras de Valdora eram um só reino. Então a Coroa de Brasa se partiu, e cada senhor ergueu sua própria fortaleza. Desde aquele dia, ninguém mais confia em ninguém.'],
  ['intro-2-dragao', 'O Dragão', 'Nas montanhas do norte dorme Vorthak, o Dragão das Cinzas, guardião dos tesouros da antiga coroa. Dizem que quem ferir o dragão leva armas e relíquias que nenhum ferreiro sabe forjar. Mas nenhum exército fraco voltou de lá com vida.'],
  ['intro-3-fortaleza', 'Sua Fortaleza', 'Você é um novo senhor de Valdora. Escolha onde erguer sua fortaleza no mapa. Esse lugar será seu para sempre.'],
  ['intro-4-oficio', 'O Seu Ofício', 'Ninguém em Valdora produz tudo. Escolha o material que suas terras vão trabalhar: madeira, pedra, ferro, tecido, couro ou diversos. O que faltar, você vai ter que comprar no mercado… ou tomar à força.'],
  ['intro-5-comandantes', 'Seus Comandantes', 'Dez comandantes lendários aceitam servir a quem for digno. Cada um lidera a sua própria tropa. Quanto melhor equipado o comandante, mais forte lutam os soldados que seguem a bandeira dele.'],
  ['intro-6-guerra', 'A Guerra', 'Escolha um senhor no mapa e marche contra ele. Se vencer, você leva 30% de tudo que ele tem. Se for impiedoso e destruir até o último soldado dele, a fortaleza dele cai. As baixas saem da tropa ativa e ficam registradas no histórico da batalha.'],
  ['intro-7-chamado', 'O Chamado', 'Fortaleça suas tropas, equipe seus comandantes e prepare-se. Um dia, você vai estar forte o bastante para enfrentar Vorthak.'],
];
function telaIntro(i = 0) {
  INTRO.forEach(([a]) => img(a));
  const [a, t, txt] = INTRO[i], ult = i === INTRO.length - 1;
  app.innerHTML = `<section class="tela intro"><img src="${ART(a)}" alt="">
  ${controleMusicaIntroHtml()}
  <div class="caixa pn"><h2>${t}</h2><p>${txt}</p>
  <div class="rod"><div class="pontos">${INTRO.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
  ${ult ? '' : '<button class="bt sec" id="pular">Pular</button>'}
  <button class="bt" id="seg">${ult ? 'Começar' : 'Próximo'}</button></div></div></section>`;
  atualizarStatusMusicaIntro();
  const terminar = async () => { pararMusicaIntro(); if (await executarAcao('intro.finish')) rotear(); };
  $('#seg').onclick = () => {
    if (ult) return terminar();
    if (!musicaIntroTocando || musicaIntro?.paused) tocarMusicaIntro();
    telaIntro(i + 1);
  };
  $('#pular')?.addEventListener('click', terminar);
}

/* ---------- mapa (usado para escolher a base e para atacar) ---------- */
function montarMapa(alvo, aoClicarMapa, aoClicarBase, comDica, bases = E.bots) {
  alvo.innerHTML = `<div class="mapa"><img src="${ART('mapa-valdora')}" alt="Mapa de Valdora"></div>`;
  const caixa = $('.mapa', alvo), wrap = alvo;
  // tela larga: o mapa inteiro cabe. Tela estreita (celular): o mapa ocupa a altura toda e se arrasta para o lado.
  let rolou = false;
  function ajustar() {
    const W = wrap.clientWidth, H = wrap.clientHeight;
    const estreita = W < 820 || W / H < 1.2;
    let w, h;
    if (estreita) { h = H; w = h * MAPA_PROP; } else { w = Math.min(W, H * MAPA_PROP); h = w / MAPA_PROP; }
    caixa.style.width = w + 'px'; caixa.style.height = h + 'px';
    caixa.style.left = estreita ? '0' : ''; caixa.style.top = estreita ? '0' : ''; caixa.style.transform = estreita ? 'none' : '';
    wrap.style.overflow = estreita ? 'auto' : 'hidden';
    if (estreita && !rolou) { rolou = true; const foco = E.base || { x: .5 }; wrap.scrollLeft = foco.x * w - W / 2; }
  }
  ajustar(); new ResizeObserver(ajustar).observe(wrap);
  const marcas = () => {
    caixa.querySelectorAll('.marca').forEach(m => m.remove());
    const todos = [...(bases || []).map(b => ({ ...b, eu: false })), ...(E.base ? [{ id: 'eu', nome: 'Você', ...E.base, nivel: 1, eu: true }] : [])];
    for (const b of todos) {
      const d = document.createElement('div');
      d.className = 'marca' + (b.eu ? ' eu' : '') + (b.teste ? ' teste' : '') + (!b.eu && !R.podeAtacarHoje(E.ultimosAtaques, b.id, agora()) ? ' hoje' : '');
      d.style.left = b.x * 100 + '%'; d.style.top = b.y * 100 + '%';
      d.innerHTML = `<img src="${ART('base-' + Math.min(10, b.nivel || 1))}" alt=""><span>${esc(b.nome)}</span>`;
      if (!b.eu && aoClicarBase) d.onclick = ev => { ev.stopPropagation(); aoClicarBase(b); };
      if (!b.eu && comDica) {
        d.onmouseenter = () => comDica(b, d); d.onmouseleave = () => comDica(null);
      }
      caixa.appendChild(d);
    }
  };
  marcas();
  if (aoClicarMapa) caixa.addEventListener('click', ev => {
    const r = caixa.getBoundingClientRect();
    aoClicarMapa((ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height, caixa);
  });
  return { caixa, marcas };
}

// Dono, 23/12/2026: "abrir um botãozinho em cima escrito mapas... vamos começar com 10 mapas, porque se
// encher esse mapa, ele vai ter que escolher um outro mapa" + depois "esses mapas tem que estar
// interligados... posso atacar, posso ver... não pode ser isolado". Os 10 mapas são só 10 cópias do
// mesmo cenário (mais espaço pra espalhar as fortalezas, sem lotar um só); jogador, bots e oponentes de
// qualquer um dos 10 continuam na mesma lista de sempre (API não filtra por mapa) — o botão só troca
// qual dos 10 está sendo OLHADO/escolhido agora, nunca esconde quem está nos outros 9 nem impede
// atacar/ver. `mapaMundo` (1-10) mora dentro de cada `base` (padrão 1 se faltar, pra bases antigas).
const MAPAS_MUNDO = 10;
function mapaMundoDe(b) { return Math.min(MAPAS_MUNDO, Math.max(1, Number(b?.mapaMundo) || 1)); }
function mapasFlotHtml(atual, aberto) {
  return `<div class="mapas-flot"><button type="button" class="mapas-bt" id="mapas-bt">Mapas (${atual}/${MAPAS_MUNDO})</button>
    ${aberto ? `<div class="mapas-lista">${Array.from({ length: MAPAS_MUNDO }, (_, i) => i + 1).map(n =>
    `<button type="button" class="mapas-item${n === atual ? ' sel' : ''}" data-mapa="${n}">${n}</button>`).join('')}</div>` : ''}</div>`;
}
function ligarMapasFlot(el, aberto, aoAbrir, aoEscolher) {
  $('#mapas-bt', el).onclick = () => aoAbrir();
  el.querySelectorAll('.mapas-item').forEach(b => b.onclick = () => aoEscolher(Number(b.dataset.mapa)));
}

/* ---------- 2. escolher onde fica a base ---------- */
async function telaBase() {
  try { await carregarTerra(); }
  catch {
    toast('Não consegui carregar o mapa. Verifique sua internet e toque em "Tentar de novo".');
    app.innerHTML = `<section class="tela" style="align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center">
      <p>Não consegui carregar o mapa agora.</p><button type="button" class="bt" id="tentar-de-novo">Tentar de novo</button></section>`;
    $('#tentar-de-novo').onclick = () => telaBase();
    return;
  }
  // Dono, 23/12/2026: "muitas vezes não aparece outro jogador e eu acabo colocando em cima dele" — até
  // aqui esta tela só mostrava os bots de treino (E.bots), nunca os jogadores reais; por isso dava pra
  // clicar em cima de um sem ver. Busca os mesmos oponentes da tela de Atacar (jogadores reais + bots de
  // treino em modo teste) pra mostrar as marcas e bloquear o clique perto deles também.
  let opponents = [];
  try { opponents = (await apiRequest('/api/idlewar/opponents')).opponents || []; }
  catch (error) { toast(error.message); }
  let mapaAtual = 1, mapasAberto = false, escolha = null;
  function desenhar() {
    // O botão "Mapas" fica FORA de #mw (de propósito): montarMapa reescreve o innerHTML inteiro de #mw
    // a cada chamada, e isso apagaria o botão se ele estivesse dentro.
    app.innerHTML = `<section class="tela">${mapasFlotHtml(mapaAtual, mapasAberto)}<div class="mapa-wrap" id="mw"></div>
    <div class="aviso-topo aviso"><div class="aviso-cab">Escolha onde erguer sua fortaleza</div><div class="aviso-corpo">Clique num lugar livre na grama, longe de outras fortalezas. Mapa ${mapaAtual} de ${MAPAS_MUNDO}. Esse lugar é seu para sempre: depois não dá para mudar.</div></div></section>`;
    const mw = $('#mw'), nesteMapa = opponents.filter(b => mapaMundoDe(b) === mapaAtual);
    ligarMapasFlot(app.querySelector('.tela'), mapasAberto, () => { mapasAberto = !mapasAberto; desenhar(); }, n => { mapaAtual = n; mapasAberto = false; escolha = null; desenhar(); });
    montarMapa(mw, (x, y, cx) => {
      if (!lugarLivre(x, y, null, nesteMapa, mapaAtual)) return toast(!ehTerra(x, y) ? 'Aqui não dá: isso é água ou montanha. Escolha um lugar na grama.' : 'Aqui não dá: tem outra fortaleza perto demais. Escolha um lugar mais afastado.');
      escolha = { x, y, mapaMundo: mapaAtual };
      cx.querySelector('.fantasma')?.remove();
      const f = document.createElement('div'); f.className = 'marca eu fantasma';
      f.style.left = x * 100 + '%'; f.style.top = y * 100 + '%';
      f.innerHTML = `<img src="${ART('base-1')}" alt=""><span>Sua fortaleza</span>`; cx.appendChild(f);
      mostrarBarra();
    }, undefined, undefined, nesteMapa);
  }
  function mostrarBarra() {
    $('.barra-baixo', app)?.remove();
    const b = document.createElement('div'); b.className = 'barra-baixo aviso';
    b.innerHTML = `<div class="aviso-corpo"><span>Erguer a fortaleza aqui?</span><button class="bt" id="ok">Erguer aqui</button></div>`;
    app.querySelector('.tela').appendChild(b);
    $('#ok').onclick = async () => { if (escolha && await executarAcao('base.place', escolha)) rotear(); };
  }
  desenhar();
}

/* ---------- 3. escolher o material ---------- */
function telaMaterial() {
  let sel = null;
  app.innerHTML = `<section class="tela material"><div class="topo"><h1>Escolha o seu ofício</h1>
  <p style="margin:6px 0 0">Suas terras vão trabalhar um material, e você produz tudo que sai dele. O resto, você compra no mercado ou toma à força.</p></div>
  <div class="cards">${R.MATERIAIS.map(m => `<button class="card pn" data-id="${m.id}">
    <div class="cab"><img src="${ART(m.icone)}" alt=""><h3>${m.nome}</h3></div>
    <small>Você produz</small><p>${m.produtos.map(p => p[1]).join(', ')}</p>
    <small>Serve para</small><p>${m.serve}</p>
    <small>Bom para quem quer</small><p>${m.bom}</p></button>`).join('')}</div>
  <div class="fixo-baixo"><div style="text-align:center"><button class="bt" id="ok" disabled>Escolha um material</button>
  <div class="embreve">Atenção: a escolha é definitiva. Troca de material — em breve.</div></div></div></section>`;
  app.querySelectorAll('.card').forEach(c => c.onclick = () => {
    app.querySelectorAll('.card').forEach(x => x.classList.toggle('sel', x === c));
    sel = c.dataset.id; const ok = $('#ok'); ok.disabled = false; ok.textContent = 'Trabalhar com ' + material(sel).nome;
  });
  $('#ok').onclick = () => {
    if (!sel) return;
    confirmar('Trabalhar com ' + material(sel).nome + '?', 'Essa escolha é definitiva. A troca de material vem em breve.', 'Confirmar', () => {
      void executarAcao('material.choose', { material: sel }).then(ok => { if (ok) rotear(); });
    });
  };
}

/* ---------- 4. ganhar o comandante comum ---------- */
function telaComandante() {
  if (!E.comandante) {
    app.innerHTML = '<section class="tela material"><div class="topo"><h1>Preparando seu comandante e 10 guerreiros…</h1></div></section>';
    void executarAcao('commander.claim').then(ok => { if (ok) telaComandante(); });
    return;
  }
  const c = cmd(E.comandante.n); img('comandante-' + String(c.n).padStart(2, '0') + '-est1');
  app.innerHTML = `<section class="tela sorteio"><h1>Um comandante quer servir você</h1>
  <p style="margin:0">Todo senhor começa com um comandante comum. Toque na carta para ver quem é.</p>
  <button class="carta" id="carta" aria-label="Virar a carta"><div class="face verso"></div>
  <div class="face frente" style="border-color:var(--cinza)"><img src="${ART('comandante-' + String(c.n).padStart(2, '0') + '-est1')}" alt="">
  <div style="padding:6px 8px 10px;color:var(--tin)"><b class="tt" style="font-size:20px">${c.nome}</b><br><span class="rar">${R.RARIDADES[0]}</span> Comandante ${R.TIPO_NOME[c.tipo]}</div></div></button>
  <button class="bt" id="ok" style="visibility:hidden">Ir para a fortaleza</button></section>`;
  $('#carta').onclick = () => { $('#carta').classList.add('virou'); setTimeout(() => $('#ok').style.visibility = 'visible', 700); };
  $('#ok').onclick = async () => { if (await executarAcao('commander.enter-game')) rotear(); };
}

/* ---------- 5+. o jogo: tela principal (faixa do quartel em cima, cartões embaixo) ---------- */
let aba = null;   // seção aberta numa janela sobre a tela principal
let tropaSel = null;   // id do mercenário selecionado na tela da Tropa
let tropaFiltros = { busca: '', raridade: '', estrelas: '', nivel: '', formacao: '', energia: '', favoritos: false };
let estrelaAnimarId = null;   // id do guerreiro que acabou de ganhar estrela, pra tocar a animação 1x na ficha
// O Bridge automático escolhe o alvo e todas as reservas; o jogador só aperta o botão.
let estrelaResultado = null;  // último resultado do Bridge, exibido por alguns segundos
// [id, título, arte do cartão, arte provisória enquanto a do cartão não chega, cor da barra]
const CARTOES = [
  ['fortaleza', 'Produção', 'card-producao', 'intro-4-oficio', '#e0a32e'],
  ['tropa', 'Tropa', 'card-tropa', 'intro-6-guerra', '#c8352d'],
  ['comandante', 'Comandante', 'card-comandante', 'intro-5-comandantes', '#8a4fc0'],
  ['atacar', 'Atacar', 'card-atacar', 'intro-7-chamado', '#e0702a'],
  ['historico', 'Histórico', 'card-historico', 'mapa-valdora', '#4f86c6'],
  ['sobreviva', 'Sobreviva e ganhe', 'card-sobreviva', 'card-atacar', '#1f8f5f'],
  // Caçada (reformulada 22/12/2026): guerreiros de reserva lutam sozinhos, cada um com vida própria.
  ['cacada', 'Caçada', 'card-cacada', 'card-atacar', '#2f7d3a'],
  // Mercado volta aos cartões de baixo (pedido do dono, 18/12/2026), na 1ª vaga "Em breve"
  // da tira nova. Tela em si continua "em breve" (ver subtitulo/desenharAba).
  ['mercado', 'Mercado', 'card-mercado', 'intro-4-oficio', '#3f8f2a'],
  // Loja (pedido do dono, 18/12/2026): diferente do Mercado (troca entre jogadores) — vai
  // vender itens à parte; o que exatamente, o dono ainda vai decidir. Por ora, "em breve".
  ['loja', 'Loja', 'icone-loja-v1', 'card-mercado', '#c08a2a'],
  // Mapas (dono, 21/12/2026): mapa mundial com 50 mapas de farm; ver telaMapas
  ['mapas', 'Mapas', 'icone-mapas-v1', 'mapa-valdora', '#2b6fa6'],
];
// Menu Base: só o que é da base (dono, 21/12/2026). Atacar, Sobreviva e ganhe, Caçada, Mercado e Loja ficam só nos
// cartões de baixo; Inventário fica só aqui.
const MENU_BASE = ['fortaleza', 'tropa', 'comandante', 'historico'];
const MENU_ITENS = [...CARTOES.filter(([id]) => MENU_BASE.includes(id)), ['inventario', 'Inventário', null, null, '#7a5230']];
// fileira de cartões vira tira horizontal com setas (pedido do dono, 18/12/2026): mock com ~20
// cartões para o dono ver o tamanho/rolagem antes de decidir o que entra em cada vaga nova.
// Fragmentos já tem ícone, mas ainda não tem regra: ocupa a primeira vaga, bloqueado (21/12/2026).
const CARTOES_COM_ICONE = [['Fragmentos', 'icone-fragmentos-v1']];
const CARTOES_RESERVADOS = [...CARTOES_COM_ICONE, ...Array.from({ length: Math.max(0, 20 - CARTOES.length - CARTOES_COM_ICONE.length) }, (_, i) => ['Em breve ' + (i + 1), null])];
let EXISTE = null; // nomes das artes que existem (assets/idlewar/arquivos-v5.json)
function arteComandanteDirecional(n, direcao) {
  const chave = `comandante-${nn2(n)}-ataque-d${nn2(direcao)}`;
  // O Valen tem retrato e atlas para a prévia da ficha; as oito poses direcionais de batalha virão depois.
  return Number(n) === 11 || (EXISTE && !EXISTE.has(chave)) ? `comandante-${nn2(n)}-est1` : chave;
}
let previewComandanteId = 0, previewComandanteDestruir = null;
function iniciarPreviewComandante(c, el) {
  previewComandanteDestruir?.(); previewComandanteDestruir = null;
  const serial = ++previewComandanteId;
  if (!Number.isInteger(c?.n) || !R.COMANDANTES.some(item => item.n === c.n)) return;
  const canvas = el.querySelector('[data-cmd-anim-canvas]');
  if (!canvas) return;
  void import('./comandante-animacao.js').then(({ montarPreviewComandante }) => {
    if (serial !== previewComandanteId || !canvas.isConnected) return;
    const controller = montarPreviewComandante(canvas, el.querySelector('[data-cmd-anim-controls]'), c.n);
    if (serial !== previewComandanteId || !canvas.isConnected) controller.destroy();
    else previewComandanteDestruir = () => controller.destroy();
  }).catch(() => {
    const aviso = el.querySelector('[data-cmd-anim-status]');
    if (aviso) aviso.textContent = 'A prévia animada não carregou; o retrato continua disponível.';
  });
}
const artCom = (n, reserva) => `src="${ART(EXISTE && !EXISTE.has(n) ? reserva : n)}" onerror="this.onerror=null;this.src='${ART(reserva)}'"`;
const nn2 = n => String(n).padStart(2, '0');
function subtitulo(id) {
  const emMarcha = E.marchas.length;
  if (id === 'fortaleza') return fmtQuantidade(Math.floor(E.bens[R.BRUTOS[E.material].id] || 0)) + ' ' + R.BRUTOS[E.material].nome;
  if (id === 'tropa') return E.soldados.length + ' soldados na fortaleza';
  if (id === 'comandante') return cmd(E.comandante.n).nome + ' · ' + R.RARIDADES[E.comandante.raridade];
  if (id === 'atacar') return emMarcha ? emMarcha + (emMarcha > 1 ? ' tropas em marcha' : ' tropa em marcha') : 'Escolha um alvo no mapa';
  if (id === 'historico') return E.historico.length ? E.historico.length + (E.historico.length > 1 ? ' ataques registrados' : ' ataque registrado') : 'Nenhum ataque ainda';
  if (id === 'mapas') return R.MAPAS_LIBERADOS + ' de ' + R.MAPAS.length + ' abertos';
  if (id === 'mercado') return 'Troca entre jogadores';
  if (id === 'inventario') return 'Bolsa 1 · ' + Math.min(R.itensInventario(E.bens).length, R.espacosInventario(E)) + ' de ' + R.espacosInventario(E) + ' espaços usados';
  if (id === 'loja') return 'Ofertas e invocação';
  if (id === 'cacada') return E.cacada && E.cacada.ativo ? 'Dungeon em andamento · classe ' + E.cacada.classe : (E.cacadaRecorde ? 'Melhor classe: ' + E.cacadaRecorde : 'Envie o comandante para a dungeon');
  if (id === 'sobreviva') {
    if (!E.sobreviva) return 'Dispute com outros jogadores por um prêmio';
    const sv = E.sobreviva, atual = sv.etapa.mapas.find(m => m.estado === 'cadastro' || m.estado === 'luta') || sv.etapa.mapas.find(m => m.estado === 'aberto');
    if (!atual) return 'Etapa ' + sv.etapa.numero + ' concluída';
    if (atual.estado === 'cadastro') return atual.nome + ' · fecha em ' + fmtMMSS(atual.cadastroFim - agora());
    if (atual.estado === 'luta') return atual.nome + ' · luta em andamento';
    return atual.nome + ' · toque para iniciar';
  }
  return '';
}
function telaJogo() {
  const c = cmd(E.comandante.n);
  app.innerHTML = `<section class="tela hub">
  <div id="barra"><button type="button" class="nome pn" id="xp-conta" title="Minha base, XP e quests">${rotuloConta()}</button><span id="moedas" class="moedas"></span><button class="mini-bt" id="teste" title="Ferramentas de teste">Teste</button><button class="mini-bt" id="sair" title="Sair da conta">Sair · ${esc(currentUser?.nickname || '')}</button></div>
  <div class="faixa pn"><div class="faixa-arte"><img class="fundo" ${artCom('painel-fundo', 'fundo-campo-batalha')} alt="">
    <div class="cena" id="cena"></div></div>
    <div class="faixa-topo"><div class="menu-base"><button class="chip" id="bt-base" aria-expanded="false" aria-controls="menu-base">Menu <span aria-hidden="true">▾</span></button>
      <div class="menu pn" id="menu-base" hidden>${MENU_ITENS.map(([id, t, , , cor]) => `<button data-sec="${id}" style="border-left-color:${cor}">${t}</button>`).join('')}</div></div>
      <span class="chip apagado" title="Em breve">Vorthak, o Dragão das Cinzas · em breve</span></div></div>
  <div class="cartoes"><button class="seta-cartoes esq" id="cartoes-esq" aria-label="Ver cartões anteriores">‹</button>
    <div class="cartoes-pista" id="cartoes-pista">${CARTOES.map(([id, t, a, r, cor]) => `<button class="cartao pn" data-sec="${id}">
    <img ${a.startsWith('icone-') ? 'class="cartao-icone" ' : ''}${artCom(a, r)} alt="">
    <span class="rot"><b>${t}</b><small data-sub="${id}"></small></span><i style="background:${cor}"></i></button>`).join('')}${CARTOES_RESERVADOS.map(([t, icone]) => `<button class="cartao pn bloqueado" disabled>
    ${icone ? `<img class="cartao-icone" src="${ART(icone)}" alt="">` : '<span class="cartao-vazio">🔒</span>'}
    <span class="rot"><b>${t}</b><small>${icone ? '🔒 Em breve' : 'Vaga futura'}</small></span><i style="background:#5a6472"></i></button>`).join('')}</div>
    <button class="seta-cartoes dir" id="cartoes-dir" aria-label="Ver mais cartões">›</button></div></section>`;
  $('#xp-conta').onclick = () => abrirSecao('base');
  app.querySelectorAll('.cartao[data-sec]').forEach(b => b.onclick = () => abrirSecao(b.dataset.sec));
  const pista = $('#cartoes-pista');
  const passo = () => (pista.querySelector('.cartao')?.offsetWidth || 190) * 3 + 36;
  $('#cartoes-esq').onclick = () => pista.scrollBy({ left: -passo(), behavior: 'smooth' });
  $('#cartoes-dir').onclick = () => pista.scrollBy({ left: passo(), behavior: 'smooth' });
  // botão Base: abre, logo abaixo, o menu da base (MENU_ITENS)
  const btBase = $('#bt-base'), menu = $('#menu-base');
  const menuAberto = v => { menu.hidden = !v; btBase.setAttribute('aria-expanded', v); };
  btBase.onclick = ev => { ev.stopPropagation(); menuAberto(menu.hidden); };
  menu.querySelectorAll('button').forEach(b => b.onclick = () => { menuAberto(false); abrirSecao(b.dataset.sec); });
  app.querySelector('.hub').addEventListener('click', ev => { if (!ev.target.closest('.menu-base')) menuAberto(false); });
  $('#teste').hidden = !testMode;
  $('#teste').onclick = painelTeste;
  $('#sair').onclick = () => void sairDaConta();
  desenharCena(); atualizarMoedas(); atualizarHub();
}
// a cena do quartel: castelo do nível, o comandante ao lado e os soldados na frente (parados; movimento só na batalha)
function desenharCena() {
  const el = $('#cena'); if (!el) return;
  const c = cmd(E.comandante.n), ids = new Set(Array.isArray(E.comandante.tropaIds) ? E.comandante.tropaIds : E.soldados.slice(0, R.capacidadeComandantePorNivel(E.comandante.raridade)).map(s => s.id));
  const n = Math.min(10, E.soldados.filter(s => ids.has(s.id)).length);
  const lados = [[], []];
  for (let i = 0; i < n; i++) lados[i % 2].push(i);
  const sold = lados.flatMap((L, lado) => L.map((_, k) => {
    const lin = k % 2, col = Math.floor(k / 2);
    const x = lado === 0 ? 16 - col * 6 - lin * 3 : 73 + col * 6 + lin * 3;
    return `<img class="sold" src="${ART('tropa-' + nn2(c.n) + '-est1-idle')}" alt="" style="left:${x}%;bottom:${4 + lin * 7}%;height:${lin ? 30 : 34}%;z-index:${lin ? 3 : 4};${lado ? 'transform:translateX(-50%) scaleX(-1)' : ''}">`;
  }));
  el.innerHTML = `<img class="castelo" src="${ART('base-1')}" alt="Sua fortaleza, nível 1" style="left:50%;bottom:14%;height:70%;z-index:1">
  <img class="cmd" src="${ART('comandante-' + nn2(c.n) + '-est1')}" alt="${esc(c.nome)}" style="left:27%;bottom:10%;height:60%;z-index:2">` + sold.join('');
}
function rotuloConta() {
  const p = R.progressoConta(E.xpConta);
  return `Base <small>Nível ${p.nivel}</small>`;
}
function atualizarHub() {
  const botao = $('#xp-conta');
  if (botao && botao.innerHTML !== rotuloConta()) botao.innerHTML = rotuloConta();
  app.querySelectorAll('[data-sub]').forEach(s => s.textContent = subtitulo(s.dataset.sub));
}
const TITULO_SEC = { base: 'Minha base', fortaleza: 'Produção', tropa: 'Tropa', comandante: 'Comandante', marchas: 'Marchas', historico: 'Histórico', mercado: 'Mercado', inventario: 'Inventário' };
function iconeSec(id) {
  const c = cmd(E.comandante.n);
  return { base: 'base-1', fortaleza: material(E.material).icone, tropa: 'tropa-' + nn2(c.n) + '-est1-idle', comandante: 'comandante-' + nn2(c.n) + '-est1',
    marchas: 'card-atacar', historico: 'card-historico', mercado: 'icone-mercado-v1', loja: 'icone-loja-v1' }[id];
}
function abrirSecao(id) {
  if (id === 'atacar') return telaAtaque();
  if (id === 'sobreviva') return abrirSobreviva();
  if (id === 'loja') return abrirLoja();
  if (id === 'cacada') return telaCacada();
  if (id === 'mapas') return telaMapas();
  document.querySelector('.sombra.secao')?.remove();
  aba = id;
  const j = novaJanela({ titulo: TITULO_SEC[id], icone: iconeSec(id), classe: 'secao', larga: id === 'tropa' || id === 'comandante' });
  j.corpo.id = 'conteudo';
  j.aoFechar(() => { j.s.remove(); aba = null; desenharCena(); atualizarHub(); });
  desenharAba();
}
const COR_MOEDA = { gmc: ['#6fb3ff', 'GMC'], ouro: ['#f2b72f', ''], diamante: ['#b8f0ff', 'DIA'], ant: ['#e08a5a', 'ANT'] };
function atualizarMoedas() {
  const el = $('#moedas'); if (!el) return;
  el.innerHTML = R.MOEDAS.map(([k, n]) => `<span class="moeda" title="${n}">${k === 'ouro' ? `<img src="${ART('recurso-moedas-ouro')}" alt="" style="width:28px;height:28px">` : `<i style="background:${COR_MOEDA[k][0]}">${COR_MOEDA[k][1]}</i>`}<b>${fmtQuantidade(E.bens[k] || 0)}</b>${k === 'ant' ? '<button class="moeda-mais" id="ant-depositar" type="button" aria-label="Depositar ANT" title="Depositar ANT">+</button>' : ''}</span>`).join('')
    + (testMode ? `<span class="moeda" title="Saldo de teste em dólar"><i style="background:#50a887">USD</i><b>${fmtQuantidade(E.bens.usd || 0)}</b></span>` : '')
    + `<span class="moeda" title="Seu baú PvP individual"><i style="background:#f2b72f">BAÚ</i><b>${esc(pvpBauTexto(E.pvpBau || {}))}</b></span>`;
  $('#ant-depositar', el).onclick = () => void abrirDepositoAnt();
}
function medidor(v, max, cor) { return `<div class="medidor"><i style="width:${Math.round(100 * v / max)}%;background:${cor}"></i></div>`; }
function secCab(titulo, ajuda, selo) {
  return `<div class="sec-cab"><div><h3>${titulo}</h3>${ajuda ? `<p class="ajuda">${ajuda}</p>` : ''}</div>${selo ? `<span class="selo">${selo}</span>` : ''}</div>`;
}

/* ---------- identidade e ficha dos mercenários: o servidor guarda nível, ativação, vida, escudo e energia de marcha.
   Nome, raridade, estrelas, atributos e habilidade vêm da mesma regra compartilhada entre os modos. ---------- */
function nomeMercenario(s) { return R.nomeMercenario(s.id); }
function estadoMercenario(s) {
  // quem está em marcha sai de E.soldados; quem zera a vida continua na Tropa como ferido.
  if (s.ativo === false) return ['inativo', 'Inativo'];
  if (s.vida < R.energiaMaxGuerreiro(s) * 0.5) return ['ferido', 'Ferido'];
  if (s.energia < P.energiaMax * 0.3) return ['cansado', 'Cansado'];
  return ['pronto', 'Pronto'];
}
function usarEm(id, item) {
  void executarAcao('troop.use-item', { soldierId: id, item }).then(ok => { if (ok) { atualizarMoedas(); desenharAba(); } });
}
function ativarMercenario(id, ativo) {
  void executarAcao('troop.set-active', { soldierId: id, ativo }).then(ok => { if (ok) { desenharCena(); desenharAba(); } });
}
// A carta principal é a selecionada na lista da Tropa. O Bridge separa automaticamente as reservas
// elegíveis dela, priorizando as que têm menos energia de marcha para preservar as reservas mais carregadas.
function previaBridgeEstrelasAutomatica(principal) {
  const base = R.previaEstrelas(E, principal, []);
  if (!base) return null;
  const ids = base.grupos.flatMap(g => [...g.candidatos]
    .sort((a, b) => (a.energia || 0) - (b.energia || 0)
      || R.statsMercenario(a).ataque - R.statsMercenario(b).ataque
      || String(a.id).localeCompare(String(b.id)))
    .slice(0, g.qtd).map(s => s.id));
  return R.previaEstrelas(E, principal, ids);
}
function encontrarBridgeEstrelasAutomatico(principalId) {
  const principal = (E.soldados || []).find(s => s.id === principalId);
  if (!principal || (principal.estrelas || 0) >= 5) return null;
  const plano = previaBridgeEstrelasAutomatica(principal);
  return plano ? { principal, plano } : null;
}
function seletorAlvoBridgeHtml() {
  const soldados = [...(E.soldados || [])].sort((a, b) =>
    nomeMercenario(a).localeCompare(nomeMercenario(b), 'pt-BR')
    || R.MERC_RARIDADES.indexOf(a.raridade || 'Comum') - R.MERC_RARIDADES.indexOf(b.raridade || 'Comum')
    || (b.estrelas || 0) - (a.estrelas || 0)
    || (a.vida || 0) - (b.vida || 0)
    || String(a.id).localeCompare(String(b.id)));
  const opcoes = soldados.map(s => {
    const nome = nomeMercenario(s), raridade = s.raridade || 'Comum', estrelas = s.estrelas || 0;
    const iguais = soldados.filter(x => nomeMercenario(x) === nome
      && (x.raridade || 'Comum') === raridade && (x.estrelas || 0) === estrelas);
    const posicao = iguais.findIndex(x => String(x.id) === String(s.id)) + 1;
    const ehAlvo = String(s.id) === String(tropaSel);
    const texto = `${nome} · ${raridade} · ${estrelas}★ · cópia ${posicao}/${iguais.length} no inventário${ehAlvo ? ' · alvo' : ''}`;
    return `<option value="${esc(String(s.id))}"${ehAlvo ? ' selected' : ''}>${esc(texto)}</option>`;
  }).join('');
  return `<label class="be-alvo-seletor"><span>Escolher guerreiro</span><select id="be-alvo-select" aria-label="Escolher guerreiro para ampliar estrelas"${soldados.length ? '' : ' disabled'}>${opcoes || '<option value="" selected>Nenhum guerreiro</option>'}</select></label>`;
}
// O botão fica sempre visível. A carta selecionada na lista da Tropa é o alvo e o jogo escolhe
// sozinho os materiais; quando não há receita completa ou saldo, a ação fica desativada.
function bridgeEstrelaHtml() {
  const foto = ART('tropa-' + nn2(E.comandante?.n || 1) + '-est1-idle');
  const selecionado = (E.soldados || []).find(s => s.id === tropaSel) || null;
  const alvo = selecionado ? encontrarBridgeEstrelasAutomatico(selecionado.id) : null;
  const resultado = estrelaResultado?.id === selecionado?.id ? estrelaResultado : null;
  const seletorAlvo = seletorAlvoBridgeHtml();
  if (!alvo) {
    const semAlvo = !selecionado ? 'Não há guerreiro selecionado na Tropa.'
      : `${esc(nomeMercenario(selecionado))} já chegou ao máximo de 5★.`;
    return `<div class="caixa-sec be-sec"><div class="be-cab"><b>Bridge de estrelas</b>${seletorAlvo}</div>
    <div class="be-auto-ajuda">Clique em um guerreiro da lista. O jogo verifica automaticamente se há cartas para evoluí-lo.</div>
    <div class="info">${semAlvo}</div>
    <button class="bt" id="be-evoluir-auto" disabled>Escolher automático e evoluir</button>
    <div class="be-anim-caixa"><img src="${foto}" alt=""></div>
    ${resultado ? `<div class="be-anim-legenda">${esc(resultado.nome)} ${resultado.sucesso ? 'evoluiu para '+(resultado.etapa+1)+'★!' : 'não evoluiu; materiais preservados.'}</div>` : ''}
  </div>`;
  }
  const { principal, plano } = alvo;
  const { etapa, receita, nome, raridade, grupos, erro } = plano;
  const depois = { ...principal, estrelas: etapa + 1 };
  const antesStats = R.statsMercenario(principal), depoisStats = R.statsMercenario(depois);
  const atributos = [
    ['Ataque', antesStats.ataque, depoisStats.ataque],
    ['Defesa', antesStats.defesa, depoisStats.defesa],
    ['Energia máxima', R.energiaMaxGuerreiro(principal), R.energiaMaxGuerreiro(depois)],
    ['Energia na formação', antesStats.vida, depoisStats.vida],
    ['Crítico', antesStats.critico + '%', depoisStats.critico + '%'],
    ['Resistência', antesStats.resistencia + '%', depoisStats.resistencia + '%'],
  ];
  const mediaAteSucesso = valor => (valor * 100 / receita.chance).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const gruposMateriais = grupos.map(g => `<div class="be-grupo">
      <b>${g.estrelas}★</b><span>${g.cartas.length}/${g.qtd} materiais</span>
      <small>${g.candidatos.length} disponíveis</small>
    </div>`).join('');
  const faltaMaterial = grupos.some(g => g.cartas.length < g.qtd);
  const erroVisual = erro;
  const animClasse = resultado ? (resultado.sucesso ? ' be-anim-sucesso' : ' be-anim-falha') : '';
  return `<div class="caixa-sec be-sec"><div class="be-cab"><b>Bridge de estrelas · ${esc(nome)} · ${esc(raridade)}</b>${seletorAlvo}</div>
    <div class="be-topo"><strong>${etapa}★ → ${etapa+1}★</strong><b>${receita.chance}% de sucesso</b></div>
    <div class="be-alvo"><img src="${foto}" alt=""><div><b>Guerreiro selecionado</b><span>${esc(nome)} · ${esc(raridade)} · ${etapa}★</span></div></div>
    <div class="be-grupos">${gruposMateriais}</div>
    <div class="be-auto-ajuda">A carta escolhida é o alvo e não conta como material. “Cópia n/total” conta cartas do mesmo nome, raridade e estrelas no inventário; aqui aparecem só as cópias extras disponíveis, de nível 1 e livres da formação, Caçada e marchas.</div>
    <div class="be-stats">${atributos.map(([label, atual, proximo]) => `<div>${label}<b>${atual} → ${proximo}</b></div>`).join('')}</div>
    <div>Por tentativa · ${receita.gmc} GMC + ${receita.diamante} Diamantes · Saldo ${E.bens.gmc || 0} GMC e ${E.bens.diamante || 0} Diamantes</div>
    <small>Média estatística até o sucesso · ${mediaAteSucesso(receita.gmc)} GMC e ${mediaAteSucesso(receita.diamante)} Diamantes. Se falhar, só as moedas são cobradas; as cartas voltam.</small>
    ${erroVisual ? '<div class="info alerta">'+esc(erroVisual)+'</div>' : ''}
    <button class="bt" id="be-evoluir-auto" ${erro || faltaMaterial ? 'disabled' : ''}>Escolher automático e evoluir · ${receita.chance}%</button>
    <div class="be-anim-caixa${animClasse}"><img src="${foto}" alt=""></div>
    ${resultado ? `<div class="be-anim-legenda">${esc(resultado.nome)} ${resultado.sucesso ? 'evoluiu para '+(resultado.etapa+1)+'★!' : 'não evoluiu; materiais preservados.'}</div>` : ''}
  </div>`;
}
function wireBridgeEstrela(el) {
  const selAlvo = el.querySelector('#be-alvo-select');
  if (selAlvo) selAlvo.onchange = ev => {
    const soldado = (E.soldados || []).find(s => String(s.id) === String(ev.currentTarget.value));
    if (!soldado) return;
    tropaSel = soldado.id;
    desenharAba();
  };
  const btEvoluir = el.querySelector('#be-evoluir-auto');
  if (btEvoluir) btEvoluir.onclick = async ev => {
    ev.currentTarget.disabled = true;
    const alvo = encontrarBridgeEstrelasAutomatico(tropaSel);
    if (!alvo || alvo.plano.erro) { desenharAba(); return; }
    const { principal, plano } = alvo;
    const { etapa, ids, nome } = plano;
    if (!await executarAcao('troop.star', { soldierId: principal.id, etapa, materiais: ids })) { desenharAba(); return; }
    const atual = E.soldados.find(c => c.id === principal.id);
    const subiu = atual?.estrelas === etapa + 1;
    const resultado = { id: principal.id, nome, etapa, sucesso: subiu };
    estrelaResultado = resultado;
    if (subiu) { estrelaAnimarId = principal.id; setTimeout(() => { estrelaAnimarId = null; }, 1300); }
    setTimeout(() => { if (estrelaResultado === resultado) { estrelaResultado = null; desenharAba(); } }, 3000);
    atualizarHub(); desenharAba();
    toast(subiu ? nome+' chegou a '+(etapa+1)+'★!' : 'A evolução falhou. Todas as cartas foram preservadas.', 5000);
  };
}

function bridgeMercenario(id) {
  const selected = E.soldados.find(s => s.id === id);
  if (!selected || (selected.raridade || 'Comum') !== 'Comum' || (selected.nivel || 1) >= R.NIVEL_MAX_MERCENARIO_COMUM) return;
  const currentLevel = selected.nivel || 1, recipe = R.bridgeMateriais(currentLevel), name = nomeMercenario(selected);
  const materiais = recipe.map(item => `${item.quantidade} ${item.quantidade === 1 ? 'carta' : 'cartas'} comum · nível ${item.nivel}`).join(' + ');
  const chance = currentLevel + 1 >= 5;
  const texto = `Para chegar ao nível ${currentLevel + 1}, consome ${materiais} do mesmo nome (${name}). A carta selecionada fica como resultado e não é consumida.${chance ? ' A chance de sucesso é 50%; se falhar, as cartas da receita são consumidas e a carta escolhida continua no nível atual.' : ''}`;
  confirmar(`Fazer Bridge · Nível ${currentLevel} → ${currentLevel + 1}`, texto, 'Confirmar Bridge', async () => {
    if (await executarAcao('troop.bridge', { soldierId: id })) {
      const result = E.soldados.find(s => s.id === id);
      if ((result?.nivel || currentLevel) > currentLevel) toast(`Bridge concluído. ${name} chegou ao nível ${currentLevel + 1}.`);
      else toast(`Bridge não passou. As cartas da receita foram consumidas; ${name} permaneceu no nível ${currentLevel}.`);
      atualizarHub(); desenharAba();
    }
  });
}
function tropaBaixasCacadaHtml() {
  const registros = new Map();
  for (const caçada of E.cacadaHistorico || []) {
    for (const soldier of caçada.soldadosPerdidos || []) {
      if (!soldier || soldier.id == null) continue;
      const id = String(soldier.id);
      if (!registros.has(id)) registros.set(id, { soldier, classe: caçada.classe, quando: caçada.quando });
    }
  }
  const baixas = [...registros.values()].sort((a, b) => (b.quando || 0) - (a.quando || 0));
  if (!baixas.length) return '';
  return secCab('Histórico da Caçada', 'Guerreiros que saíram da expedição quando a vida zerou.', baixas.length + (baixas.length === 1 ? ' registrado' : ' registrados'))
    + '<div class="caixa-sec">' + baixas.map(({ soldier, classe, quando }) => {
      const atual = (E.soldados || []).find(s => String(s.id) === String(soldier.id));
      const situacao = atual ? (atual.vida > 0 ? 'Na Tropa' : 'Na Tropa · precisa de energia') : 'Registro da expedição';
      return `<div class="hist"><b>${esc(nomeMercenario(soldier))}</b> · ${situacao}<br><span class="ajuda">Caçada · Classe ${esc(classe)} · ${fmtData(quando)}</span></div>`;
    }).join('') + '</div>';
}
function desenharMinhaBase(el) {
  const contratos = E.contratosDiarios || { progresso: {}, resgatados: [] };
  const resgatados = new Set(contratos.resgatados || []);
  const p = R.progressoConta(E.xpConta);
  const falta = p.meta - p.ganho;
  const abertas = $('#xp-quests', el)?.open ?? false;
  const prontas = R.CONTRATOS_DIARIOS.filter(c => !resgatados.has(c.id) && contratos.progresso?.[c.id] >= c.objetivo).length;
  const resumo = JSON.stringify([p.total, contratos]);
  if (el.dataset.resumoBase === resumo) return;
  el.dataset.resumoBase = resumo;
  el.innerHTML = `<section id="xp-painel">
    <div class="xp-titulo" aria-live="polite"><strong>Nível ${p.nivel}</strong> · ${p.titulo}</div>
    <div class="xp-ficha">
      <div><small>XP acumulado</small><strong>${p.total} XP</strong></div>
      ${p.meta ? `<div><small>Faltam para o nível ${p.nivel + 1}</small><strong>${falta} XP</strong></div>` : ''}
    </div>
    ${p.meta ? `<progress aria-label="Progresso neste nível" value="${p.ganho}" max="${p.meta}"></progress>
      <div class="xp-meta"><span>Nível ${p.nivel + 1} · ${p.proximo}</span><b>Meta: ${p.total + falta} XP</b></div>`
      : '<div>Nível máximo do alfa · Você continua acumulando XP.</div>'}
    <div class="xp-dados"><span>Produção <b>${esc(material(E.material).nome)}</b></span><span>Comandante <b>${esc(cmd(E.comandante.n).nome)}</b></span></div>
  </section>
  <details id="xp-quests" ${abertas ? 'open' : ''}>
    <summary>Quests <small>${prontas ? prontas + ' para resgatar' : resgatados.size + '/' + R.CONTRATOS_DIARIOS.length + ' resgatadas'}</small></summary>
    <p class="ajuda">Quests diárias · Resgate cada recompensa para ganhar +${R.XP_POR_CONTRATO} XP.</p>`
    + `<div class="ct-grade">${R.CONTRATOS_DIARIOS.map(c => {
      const atual = Math.min(c.objetivo, contratos.progresso?.[c.id] || 0), concluiu = atual >= c.objetivo, coletado = resgatados.has(c.id);
      return `<article class="ct-card"><b>${esc(c.nome)}</b><span>${atual}/${c.objetivo}</span><small>+${R.XP_POR_CONTRATO} XP · ${c.gmc} GMC de crédito (80% na carteira e 20% no baú)</small>
        <button type="button" class="mini-bt" data-contrato="${c.id}" ${concluiu && !coletado ? '' : 'disabled'}>${coletado ? 'Resgatado' : concluiu ? (p.meta && falta <= R.XP_POR_CONTRATO ? 'Resgatar e subir de nível' : 'Resgatar') : 'Em andamento'}</button></article>`;
    }).join('')}</div></details>`;
  el.querySelectorAll('[data-contrato]').forEach(b => b.onclick = async ev => {
    const antes = R.progressoConta(E.xpConta);
    if (await executarAcao('contracts.claim', { contractId: ev.currentTarget.dataset.contrato })) {
      atualizarMoedas(); atualizarHub(); desenharAba();
      const depois = R.progressoConta(E.xpConta);
      if (depois.total > antes.total) toast(depois.nivel > antes.nivel
        ? `Nível ${depois.nivel} · ${depois.titulo}! +${R.XP_POR_CONTRATO} XP` : `+${R.XP_POR_CONTRATO} XP na conta`);
    }
  });

}
// Tela da Tropa: cada mercenário vira uma linha selecionável com ataque, vida, defesa e sorte, além
// do painel de detalhes e ações para o guerreiro selecionado.
function desenharTropa(el, c) {
  const nC = E.soldados.length, emMarcha = E.marchas.reduce((t, x) => t + x.soldados.length, 0);
  const favoritos = new Set(E.favoritosSoldados || []);
  const ordenados = [...E.soldados].sort((a, b) =>
    R.MERC_RARIDADES.indexOf(b.raridade || 'Comum') - R.MERC_RARIDADES.indexOf(a.raridade || 'Comum') || a.vida - b.vida);
  if (!ordenados.some(s => s.id === tropaSel)) tropaSel = ordenados.length ? ordenados[0].id : null;
  // A Tropa segue selecionável para detalhes; o Bridge escolhe alvo e materiais sem depender da linha marcada.
  const linhaHtml = s => {
    const { atq, vida, defesa, sorte } = R.statsMercenario(s), [estCls, estTxt] = estadoMercenario(s), r = s.raridade || 'Comum';
    const favorito = favoritos.has(s.id);
    return `<div class="tp-item"><button class="tp-linha${s.id === tropaSel ? ' sel' : ''}" data-id="${s.id}">
      <img class="tp-foto" src="${ART('tropa-' + nn2(c.n) + '-est1-idle')}" alt="">
      <span class="tp-nome"><b>${nomeMercenario(s)}</b><small style="color:${R.MERC_COR[r]}">${r} · Nível ${s.nivel || 1} · ${s.estrelas || 0}★</small></span>
      <span class="tp-stat"><small>ATQ</small>${atq}</span>
      <span class="tp-stat"><small>VIDA CMD</small>${vida}</span>
      <span class="tp-stat"><small>DEF</small>${defesa}</span>
      <span class="tp-stat"><small>SORTE</small>${sorte}</span>
      <span class="tp-recursos"><span class="tp-recurso"><small>ENERGIA</small>${medidor(s.vida, R.energiaMaxGuerreiro(s), '#d9473f')}</span><span class="tp-recurso"><small>ESCUDO</small>${medidor(s.escudo || 0, P.escudoMax, '#3d8fd9')}</span></span>
      <span class="tp-estado tp-${estCls}">${estTxt}</span></button><button type="button" class="tp-favorito${favorito ? ' ativo' : ''}" data-favorito="${s.id}" aria-pressed="${favorito}" title="${favorito ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}">${favorito ? '★' : '☆'}</button></div>`;
  };
  const pesquisa = tropaFiltros.busca.trim().toLocaleLowerCase('pt-BR');
  const idsFormacao = new Set(E.comandante?.tropaIds || []);
  const filtrados = ordenados.filter(s => (!pesquisa || nomeMercenario(s).toLocaleLowerCase('pt-BR').includes(pesquisa))
    && (!tropaFiltros.raridade || (s.raridade || 'Comum') === tropaFiltros.raridade)
    && (tropaFiltros.estrelas === '' || Number(s.estrelas || 0) === Number(tropaFiltros.estrelas))
    && (tropaFiltros.nivel === '' || Number(s.nivel || 1) === Number(tropaFiltros.nivel))
    && (!tropaFiltros.formacao || (tropaFiltros.formacao === 'formacao' ? idsFormacao.has(s.id) : !idsFormacao.has(s.id)))
    && (!tropaFiltros.energia || (tropaFiltros.energia === 'baixa' ? (s.energia || 0) < P.energiaMax / 3 : tropaFiltros.energia === 'media' ? (s.energia || 0) >= P.energiaMax / 3 && (s.energia || 0) < P.energiaMax * 2 / 3 : (s.energia || 0) >= P.energiaMax * 2 / 3))
    && (!tropaFiltros.favoritos || favoritos.has(s.id)));
  const sel = E.soldados.find(s => s.id === tropaSel);
  const detalheHtml = sel ? (() => {
    const { atq, vida, defesa, sorte, critico, resistencia } = R.statsMercenario(sel), hab = R.habilidadeMercenario(sel), [, estTxt] = estadoMercenario(sel), r = sel.raridade || 'Comum';
    const idsDaCacada = E.cacada?.soldadosEmCampoIds || E.cacada?.soldadosIds || [];
    const cacadaIds = new Set(E.cacada?.ativo ? idsDaCacada.filter(id => E.soldados.some(s => s.id === id && (s.vida || 0) > 0)) : []);
    const survivalIds = new Set();
    for (const mapa of E.sobreviva?.etapa?.mapas || []) if (mapa.estado === 'cadastro' || mapa.estado === 'luta') {
      const people = new Map((E.sobreviva.personagens || []).map(p => [p.id, p]));
      for (const id of mapa.meusIds || []) { const p = people.get(id); if (p?.soldierId) survivalIds.add(p.soldierId); }
    }
    const mapaFarmIds = new Set(E.mapas?.fazenda && !E.mapas.fazenda.pausada ? E.mapas.fazenda.soldierIds || [] : []);
    const soldierBusy = cacadaIds.has(sel.id) || survivalIds.has(sel.id) || mapaFarmIds.has(sel.id)
      || (E.marchas || []).some(m => (m.soldados || []).some(s => s.id === sel.id));
    const nivel = sel.nivel || 1, recipe = R.bridgeMateriais(nivel);
    const busyIds = new Set([...cacadaIds, ...survivalIds, ...mapaFarmIds, ...(E.marchas || []).flatMap(m => (m.soldados || []).map(s => s.id))]);
    const bridgeContagens = recipe.map(item => ({ ...item, disponivel: E.soldados.filter(s => s.id !== sel.id && !s.estrelas && !busyIds.has(s.id)
      && (s.raridade || 'Comum') === 'Comum' && (s.nivel || 1) === item.nivel
      && nomeMercenario(s) === nomeMercenario(sel)).length }));
    const bridgeDisponivel = r === 'Comum' && nivel < R.NIVEL_MAX_MERCENARIO_COMUM
      && bridgeContagens.every(item => item.disponivel >= item.quantidade);
    const bridgeAjuda = r !== 'Comum' ? 'Bridge de raridades superiores: regra será definida depois.'
      : nivel >= R.NIVEL_MAX_MERCENARIO_COMUM ? 'Nível máximo do guerreiro comum: 10.'
        : `Carta escolhida fica. Receita: ${bridgeContagens.map(item => `${item.quantidade} comum nível ${item.nivel} (${Math.min(item.disponivel, item.quantidade)}/${item.quantidade})`).join(' + ')} do mesmo nome.${nivel + 1 >= 5 ? ' Chance de sucesso: 50%; materiais são consumidos mesmo na falha.' : ''}`;
    const idsComandante = new Set(E.comandante?.tropaIds || []);
    return `<div class="tp-detalhe" data-grau="${sel.estrelas || 0}">
      <div class="tp-det-cab"><span class="tp-grau${sel.id === estrelaAnimarId ? ' be-ganhou' : ''}"><img src="${ART('tropa-' + nn2(c.n) + '-est1-idle')}" alt=""></span>
        <div><h3>${nomeMercenario(sel)}</h3><span class="selo" style="background:${R.MERC_COR[r]};color:#fff">${r} · Nível ${sel.nivel || 1}</span><div class="tp-estrelas" aria-label="${sel.estrelas || 0} de 5 estrelas">${Array.from({ length: 5 }, (_, i) => `<span class="${i < (sel.estrelas || 0) ? 'cheia' : ''}">★</span>`).join('')}</div></div></div>
      <div class="tp-acoes-guerreiro">
        <button class="mini-bt" id="tp-bridge" ${bridgeDisponivel && !soldierBusy ? '' : 'disabled'}>Bridge de nível</button>
      </div>
      <div class="linha"><span>Ataque</span><b>${atq}</b></div>
      <div class="linha"><span>Energia na formação</span><b>${vida}</b></div>
      <div class="linha"><span>Defesa</span><b>${defesa}</b></div>
      <div class="linha"><span>Sorte</span><b>${sorte}</b></div>
      <div class="linha"><span>Crítico / Resistência</span><b>${critico}% / ${resistencia}%</b></div>
      <div class="linha"><span>Estado</span><b>${estTxt}</b></div>
      <div class="linha"><span>Bônus de batalha</span><b>+${Math.round((sel.bonus || 0) * 100)}%</b></div>
      <div class="campo"><span>Energia: ${Math.round(sel.vida)}/${R.energiaMaxGuerreiro(sel)}</span>${medidor(sel.vida, R.energiaMaxGuerreiro(sel), '#d9473f')}</div>
      <div class="campo"><span>Energia de marcha: ${Math.round(sel.energia || 0)}/${P.energiaMax}</span>${medidor(sel.energia || 0, P.energiaMax, '#3f9f4a')}</div>
      <div class="campo"><span>Escudo: ${Math.round(sel.escudo || 0)}/${P.escudoMax}</span>${medidor(sel.escudo || 0, P.escudoMax, '#3d8fd9')}</div>
      <div class="tp-hab"><b>${hab[0]}</b><span>${hab[1]}</span></div>
      <div class="jan-acoes" style="justify-content:flex-start">
        <button class="mini-bt" id="tp-pao" ${E.bens.pao >= 1 && (sel.energia || 0) < P.energiaMax && sel.ativo !== false ? '' : 'disabled'}>Usar pão (+${P.paoEnergia} energia de marcha) · ${Math.floor(E.bens.pao || 0)}</button>
      </div>
      <div class="jan-acoes" style="justify-content:flex-start">
        <button class="mini-bt" id="tp-cura" ${E.bens.cura >= 1 && sel.vida < R.energiaMaxGuerreiro(sel) ? '' : 'disabled'}>Carregar energia (${Math.floor(E.bens.cura || 0)})</button>
        <button class="mini-bt" id="tp-escudo" disabled title="O recurso para recarregar o escudo ainda será definido">Carregar escudo</button>
      </div>
      <div class="tp-acoes-guerreiro">
        <button class="mini-bt" id="tp-comandante" ${sel.ativo === false || soldierBusy || (E.marchas || []).length ? 'disabled' : ''}>Comandante ${idsComandante.has(sel.id) ? '✓' : '+'}</button>
        <button class="mini-bt" id="tp-ativar" ${soldierBusy ? 'disabled' : ''}>${sel.ativo === false ? 'Ativar' : 'Desativar'}</button>
      </div><div class="tp-bridge-ajuda">${esc(bridgeAjuda)}</div></div>`;
  })() : '<div class="tp-detalhe"><div class="info">Nenhum mercenário na fortaleza ainda.</div></div>';
  const baixasHtml = tropaBaixasCacadaHtml();
  const listaVazia = filtrados.length ? filtrados.map(linhaHtml).join('') : ordenados.length
    ? '<div class="info">Nenhum guerreiro corresponde a esses filtros.</div>'
    : baixasHtml ? '<div class="info">Nenhum mercenário consta na Tropa. Veja abaixo os registros da Caçada.</div>'
      : '<div class="info">Nenhum mercenário ainda. Vá na <b>Loja → Invocar</b>.</div>';
  const filtroHtml = `<div class="tp-filtros"><input id="tp-busca" type="search" value="${esc(tropaFiltros.busca)}" placeholder="Buscar por nome" aria-label="Buscar guerreiro por nome">
    <select id="tp-raridade" aria-label="Filtrar por raridade"><option value="">Todas as raridades</option>${R.MERC_RARIDADES.map(r => `<option value="${esc(r)}"${tropaFiltros.raridade === r ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select>
    <select id="tp-estrelas" aria-label="Filtrar por estrelas"><option value="">Todas as estrelas</option>${Array.from({ length: 6 }, (_, i) => `<option value="${i}"${String(tropaFiltros.estrelas) === String(i) ? ' selected' : ''}>${i}★</option>`).join('')}</select>
    <select id="tp-nivel" aria-label="Filtrar por nível"><option value="">Todos os níveis</option>${Array.from({ length: 10 }, (_, i) => i + 1).map(i => `<option value="${i}"${String(tropaFiltros.nivel) === String(i) ? ' selected' : ''}>Nível ${i}</option>`).join('')}</select>
    <select id="tp-formacao" aria-label="Filtrar por formação"><option value="">Formação e reservas</option><option value="formacao"${tropaFiltros.formacao === 'formacao' ? ' selected' : ''}>Na formação</option><option value="reserva"${tropaFiltros.formacao === 'reserva' ? ' selected' : ''}>Reservas</option></select>
    <select id="tp-energia" aria-label="Filtrar por energia de marcha"><option value="">Toda energia de marcha</option><option value="alta"${tropaFiltros.energia === 'alta' ? ' selected' : ''}>Energia alta</option><option value="media"${tropaFiltros.energia === 'media' ? ' selected' : ''}>Energia média</option><option value="baixa"${tropaFiltros.energia === 'baixa' ? ' selected' : ''}>Energia baixa</option></select>
    <label><input id="tp-so-favoritos" type="checkbox"${tropaFiltros.favoritos ? ' checked' : ''}> Favoritos</label>
    <button type="button" class="mini-bt" id="tp-limpar-filtros">Limpar</button></div>`;
  // Bridge de estrelas: fica embaixo da lista, do lado esquerdo (dono, 22/12/2026, marcou em vermelho
  // exatamente esse espaço em branco abaixo da lista de guerreiros), sempre visível, sem pop-up.
  el.innerHTML = secCab('Sua tropa', 'Cada mercenário da sua tropa aparece aqui, um por um.', nC + ' na fortaleza · ' + emMarcha + ' em marcha')
    + filtroHtml + `<div class="tp-grade"><div class="tp-coluna-esq"><div class="tp-lista">${listaVazia}</div>${bridgeEstrelaHtml()}</div>${detalheHtml}</div>`
    + baixasHtml
    + `<div class="info">O Bridge de nível não usa cartas com estrelas como material. Um guerreiro inativo não pode entrar em formação, Caçada, marcha ou usar itens. O comum começa no nível 1 e pode chegar ao nível 10. A partir da tentativa do nível 5, o Bridge tem 50% de chance; a carta selecionada é preservada mesmo se falhar.</div>`;
  el.querySelectorAll('.tp-linha').forEach(b => b.onclick = () => {
    tropaSel = b.dataset.id; desenharAba();
  });
  $('#tp-busca')?.addEventListener('change', ev => { tropaFiltros.busca = ev.currentTarget.value; desenharAba(); });
  $('#tp-busca')?.addEventListener('keydown', ev => { if (ev.key === 'Enter') { tropaFiltros.busca = ev.currentTarget.value; desenharAba(); } });
  $('#tp-raridade')?.addEventListener('change', ev => { tropaFiltros.raridade = ev.currentTarget.value; desenharAba(); });
  $('#tp-estrelas')?.addEventListener('change', ev => { tropaFiltros.estrelas = ev.currentTarget.value; desenharAba(); });
  $('#tp-nivel')?.addEventListener('change', ev => { tropaFiltros.nivel = ev.currentTarget.value; desenharAba(); });
  $('#tp-formacao')?.addEventListener('change', ev => { tropaFiltros.formacao = ev.currentTarget.value; desenharAba(); });
  $('#tp-energia')?.addEventListener('change', ev => { tropaFiltros.energia = ev.currentTarget.value; desenharAba(); });
  $('#tp-so-favoritos')?.addEventListener('change', ev => { tropaFiltros.favoritos = ev.currentTarget.checked; desenharAba(); });
  $('#tp-limpar-filtros')?.addEventListener('click', () => { tropaFiltros = { busca: '', raridade: '', estrelas: '', nivel: '', formacao: '', energia: '', favoritos: false }; desenharAba(); });
  el.querySelectorAll('[data-favorito]').forEach(b => b.onclick = async ev => {
    ev.stopPropagation(); const id = ev.currentTarget.dataset.favorito, favorited = !favoritos.has(id);
    if (await executarAcao('troop.favorite', { soldierId: id, favorited })) desenharAba();
  });
  $('#tp-cura')?.addEventListener('click', () => usarEm(tropaSel, 'cura'));
  $('#tp-pao')?.addEventListener('click', () => usarEm(tropaSel, 'pao'));
  $('#tp-comandante')?.addEventListener('click', () => alternarSoldadoComandante(tropaSel));
  $('#tp-bridge')?.addEventListener('click', () => bridgeMercenario(tropaSel));
  wireBridgeEstrela(el);
  $('#tp-ativar')?.addEventListener('click', () => {
    const selected = E.soldados.find(s => s.id === tropaSel);
    if (selected) ativarMercenario(tropaSel, selected.ativo === false);
  });
}

/* ---------- Tela do Comandante: esqueleto de evolução, equipamento, habilidades/poções e tropa
   (pedido do dono, 19/12/2026). Equipamento, habilidades e poções ainda não têm itens de verdade:
   só os espaços reservados, "vazio" (dashed), para o sistema de itens entrar depois sem redesenhar
   a tela. A barra de 5 estrelas é só visual por ora (mecânica de evolução fica para depois); não
   mexe na raridade de 11 níveis que já existe (essa segue controlando o bônus, hoje só "comum"). ---------- */
function cmdSlotVazio(rotulo) { return `<div class="cmd-slot vazio" title="${esc(rotulo)}"><span class="cmd-slot-rot">${esc(rotulo)}</span></div>`; }
function desenharComandante(c) {
  const cm = E.comandante, capacidade = R.capacidadeComandantePorNivel(cm.raridade);
  const colecao = new Set([...(E.colecaoComandantes || []), cm.n]);
  const dueloSobreviva = (E.sobreviva?.etapa?.mapas || []).some(mapa => mapa.estado === 'luta');
  const trocaBloqueada = (E.marchas || []).length > 0 || !!E.cacada?.ativo || !!E.mapas?.fazenda || dueloSobreviva;
  const idsTropa = Array.isArray(cm.tropaIds) ? cm.tropaIds : E.soldados.slice(0, capacidade).map(s => s.id);
  const tropaSelecionada = new Set(idsTropa);
  const soldadosDoComandante = E.soldados.filter(s => tropaSelecionada.has(s.id) && s.ativo !== false);
  const atributosComandante = R.statsComandante(soldadosDoComandante, cm.equipamento || {});
  const vidaMaxComandante = atributosComandante.vida || 0, vidaAtualComandante = Math.min(vidaMaxComandante, cm.vidaAtual ?? vidaMaxComandante);
  const atributosHtml = CC_STAT_ORDEM.map(k => `<div class="cmd-stat"><span><i>${CC_ICONES[k]}</i>${k === 'vida' ? 'Energia máxima' : CC_STAT_NOME[k]}</span><b>${Math.round(atributosComandante[k] || 0)}</b></div>`).join('');
  const nSoldados = soldadosDoComandante.length;
  const estrelasHtml = Array.from({ length: P.comandanteEstrelasMax }, (_, i) =>
    `<span class="cmd-estrela${i < cm.estrelas ? ' cheia' : ''}">★</span>`).join('');
  const equipHtml = R.EQUIPAMENTO_SLOTS.map(([id, nome]) => cmdSlotVazio(nome)).join('');
  const habPocaoHtml = [
    ...Array.from({ length: R.COMANDANTE_HABILIDADE_SLOTS }, (_, i) => cmdSlotVazio('Habilidade ' + (i + 1))),
    ...Array.from({ length: R.COMANDANTE_POCAO_SLOTS }, (_, i) => cmdSlotVazio('Poção ' + (i + 1))),
    cmdSlotVazio('Bônus extra'),
  ].join('');
  const tropaHtml = Array.from({ length: capacidade }, (_, i) => {
    const soldier = soldadosDoComandante[i];
    if (!soldier) return '<div class="cmd-slot vazio" aria-label="Espaço vazio da tropa"></div>';
    const stats = R.statsMercenario(soldier);
    const statsHtml = CC_STAT_ORDEM.map(k => {
      const value = Math.round(stats[k] || 0);
      return `<span class="cmd-tropa-stat" title="${CC_STAT_NOME[k]} individual: ${value}; contribuição ao comandante: +${value}"><i>${CC_ICONES[k]}</i><b>${value}</b><small>+${value}</small></span>`;
    }).join('');
    const nome = nomeMercenario(soldier);
    return `<article class="cmd-tropa-card" title="Atributos individuais do guerreiro">
      <img src="${ART('tropa-' + nn2(c.n) + '-est1-d01')}" alt="${esc(nome)}">
      <div class="cmd-tropa-info"><b>${esc(nome)}</b><small>${esc(soldier.raridade || 'Comum')} · Nível ${soldier.nivel || 1}</small><div class="cmd-tropa-stats">${statsHtml}</div></div>
    </article>`;
  }).join('');
  // Caçada (reformulada 22/12/2026) usa guerreiros de reserva, não a formação do comandante — só
  // uma marcha em andamento trava a troca de tropa/comandante agora.
  const expeditionBusy = (E.marchas || []).length > 0;
  const rosterHtml = E.soldados.length ? E.soldados.map((soldier, i) => {
    const chosen = tropaSelecionada.has(soldier.id), rarity = soldier.raridade || 'Comum';
    const { atq } = R.statsMercenario(soldier);
    return `<button type="button" class="cmd-carta${chosen ? ' sel' : ''}" data-cmd-soldier="${esc(String(soldier.id))}" ${expeditionBusy ? 'disabled' : ''}>
      <span class="cmd-carta-nome"><b>${esc(nomeMercenario(soldier))}</b><small style="color:${R.MERC_COR[rarity] || 'inherit'}">${esc(rarity)} · Nível ${soldier.nivel || 1} · Força ${atq} · ${Math.round(soldier.vida)}/${R.energiaMaxGuerreiro(soldier)} energia</small></span>
      <span class="cmd-carta-estado">${chosen ? 'Na formação' : 'Reserva'}</span>
    </button>`;
  }).join('') : '<div class="info">Seu inventário está vazio. Invoque cartas na Loja para formar sua tropa.</div>';
  // Barra de vida e de escudo no topo do card (pedido do dono, 21/12/2026: "coloque em cima do
  // comandante a barra de vida e de escudo, e ao lado dessa barra coloque curar"). O escudo do
  // comandante é o mesmo valor de Defesa já mostrado nos atributos — ele é sempre restaurado por
  // inteiro no início de cada duelo (não existe um "escudo guardado" fora de combate), então aparece
  // sempre cheio fora de um duelo. A Caçada (reformulada 22/12/2026) usa guerreiros de reserva, não
  // mexe mais na vida/escudo do comandante.
  const defesaComandante = Math.round(atributosComandante.defesa || 0);
  const escudoAtualComandante = defesaComandante;
  const pctVida = vidaMaxComandante > 0 ? Math.max(0, Math.min(100, (vidaAtualComandante / vidaMaxComandante) * 100)) : 0;
  const pctEscudo = defesaComandante > 0 ? Math.max(0, Math.min(100, (escudoAtualComandante / defesaComandante) * 100)) : 0;
  const curaDesabilitada = (E.bens?.cura || 0) < 1 || vidaAtualComandante >= vidaMaxComandante;
  const barrasHtml = `<div class="cmd-barras">
    <div class="cmd-barra-grupo"><div class="cmd-barra-cab"><span>❤ Energia</span><b>${Math.round(vidaAtualComandante)}/${Math.round(vidaMaxComandante)}</b></div><div class="cmd-barra-trilho"><i class="cmd-barra-fill cmd-barra-vida" style="width:${pctVida}%"></i></div></div>
    <div class="cmd-barra-grupo"><div class="cmd-barra-cab"><span>🛡 Escudo</span><b>${escudoAtualComandante}/${defesaComandante}</b></div><div class="cmd-barra-trilho"><i class="cmd-barra-fill cmd-barra-escudo" style="width:${pctEscudo}%"></i></div></div>
    <div class="cmd-barra-acao"><button type="button" class="mini-bt" id="cmd-cura" ${curaDesabilitada ? 'disabled' : ''}>Carregar energia (${E.bens?.cura || 0})</button><span class="ajuda">A energia que sobrar nos duelos persiste; a Recarga consome 1 item.</span></div>
  </div>`;
  const imagemComandante = `<div class="cmd-anim-preview"><div class="cmd-anim-stage"><img class="cmd-anim-fallback" src="${ART('comandante-' + nn2(c.n) + '-est1')}" alt="${esc(c.nome)}"><canvas class="cmd-anim-canvas" data-cmd-anim-canvas width="440" height="520" aria-label="Prévia de movimento de ${esc(c.nome)}" hidden></canvas></div><b>Prévia de movimento e combate</b><small data-cmd-anim-status>Visual demonstrativo; não altera a batalha.</small><small>Arraste na arena ou use as setas para movimentar.</small><div class="cmd-anim-controls" data-cmd-anim-controls><button type="button" class="mini-bt" data-anim-state="run">Marchar</button><button type="button" class="mini-bt" data-anim-state="attack">Atacar</button><button type="button" class="mini-bt" data-anim-state="guard">Defender</button><button type="button" class="mini-bt" data-anim-state="dodge">Esquivar</button></div></div>`;
  const comandantesHtml = R.COMANDANTES.map(comandante => {
    const possui = colecao.has(comandante.n), ativo = cm.n === comandante.n;
    const desabilitado = !possui || ativo || trocaBloqueada;
    const estado = ativo ? 'Em uso' : !possui ? 'Não obtido' : trocaBloqueada ? 'Em expedição' : 'Selecionar';
    return `<button type="button" class="cmd-comandante${ativo ? ' ativo' : ''}${possui ? '' : ' bloqueado'}" data-cmd-select="${comandante.n}" aria-label="${esc(comandante.nome)} · ${estado}" aria-pressed="${ativo}" ${desabilitado ? 'disabled' : ''}>
      <span class="cmd-comandante-arte"><img src="${ART('comandante-' + nn2(comandante.n) + '-est1')}" alt="" loading="lazy" decoding="async">${possui ? '' : '<i aria-hidden="true">🔒</i>'}</span>
      <b>${esc(comandante.nome)}</b><small>${estado}</small>
    </button>`;
  }).join('');
  return secCab(c.nome, 'Comandante ' + R.TIPO_NOME[c.tipo] + '.', R.RARIDADES[cm.raridade])
    + `<div class="caixa-sec cmd-topo"><div class="cmd-estrelas">${estrelasHtml}</div>
    ${barrasHtml}
    <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-top:10px">${imagemComandante}
    <div class="cmd-atributos" style="flex:1;min-width:170px"><div class="cmd-atributos-cab"><b>Atributos do comandante</b><small>Soma de ${soldadosDoComandante.length} guerreiro${soldadosDoComandante.length === 1 ? '' : 's'} + equipamento</small></div><div class="cmd-atributos-grid">${atributosHtml}</div>
    <div class="linha"><span>Bônus do comandante para a tropa</span><b>+${Math.round(P.bonusComum * 100)}% de ataque</b></div>
    <div style="display:flex;align-items:center;gap:8px;margin-top:10px"><img src="${ART('emblema-' + c.emblema)}" alt="" style="width:40px"><span class="ajuda">A tropa dele usa este emblema no escudo.</span></div></div></div></div>`
    + secCab('Coleção de comandantes', 'Selecione um comandante que você já possui para usá-lo.', colecao.size + '/' + R.COMANDANTES.length)
    + `<div class="cmd-comandantes-grid">${comandantesHtml}</div>`
    + (trocaBloqueada ? '<div class="info">Conclua suas expedições e lutas antes de trocar de comandante.</div>' : '')
    + secCab('Equipamento', 'Quanto melhor equipado o comandante, mais forte fica a tropa.', 'Em breve')
    + `<div class="cmd-grid cmd-grid-5">${equipHtml}</div>`
    + `<div class="info">O equipamento cai em eventos e missões ou é comprado no mercado, e os itens que você produz servem para melhorá-lo.</div>`
    + secCab('Habilidades, poções e bônus', 'Espaços reservados; o sistema de habilidades e poções chega em breve.', 'Em breve')
    + `<div class="cmd-grid cmd-grid-4">${habPocaoHtml}</div>`
    + secCab('Tropa do comandante', 'Soldados que ele carrega com ele.', nSoldados + '/' + capacidade)
    + `<div class="ajuda cmd-tropa-legenda">Valor grande: atributo individual. Valor com +: quanto o guerreiro acrescenta ao total do comandante.</div>`
    + `<div class="cmd-tropa-grade">${tropaHtml}</div>`
    + `<div class="info">Escolha até ${capacidade} guerreiros do seu inventário para receber o bônus do comandante. Você tem ${E.soldados.length + (E.marchas || []).reduce((sum, march) => sum + (march.soldados || []).length, 0)}/${R.CAPACIDADE_INVENTARIO_CARTAS} cartas. Toque numa carta para colocá-la ou retirá-la da formação.${expeditionBusy ? ' Aguarde as expedições voltarem para trocar a formação.' : ''}</div>`
    + `<div class="cmd-formacao-lista">${rosterHtml}</div>`
    + `<div class="jan-acoes"><button type="button" class="mini-bt" id="cmd-ver-tropa">Abrir inventário completo</button></div>`
    + secCab('Raridade', 'Todo comandante começa comum.', 'Comum')
    + `<div class="info">As próximas raridades (incomum, super incomum, raro…) chegam em breve.</div>`;
}
function selecionarComandante(n) {
  const atual = cmd(E.comandante?.n), alvo = cmd(Number(n));
  if (!alvo || alvo.n === atual?.n || !(E.colecaoComandantes || []).includes(alvo.n)) return;
  const dueloSobreviva = (E.sobreviva?.etapa?.mapas || []).some(mapa => mapa.estado === 'luta');
  if ((E.marchas || []).length || E.cacada?.ativo || E.mapas?.fazenda || dueloSobreviva) {
    toast('Conclua suas expedições e lutas antes de trocar de comandante.');
    return;
  }
  confirmar('Mudar de comandante?', `Deseja usar <b>${esc(alvo.nome)}</b> no lugar de <b>${esc(atual?.nome || 'seu comandante atual')}</b>? A raridade, a energia, a tropa e o equipamento ficam com o comandante ativo.`, 'Mudar de comandante', async () => {
    if (await executarAcao('commander.select', { commanderN: alvo.n })) {
      atualizarHub(); desenharCena(); desenharAba();
      toast(`${alvo.nome} agora está em uso.`);
    }
  }, 'A troca não tem custo.', 'comandante-' + nn2(alvo.n) + '-est1');
}
async function alternarSoldadoComandante(id) {
  const cm = E.comandante, capacity = R.capacidadeComandantePorNivel(cm.raridade);
  const ids = [...(Array.isArray(cm.tropaIds) ? cm.tropaIds : E.soldados.slice(0, capacity).map(s => s.id))];
  const index = ids.indexOf(id);
  if (index >= 0) ids.splice(index, 1);
  else {
    if (ids.length >= capacity) return toast('A formação está completa. Retire um guerreiro antes de escolher outro.');
    ids.push(id);
  }
  if (await executarAcao('commander.set-troop', { soldierIds: ids })) {
    desenharCena(); atualizarHub(); desenharAba();
  }
}
async function atualizarDadosMercado() {
  mercadoErro = '';
  try { mercadoDados = (await apiRequest('/api/idlewar/market')).listings || []; }
  catch (error) { mercadoErro = error.message; }
}
/* ---------- Mapas (pedido do dono, 21/12/2026): mapa mundial e cada mapa em tela cheia, com zoom e arraste, sem mostrar borda ---------- */
// Visor reaproveitável: a imagem sempre cobre a tela inteira; arrastar, roda do mouse, dois dedos e botões + e −.
function visorMapa(alvo, imagem, alt, conteudo = '') {
  alvo.innerHTML = `<div class="vm-area"><div class="vm-caixa"><img src="${ART(imagem)}" alt="${esc(alt)}" draggable="false">${conteudo}</div></div>
    <div class="cc-zoom cc-zoom-flot"><button type="button" data-zoom="1.35" aria-label="Mais zoom">+</button><button type="button" data-zoom="0.74" aria-label="Menos zoom">−</button></div>`;
  const area = alvo.querySelector('.vm-area'), caixa = alvo.querySelector('.vm-caixa'), dedos = new Map();
  let zoom = 1, cx = .5, cy = .5, base = 1, moveu = 0, pinca = 0;
  const aplicar = () => {
    const W = area.clientWidth, H = area.clientHeight; if (!W || !H) return;
    base = Math.max(W / 1672, H / 941); const w = 1672 * base * zoom, h = 941 * base * zoom;
    cx = Math.min(1 - W / 2 / w, Math.max(W / 2 / w, cx)); cy = Math.min(1 - H / 2 / h, Math.max(H / 2 / h, cy));
    caixa.style.width = w + 'px'; caixa.style.height = h + 'px';
    caixa.style.transform = `translate(${W / 2 - cx * w}px, ${H / 2 - cy * h}px)`;
  };
  const ampliar = (fator, px = area.clientWidth / 2, py = area.clientHeight / 2) => {
    const w = 1672 * base * zoom, h = 941 * base * zoom, dx = px - area.clientWidth / 2, dy = py - area.clientHeight / 2, mx = cx + dx / w, my = cy + dy / h;
    zoom = Math.min(3, Math.max(1, zoom * fator)); cx = mx - dx / (1672 * base * zoom); cy = my - dy / (941 * base * zoom); aplicar();
  };
  area.addEventListener('wheel', ev => { ev.preventDefault(); const r = area.getBoundingClientRect(); ampliar(ev.deltaY < 0 ? 1.15 : 1 / 1.15, ev.clientX - r.left, ev.clientY - r.top); }, { passive: false });
  area.addEventListener('pointerdown', ev => { if (!dedos.size) moveu = 0; dedos.set(ev.pointerId, [ev.clientX, ev.clientY]); pinca = 0; });
  const mover = ev => {
    const antes = dedos.get(ev.pointerId); if (!antes) return;
    if (!area.isConnected) { soltarTudo(); return; }
    dedos.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (dedos.size === 1) { const dx = ev.clientX - antes[0], dy = ev.clientY - antes[1]; moveu += Math.abs(dx) + Math.abs(dy); cx -= dx / (1672 * base * zoom); cy -= dy / (941 * base * zoom); aplicar(); }
    else { const [a, b] = [...dedos.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = area.getBoundingClientRect(); moveu += 20;
      if (pinca) ampliar(d / pinca, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); pinca = d; }
  };
  const soltar = ev => { dedos.delete(ev.pointerId); pinca = 0; };
  const soltarTudo = () => { window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar); window.removeEventListener('pointercancel', soltar); window.removeEventListener('resize', aplicar); };
  // some com os ouvintes do visor anterior: só existe um visor por vez
  visorMapa.limpar?.(); visorMapa.limpar = soltarTudo;
  window.addEventListener('pointermove', mover); window.addEventListener('pointerup', soltar); window.addEventListener('pointercancel', soltar); window.addEventListener('resize', aplicar);
  area.addEventListener('click', ev => { if (moveu > 8) { ev.preventDefault(); ev.stopPropagation(); } }, true); // arrastar não conta como clique no pino
  alvo.querySelectorAll('[data-zoom]').forEach(b => b.onclick = () => ampliar(Number(b.dataset.zoom)));
  aplicar();
}
function telaMapas() {
  document.querySelector('.sombra.secao')?.remove();
  const pinos = R.MAPAS.map(m => m.n <= R.MAPAS_LIBERADOS
    ? `<button class="vm-pino" type="button" data-mapa="${m.n}" style="left:${m.x * 100}%;top:${m.y * 100}%"><i></i><span>${m.n}. ${esc(m.nome)}</span></button>`
    : `<button class="vm-pino fechado" type="button" data-breve="${m.n}" style="left:${m.x * 100}%;top:${m.y * 100}%" aria-label="Mapa ${m.n}, ${esc(m.nome)}, em breve"><i>🔒</i></button>`).join('');
  app.innerHTML = `<section class="tela vm-tela"><div class="vm" id="vm"></div>
    <div class="cc-flot cc-flot-tl"><button type="button" id="vm-voltar">← Voltar</button></div>
    <div class="cc-flot cc-flot-tr"><b>Mapas de Valdora</b><br>${R.MAPAS_LIBERADOS} de ${R.MAPAS.length} abertos</div></section>`;
  visorMapa($('#vm'), 'mapa-mundi-v1', 'Mapa mundial de Valdora', pinos);
  $('#vm-voltar').onclick = () => { visorMapa.limpar?.(); telaJogo(); };
  app.querySelectorAll('[data-mapa]').forEach(b => b.onclick = () => telaMapa(Number(b.dataset.mapa)));
  app.querySelectorAll('[data-breve]').forEach(b => b.onclick = () => { const m = R.MAPAS[Number(b.dataset.breve) - 1]; toast(`${m.n}. ${m.nome}: em breve.`); });
}
function telaMapa(n) {
  const m = R.MAPAS[n - 1]; if (!m || n > R.MAPAS_LIBERADOS) return telaMapas();
  app.innerHTML = `<section class="tela vm-tela"><div class="vm" id="vm"></div>
    <div class="cc-flot cc-flot-tl"><button type="button" id="vm-voltar">← Mapa mundial</button></div>
    <div class="cc-flot cc-flot-tr"><b>${m.n}. ${esc(m.nome)}</b><br>Dificuldade ${n} de ${R.MAPAS_LIBERADOS}</div>
    <div class="vm-farm" id="vm-farm"></div></section>`;
  const vm = $('#vm');
  visorMapa(vm, `mapa-dungeon-${nn2(n)}-v1`, m.nome);
  $('#vm-voltar').onclick = () => { pararFarmMapa(); telaMapas(); };
  const mats = R.MAPA_MATERIAIS[n], pode = R.podeFarmarMapa(n, E.material), C = R.PREMIOS_MAPA, pct = v => String(+(v * 100).toFixed(4)).replace('.', ',') + '%';
  const meus = R.MAPAS.filter(x => R.podeFarmarMapa(x.n, E.material)).map(x => x.n + '. ' + x.nome).join(', ');
  const progresso = E.mapas?.progresso?.[n] || { onda: 1, monstrosMortos: 0, chefesMortos: 0 };
  const sessao = E.mapas?.fazenda;
  $('#vm-farm').innerHTML = `<div class="vm-mats">${mats.map(id => `<span class="${id === E.material ? 'meu' : ''}"><img src="${ART(R.BRUTOS[id].icone)}" alt="">${R.BRUTOS[id].nome}</span>`).join('')}</div>
    <p>O farm grava progresso e recompensas no servidor. Monstros: GMC ${pct(C.gmc)} · Fragmento ${pct(C.fragmento)} · Ouro ${pct(C.ouro)} · ${esc(R.BRUTOS[E.material].nome)} ${pct(C.material)}. O chefe também tem fragmento garantido.</p>
    <p class="vm-progresso" id="vm-progresso">Onda ${progresso.onda || 1}/10 · ${progresso.monstrosMortos || 0} monstros · ${progresso.chefesMortos || 0} chefes derrotados${sessao?.mapIndex === n && sessao.pausada ? ` · Pausado: ${esc(sessao.motivo || 'retome quando a tropa estiver pronta')}` : ''}</p>
    <p>${pode ? '<b>Este mapa é da sua profissão.</b>' : `<b>Só para quem trabalha com ${mats.map(id => material(id).nome).join(' ou ')}.</b><br>Seus mapas: ${esc(meus)}.`}</p>
    <button class="bt" id="vm-farmar" type="button"${pode ? '' : ' disabled'}>⚔ ${pode ? 'Entrar no farm' : 'Não é o seu mapa'}</button>`;
  $('#vm-farmar').onclick = () => { if (pode) void entrarFarmMapa(vm.querySelector('.vm-caixa'), n); else toast('Esse mapa não é da sua profissão.'); };
}
/* ---------- Farm nos mapas: animação visual; progresso, combate e recompensas ficam no servidor ----------
   Pedido do dono, com duas imagens de referência de outro jogo (NÃO é pra copiar a Caçada nem o protótipo
   antigo): vários comandantes em tamanho visível andando pelo mapa (o mapa comporta até 10 ao mesmo tempo);
   os monstros vêm pra cima deles e duelam de verdade, um de FRENTE pro outro (nunca de costas), aplicando
   golpe de verdade (sem ficar com a espada abaixada); barra de vida E barra de escudo separadas em cima de
   cada um. A cena representa o combate do servidor, que grava progresso, ferimentos e recompensas. Monstro
   reaproveita a arte e os 10 tipos já aprovados da
   Caçada (R.CACADA_MONSTROS); comandante reaproveita a própria arte do comandante (ataque-dNN, já com golpe
   de espada nas 8 direções); nada de arte nova aqui.
   Direção (dir 1-8): MESMA fórmula já aprovada e usada na Caçada (cacadaAnimTick) — ângulo de quem olha pra
   câmera, d01 de frente, girando no sentido horário a cada 45°. Sem espelhar nunca: a arte já tem a direção
   certa desenhada (espelhar viraria a pose do avesso). */
let farmMapaAtivo = null;
function pararFarmMapa(encerrarServidor = true) {
  farmMapaAtivo?.parar(); farmMapaAtivo = null;
  if (encerrarServidor && E?.mapas?.fazenda) void executarAcao('map.farm.stop');
}
async function entrarFarmMapa(caixa, n) {
  if (await executarAcao('map.farm.start', { mapIndex: n })) iniciarFarmMapa(caixa, n);
}
function direcaoParaAlvo(dx, dy) {
  if (!dx && !dy) return 1;
  const ang = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
  return (Math.round(ang / 45) % 8) + 1;
}
function iniciarFarmMapa(caixa, n) {
  pararFarmMapa(false);
  $('#vm-farmar').remove();
  // Ondas (pedido do dono, 21/12/2026): onda 1 só o 1º tipo aprovado da Caçada, cada onda seguinte soma mais 1
  // tipo ao sorteio (onda 2 = 2 tipos, onda 3 = 3 tipos...) até a onda 10 com todos os 10 tipos misturados.
  // Cada lutador tem sua própria onda (sobe quando ele vence um monstro). Depois da onda 10, para de vir
  // monstro comum: só o chefe, sem fim — derrota um, vem outro (dono, 22/12/2026: "só fica o boss para ele
  // matar"). Cada mapa tem seu próprio dragão (dono, 22/12/2026: não é o Soberano — ver regras.js
  // CHEFES_MAPA e project-docs/IdleWar-Prompts-Chefes-Dragao.md); arte de cada um ainda não existe, cai
  // no placeholder de praxe até o dono gerar/aprovar.
  const ONDA_MAX = 10;
  const chefeDoMapa = R.CHEFES_MAPA[n];
  function sortMonstroOnda(onda) {
    const pool = R.CACADA_MONSTROS.slice(0, Math.min(onda, R.CACADA_MONSTROS.length));
    return pool[Math.floor(Math.random() * pool.length)];
  }
  // A arte dos monstros comuns tem oito direções e uma pose de ataque. Há artes de dragão para os três
  // primeiros mapas; os demais chefes reaproveitam uma direção/paleta já existente até receber arte própria.
  // Assim o mapa nunca aponta para um WebP inexistente e a lista de nomes dos chefes continua correta.
  function arteChefe(dir, pose = 'parado') {
    const prefixos = EXISTE
      ? [...new Set([chefeDoMapa.artPrefixo, 'chefe-01', 'chefe-02', 'chefe-03', 'chefe-soberano'])]
      : [...new Set([n <= 3 ? chefeDoMapa.artPrefixo : 'chefe-01', 'chefe-01', 'chefe-02', 'chefe-03'])];
    const poses = pose === 'poder' ? ['poder', 'fogo', 'atacando', 'parado'] : [pose, 'parado'];
    for (const prefixo of prefixos) for (const estado of poses) {
      const nome = `${prefixo}-d${nn2(dir)}-${estado}`;
      if (!EXISTE || EXISTE.has(nome)) return nome;
    }
    return 'card-atacar';
  }
  function arteMonstro(m, ataque = false) {
    const base = `monstro-${m.num}`;
    const preferida = ataque ? `${base}-ataque` : `${base}-d${nn2(m.dir)}`;
    if (!EXISTE || EXISTE.has(preferida)) return preferida;
    const reserva = `${base}-d01`;
    return EXISTE?.has(reserva) ? reserva : 'card-atacar';
  }
  function artAndar(m) { return ART(m.chefe ? arteChefe(m.dir) : arteMonstro(m)); }
  function artAtacar(m, especial = false) { return ART(m.chefe ? arteChefe(m.dir, especial ? 'poder' : 'atacando') : arteMonstro(m, true)); }
  function animarAtor(el, classe, duracao = 360) {
    if (!el) return;
    el.classList.remove(classe); void el.offsetWidth; el.classList.add(classe);
    setTimeout(() => el.classList.remove(classe), duracao);
  }
  // Defesa/Crítico/Bônus/Sorte/Resistência ligados na luta de verdade (dono, 21/12/2026, depois de
  // perguntar "todos os atributos dele estão sendo usado no jogo?"): calculado 1x aqui, igual à ficha
  // (desenharComandante), e usado tanto pro balão quanto pro próprio combate desta prévia.
  const cmAtual = E.comandante, capacidadeAtual = R.capacidadeComandantePorNivel(cmAtual.raridade);
  const idsTropaAtual = Array.isArray(cmAtual.tropaIds) ? cmAtual.tropaIds : E.soldados.slice(0, capacidadeAtual).map(s => s.id);
  const tropaSelAtual = new Set(idsTropaAtual);
  const soldadosAtuais = E.soldados.filter(s => tropaSelAtual.has(s.id) && s.ativo !== false);
  const atributosVoce = R.statsComandante(soldadosAtuais, cmAtual.equipamento || {});
  const taxasVoce = R.statsComandanteTaxas(soldadosAtuais);
  // PROVISÓRIO: valores só pra esta prévia visual ter uma luta de verdade; balanceamento real fica pra quando
  // o dono decidir o formato do farm (ver Bíblia). Vida do monstro cresce com a dificuldade do mapa e a onda.
  const semEstrelas = R.statsComandante(soldadosAtuais.map(s => ({ ...s, estrelas: 0 })), cmAtual.equipamento || {});
  const escala = chave => semEstrelas[chave] ? atributosVoce[chave] / semEstrelas[chave] : 1;
  const vidaCmdMax = Math.round(100 * escala('vida')), escudoCmdMax = 60;
  // Dono (21/12/2026): depois de testar a vida triplicada (0.09.7), achou que "exagerou... tá demorando
  // muito" — baixado pra 2x o valor original (ponto médio entre o original e o triplicado).
  const vidaMonMaxOnda = (onda) => Math.round((60 + (n - 1) * 18 + (onda - 1) * 6) * 2);
  // PROVISÓRIO: vida do chefe ainda não tem número decidido pelo dono — por ora, 6x a vida de um monstro
  // comum da onda 10 deste mapa, só pra ele durar mais que um monstro comum num duelo 1x1.
  const vidaChefeMax = Math.round(vidaMonMaxOnda(ONDA_MAX) * 6);
  const GOLPES_CMD = ['Investida', 'Corte Selvagem', 'Golpe Giratório', 'Lançada', 'Guarda e Resposta'];
  const sorteiaGolpe = () => GOLPES_CMD[Math.floor(Math.random() * GOLPES_CMD.length)];
  // Chance-base de crítico dos monstros desta prévia (eles não têm ficha própria com Crítico de verdade,
  // então usamos um valor fixo pra sua Resistência ter o que reduzir — mesmo espírito do motor da Caçada).
  const MONSTRO_CRITICO_BASE = 15;
  let parado = false, timers = [];
  const depois = (fn, ms) => { const t = setTimeout(() => { if (!parado) fn(); }, ms); timers.push(t); return t; };
  const intervalo = (fn, ms) => { const t = setInterval(() => { if (parado) clearInterval(t); else fn(); }, ms); timers.push(t); return t; };

  function flutua(alvo, texto, cls) {
    const d = document.createElement('div'); d.className = cls; d.textContent = texto; alvo.appendChild(d);
    setTimeout(() => d.remove(), 1200);
  }
  function centelha(alvo) {
    const c = document.createElement('div'); c.className = 'fm-centelha';
    for (let i = 0; i < 8; i++) { const s = document.createElement('i'); const ang = Math.random() * Math.PI * 2, dist = 18 + Math.random() * 22;
      s.style.left = '50%'; s.style.top = '35%'; s.style.setProperty('--dx', Math.cos(ang) * dist + 'px'); s.style.setProperty('--dy', Math.sin(ang) * dist + 'px'); c.appendChild(s); }
    alvo.appendChild(c); setTimeout(() => c.remove(), 550);
  }
  function mover(el, x, y) { el.style.left = x + '%'; el.style.top = y + '%'; }
  function golpeiaAnim(el) { el.classList.remove('fm-golpeando'); void el.offsetWidth; el.classList.add('fm-golpeando'); }

  // Painel no canto superior direito (pedido do dono, 21/12/2026): só a SUA onda e o SEU inventário desta
  // sessão de farm — nunca a onda/inventário de outro comandante (bot) na mesma tela.
  const elPainel = document.createElement('div'); elPainel.className = 'fm-painel';
  $('.vm-tela')?.appendChild(elPainel);
  function progressoMapa() { return E.mapas?.progresso?.[n] || { onda: 1, monstrosMortos: 0, chefesMortos: 0, recompensas: {} }; }
  function atualizaPainelOnda() {
    const p = progressoMapa(), linhaOnda = elPainel.querySelector('.fm-painel-onda');
    if (linhaOnda) linhaOnda.textContent = `Progresso salvo · Onda ${p.onda || 1}/10`;
    else renderPainel();
  }
  function renderPainel() {
    elPainel.innerHTML = `
      <div class="fm-painel-onda">Progresso salvo · Onda ${progressoMapa().onda || 1}/10</div>
      <div class="fm-painel-titulo">Progresso deste mapa</div>
      <div class="fm-painel-itens"></div>
      <div class="fm-painel-moedas"></div>`;
    atualizaPainelInventario();
  }
  function atualizaPainelInventario() {
    const elItens = elPainel.querySelector('.fm-painel-itens'), elMoedas = elPainel.querySelector('.fm-painel-moedas');
    if (!elItens || !elMoedas) return;
    const p = progressoMapa(), linhas = Object.entries(p.recompensas || {}).filter(([, q]) => q > 0);
    elItens.innerHTML = linhas.length
      ? linhas.map(([id, q]) => { const f = R.FRAGMENTOS.find(x => x.id === id) || (id === R.FRAGMENTO_OVO.id ? R.FRAGMENTO_OVO : null) || Object.values(R.BRUTOS).find(b => b.id === id); return `<div>${esc(f ? f.nome : id)}: ${q}</div>`; }).join('')
      : '<div class="fm-painel-vazio">Nenhuma recompensa ainda</div>';
    elMoedas.innerHTML = `<div>Monstros: ${p.monstrosMortos || 0}</div><div>Chefes: ${p.chefesMortos || 0}</div><div>GMC atual: ${fmtQuantidade(E.bens.gmc || 0)}</div>`;
  }
  renderPainel();

  const todos = [];
  // Um "lutador" = um comandante andando e duelando com seus monstros. A versão com 9 bots de teste
  // (0.09.2 a 0.09.8) foi trocada pra só você sozinho, a pedido do dono (21/12/2026): bem mais leve,
  // principalmente no celular, e sem nomes se sobrepondo na tela. A função continua genérica (factory)
  // caso o dono peça bots de volta no futuro.
  function criarLutador({ eu, nome, cNum, zonaX, zonaY, x, y }) {
    const idSuf = 'fm' + todos.length;
    caixa.insertAdjacentHTML('beforeend', `
      <div class="fm-ator fm-andando" id="c-${idSuf}" style="left:${x}%;top:${y}%">
        <div class="fm-nome">${esc(nome)}</div>
        <div class="fm-barras"><div class="fm-barra fm-vida"><i id="v-${idSuf}" style="width:100%"></i></div><div class="fm-barra fm-escudo"><i id="s-${idSuf}" style="width:100%"></i></div></div>
        <img id="i-${idSuf}" src="${ART(arteComandanteDirecional(cNum, 1))}" alt="">
      </div>`);
    const el = caixa.querySelector('#c-' + idSuf), img = caixa.querySelector('#i-' + idSuf);
    const barraVida = caixa.querySelector('#v-' + idSuf), barraEscudo = caixa.querySelector('#s-' + idSuf);
    const lut = { eu, nome, cNum, zonaX, zonaY, el, img, barraVida, barraEscudo, x, y, vida: vidaCmdMax, escudo: escudoCmdMax, dir: 1, engajado: false, monstros: [], alvo: null, onda: Math.max(1, progressoMapa().onda || 1), chefeAvisado: false };
    if (eu) atualizaPainelOnda(lut.onda);
    todos.push(lut);

    // Ficha do comandante ao tocar nele (pedido do dono, 21/12/2026: "quando eu clicar no comandante...
    // apareceu as informações dele"): mesmos atributos totais (tropa + equipamento) da ficha dele fora
    // dos mapas (desenharComandante), num balão simples perto dele, mais a onda/vida/escudo desta sessão.
    let elFicha = null, fecharAoClicarFora = null;
    if (eu) {
      elFicha = document.createElement('div'); elFicha.className = 'fm-ficha oculta';
      $('.vm-tela')?.appendChild(elFicha);
      el.classList.add('fm-clicavel');
      el.title = 'Toque para ver a ficha do comandante';
      const fecharFicha = () => { elFicha.classList.add('oculta'); document.removeEventListener('click', fecharAoClicarFora); };
      fecharAoClicarFora = (e) => { if (!elFicha.contains(e.target) && e.target !== el && !el.contains(e.target)) fecharFicha(); };
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const cm = E.comandante, c = cmd(cm.n) || {};
        const estrelasHtml = Array.from({ length: P.comandanteEstrelasMax }, (_, i) =>
          `<span class="cmd-estrela${i < cm.estrelas ? ' cheia' : ''}">★</span>`).join('');
        const statsHtml = CC_STAT_ORDEM.map(k => `<div class="fm-ficha-stat"><span><i>${CC_ICONES[k]}</i>${k === 'vida' ? 'Energia máxima' : CC_STAT_NOME[k]}</span><b>${Math.round(atributosVoce[k] || 0)}</b></div>`).join('');
        elFicha.innerHTML = `
          <button class="fm-ficha-fechar" type="button" aria-label="Fechar">×</button>
          <div class="fm-ficha-topo"><img src="${ART('comandante-' + lut.cNum + '-est1')}" alt="">
            <div><b>${esc(c.nome || lut.nome)}</b><small>${esc(R.TIPO_NOME[c.tipo] || '')} · ${esc(R.RARIDADES[cm.raridade] || '')}</small>
            <div class="cmd-estrelas">${estrelasHtml}</div></div></div>
          <div class="fm-ficha-onda">Onda ${lut.onda} / ${ONDA_MAX} nesta sessão de farm</div>
          <div class="fm-ficha-vidas"><span>Energia: <b>${Math.ceil(lut.vida)}/${vidaCmdMax}</b></span><span>Escudo: <b>${Math.ceil(lut.escudo)}/${escudoCmdMax}</b></span></div>
          <div class="fm-ficha-stats">${statsHtml}</div>
          <p class="fm-ficha-ajuda">Atributos totais da tropa + equipamento dele, os mesmos da ficha do Comandante fora dos mapas.</p>`;
        elFicha.querySelector('.fm-ficha-fechar').onclick = fecharFicha;
        // mede o tamanho real do balão (varia com a tela) antes de posicionar, pra nunca estourar
        // pra fora da viewport (celular tem bem menos altura livre que desktop).
        elFicha.style.left = '-9999px'; elFicha.style.top = '0px';
        elFicha.classList.remove('oculta');
        const r = el.getBoundingClientRect(), popRect = elFicha.getBoundingClientRect();
        const popW = popRect.width, popH = popRect.height;
        let left = Math.min(Math.max(10, r.left + r.width / 2 - popW / 2), window.innerWidth - popW - 10);
        let top = r.top - popH - 14;
        if (top < 56) top = Math.min(r.bottom + 14, window.innerHeight - popH - 10);
        top = Math.max(56, Math.min(top, window.innerHeight - popH - 10));
        elFicha.style.left = left + 'px'; elFicha.style.top = top + 'px';
        setTimeout(() => document.addEventListener('click', fecharAoClicarFora), 0);
      });
    }

    function andar() {
      if (parado || lut.engajado) return;
      const ang = Math.random() * Math.PI * 2, raio = 5 + Math.random() * 7;
      let nx = lut.x + Math.cos(ang) * raio, ny = lut.y + Math.sin(ang) * raio * 0.55;
      nx = Math.max(lut.zonaX[0], Math.min(lut.zonaX[1], nx)); ny = Math.max(lut.zonaY[0], Math.min(lut.zonaY[1], ny));
      const dx = nx - lut.x, dy = ny - lut.y;
      lut.dir = direcaoParaAlvo(dx, dy);
      img.src = ART(arteComandanteDirecional(lut.cNum, lut.dir)); // pose direcional disponível ou retrato do novo comandante
      el.classList.add('fm-andando');
      lut.x = nx; lut.y = ny; mover(el, nx, ny);
    }
    andar();
    const cicloAndar = intervalo(andar, 1800 + Math.random() * 800);

    // Pedido do dono (21/12/2026): onda sempre começa em 1 pra todo mundo, sobe a dificuldade e a
    // QUANTIDADE de monstros simultâneos indo pra cima do comandante conforme a onda avança.
    const capOnda = (onda) => Math.min(4, 1 + Math.floor((onda - 1) / 3)); // 1-3:1, 4-6:2, 7-9:3, 10:4
    const PARADA_DUELO = 9; // ficam lado a lado nessa distância, nunca em cima um do outro
    // Dono (21/12/2026): "os monstros estão atropelando... passando um por cima do outro" — cada monstro
    // ganha sua própria posição-alvo ao redor do comandante (um "slot" em 4 direções diagonais), pra nunca
    // mais de um mirar exatamente o mesmo ponto e se empilharem em cima do comandante ou um do outro.
    const SLOTS_ANGULO = [Math.PI / 4, 3 * Math.PI / 4, 5 * Math.PI / 4, 7 * Math.PI / 4];
    function proximoSlotLivre() {
      const usados = new Set(lut.monstros.map(m => m.slot));
      for (let i = 0; i < SLOTS_ANGULO.length; i++) if (!usados.has(i)) return i;
      return 0;
    }
    function tentarInvocarMonstro() {
      const ehOndaChefe = lut.onda >= ONDA_MAX;
      if (parado || lut.monstros.length >= (ehOndaChefe ? 1 : capOnda(lut.onda))) return;
      const subSuf = idSuf + '-' + (lut.monstros.length + Math.floor(Math.random() * 9999));
      const ang = Math.random() * Math.PI * 2;
      // sem folga pra fora da zona: o monstro nunca nasce em cima de um obstáculo da borda da clareira
      const x = Math.max(lut.zonaX[0], Math.min(lut.zonaX[1], lut.x + Math.cos(ang) * 16));
      const y = Math.max(lut.zonaY[0], Math.min(lut.zonaY[1], lut.y + Math.sin(ang) * 10));
      const tipo = ehOndaChefe ? { nome: chefeDoMapa.nome } : sortMonstroOnda(lut.onda);
      const num = ehOndaChefe ? null : nn2(tipo.n);
      const vidaMax = ehOndaChefe ? vidaChefeMax : vidaMonMaxOnda(lut.onda);
      const dirInicial = direcaoParaAlvo(lut.x - x, lut.y - y);
      const artInicial = ehOndaChefe ? ART(arteChefe(dirInicial)) : ART(arteMonstro({ num, dir: dirInicial }));
      caixa.insertAdjacentHTML('beforeend', `
        <div class="fm-ator${ehOndaChefe ? ' fm-chefe' : ''}" id="m-${subSuf}" style="left:${x}%;top:${y}%">
          <div class="fm-nome">${esc(tipo.nome)}</div>
          <div class="fm-barras"><div class="fm-barra fm-vida"><i id="mv-${subSuf}" style="width:100%"></i></div></div>
          <img id="mi-${subSuf}" src="${artInicial}" alt="">
        </div>`);
      const elm = caixa.querySelector('#m-' + subSuf);
      const m = { el: elm, img: caixa.querySelector('#mi-' + subSuf), barraVida: caixa.querySelector('#mv-' + subSuf), x, y, dir: 1, tipo, num, chefe: ehOndaChefe, vidaMax, vida: vidaMax, chegou: false, slot: proximoSlotLivre() };
      lut.monstros.push(m);
      perseguirMonstro(m);
    }
    const cicloInvocar = intervalo(tentarInvocarMonstro, 2600 + Math.random() * 1600);
    depois(tentarInvocarMonstro, 800 + Math.random() * 2500);

    function perseguirMonstro(m) {
      if (parado || !lut.monstros.includes(m)) return;
      const angSlot = SLOTS_ANGULO[m.slot] || 0;
      const alvoX = lut.x + Math.cos(angSlot) * PARADA_DUELO, alvoY = lut.y + Math.sin(angSlot) * PARADA_DUELO * 0.55;
      const dx = alvoX - m.x, dy = alvoY - m.y, d = Math.hypot(dx, dy);
      if (d <= 1.5) {
        m.chegou = true; m.el.classList.remove('fm-andando'); m.dir = direcaoParaAlvo(lut.x - m.x, lut.y - m.y);
        if (m !== lut.alvo) m.img.src = artAndar(m);
        escolherAlvo(); return;
      }
      m.el.classList.add('fm-andando');
      const passo = Math.min(d, Math.max(3, d * 0.35)), dist = d || 1;
      m.x += (dx / dist) * passo; m.y += (dy / dist) * passo;
      m.dir = direcaoParaAlvo(lut.x - m.x, lut.y - m.y); // monstro sempre de frente pra quem ele tá caçando
      if (m !== lut.alvo) m.img.src = artAndar(m);
      mover(m.el, m.x, m.y);
      depois(() => perseguirMonstro(m), 650);
    }

    function escolherAlvo() {
      if (parado || lut.engajado) return;
      const m = lut.monstros.find(mm => mm.chegou);
      if (!m) return;
      iniciarDuelo(m);
    }
    function iniciarDuelo(m) {
      lut.engajado = true; lut.alvo = m; el.classList.remove('fm-andando');
      m.el.classList.remove('fm-andando');
      lut.dir = direcaoParaAlvo(m.x - lut.x, m.y - lut.y); // você vira de frente pro monstro
      m.dir = direcaoParaAlvo(lut.x - m.x, lut.y - m.y);   // e o monstro de frente pra você: duelo real, não de costas
      img.src = ART(arteComandanteDirecional(lut.cNum, lut.dir));
      m.img.src = artAndar(m);
      trocaGolpe();
    }
    function trocaGolpe() {
      if (parado || !lut.alvo) return;
      const m = lut.alvo;
      animarAtor(m.el, 'fm-defendendo', 360);
      golpeiaAnim(el); centelha(el); flutua(el, sorteiaGolpe(), 'fm-golpe');
      // Defesa/Crítico/Bônus/Resistência ligados aqui (dono, 21/12/2026) — mesma lógica do motor de luta
      // da Caçada (regras.js: sobrevivaBatalha), adaptada pro duelo 1x1 desta prévia visual.
      const bonusDano = lut.eu ? (taxasVoce.bonus || 0) : 0;
      const criticoVoce = lut.eu ? (taxasVoce.critico || 0) : 0;
      const resistenciaVoce = lut.eu ? (taxasVoce.resistencia || 0) : 0;
      const defesaVoce = lut.eu ? (atributosVoce.defesa || 0) : 0;
      let danoCmd = Math.round((8 + Math.floor(Math.random() * 10)) * (1 + bonusDano / 100) * (lut.eu ? escala('ataque') : 1));
      const critouVoce = Math.random() * 100 < criticoVoce;
      if (critouVoce) danoCmd = Math.round(danoCmd * R.PROVISORIO.golpeCriticoMultiplicador);
      m.vida = Math.max(0, m.vida - danoCmd);
      animarAtor(m.el, 'fm-atingido', 340);
      flutua(m.el, (critouVoce ? 'Crítico! −' : '−') + danoCmd, critouVoce ? 'fm-dano fm-critico' : 'fm-dano');
      m.barraVida.style.width = Math.max(0, m.vida / m.vidaMax * 100) + '%';
      if (m.vida <= 0) return depois(venceuMonstro, 500);
      depois(() => {
        if (parado || !lut.alvo) return;
        const m2 = lut.alvo;
        m2.golpes = (m2.golpes || 0) + 1;
        const especial = !!m2.chefe && m2.golpes % 3 === 0;
        m2.img.src = artAtacar(m2, especial);
        animarAtor(m2.el, especial ? 'fm-poder' : 'fm-golpeando', especial ? 680 : 360);
        animarAtor(el, 'fm-defendendo', 720);
        if (!especial) golpeiaAnim(m2.el);
        centelha(m2.el); flutua(m2.el, esc(m2.tipo.nome), 'fm-golpe');
        const vidaAntesDoGolpe = lut.vida;
        let danoMon = 5 + Math.floor(Math.random() * 9);
        const chanceCriticoMonstro = Math.max(0, MONSTRO_CRITICO_BASE - resistenciaVoce / 2);
        const critouMonstro = Math.random() * 100 < chanceCriticoMonstro;
        if (critouMonstro) danoMon = Math.round(danoMon * R.PROVISORIO.golpeCriticoMultiplicador);
        danoMon = Math.max(1, Math.round(danoMon * 100 / (100 + defesaVoce)));
        const rotuloDano = v => (critouMonstro ? 'Crítico! −' : '−') + v;
        if (lut.escudo > 0) { const abs = Math.min(lut.escudo, danoMon); lut.escudo -= abs; flutua(el, rotuloDano(abs), 'fm-dano fm-escudo-dano' + (critouMonstro ? ' fm-critico' : ''));
          if (danoMon > abs) { lut.vida = Math.max(0, lut.vida - (danoMon - abs)); flutua(el, rotuloDano(danoMon - abs), 'fm-dano' + (critouMonstro ? ' fm-critico' : '')); } }
        else { lut.vida = Math.max(0, lut.vida - danoMon); flutua(el, rotuloDano(danoMon), 'fm-dano' + (critouMonstro ? ' fm-critico' : '')); }
        barraVida.style.width = Math.max(0, lut.vida / vidaCmdMax * 100) + '%';
        barraEscudo.style.width = Math.max(0, lut.escudo / escudoCmdMax * 100) + '%';
        animarAtor(el, lut.vida < vidaAntesDoGolpe ? 'fm-atingido' : 'fm-bloqueio', 360);
        depois(() => { if (!parado && lut.alvo) lut.alvo.img.src = artAndar(lut.alvo); }, especial ? 680 : 380);
        if (lut.vida <= 0) return depois(caiu, 500);
        depois(trocaGolpe, 950);
      }, 950);
    }
    function venceuMonstro() {
      const m = lut.alvo, nomeDerrotado = m?.tipo.nome || '';
      lut.monstros = lut.monstros.filter(mm => mm !== m);
      m?.el.remove(); lut.alvo = null; lut.engajado = false;
      if (lut.eu) atualizaPainelInventario();
      if (m?.chefe && lut.eu) toast(`${chefeDoMapa.nome} derrotado! O resultado e a recompensa são confirmados pelo servidor.`);
      else if (lut.eu) toast(`${nomeDerrotado} derrotado! O servidor confirma o progresso do mapa.`);
      depois(escolherAlvo, 50);
    }
    function caiu() {
      if (lut.eu) toast('Você caiu — sem penalidade nesta prévia. Voltando ao normal.');
      lut.vida = vidaCmdMax; lut.escudo = escudoCmdMax;
      barraVida.style.width = '100%'; barraEscudo.style.width = '100%';
      lut.monstros.forEach(mm => mm.el.remove()); lut.monstros = []; lut.alvo = null; lut.engajado = false;
      depois(tentarInvocarMonstro, 50);
    }
    return { el, parar() { el.remove(); lut.monstros.forEach(mm => mm.el.remove()); elFicha?.remove(); if (fecharAoClicarFora) document.removeEventListener('click', fecharAoClicarFora); } };
  }

  // Clareira livre de cada mapa (dono, 21/12/2026: "eles estão subindo na árvore, atravessando as coisas... eu
  // quero que eles tenham obstáculo"): conferida a dedo em cada uma das 10 artes — cada mapa tem uma estrutura
  // grande (árvore, torre, ruína, ponte, cristal, estátua, portal...) perto de um canto/borda, e um chão livre
  // (grama/terra/pedra) no meio. Os números abaixo são a área livre, em % da imagem, que fica de fora dessa
  // estrutura e das bordas de mato/rocha/água; evita que o comandante ou o monstro atravessem por cima delas.
  const ZONAS_MAPA = {
    1: [12, 84, 48, 90],  // floresta: árvore grande no canto superior direito
    2: [12, 86, 42, 90],  // castelo em ruínas: torre no canto superior direito
    3: [18, 86, 20, 88],  // pântano: água e raízes nas bordas, árvore de lanternas no canto superior esquerdo
    4: [10, 84, 46, 92],  // deserto: relógio de sol em ruínas no canto superior direito
    5: [8, 92, 34, 92],   // gelo: ponte e desfiladeiro no topo central
    6: [8, 92, 30, 92],   // caverna de cristal: cristal grande no topo central
    7: [8, 84, 42, 92],   // vulcão: ferraria em ruínas no canto superior direito
    8: [12, 80, 46, 92],  // costa: estátua de Poseidon e colunas no canto superior direito
    9: [8, 84, 40, 92],   // terras mortas: mausoléu no canto superior direito
    10: [14, 86, 36, 86], // ilhas arcanas: portal no canto superior direito, vazio nas bordas (ilha flutuante)
  };
  function zonaDoMapa(num) { const z = ZONAS_MAPA[num] || [16, 84, 40, 88]; return { x: [z[0], z[1]], y: [z[2], z[3]] }; }
  const clareira = zonaDoMapa(n);
  // Dono (21/12/2026): testar a prévia só com você, sem os 9 bots — mais leve (bem menos elementos
  // animados na tela, principalmente no celular) e sem a poluição visual de nomes se sobrepondo.
  // Você: dentro da clareira livre do mapa, mas ainda perto do centro da tela, pra continuar visível numa tela
  // estreita (celular em pé mostra uma fatia bem mais estreita do mapa do que o desktop, por causa do "cover"
  // do visor).
  const ZONA_VOCE = {
    x: [Math.max(clareira.x[0], 38), Math.min(clareira.x[1], 62)],
    y: [Math.max(clareira.y[0], 45), Math.min(clareira.y[1], 78)],
  };
  if (ZONA_VOCE.x[0] > ZONA_VOCE.x[1]) ZONA_VOCE.x = [...clareira.x];
  if (ZONA_VOCE.y[0] > ZONA_VOCE.y[1]) ZONA_VOCE.y = [...clareira.y];
  const lutadores = [];
  const cNumVoce = nn2((E.comandante && cmd(E.comandante.n).n) || 1);
  lutadores.push(criarLutador({ eu: true, nome: 'Você', cNum: cNumVoce, zonaX: ZONA_VOCE.x, zonaY: ZONA_VOCE.y, x: 50, y: 60 }));

  $('#vm-farm').innerHTML = `<p><b>Farm do mapa ativo</b> — o servidor simula um combate a cada ${R.PROVISORIO.farmMapaIntervaloMs / 1000}s e grava ondas, chefes, ferimentos e recompensas. A animação é uma representação visual; os golpes que ela mostra não são o registro individual da batalha.</p>`;
  const elSair = document.createElement('div'); elSair.className = 'fm-toque';
  elSair.innerHTML = `<button class="bt fm-sair" type="button">Sair do farm</button>`;
  $('.vm-tela')?.appendChild(elSair);
  elSair.querySelector('button').onclick = () => pararFarmMapa();
  farmMapaAtivo = {
    atualizar() { const p = progressoMapa(); for (const lut of lutadores) if (lut.eu && !lut.engajado) lut.onda = Math.max(1, p.onda || 1); atualizaPainelOnda(); atualizaPainelInventario(); const status = $('#vm-progresso'); if (status) status.textContent = `Onda ${p.onda || 1}/10 · ${p.monstrosMortos || 0} monstros · ${p.chefesMortos || 0} chefes derrotados${E.mapas?.fazenda?.pausada ? ` · Pausado: ${esc(E.mapas.fazenda.motivo || 'retome quando a tropa estiver pronta')}` : ''}`; },
    parar() {
      parado = true; timers.forEach(clearTimeout); timers.forEach(clearInterval);
      lutadores.forEach(l => l.parar()); elSair.remove(); elPainel.remove();
      $('#vm-farm').innerHTML = `<button class="bt" id="vm-farmar" type="button">⚔ Entrar no farm</button>`;
      const btn = $('#vm-farmar'); if (btn) btn.onclick = () => void entrarFarmMapa(caixa, n);
    }
  };
}
// Produção = oficina (pedido do dono, 21/12/2026): escolhe o item, põe o material bruto na máquina e clica em Concluir.
let oficinaItem = '', oficinaQtd = 1;
function desenharOficina() {
  const m = material(E.material), bruto = R.BRUTOS[m.id], tem = Math.floor(E.bens[bruto.id] || 0);
  if (!m.produtos.some(([id]) => id === oficinaItem)) { oficinaItem = m.produtos[0][0]; oficinaQtd = 1; }
  const p = R.PRODUTOS[oficinaItem], custo = R.CUSTO_OFICINA[p.id], gasto = custo * oficinaQtd, falta = gasto - tem;
  return secCab('Oficina', `Você trabalha com <b>${m.nome}</b>. Farme ${bruto.nome} nos mapas e transforme no item que quiser.`, 'Nível 1')
    + `<div class="caixa-sec ofi-bruto"><img src="${ART(bruto.icone)}" alt=""><div><b>${bruto.nome}</b><small>Você tem</small></div><strong id="ofi-tem">${tem}</strong><button class="bt sec" id="ofi-farmar" type="button">Farmar na Caçada</button></div>
    <div class="caixa-sec"><span class="rot-sec">1. Escolha o item</span><div class="ofi-itens">${m.produtos.map(([id, nome]) => `<button type="button" class="ofi-item${id === p.id ? ' sel' : ''}" data-ofi="${id}" aria-pressed="${id === p.id}"><img src="${ART(R.PRODUTOS[id].icone)}" alt=""><b>${nome}</b><small>Gasta ${R.CUSTO_OFICINA[id]}</small></button>`).join('')}</div></div>
    <div class="caixa-sec"><span class="rot-sec">2. Coloque na máquina</span>
      <div class="ofi-maquina"><div class="ofi-lado"><img src="${ART(bruto.icone)}" alt=""><b>${gasto}</b><small>${bruto.nome}</small></div><span class="ofi-engrenagem" aria-hidden="true">⚙️</span><div class="ofi-lado"><img src="${ART(p.icone)}" alt=""><b>${oficinaQtd}</b><small>${p.nome}</small></div></div>
      <div class="ofi-acoes"><button class="bt sec" type="button" data-ofi-qtd="-1" aria-label="Menos um" ${oficinaQtd <= 1 ? 'disabled' : ''}>−</button><b>${oficinaQtd}</b><button class="bt sec" type="button" data-ofi-qtd="1" aria-label="Mais um" ${oficinaQtd >= R.OFICINA_MAXIMO ? 'disabled' : ''}>+</button><button class="bt sec" type="button" data-ofi-qtd="max">Máximo</button><button class="bt" id="ofi-concluir" type="button" ${falta > 0 ? 'disabled' : ''}>Concluir</button></div>
      ${falta > 0 ? `<p class="ajuda inv-falta">Faltam ${falta} de ${bruto.nome}.</p>` : `<p class="ajuda">O item sai na hora e vai para o seu inventário.</p>`}</div>`;
}
function ligarOficina() {
  const el = $('#conteudo');
  el.querySelectorAll('[data-ofi]').forEach(b => b.onclick = () => { oficinaItem = b.dataset.ofi; oficinaQtd = 1; desenharAba(); });
  el.querySelectorAll('[data-ofi-qtd]').forEach(b => b.onclick = () => {
    const possivel = Math.floor((E.bens[R.BRUTOS[E.material].id] || 0) / R.CUSTO_OFICINA[oficinaItem]);
    const n = b.dataset.ofiQtd === 'max' ? possivel : oficinaQtd + Number(b.dataset.ofiQtd);
    oficinaQtd = Math.max(1, Math.min(R.OFICINA_MAXIMO, n)); desenharAba();
  });
  $('#ofi-farmar', el).onclick = () => { document.querySelector('.sombra.secao')?.remove(); abrirSecao('cacada'); };
  $('#ofi-concluir', el).onclick = async () => {
    const item = R.PRODUTOS[oficinaItem], n = oficinaQtd;
    if (await executarAcao('workshop.craft', { productId: item.id, quantity: n })) { oficinaQtd = 1; toast(`Pronto: ${n} ${item.nome} no inventário.`); }
    if (aba === 'fortaleza') desenharAba();
  };
}
// Inventário (pedido do dono, 21/12/2026). Com a bolsa cheia, tipo de item novo não entra (o servidor decide). Quem já
// tinha mais tipos do que espaços antes da regra não perde nada: o excedente aparece em "Fora da bolsa".
const textoCusto = c => `${c.ouro} Ouro + ${c.diamante} diamantes`;
function desenharInventario() {
  const I = R.INVENTARIO, total = R.espacosInventario(E), itens = R.itensInventario(E.bens), dentro = itens.slice(0, total), fora = itens.slice(total);
  const custo = R.custoEspacos(total), falta = custo ? [['ouro', 'Ouro'], ['diamante', 'diamantes']].filter(([k]) => (E.bens[k] || 0) < custo[k]).map(([k, n]) => fmtQuantidade(custo[k] - (E.bens[k] || 0)) + ' ' + n) : [];
  const espaco = i => i ? `<div class="inv-espaco"><img src="${ART(i.icone)}" alt=""><b>${fmtQuantidade(i.quantidade)}</b><span>${esc(i.nome)}</span></div>` : '<div class="inv-espaco vazio"><span>Vazio</span></div>';
  return `<div class="inv-bolsas">${Array.from({ length: I.bolsasMaximo }, (_, n) => n === 0
      ? `<div class="inv-bolsa sel"><b>🎒 Bolsa 1</b><small>${dentro.length}/${total}</small></div>`
      : `<div class="inv-bolsa"><b>🔒 Bolsa ${n + 1}</b><small>Prêmio · em breve</small></div>`).join('')}</div>
    ${itens.length >= total ? '<div class="info alerta"><b>Bolsa cheia.</b> Itens novos não entram até você liberar um espaço ou aumentar a bolsa. Os que já estão nela continuam somando.</div>' : ''}
    <div class="caixa-sec"><div class="inv-grade">${Array.from({ length: total }, (_, n) => espaco(dentro[n])).join('')}</div></div>
    ${fora.length ? `<div class="caixa-sec"><span class="rot-sec">Fora da bolsa</span><p class="ajuda" style="margin:0 0 8px">Você já tinha estes itens antes do limite. Eles continuam seus.</p><div class="inv-grade">${fora.map(espaco).join('')}</div></div>` : ''}
    <div class="caixa-sec inv-evoluir"><div><b>Aumentar a Bolsa 1</b><p class="ajuda">${custo ? `De ${total} para ${total + I.espacosPorCompra} espaços. O preço sobe a cada compra, até ${I.espacosMaximo} espaços.` : `Sua bolsa já tem o máximo de ${I.espacosMaximo} espaços.`}</p>${falta.length ? `<p class="ajuda inv-falta">Faltam ${falta.join(' e ')}.${(E.bens.diamante || 0) < custo.diamante ? ' Diamantes estão à venda na Loja.' : ''}</p>` : ''}</div>
      ${custo ? `<button class="bt" id="inv-comprar" type="button" ${falta.length ? 'disabled' : ''}>+${I.espacosPorCompra} espaços · ${textoCusto(custo)}</button>` : ''}</div>
    <div class="info"><b>Bolsas 2 a ${I.bolsasMaximo}</b><br>São raras: serão ganhas em torneios e eventos. <b>Em breve.</b></div>`;
}
function ligarInventario() {
  $('#inv-comprar')?.addEventListener('click', () => {
    const espacos = R.espacosInventario(E), custo = R.custoEspacos(espacos); if (!custo) return;
    confirmar('Aumentar a bolsa', `Comprar <b>+${R.INVENTARIO.espacosPorCompra} espaços</b> por <b>${textoCusto(custo)}</b>?<br>Sua bolsa vai de ${espacos} para <b>${espacos + R.INVENTARIO.espacosPorCompra} espaços</b>.`,
      'Confirmar compra', async () => {
        if (await executarAcao('inventory.upgrade', { espacos })) { atualizarMoedas(); toast('Bolsa aumentada!'); }
        if (aba === 'inventario') desenharAba();
      }, 'Confira antes de pagar');
  });
}
function iconeMercado(item) { // GMC ainda não tem arte: usa a mesma pastilha da barra de moedas
  return item.icone ? `<img src="${ART(item.icone)}" alt="">` : `<i class="mercado-pastilha" style="background:${COR_MOEDA[item.id][0]}">${COR_MOEDA[item.id][1]}</i>`;
}
function desenharMercado() {
  const el = $('#conteudo'); if (!el || aba !== 'mercado') return;
  // quatro abas (dono, 21/12/2026): Comprar (anúncios dos outros), Vender (meus anúncios e o formulário) e os dois históricos.
  const listas = { comprar: mercadoDados.filter(x => !x.mine && x.status === 'active'), vender: mercadoDados.filter(x => x.mine && x.status === 'active'),
    compras: mercadoDados.filter(x => x.bought && x.status === 'sold'), vendas: mercadoDados.filter(x => x.mine && x.status === 'sold') };
  const historico = mercadoAba === 'compras' || mercadoAba === 'vendas', quando = x => historico ? x.soldAt : x.createdAt;
  let lista = listas[mercadoAba];
  if (mercadoCategoria !== 'todos') lista = lista.filter(x => R.ITENS_MERCADO[x.productId]?.categoria === mercadoCategoria);
  if (mercadoBusca.trim()) { const q = mercadoBusca.trim().toLocaleLowerCase('pt-BR'); lista = lista.filter(x => `${R.ITENS_MERCADO[x.productId]?.nome || ''} ${x.sellerName}`.toLocaleLowerCase('pt-BR').includes(q)); }
  lista = [...lista].sort(mercadoOrdem === 'preco' ? (a,b) => a.unitPrice-b.unitPrice || quando(b)-quando(a) : (a,b) => quando(b)-quando(a));
  const selected = lista.find(x => x.id === mercadoSelecionado) || lista[0] || null;
  if (selected) mercadoSelecionado = selected.id;
  const abas = [['comprar','Comprar'], ['vender','Vender'], ['compras','Minhas compras'], ['vendas','Minhas vendas']];
  const vazio = { comprar: listas.comprar.length ? 'Nenhum anúncio encontrado com esse filtro.' : 'Nenhum outro jogador está vendendo agora. Quando alguém anunciar, o item aparece aqui para você comprar.',
    vender: 'Você não tem anúncios ativos.', compras: 'Você ainda não comprou nada.', vendas: 'Você ainda não vendeu nada.' }[mercadoAba];
  const moeda = (n, currency = 'ouro') => `${fmtQuantidade(n)} ${currency === 'ouro' ? 'Ouro' : 'ANT'}`;
  const chips = [['todos','Todos'], ['moedas','Ouro e GMC'], ['pocoes','Poções da Loja'], ...R.MATERIAIS.map(x => [x.id,x.nome])];
  const produtos = Object.values(R.ITENS_MERCADO).filter(p => (E.bens?.[p.id] || 0) >= 1);
  const saldo = currency => E.bens?.[currency] || 0;
  const ofertas = lista.length ? lista.map(item => { const p = R.ITENS_MERCADO[item.productId]; return `<button type="button" class="mercado-anuncio${item.id === selected?.id ? ' sel' : ''}" data-market-select="${esc(item.id)}">${iconeMercado(p)}<span><b>${esc(p.nome)} · ${fmtQuantidade(item.quantity)}</b><small>${mercadoAba === 'vendas' ? 'Comprador: ' + esc(item.buyerName || 'Jogador') : item.mine ? 'Seu anúncio' : 'Vendedor: ' + esc(item.sellerName)} · ${historico ? fmtData(item.soldAt) : `${item.quantity} × ${moeda(item.unitPrice,item.currency)}`}</small></span><span class="mercado-anuncio-preco">${moeda(item.totalPrice,item.currency)}</span></button>`; }).join('') : `<div class="info">${mercadoErro ? esc(mercadoErro) : vazio}</div>`;
  const detail = selected ? (() => { const p = R.ITENS_MERCADO[selected.productId], falta = selected.totalPrice - saldo(selected.currency); return `<div class="mercado-item-titulo">${iconeMercado(p)}<div><h3>${esc(p.nome)}</h3><p class="ajuda">${esc(chips.find(c => c[0] === p.categoria)?.[1] || p.categoria)} · ${selected.quantity} ${selected.quantity === 1 ? 'unidade' : 'unidades'}</p></div></div><div class="linha"><span>Vendedor</span><b>${selected.mine ? 'Você' : esc(selected.sellerName)}</b></div>${selected.status === 'sold' ? `<div class="linha"><span>Comprador</span><b>${esc(selected.buyerName || 'Jogador')}</b></div>` : ''}<div class="linha"><span>Preço por unidade</span><b>${moeda(selected.unitPrice,selected.currency)}</b></div><div class="linha"><span>Total</span><b>${moeda(selected.totalPrice,selected.currency)}</b></div>${selected.mine ? `<div class="linha"><span>Taxa do vendedor (10%)</span><b>${moeda(Math.floor(selected.totalPrice * .1),selected.currency)}</b></div>` : ''}${selected.bought ? `<div class="info">Comprado em ${fmtData(selected.soldAt)}. O item está no seu inventário ou saldo.</div>` : selected.mine ? (selected.status === 'active' ? `<button class="bt verm" id="market-cancel" type="button">Cancelar anúncio</button><p class="ajuda">Os produtos reservados voltam ao inventário.</p>` : `<div class="info">${selected.status === 'sold' ? `Vendido; você recebeu ${moeda(selected.totalPrice-Math.floor(selected.totalPrice*.1),selected.currency)}.` : 'Anúncio cancelado.'}</div>`) : `<button class="bt" id="market-buy" type="button" ${falta > 0 ? 'disabled' : ''}>Comprar por ${moeda(selected.totalPrice,selected.currency)}</button>${falta > 0 ? `<div class="info alerta">Faltam ${moeda(falta,selected.currency)} para comprar este anúncio.</div>` : ''}<p class="ajuda">O item chega na hora. A taxa de 10% é paga pelo vendedor.</p>`}`; })() : `<div class="info">${mercadoAba === 'comprar' ? 'Escolha um anúncio para ver o preço e comprar.' : 'Escolha um item da lista para ver os detalhes.'}</div>`;
  el.innerHTML = secCab('Mercado', 'Compre e venda itens por Ouro ou ANT. Ouro e GMC são vendidos só por ANT. A taxa de 10% é descontada do vendedor.', abas.find(a => a[0] === mercadoAba)[1])
    + `<div class="mercado-saldo" aria-label="Seu saldo"><b>Seu saldo</b>${['ouro','ant','gmc'].map(id => `<span>${id === 'ant' ? `<i style="background:${COR_MOEDA.ant[0]}">ANT</i>` : iconeMercado(R.ITENS_MERCADO[id])}${id === 'ouro' ? 'Ouro' : id.toUpperCase()} <strong data-market-balance="${id}">${fmtQuantidade(saldo(id))}</strong></span>`).join('')}<button class="mercado-chip" id="market-deposit" type="button">+ Depositar ANT</button></div>`
    + `<div class="mercado-abas">${abas.map(([id,n]) => `<button class="mercado-aba${mercadoAba === id ? ' sel' : ''}" data-market-tab="${id}">${n} <small>${listas[id].length}</small></button>`).join('')}</div><div class="mercado-filtros">${chips.map(([id,n]) => `<button class="mercado-chip${mercadoCategoria === id ? ' sel' : ''}" data-market-category="${id}">${n}</button>`).join('')}</div>
    <div class="mercado-grade"><section class="mercado-lista"><div class="mercado-controles"><input id="market-search" type="search" placeholder="Buscar produto ou vendedor" value="${esc(mercadoBusca)}"><select id="market-sort"><option value="recentes" ${mercadoOrdem === 'recentes' ? 'selected' : ''}>Mais recentes</option><option value="preco" ${mercadoOrdem === 'preco' ? 'selected' : ''}>Menor preço</option></select></div>${ofertas}</section><aside class="mercado-detalhe">${mercadoAba === 'vender' ? `<h3>Anunciar item</h3>${produtos.length ? `<form class="mercado-form" id="market-post"><label>Produto<select name="productId">${produtos.map(p => `<option value="${p.id}">${esc(p.nome)} · disponível ${Math.floor(E.bens[p.id])}</option>`).join('')}</select></label><label>Quantidade<input name="quantity" type="number" min="1" value="1" required></label><label>Receber em<select name="currency"></select></label><label>Preço por unidade<input name="unitPrice" type="number" min="1" value="10" required></label><div class="ajuda">Os itens ficam reservados até a venda ou o cancelamento. Você recebe 90% do pagamento.</div><button class="bt" type="submit">Publicar anúncio</button></form>` : '<div class="info">Você não tem itens para anunciar agora. Tudo o que você produzir, comprar ou receber poderá ser anunciado.</div>'}${selected ? `<hr style="border:0;border-top:1px dashed #cbd8e5;margin:14px 0"><h3>Anúncio escolhido</h3>${detail}` : ''}` : detail}</aside></div>`;
  el.querySelectorAll('[data-market-tab]').forEach(b => b.onclick = () => { mercadoAba = b.dataset.marketTab; mercadoSelecionado = ''; desenharMercado(); });
  el.querySelectorAll('[data-market-category]').forEach(b => b.onclick = () => { mercadoCategoria = b.dataset.marketCategory; desenharMercado(); });
  el.querySelectorAll('[data-market-select]').forEach(b => b.onclick = () => { mercadoSelecionado = b.dataset.marketSelect; desenharMercado(); });
  $('#market-deposit', el).onclick = () => void abrirDepositoAnt();
  $('#market-search', el)?.addEventListener('input', e => { mercadoBusca = e.target.value; desenharMercado(); const input = $('#market-search', el); input?.focus(); input?.setSelectionRange(mercadoBusca.length, mercadoBusca.length); });
  $('#market-sort', el)?.addEventListener('change', e => { mercadoOrdem = e.target.value; desenharMercado(); });
  const formAnuncio = $('#market-post', el);
  if (formAnuncio) {
    // Ouro e GMC só aceitam ANT; os outros itens, Ouro ou ANT (R.ITENS_MERCADO). O servidor confere de novo.
    const listarMoedas = () => { formAnuncio.elements.currency.innerHTML = R.ITENS_MERCADO[formAnuncio.elements.productId.value].moedas.map(id => `<option value="${id}">${id === 'ouro' ? 'Ouro' : 'ANT'}</option>`).join(''); };
    formAnuncio.elements.productId.addEventListener('change', listarMoedas); listarMoedas();
  }
  formAnuncio?.addEventListener('submit', async e => { e.preventDefault(); const d = new FormData(e.currentTarget); if (await executarAcao('market.post', { productId: d.get('productId'), quantity: Number(d.get('quantity')), unitPrice: Number(d.get('unitPrice')), currency: d.get('currency') })) { atualizarMoedas(); toast('Anúncio publicado.'); await atualizarDadosMercado(); desenharMercado(); } });
  $('#market-cancel', el)?.addEventListener('click', async () => { if (selected && await executarAcao('market.cancel', { listingId: selected.id })) { atualizarMoedas(); toast('Anúncio cancelado e produto devolvido.'); await atualizarDadosMercado(); desenharMercado(); } });
  $('#market-buy', el)?.addEventListener('click', () => {
    if (!selected) return;
    const p = R.ITENS_MERCADO[selected.productId], antes = saldo(selected.currency);
    confirmar('Confirmar compra', `Comprar <b>${fmtQuantidade(selected.quantity)} × ${esc(p.nome)}</b> de ${esc(selected.sellerName)} por <b>${moeda(selected.totalPrice,selected.currency)}</b>?<br>Seu saldo vai de ${moeda(antes,selected.currency)} para <b>${moeda(antes - selected.totalPrice,selected.currency)}</b>.`,
      'Confirmar compra', async () => {
        const ok = await executarAcao('market.buy', { listingId: selected.id });
        if (ok) { atualizarMoedas(); toast('Compra realizada.'); }
        await atualizarDadosMercado(); desenharMercado();
      }, 'Confira antes de pagar', 'icone-mercado-v1');
  });
}
function desenharAba() {
  previewComandanteDestruir?.(); previewComandanteDestruir = null; previewComandanteId++;
  const el = $('#conteudo'); if (!el) return;
  const m = material(E.material), sub = $('.sombra.secao .jan-sub');
  const c = cmd(E.comandante.n), nC = E.soldados.length, emMarcha = E.marchas.reduce((t, x) => t + x.soldados.length, 0);
  const subtit = { base: currentUser?.nickname || 'Valdora', fortaleza: m.nome + ' · Fortaleza nível 1', tropa: nC + ' na fortaleza · ' + emMarcha + ' em marcha', comandante: c.nome + ' · ' + R.RARIDADES[E.comandante.raridade],
    marchas: E.marchas.length ? E.marchas.length + ' em andamento' : 'Nenhuma em andamento', historico: subtitulo('historico'), mercado: subtitulo('mercado'), inventario: subtitulo('inventario') }[aba];
  if (sub) sub.textContent = subtit;
  if (aba === 'base') {
    desenharMinhaBase(el);
  } else if (aba === 'fortaleza') {
    el.innerHTML = desenharOficina(); ligarOficina();
  } else if (aba === 'tropa') {
    desenharTropa(el, c);
  } else if (aba === 'comandante') {
    el.innerHTML = desenharComandante(c);
    iniciarPreviewComandante(c, el);
    $('#cmd-ver-tropa')?.addEventListener('click', () => abrirSecao('tropa'));
    $('#cmd-cura')?.addEventListener('click', async () => { if (await executarAcao('commander.heal')) desenharAba(); });
    el.querySelectorAll('[data-cmd-soldier]').forEach(button => button.addEventListener('click', () => alternarSoldadoComandante(button.dataset.cmdSoldier)));
    el.querySelectorAll('[data-cmd-select]').forEach(button => button.addEventListener('click', () => selecionarComandante(Number(button.dataset.cmdSelect))));
  } else if (aba === 'marchas') {
    const t = agora();
    el.innerHTML = secCab('Tropas em marcha', 'As tropas que estão indo atacar ou voltando para casa.', E.marchas.length + ' em andamento')
      + (E.marchas.length ? E.marchas.map(x => `<div class="hist"><b>${x.estado === 'ida' ? 'Indo atacar' : 'Voltando de'} ${esc(x.alvoNome)}</b><br>
      ${x.soldados.length} soldados · ${x.modo === 'eliminar' ? 'ataque para eliminar' : 'ataque normal'}<br>
      ${x.estado === 'ida' ? 'Chega em ' + fmtTempo((x.chegada - t) / 1000) : 'Volta em ' + fmtTempo((x.voltaEm - t) / 1000)}</div>`).join('')
        : '<div class="info">Nenhuma tropa em marcha. Use Atacar para mandar uma.</div>');
  } else if (aba === 'historico') {
    el.innerHTML = secCab('Histórico de ataques', 'Quem você atacou e quem atacou você.', E.historico.length + (E.historico.length === 1 ? ' ataque' : ' ataques'))
      + (E.historico.length ? E.historico.map(h => {
        const pvp = h.tipo === 'ataque-pvp' || h.tipo === 'defesa-pvp', fui = h.tipo === 'atacado' || h.tipo === 'defesa-pvp';
        const titulo = fui ? `${esc(h.outro)} ${pvp ? 'atacou sua ilha' : 'atacou você'}` : `Você atacou ${esc(h.outro)}`;
        const res = h.venceu ? (fui ? 'Você defendeu.' : 'Vitória!') : (fui ? (pvp ? 'Seu comandante perdeu a defesa.' : 'Você perdeu a defesa.') : 'Derrota.');
        const bens = Object.keys(h.saque || {}).length ? (fui ? (pvp ? 'Ele levou do baú: ' : 'Ele levou: ') : 'Você recebeu do baú: ') + textoBens(h.saque) : '';
        const perdas = (h.soldadosPerdidos || []).map(s => esc(nomeMercenario(s))).join(', ');
        const vida = pvp && Number.isFinite(h.comandanteVida) ? `<br>Energia do seu comandante: ${Math.ceil(h.comandanteVida)}/${Math.ceil(h.comandanteVidaMax)}.` : '';
        return `<div class="hist ${h.venceu ? 'bom' : 'ruim'}"><b>${titulo}</b> <span class="ajuda">${fmtData(h.t)}</span><br>${res}${vida}${!pvp ? `<br>Saíram da tropa: ${h.mortosMeus} · Saíram da tropa dele: ${h.mortosDeles}${perdas ? '<br>Saíram da tropa ativa: ' + perdas : ''}` : ''}${bens ? '<br>' + bens : ''}<div class="jan-acoes" style="justify-content:flex-start;margin-top:8px"><button class="mini-bt" data-ver="${h.id}">Ver batalha</button></div></div>`;
      }).join('') : '<div class="info">Nenhum ataque ainda.</div>');
    el.querySelectorAll('[data-ver]').forEach(b => b.onclick = () => verBatalha(E.historico.find(h => h.id === +b.dataset.ver)));
  } else if (aba === 'inventario') {
    el.innerHTML = desenharInventario(); ligarInventario();
  } else if (aba === 'mercado') {
    mercadoAba = 'comprar'; mercadoSelecionado = '';
    desenharMercado();
    void atualizarDadosMercado().then(desenharMercado);
  }
}

/* ---------- Loja (pedido do dono, 18/12/2026): janela própria, estilo "invocação" (baralho,
   círculo, abas em cima), nas cores azul/branco do resto do jogo (dono pediu para não usar roxo).
   As quatro abas chamadas Invocar abrem o mesmo painel; a separação de funções fica para depois.
   Invocar substitui "Criar soldados" da Tropa. ---------- */
const LOJA_ABAS = [
  ['invocar', 'Invocar'], ['fusao', 'Invocar'], ['heroi', 'Invocar'], ['reparo', 'Invocar'],
  ['castelo', 'Castelo'], ['pajem', 'Pajem'], ['cavalos', 'Cavalos'], ['visuais', 'Visuais'], ['loja-mercado', 'Mercado'],
  ['ofertas', 'Ofertas'],
];
const LOJA_ABAS_INVOCAO = new Set(['invocar', 'fusao', 'heroi', 'reparo']);
// costas da carta de invocar: arte pedida ao ChatGPT (prompt na Bíblia), aprovada em 18/12/2026 —
// moldura dourada ornamentada, fundo azul, estrela de 8 pontas no centro.
const LOJA_CARTA_HTML = `<img ${artCom('loja-carta-costas', 'card-mercado')} alt="">`;
// fundo da sala de invocação: arte pedida ao ChatGPT (prompt na Bíblia), aprovada em 18/12/2026 —
// salão com colunas, tochas, janela para o castelo e o círculo mágico já desenhado na própria arte.
const LOJA_FUNDO_HTML = `<img ${artCom('loja-fundo-invocacao', 'card-mercado')} alt="">`;
const LOJA_CATEGORIAS = [['todos', 'Todos'], ['pocao', 'Poções'], ['comandante', 'Comandantes'], ['ouro', 'Ouro'], ['diamante', 'Diamantes'], ['gmc', 'GMC']];
let lojaAba = 'ofertas', lojaQtd = 1, lojaResultado = null, lojaTimers = [], lojaOfertaCategoria = 'todos', lojaOfertaBusca = '';
function lojaCusto(qtd, aba = lojaAba) {
  const c = P.custoSoldado, invocarSomenteComum = aba === 'invocar';
  return {
    gmc: (invocarSomenteComum ? R.PROVISORIO.invocarComumCustoGmc : (R.PROVISORIO.invocarCustoGmc ?? c.gmc)) * qtd,
    ouro: (invocarSomenteComum ? R.PROVISORIO.invocarComumCustoOuro : (R.PROVISORIO.invocarCustoOuro ?? c.ouro)) * qtd,
  };
}
function desenharOfertasLoja() {
  const owned = new Set([...(E.colecaoComandantes || []), E.comandante.n]);
  const query = lojaOfertaBusca.trim().toLocaleLowerCase('pt-BR');
  const ofertas = R.OFERTAS_LOJA.filter(o => (lojaOfertaCategoria === 'todos' || o.tipo === lojaOfertaCategoria)
    && (!query || o.nome.toLocaleLowerCase('pt-BR').includes(query)));
  const cards = ofertas.map(o => {
    const tem = o.tipo === 'comandante' && owned.has(o.comandanteN);
    const saldo = o.tipo === 'pocao' ? `No inventário: ${fmtQuantidade(E.bens[o.itemId] || 0)}`
      : o.tipo === 'comandante' ? (tem ? 'Na coleção' : 'Vai para sua coleção') : o.tipo === 'diamante' ? `Você tem: ${fmtQuantidade(E.bens.diamante || 0)}` : `Recebe ${o.quantidade} Ouro`;
    const saldoOferta = o.tipo === 'gmc' ? `Seu saldo: ${fmtQuantidade(E.bens.gmc || 0)} GMC` : saldo;
    const iconeOferta = COR_MOEDA[o.tipo] || COR_MOEDA.diamante;
    const botoes = Object.entries(o.precos).map(([currency, price]) => {
      const nomeMoeda = currency === 'ouro' ? 'Ouro' : 'ANT', suficiente = (E.bens[currency] || 0) >= price;
      return `<button type="button" class="loja-oferta-comprar" data-shop-offer-buy="${esc(o.id)}" data-currency="${currency}" ${tem || !suficiente ? 'disabled' : ''}>Comprar por ${fmtQuantidade(price)} ${nomeMoeda}</button>`;
    }).join('');
    return `<article class="loja-oferta-card${tem ? ' comprada' : ''}"><div class="loja-oferta-img">${o.arte ? `<img src="${ART(o.arte)}" alt="${esc(o.nome)}">` : `<i class="mercado-pastilha" style="background:${iconeOferta[0]}">${iconeOferta[1]}</i>`}</div>
      <h3>${esc(o.nome)}</h3><p class="loja-oferta-saldo">${saldoOferta}</p><div class="loja-oferta-precos">${botoes}</div></article>`;
  }).join('');
  return `<div class="loja-ofertas-intro"><b>Ofertas da Loja</b><span>Poções e comandantes: 50 Ouro ou 50 ANT. Bolsas de Ouro: pague em ANT. Diamantes: pague em Ouro ou ANT. Pacotes de GMC: pague em Ouro.</span>
    <small>Comandantes comprados entram na coleção. Poções ficam no inventário; os efeitos serão definidos depois.</small></div>
    <div class="loja-oferta-filtros">${LOJA_CATEGORIAS.map(([id, nome]) => `<button type="button" class="loja-oferta-filtro${lojaOfertaCategoria === id ? ' sel' : ''}" data-shop-offer-category="${id}">${nome}</button>`).join('')}
    <input id="loja-oferta-busca" type="search" placeholder="Buscar oferta" value="${esc(lojaOfertaBusca)}" aria-label="Buscar oferta"></div>
    <p class="loja-oferta-colecao">Comandantes na coleção: ${owned.size}/${R.COMANDANTES.length} · Poções, comandantes e pacotes comprados não alimentam o baú PvP.</p>
    <div class="loja-ofertas-grade">${cards || '<div class="loja-em-breve"><b>Nenhuma oferta encontrada</b></div>'}</div>`;
}
function abrirLoja() {
  document.querySelector('.sombra.secao')?.remove();
  lojaAba = 'ofertas'; lojaQtd = 1; lojaResultado = null; lojaOfertaCategoria = 'todos'; lojaOfertaBusca = '';
  const j = novaJanela({ titulo: 'Loja', sub: 'Ofertas, poções e comandantes', icone: iconeSec('loja') || 'card-mercado', classe: 'secao loja', larga: true });
  j.corpo.id = 'loja-conteudo';
  j.aoFechar(() => { lojaTimers.forEach(clearTimeout); lojaTimers = []; j.s.remove(); atualizarHub(); });
  desenharLoja();
}
function desenharLoja() {
  const el = $('#loja-conteudo'); if (!el) return;
  lojaTimers.forEach(clearTimeout); lojaTimers = [];
  const unidade = lojaCusto(1), total = lojaCusto(lojaQtd);
  const capacidadeComandante = R.capacidadeComandantePorNivel(E.comandante.raridade);
  const totalSoldados = E.soldados.length + (E.marchas || []).reduce((n, march) => n + (march.soldados || []).length, 0);
  const vagasLivres = Math.max(0, R.CAPACIDADE_INVENTARIO_CARTAS - totalSoldados);
  const dinheiroBasta = E.bens.gmc >= total.gmc && E.bens.ouro >= total.ouro;
  const tropaCabe = vagasLivres >= lojaQtd;
  // retrato do mercenário: usa o guerreiro do seu próprio comandante (já aprovado), já que o
  // mercenário entra para a sua tropa e veste as cores/emblema dela.
  const tropaImg = 'tropa-' + String(E.comandante.n).padStart(2, '0') + '-est1-idle';
  const invocarSomenteComum = lojaAba === 'invocar';
  const chancesInvocacao = invocarSomenteComum
    ? Object.fromEntries(R.MERC_RARIDADES.map(nome => [nome, nome === 'Comum' ? 100 : 0]))
    : R.MERC_CHANCE;
  const estaNaAbaInvocacao = LOJA_ABAS_INVOCAO.has(lojaAba);
  const conteudoLojaVazio = lojaAba === 'heroi'
    ? '<div class="loja-em-breve"><b>Herói</b><span>Contratação bloqueada</span><div class="info">Você poderá ter outros comandantes. A contratação pela Loja → Herói será liberada quando o custo for definido.</div></div>'
    : `<div class="loja-em-breve"><b>${LOJA_ABAS.find(([id]) => id === lojaAba)[1]}</b><span>Em breve</span></div>`;
  el.innerHTML = `<div class="loja-abas">${LOJA_ABAS.map(([id, nome]) => `<button class="loja-aba${lojaAba === id ? ' sel' : ''}" data-aba="${id}">${nome}</button>`).join('')}</div>
  <div class="loja-corpo">${lojaAba === 'ofertas' ? desenharOfertasLoja() : !estaNaAbaInvocacao ? conteudoLojaVazio : `
  <div class="loja-invocar">
    <div class="loja-cena"><div class="loja-fundo">${LOJA_FUNDO_HTML}</div>${lojaResultado ? `
      <button class="loja-pular" id="loja-pular">Pular ▶▶</button>
      <div class="loja-resultado-grade">${lojaResultado.map(r => `
        <div class="loja-resultado-carta"><div class="lface lverso">${LOJA_CARTA_HTML}</div>
        <div class="lface lfrente" style="border-color:${R.MERC_COR[r.raridade]}">
          <img ${artCom(tropaImg, 'card-tropa')} alt="">
          <b style="background:${R.MERC_COR[r.raridade]}">${r.raridade}</b>
        </div></div>`).join('')}
      </div>` : `<div class="loja-cartas">
      <div class="loja-carta loja-carta-tras loja-carta-e">${LOJA_CARTA_HTML}</div>
      <div class="loja-carta loja-carta-tras loja-carta-d">${LOJA_CARTA_HTML}</div>
      <div class="loja-carta loja-carta-frente">${LOJA_CARTA_HTML}</div>
    </div>`}</div>
    <div class="loja-painel">
      <h3>Invocar Mercenários${invocarSomenteComum ? ' Comum' : ''}</h3>
      <div class="loja-qtds">${[1, 5, 10, 15].map(n => `<button class="loja-qtd${lojaQtd === n ? ' sel' : ''}" data-qtd="${n}">x${n}</button>`).join('')}</div>
      <div class="loja-preco"><b>${unidade.gmc} GMC + ${unidade.ouro} ouro</b> cada</div>
      <div class="loja-total">Total: <b>${total.gmc} GMC + ${total.ouro} ouro</b></div>
      <div class="info">Cartas no inventário: ${totalSoldados}/${R.CAPACIDADE_INVENTARIO_CARTAS}. Formação do comandante: ${(E.comandante.tropaIds || []).length}/${capacidadeComandante}.</div>
      <button class="bt" id="loja-invocar" ${dinheiroBasta && tropaCabe ? '' : 'disabled'}>INVOCAR ${lojaQtd}</button>
      ${dinheiroBasta ? '' : '<div class="info alerta">Você não tem GMC/ouro suficiente.</div>'}
      ${dinheiroBasta && !tropaCabe ? `<div class="info alerta">Inventário cheio: ${totalSoldados}/${R.CAPACIDADE_INVENTARIO_CARTAS} cartas. Retire cartas antigas do inventário para invocar mais.</div>` : ''}
      ${lojaResultado ? `<div class="loja-resultado">${lojaResultado.map(r => `<span class="loja-selo" style="background:${R.MERC_COR[r.raridade]}">${r.raridade}</span>`).join('')}</div>` : ''}
    </div>
    <div class="loja-info">
      <div class="loja-caixa"><b>RARIDADE</b><table class="loja-tabela">${R.MERC_RARIDADES.map(n => `<tr><td><span class="loja-selo" style="background:${R.MERC_COR[n]}">${n}</span></td><td>${chancesInvocacao[n].toFixed(2)}%</td></tr>`).join('')}</table></div>
    </div>
  </div>`}</div>`;
  el.querySelectorAll('[data-aba]').forEach(b => b.onclick = () => { lojaAba = b.dataset.aba; lojaResultado = null; desenharLoja(); });
  el.querySelectorAll('[data-shop-offer-category]').forEach(b => b.onclick = () => { lojaOfertaCategoria = b.dataset.shopOfferCategory; desenharLoja(); });
  $('#loja-oferta-busca', el)?.addEventListener('input', e => { lojaOfertaBusca = e.target.value; const start = e.target.selectionStart; desenharLoja(); const input = $('#loja-oferta-busca', el); input?.focus(); input?.setSelectionRange(start, start); });
  el.querySelectorAll('[data-shop-offer-buy]').forEach(b => b.onclick = async () => {
    const offerId = b.dataset.shopOfferBuy, currency = b.dataset.currency;
    if (await executarAcao('shop.offer.buy', { offerId, currency })) {
      atualizarMoedas(); desenharCena(); desenharLoja();
      toast('Compra realizada.');
    }
  });
  el.querySelectorAll('[data-qtd]').forEach(b => b.onclick = () => { lojaQtd = +b.dataset.qtd; lojaResultado = null; desenharLoja(); });
  const bt = $('#loja-invocar');
  if (bt) bt.onclick = async () => {
    const before = E.soldados.length;
    const acaoInvocacao = lojaAba === 'invocar' ? 'shop.summon.common' : 'shop.summon';
    if (await executarAcao(acaoInvocacao, { quantity: lojaQtd })) {
      lojaResultado = E.soldados.slice(before).map(soldier => ({ raridade: soldier.raridade, bonus: soldier.bonus }));
      atualizarMoedas(); desenharCena(); desenharLoja();
      toast('Invocou ' + lojaQtd + (lojaQtd > 1 ? ' mercenários!' : ' mercenário!'));
    }
  };
  if (lojaResultado) {
    const cartas = [...el.querySelectorAll('.loja-resultado-carta')];
    cartas.forEach((c, i) => lojaTimers.push(setTimeout(() => c.classList.add('virou'), 450 + i * 260)));
    const pular = $('#loja-pular');
    if (pular) pular.onclick = () => { lojaTimers.forEach(clearTimeout); lojaTimers = []; cartas.forEach(c => c.classList.add('virou')); };
  }
}

/* ---------- Sobreviva e ganhe: o servidor mantém inscrição, luta, prêmio e recargas ---------- */
function sobrevivaCarta(p) { return E.soldados.find(s => s.id === p.soldierId); }
function sobrevivaVivos() { return (E.sobreviva?.personagens || []).filter(p => { const s = sobrevivaCarta(p); return s && !p.morto && p.vida > 0 && s.ativo !== false; }); }
function sobrevivaOcupados() {
  const ids = new Set([...(E.marchas || []).flatMap(m => (m.soldados || []).map(s => s.id)),
    ...(E.cacada?.ativo ? (E.cacada.soldadosEmCampoIds || E.cacada.soldadosIds || []) : []), ...(E.mapas?.fazenda?.pausada ? [] : E.mapas?.fazenda?.soldierIds || [])]);
  for (const mapa of E.sobreviva?.etapa?.mapas || []) if (mapa.estado === 'cadastro' || mapa.estado === 'luta') {
    const people = new Map((E.sobreviva.personagens || []).map(p => [p.id, p]));
    for (const id of mapa.meusIds || []) { const p = people.get(id); if (p?.soldierId) ids.add(p.soldierId); }
  }
  return ids;
}
function sobrevivaEtapaConcluida() { return E.sobreviva.etapa.mapas.every(m => m.estado === 'concluido'); }
function fmtMMSS(ms) { const sec = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); }
let sobrevivaJanela = null, sobrevivaMapaIdx = null, sobrevivaSelecionados = null;
async function abrirSobreviva() {
  document.querySelector('.sombra.secao')?.remove();
  if (!E.sobreviva && !(await executarAcao('survival.open'))) return;
  sobrevivaMapaIdx = null; sobrevivaSelecionados = null;
  const j = novaJanela({ titulo: 'Sobreviva e ganhe', icone: 'card-sobreviva', classe: 'secao', larga: true });
  sobrevivaJanela = j;
  j.aoFechar(() => { j.s.remove(); sobrevivaJanela = null; sobrevivaMapaIdx = null; });
  desenharSobreviva();
}
function sobrevivaStatusMapa(mapa) {
  if (mapa.estado === 'bloqueado') return { txt: 'Bloqueado — conclua o mapa anterior', badge: 'Bloqueado' };
  if (mapa.estado === 'aberto') return { txt: 'Toque para montar sua equipe e iniciar', badge: 'Aberto' };
  if (mapa.estado === 'cadastro') return { txt: 'Inscrição aberta', badge: 'Fecha em ' + fmtMMSS(mapa.cadastroFim - agora()) };
  if (mapa.estado === 'luta') return { txt: 'Luta em andamento', badge: 'Ao vivo' };
  const nomePorId = Object.fromEntries(mapa.jogadores.map(j => [j.id, j.nome])), venceuEu = mapa.partida.vencedor.vencedorId === 'eu';
  return { txt: 'Concluído', badge: venceuEu ? 'Você venceu' : 'Venceu ' + nomePorId[mapa.partida.vencedor.vencedorId] };
}
// um quadradinho representa 1 dos seus guerreiros; clicar escolhe/tira ele da equipe (abrir o inventário de cada
// guerreiro é tarefa futura, ainda não existe — por enquanto o quadradinho seleciona ou mostra o guerreiro travado).
function sobrevivaQuad(p, selecionado, interativo) {
  const soldier = sobrevivaCarta(p), max = soldier ? R.energiaMaxGuerreiro(soldier) : P.sobrevivaVidaMax;
  const ocupado = soldier && sobrevivaOcupados().has(soldier.id);
  const disponivel = soldier && soldier.ativo !== false && p.vida > 0 && !p.morto && !ocupado;
  const cor = !soldier || p.morto ? '#9aa6b1' : p.vida <= 0 ? '#c9a23f' : '#3f9f4a';
  const titulo = !soldier ? esc(p.nome) + ': carta ausente' : p.morto ? esc(p.nome) + ': morreu' : ocupado ? esc(p.nome) + ': em outra atividade' : p.vida <= 0 ? esc(p.nome) + ': fora de ação' : esc(p.nome) + ': ' + Math.round(p.vida) + '/' + max;
  const rotulo = !soldier || p.morto ? '✕' : esc(p.nome.replace('Guerreiro ', '#'));
  return `<button type="button" class="sv-quad${selecionado ? ' sel' : ''}${interativo ? '' : ' trava'}" style="--cor:${cor}" ${interativo && disponivel ? '' : 'disabled tabindex="-1"'} data-quad="${p.id}" title="${titulo}">${rotulo}</button>`;
}
function sobrevivaQuadVazio() { return '<button type="button" class="sv-quad vazio" disabled tabindex="-1" title="Sem guerreiro">·</button>'; }
function sobrevivaFileiraJogador(sv, selecionados, interativo) {
  return `<div class="sv-fileira">${sv.personagens.filter(p => sobrevivaCarta(p)).slice(0, P.sobrevivaMaxPersonagens).map(p => sobrevivaQuad(p, selecionados.has(p.id), interativo)).join('')}</div>`;
}
function sobrevivaFileiraTravadaJogador(sv, meusIds) {
  const sel = new Set(meusIds);
  const cards = sv.personagens.filter(p => sel.has(p.id) && sobrevivaCarta(p));
  return `<div class="sv-fileira">${cards.map(p => sobrevivaQuad(p, true, false)).join('') + Array.from({ length: P.sobrevivaMaxPersonagens - cards.length }, sobrevivaQuadVazio).join('')}</div>`;
}
function sobrevivaFileiraBot(qtd) {
  let html = '<div class="sv-fileira">';
  for (let i = 0; i < P.sobrevivaMaxPersonagens; i++) html += i < qtd ? '<button type="button" class="sv-quad trava" disabled tabindex="-1" title="Guerreiro adversário" style="--cor:#c0392b">⚔</button>' : sobrevivaQuadVazio();
  return html + '</div>';
}
function sobrevivaFileiraAguardando() { return `<div class="sv-fileira">${Array.from({ length: P.sobrevivaMaxPersonagens }, sobrevivaQuadVazio).join('')}</div>`; }
function sobrevivaFileirasMapa(mapa, sv) {
  // até 5 fileiras de 10 quadradinhos (5 jogadores x 10 guerreiros cada); a sua é sempre a primeira.
  let html = '<div class="caixa-sec"><span class="rot-sec">Você</span>' + sobrevivaFileiraTravadaJogador(sv, mapa.meusIds);
  if (mapa.estado === 'cadastro') { for (let i = 1; i < P.sobrevivaMaxJogadores; i++) html += '<span class="rot-sec">Aguardando jogador</span>' + sobrevivaFileiraAguardando(); }
  else if (mapa.jogadores) mapa.jogadores.filter(j => j.id !== 'eu').forEach(j => { html += `<span class="rot-sec">${esc(j.nome)}</span>` + sobrevivaFileiraBot(j.qtd); });
  return html + '</div>';
}
function sobrevivaHtmlLuta(mapa, completo) {
  const partida = mapa.partida, decorrido = completo ? Infinity : Math.max(0, agora() - partida.inicioLuta);
  const vistos = partida.resultado.log.filter(l => l.t <= decorrido);
  const nomePorId = Object.fromEntries(mapa.jogadores.map(x => [x.id, x.nome]));
  if (!vistos.length) return '<div class="info">A luta vai começar…</div>';
  const ultimo = vistos[vistos.length - 1];
  const linhas = vistos.slice(-12).reverse().map(l => {
    const mortes = {};
    for (const e of l.eventos) { if (e.mortoA) mortes[e.a] = (mortes[e.a] || 0) + 1; if (e.mortoD) mortes[e.d] = (mortes[e.d] || 0) + 1; }
    const txt = Object.keys(mortes).length ? Object.entries(mortes).map(([id, n]) => esc(nomePorId[id]) + ' perdeu ' + n).join(' · ') : 'Troca de golpes, sem baixas.';
    return `<div class="hist">Rodada ${l.r + 1}: ${txt}<br><span class="ajuda">Sobreviventes: ${Object.entries(l.sobreviventes).map(([id, n]) => esc(nomePorId[id]) + ' ' + n).join(' · ')}</span></div>`;
  }).join('');
  return `<div class="info">Sobreviventes agora: ${Object.entries(ultimo.sobreviventes).map(([id, n]) => esc(nomePorId[id]) + ': ' + n).join(' · ')}</div>` + linhas;
}
function sobrevivaHtmlResultado(mapa) {
  const nomePorId = Object.fromEntries(mapa.jogadores.map(x => [x.id, x.nome])), venceuEu = mapa.partida.vencedor.vencedorId === 'eu';
  let html = secCab(venceuEu ? 'Você venceu!' : nomePorId[mapa.partida.vencedor.vencedorId] + ' venceu', venceuEu ? 'Prêmio creditado na sua conta.' : 'Mais sorte na próxima.', venceuEu ? '+' + mapa.partida.premio + ' GMC' : '');
  if (mapa.partida.vencedor.desempate) {
    const d = mapa.partida.vencedor.desempate;
    html += `<div class="info">Empate em sobreviventes entre ${esc(d.aNome)} e ${esc(d.dNome)}: eles duelaram para decidir. Venceu ${esc(mapa.partida.vencedor.vencedorId === d.aId ? d.aNome : d.dNome)}.</div>`;
  }
  return html;
}
function desenharSobreviva() {
  if (!sobrevivaJanela) return;
  if (!E.sobreviva) return;
  const sv = E.sobreviva, el = sobrevivaJanela.corpo, sub = sobrevivaJanela.s.querySelector('.jan-sub');
  const mapa = sobrevivaMapaIdx != null ? sv.etapa.mapas[sobrevivaMapaIdx] : null;
  if (sub) sub.textContent = mapa ? mapa.nome : 'Etapa ' + sv.etapa.numero;

  let html = '';
  if (!mapa) {
    html += secCab('Etapa ' + sv.etapa.numero, 'Cinco mapas em sequência; a próxima etapa abre quando todas as lutas terminam.', '');
    html += `<div class="caixa-sec"><div class="lista-col" id="sv-mapas">` + sv.etapa.mapas.map((m, i) => {
      const st = sobrevivaStatusMapa(m);
      return `<button type="button" class="sv-mapa estado-${m.estado}" data-mapa="${i}" ${m.estado === 'bloqueado' ? 'disabled' : ''}>
        <span class="sv-mapa-nome">${i + 1}. ${esc(m.nome)}</span>
        <span class="sv-mapa-status">${esc(st.txt)}</span>
        <span class="selo">${esc(st.badge)}</span></button>`;
    }).join('') + `</div></div>`;
    if (sobrevivaEtapaConcluida()) html += `<div class="info">Etapa ${sv.etapa.numero} concluída!<div class="jan-acoes" style="justify-content:flex-start;margin-top:8px"><button class="bt" id="sv-nova-etapa">Abrir Etapa ${sv.etapa.numero + 1}</button></div></div>`;
    const historicoVisivel = sv.historico.filter(h => !(h.etapa === sv.etapa.numero && sv.etapa.mapas.some(m => m.nome === h.mapaNome && m.estado === 'luta')));
    if (historicoVisivel.length) {
      html += secCab('Resultados recentes', '', '');
      html += historicoVisivel.map(h => `<div class="hist ${h.venceuEu ? 'bom' : 'ruim'}"><span class="ajuda">Etapa ${h.etapa} · ${esc(h.mapaNome)} · ${fmtData(h.t)}</span><br>Venceu: <b>${esc(h.vencedorNome)}</b>${h.venceuEu ? ' · você ganhou ' + h.premio + ' GMC' : ''}</div>`).join('');
    }
    html += secCab('Seus guerreiros', 'Sobreviva usa as mesmas cartas do inventário: raridade, estrelas, habilidades, energia e ferimentos contam no combate.', '');
    html += `<div class="caixa-sec"><div class="lista lista-col">${sv.personagens.filter(p => sobrevivaCarta(p)).map(p => {
      const soldier = sobrevivaCarta(p), max = R.energiaMaxGuerreiro(soldier), ocupado = sobrevivaOcupados().has(soldier.id);
      return `<div class="sv-pers"><span>${esc(p.nome)} · ${esc(soldier.raridade || 'Comum')} · ${soldier.estrelas || 0}★</span>${medidor(soldier.vida, max, p.morto ? '#9aa6b1' : '#d9473f')}
      <small>${p.morto ? 'Morreu' : ocupado ? 'Em outra atividade' : soldier.vida <= 0 ? (p.recargas + ' recarga' + (p.recargas === 1 ? '' : 's')) : Math.round(soldier.vida) + '/' + max}</small>
      ${!p.morto && soldier.vida <= 0 && !ocupado ? `<button class="mini-bt" data-recarregar="${p.id}">Recarregar</button>` : ''}</div>`;
    }).join('')}</div></div>`;
  } else if (mapa.estado === 'aberto') {
    if (!sobrevivaSelecionados) sobrevivaSelecionados = new Set();
    const elegiveis = new Set(sobrevivaVivos().filter(p => !sobrevivaOcupados().has(p.soldierId)).map(p => p.id));
    sobrevivaSelecionados = new Set([...sobrevivaSelecionados].filter(id => elegiveis.has(id)));
    const vivos = sobrevivaVivos();
    html += `<div class="jan-acoes" style="justify-content:flex-start;margin-bottom:10px"><button class="bt sec" id="sv-voltar">← Mapas</button></div>`;
    html += secCab(mapa.nome, 'Escolha até ' + P.sobrevivaMaxPersonagens + ' cartas reais livres. A inscrição abre por 3 minutos; depois o servidor simula a luta e grava vida, escudo e resultado.', P.sobrevivaCustoGmc + ' GMC');
    if (!vivos.length) html += '<div class="info alerta">Nenhum guerreiro disponível agora. Volte aos mapas e espere os seus recarregarem.</div>';
    else {
      html += `<div class="caixa-sec"><span class="rot-sec">Seus guerreiros — toque para escolher</span>${sobrevivaFileiraJogador(sv, sobrevivaSelecionados, true)}</div>`;
      html += `<div class="jan-acoes"><span class="ajuda" id="sv-cont">${sobrevivaSelecionados.size} selecionado${sobrevivaSelecionados.size === 1 ? '' : 's'}</span><button class="bt" id="sv-iniciar" ${sobrevivaSelecionados.size && E.bens.gmc >= P.sobrevivaCustoGmc ? '' : 'disabled'}>Iniciar (${P.sobrevivaCustoGmc} GMC)</button></div>`;
      if (E.bens.gmc < P.sobrevivaCustoGmc) html += '<div class="info alerta">Você não tem GMC suficiente para entrar.</div>';
    }
  } else if (mapa.estado === 'cadastro') {
    html += `<div class="jan-acoes" style="justify-content:flex-start;margin-bottom:10px"><button class="bt sec" id="sv-voltar">← Mapas</button></div>`;
    html += secCab(mapa.nome, 'Inscrição aberta. Fecha em ' + fmtMMSS(mapa.cadastroFim - agora()) + '. Quem faltar para completar ' + P.sobrevivaMaxJogadores + ' jogadores, o jogo preenche com bots.', '');
    html += sobrevivaFileirasMapa(mapa, sv);
  } else if (mapa.estado === 'luta') {
    html += `<div class="jan-acoes" style="justify-content:flex-start;margin-bottom:10px"><button class="bt sec" id="sv-voltar">← Mapas</button></div>`;
    html += secCab(mapa.nome, 'A luta está rolando. Acompanhe ao vivo ou volte depois para ver o resultado.', 'Acaba em ' + fmtMMSS(mapa.partida.fimLuta - agora()));
    html += sobrevivaHtmlLuta(mapa, false);
    html += sobrevivaFileirasMapa(mapa, sv);
  } else if (mapa.estado === 'concluido') {
    html += `<div class="jan-acoes" style="justify-content:flex-start;margin-bottom:10px"><button class="bt sec" id="sv-voltar">← Mapas</button></div>`;
    html += sobrevivaHtmlResultado(mapa);
    html += secCab('Replay da luta', 'A luta completa, rodada por rodada.', '');
    html += sobrevivaHtmlLuta(mapa, true);
    html += sobrevivaFileirasMapa(mapa, sv);
  } else {
    html += `<div class="jan-acoes" style="justify-content:flex-start;margin-bottom:10px"><button class="bt sec" id="sv-voltar">← Mapas</button></div><div class="info alerta">Este mapa está bloqueado. Conclua o mapa anterior primeiro.</div>`;
  }
  el.innerHTML = html;

  const btVoltar = $('#sv-voltar', el); if (btVoltar) btVoltar.onclick = () => { sobrevivaMapaIdx = null; sobrevivaSelecionados = null; desenharSobreviva(); };
  el.querySelectorAll('[data-mapa]').forEach(b => b.onclick = () => { sobrevivaMapaIdx = +b.dataset.mapa; sobrevivaSelecionados = null; desenharSobreviva(); });
  const btNovaEtapa = $('#sv-nova-etapa', el); if (btNovaEtapa) btNovaEtapa.onclick = async () => { if (await executarAcao('survival.new-stage')) desenharSobreviva(); };
  if (mapa && mapa.estado === 'aberto') {
    el.querySelectorAll('[data-quad]:not(:disabled)').forEach(b => b.onclick = () => {
      const id = b.dataset.quad;
      if (sobrevivaSelecionados.has(id)) sobrevivaSelecionados.delete(id);
      else if (sobrevivaSelecionados.size < P.sobrevivaMaxPersonagens) sobrevivaSelecionados.add(id);
      desenharSobreviva();
    });
    const btIniciar = $('#sv-iniciar', el);
    if (btIniciar) btIniciar.onclick = async () => {
      if (!sobrevivaSelecionados.size) return;
      if (await executarAcao('survival.start', { mapIndex: sobrevivaMapaIdx, characterIds: [...sobrevivaSelecionados] })) {
        sobrevivaSelecionados = null; atualizarMoedas(); desenharSobreviva();
      }
    };
  }
  el.querySelectorAll('[data-recarregar]').forEach(b => b.onclick = async () => {
    const p = sv.personagens.find(x => x.id === b.dataset.recarregar); if (!p) return;
    if (await executarAcao('survival.recharge', { characterId: p.id })) { atualizarMoedas(); desenharSobreviva(); }
  });
}

/* ---------- Caçada: estado, relógio e resultado são mantidos pela API; o navegador só apresenta. ---------- */
let cacadaTelaAberta = false, cacadaVendoHistorico = false, cacadaEntrou = false, cacadaSessaoVisivel = null;
// seleção de guerreiros de reserva pra mandar pra Caçada (dono, 22/12/2026) — zerada sempre que a tela
// de configuração é reaberta do zero (telaCacada()), igual ao resto do fluxo de entrada.
let cacadaSelecionados = new Set();
// Guerreiros elegíveis pra Caçada (dono, 22/12/2026): reservas do inventário, NUNCA os vinculados à
// formação do comandante ("não pode estar na ficha do comandante... somente os que não tiver
// vinculado"), nem os já ocupados numa marcha.
function cacadaOrdenados() {
  const tropa = new Set(Array.isArray(E.comandante.tropaIds) ? E.comandante.tropaIds : []);
  const emMarcha = new Set((E.marchas || []).flatMap(m => (m.soldados || []).map(s => s.id)));
  return [...E.soldados].filter(s => !tropa.has(s.id) && !emMarcha.has(s.id) && s.ativo !== false && s.vida > 0)
    .sort((a, b) => R.MERC_RARIDADES.indexOf(b.raridade || 'Comum') - R.MERC_RARIDADES.indexOf(a.raridade || 'Comum'));
}
// vivos/total/vida real da Caçada ativa, calculados no cliente a partir de E.soldados (fonte real de
// vida persistente de cada guerreiro) + E.cacada.soldadosIds (quem foi mandado) — o servidor não manda
// mais um "pool" agregado pronto (reformulado 22/12/2026: cada guerreiro tem vida própria de verdade).
function cacadaSquad() {
  const c = E.cacada;
  if (!c?.soldadosIds?.length) return { total: 0, vivos: [], vidaAtual: 0, vidaMax: 0, escudoAtual: 0, escudoMax: 0 };
  const ids = new Set(c.soldadosIds);
  const todos = E.soldados.filter(s => ids.has(s.id));
  const emCampo = new Set(c.soldadosEmCampoIds || c.soldadosIds);
  const vivos = todos.filter(s => emCampo.has(s.id) && s.vida > 0);
  return { total: c.soldadosIds.length, vivos,
    vidaAtual: vivos.reduce((n, s) => n + Math.max(0, s.vida || 0), 0), vidaMax: todos.reduce((n,s) => n + R.energiaMaxGuerreiro(s), 0),
    escudoAtual: vivos.reduce((n, s) => n + Math.max(0, s.escudo || 0), 0), escudoMax: c.soldadosIds.length * P.escudoMax };
}
// Caçada: tela cheia (pedido do dono, 19/12/2026 — "eu quero tela inteira... clica e volta pro menu
// normal e o jogo continua rolando"), igual telaAtaque()/telaBase(). Voltar não para a dungeon: ela
// continua avançando no tempo real por trás (cacadaAvancar roda no tick de 1s mesmo com a tela fechada).
// Ranking global da Caçada (dono, 22/12/2026: "a nível jogo", entre todos os jogadores) — buscado 1x ao
// entrar na tela (não é dado em tempo real por tick como o resto do estado; um placar pode ficar
// alguns instantes desatualizado sem problema) e redesenha quando chega.
let cacadaRanking = null;
async function cacadaCarregarRanking() {
  try { cacadaRanking = await apiRequest('/api/idlewar/cacada-ranking'); if (cacadaTelaAberta) desenharCacada(); }
  catch { /* sem ranking agora: o painel simplesmente não mostra os recordes desta vez */ }
}
function telaCacada() {
  cacadaVendoHistorico = false;
  cacadaEntrou = false;
  cacadaSessaoVisivel = null;
  cacadaSelecionados = new Set();
  cacadaReporAberto = false;
  cacadaReporSelecionados = new Set();
  cacadaTelaAberta = true;
  app.innerHTML = `<section class="tela cc-tela">
  <div id="barra"><span class="nome pn">Caçada</span><button class="mini-bt" id="cc-voltar">Voltar</button></div>
  <div class="cc-box" id="cc-corpo"></div></section>`;
  $('#cc-voltar').onclick = () => { cacadaTelaAberta = false; cacadaAnimParar(); telaJogo(); };
  desenharCacada();
  void cacadaCarregarRanking();
}
// Card da Caçada: atributos e habilidade da própria carta; a habilidade estável por ID também aparece na Tropa.
const CC_ICONES = { ataque: '⚔', defesa: '🛡', vida: '❤', critico: '🎯', bonus: '✨', sorte: '🍀', resistencia: '🧿' };
const CC_STAT_ORDEM = ['ataque', 'defesa', 'vida', 'critico', 'bonus', 'sorte', 'resistencia'];
const CC_STAT_NOME = { ataque: 'Ataque', defesa: 'Defesa', vida: 'Energia', critico: 'Crítico', bonus: 'Bônus', sorte: 'Sorte', resistencia: 'Resistência' };
function cacadaHabilidade(s) { return R.habilidadeMercenario(s); }
function cacadaConfigHtml() {
  const ordenados = cacadaOrdenados();
  // só mantém selecionados os que ainda estão elegíveis (ex.: entraram numa marcha enquanto a tela
  // estava aberta) e respeita o teto atual (dono, 22/12/2026: 10 agora, meta futura de até 20).
  const elegiveisIds = new Set(ordenados.map(s => s.id));
  cacadaSelecionados = new Set([...cacadaSelecionados].filter(id => elegiveisIds.has(id)).slice(0, P.cacadaMaxSoldados));
  const selecionados = ordenados.filter(s => cacadaSelecionados.has(s.id));
  const attrs = R.statsComandante(selecionados, {});
  const quads = CC_STAT_ORDEM.map(k => `<span class="cc-st" title="${CC_STAT_NOME[k]} total dos guerreiros escolhidos"><i>${CC_ICONES[k]}</i>${attrs[k]}</span>`).join('');
  const resumo = cacadaClasseResumo(1);
  let html = secCab('Caçada', 'Guerreiros de reserva (fora da formação do comandante) lutam sozinhos, farmando GMC.',
    E.cacadaRecorde ? 'Melhor classe: ' + E.cacadaRecorde : '');
  if (!ordenados.length) {
    html += '<div class="info alerta">Você não tem guerreiros de reserva disponíveis (ativos, com vida e fora da formação do comandante e de marchas) pra mandar pra Caçada.</div>';
    if ((E.cacadaHistorico || []).length) html += '<div class="jan-acoes"><button class="bt sec" id="cc-historico">Ver histórico da Caçada</button></div>';
    return html;
  }
  const rosterHtml = ordenados.map(s => {
    const chosen = cacadaSelecionados.has(s.id);
    return `<button type="button" class="cmd-carta${chosen ? ' sel' : ''}" data-cc-soldier="${esc(String(s.id))}">
      <span class="cmd-carta-nome"><b>${esc(nomeMercenario(s))}</b><small style="color:${R.MERC_COR[s.raridade || 'Comum'] || 'inherit'}">${esc(s.raridade || 'Comum')} · Nível ${s.nivel || 1} · ${Math.round(s.vida)}/${R.energiaMaxGuerreiro(s)} energia</small></span>
      <span class="cmd-carta-estado">${chosen ? 'Na Caçada' : 'Reserva'}</span>
    </button>`;
  }).join('');
  html += `<div class="caixa-sec"><span class="rot-sec">Escolha até ${P.cacadaMaxSoldados} guerreiros de reserva · ${selecionados.length}/${P.cacadaMaxSoldados} escolhidos</span><div class="cmd-formacao-lista">${rosterHtml}</div></div>`;
  if (selecionados.length) {
    html += `<div class="caixa-sec"><span class="rot-sec">Atributos totais dos guerreiros escolhidos</span><div class="cc-stats">${quads}</div><div class="ajuda">Energia real na Caçada: ${selecionados.reduce((n, s) => n + s.vida, 0)}/${selecionados.reduce((n,s) => n + R.energiaMaxGuerreiro(s), 0)}. Cada guerreiro tem energia própria: quem zerar sai da Caçada e volta pro inventário pra recarregar — dá pra repor outro guerreiro no lugar.</div></div>`;
  }
  html += `<div class="info">Classe 1: cerca de ${resumo.qtd} monstros, principalmente ${esc(resumo.principal)}. Dungeon solo, infinita (só fica mais difícil). Você farma só GMC — chance por monstro morto, maior nas classes baixas e caindo conforme sobe (piso de 5%).</div>`;
  html += `<div class="jan-acoes">${(E.cacadaHistorico || []).length ? '<button class="bt sec" id="cc-historico">Ver histórico</button>' : '<span></span>'}<span class="ajuda">${E.cacadaRecordeTempoMs ? 'Recorde: ' + cacadaFormatarDuracao(E.cacadaRecordeTempoMs) : ''}</span><button class="bt" id="cc-iniciar" ${selecionados.length ? '' : 'disabled'}>Começar Caçada</button></div>`;
  return html;
}
function cacadaLigarConfig(el) {
  el.querySelectorAll('[data-cc-soldier]').forEach(bt => bt.onclick = () => {
    const id = bt.dataset.ccSoldier;
    if (cacadaSelecionados.has(id)) cacadaSelecionados.delete(id);
    else if (cacadaSelecionados.size < P.cacadaMaxSoldados) cacadaSelecionados.add(id);
    desenharCacada();
  });
  const btIniciar = $('#cc-iniciar', el);
  if (btIniciar) btIniciar.onclick = () => cacadaIniciar();
  const btHistorico = $('#cc-historico', el);
  if (btHistorico) btHistorico.onclick = () => { cacadaVendoHistorico = true; desenharCacada(); };
}
// entrada da caçada (pedido do dono, 19/12/2026: "quando a gente entra, clica lá, caçada, aparece um mapa
// vazio... bota um botãozinho de entrar"): em vez de cair direto na escolha de soldados, mostra primeiro
// o mapa real (o mesmo que a caçada usa, sem marcadores ainda) com um botão "Entrar" por cima — só aí
// é que abre a tela de escolher os 10 soldados.
// resumo da classe que vai encontrar (pedido do dono, 19/12/2026: mostrar quantos monstros tem e qual o
// principal ANTES de clicar Entrar, pra ajudar a decidir quantos soldados mandar). Toda caçada nova começa
// na classe 1 (cacadaIniciar() sempre zera a classe), então a prévia é sempre da classe 1.
function cacadaClasseResumo(classe) {
  const formula = P.cacadaQtdBase + Math.floor((classe - 1) / P.cacadaQtdPorClasses);
  const qtd = Math.max(1, Math.min(P.cacadaMaxSoldados, formula));
  const principal = R.CACADA_MONSTROS[(classe - 1) % R.CACADA_MONSTROS.length];
  return { qtd, principal: principal.nome };
}
// recorde de tempo de sobrevivência (pedido do dono, 19/12/2026: "vamos manter um recorde... de tempo...
// pode ser um recorde, sim" — escolhido entre as opções apresentadas: tempo de sobrevivência, ou seja,
// quanto tempo a expedição durou do início até acabar, seja por eliminação ou por "Chamar a tropa de volta").
function cacadaFormatarDuracao(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  if (h > 0) return h + 'h ' + m + 'm';
  if (m > 0) return m + 'm ' + r + 's';
  return r + 's';
}
// o dono pediu pra ver só o mapa (19/12/2026, em cima de uma captura com tudo riscado menos "Voltar" e
// "Entrar"): "vamos deixar o mapa, só o mapa, sozinho, sem essas marcas". Tirado o título, o texto e a
// linha de botões que tinha aqui antes (resumo da classe, Ver histórico, recorde) — essas informações
// continuam existindo, só que agora na tela de escolher os soldados (`cacadaConfigHtml`), não aqui.
// Segunda rodada (19/12/2026): ele apontou que ainda sobrava a caixa branca com borda/sombra ao redor
// do mapa — "eu quero somente o mapa, sem borda, sem nada". A classe `cc-box-crua` (ligada em
// `desenharCacada`) zera esse visual de cartão só nessa tela; aqui o mapa preenche 100% do espaço.
function cacadaEntradaHtml() {
  return `<div class="mapa-wrap cc-entrada"></div>`;
}
function cacadaLigarEntrada(el) {
  const mw = $('.mapa-wrap', el);
  // câmera com um leve zoom/deslocamento aleatório a cada visita (sugestão minha, aprovada pelo dono,
  // 19/12/2026) — só roda uma vez por visita (esta função só é chamada quando a entrada é montada do
  // zero; enquanto ela já está montada, desenharCacada() nem chega aqui de novo), puramente visual.
  const panAleatorio = () => +((Math.random() * 2 - 1) * 0.8).toFixed(2);
  const opts = { zoomInicial: +(1.15 + Math.random() * 0.35).toFixed(2), panXFrac: panAleatorio(), panYFrac: panAleatorio() };
  cacadaMontarMapa(mw, [], opts);
  const bt = document.createElement('button');
  bt.type = 'button'; bt.className = 'bt'; bt.id = 'cc-entrar'; bt.textContent = 'Entrar';
  mw.appendChild(bt);
  bt.onclick = () => { cacadaEntrou = true; desenharCacada(); };
}
// histórico de expedições (pedido do dono, 19/12/2026: "quero ver a caçada anterior" — um registro de
// verdade, não só a tela de resultado que some ao clicar "Nova caçada"). Guarda as últimas 20.
function cacadaHistoricoHtml() {
  const h = E.cacadaHistorico || [];
  let html = secCab('Histórico da Caçada', 'Suas últimas expedições.', '');
  if (!h.length) html += '<div class="info">Nenhuma caçada concluída ainda.</div>';
  else html += '<div class="caixa-sec">' + h.slice().reverse().map(r => {
    // registros antigos (antes da reformulação de 22/12/2026) davam material, não GMC; registros novos
    // não têm mais r.item/r.material — distingue pelos dois pra não rotular GMC de "Madeira bruta".
    const recompensaTxt = (r.item || r.material)
      ? `${r.recompensa} ${esc(R.ITENS_MERCADO[r.item]?.nome || (material(r.material) || material(E.material)).produtos[0][1])}`
      : `${r.recompensa} GMC`;
    const perdas = (r.soldadosPerdidos || []).map(s => esc(nomeMercenario(s))).join(', ');
    // registros antigos (antes do recorde de tempo) não têm duracaoMs — não inventa um "0s" pra eles
    return `<div class="info" style="margin-bottom:8px">
      <b>Classe ${r.classe}</b> · ${r.monstrosMortos} monstros derrotados · ${recompensaTxt}<br>
      <small>${esc(r.motivo)} · ${r.meusVivos}/${r.meusTotal} sobreviventes${typeof r.duracaoMs === 'number' ? ' · sobreviveu ' + cacadaFormatarDuracao(r.duracaoMs) : ''} · ${new Date(r.quando).toLocaleString('pt-BR')}</small>
      ${perdas ? `<br><small>Saíram da Caçada por energia zerada: ${perdas}</small>` : ''}
    </div>`;
  }).join('') + '</div>';
  html += `<div class="jan-acoes"><button class="bt sec" id="cc-historico-voltar">Voltar</button></div>`;
  return html;
}
async function cacadaIniciar() {
  const soldierIds = [...cacadaSelecionados];
  if (!soldierIds.length) return;
  if (await executarAcao('hunt.start', { soldierIds })) { cacadaSelecionados = new Set(); desenharCacada(); }
}
// pontos da dungeon: o jogador é um marcador único do comandante; cada monstro e cada membro de bot
// continuam como bonequinhos individuais, conforme a regra original de apresentação da Caçada.
// x/y/raio: centro e tamanho da "zona de patrulha" de cada grupo (tropa, monstros, cada time de bot),
// onde cada unidade do grupo sorteia seu próprio canto pra passear (cacadaDisperso), espalhando todo
// mundo pelo mapa amplo em vez de ficar tudo empilhado num só pixel.
// A prévia vem do servidor com a semente da caçada. O navegador não calcula ondas nem resultados.
function cacadaPreviaOnda(c) {
  return c.ultimaOndaInfo || { monstros: [], bots: [], previa: true };
}
// Combate visual de verdade (pedido do dono, 19/12/2026 e retomado em 19/12/2026 numa 2ª etapa: "soldados e
// monstros se movem pelo campo, procuram o inimigo mais próximo e andam até ele... ao chegar perto, atacam
// com animação de golpe... o alvo toma dano: pisca em vermelho e a barra de vida diminui... quem chega a
// zero cai com animação e some"). O RESULTADO da luta continua vindo do mesmo cálculo de sempre (nada mudou
// na matemática — "mantém o cálculo atual, só anima"); o que esta função devolve é só QUEM está vivo agora e
// com que fração de vida, pra tela desenhar. O MOVIMENTO pelo campo (procurar inimigo mais próximo, andar,
// golpear) é cosmético, calculado à parte em cacadaAnimTick() — não existe no cálculo da luta em si.
function cacadaPontos(c) {
  const nn = nn2(cmd(E.comandante.n).n);
  const temArteTropa = EXISTE && EXISTE.has('tropa-' + nn + '-est1-d01');
  const familiaTropa = temArteTropa ? 'tropa-' + nn + '-est1' : null;
  const iconeTropa = temArteTropa ? familiaTropa + '-idle' : 'card-atacar';
  const pontos = [];
  // Guerreiros de reserva, não mais o comandante (dono, 22/12/2026): cada um dos até cacadaMaxSoldados
  // guerreiros vivos é seu próprio bonequinho, com vida própria de verdade — nada de bots/outros
  // jogadores, só você e os monstros.
  // ainda não resolveu nenhuma onda nesta caçada (os 1ºs instantes depois de "Começar caçada") ou é um
  // estado salvo de antes dessa mudança: mostra uma prévia parada, barras cheias, sem duelo ainda rolando.
  if (!c.ondaAoVivo) {
    cacadaSquad().vivos.forEach(s => {
      pontos.push({ id: 'eu-' + s.id, dono: 'eu', nome: nomeMercenario(s), vidaFrac: 1, escudoFrac: 0,
        icone: iconeTropa, eu: true, familia: familiaTropa });
    });
    const i = cacadaPreviaOnda(c);
    i.monstros.forEach(m => { for (let k = 0; k < m.vivos; k++) {
      const mnn = nn2(m.n), temArte = EXISTE && EXISTE.has('monstro-' + mnn + '-d01');
      pontos.push({ id: 'monstro-' + m.n + '-' + k, dono: 'monstros', nome: m.nome, vidaFrac: 1, escudoFrac: 0,
        icone: temArte ? 'monstro-' + mnn + '-d01' : 'card-atacar', familia: temArte ? 'monstro-' + mnn : null });
    } });
    return pontos;
  }
  const ao = c.ondaAoVivo;
  const inicioVisual = ao.replayInicio ?? ao.inicio;
  const decorrido = Math.max(0, Math.min(P.cacadaOndaDuracaoMs, agora() - inicioVisual));
  const vistos = ao.resultado.log.filter(l => l.t <= decorrido);
  const vidaMax = ao.resultado.vidaMax;
  const vidasAgora = (vistos.length && vistos[vistos.length - 1].vidas) || vidaMax;
  const escudoMax = ao.resultado.escudoMax || {};
  const escudosAgora = (vistos.length && vistos[vistos.length - 1].escudos) || escudoMax;
  (vidaMax.eu || []).forEach((vMax, k) => {
    const vida = (vidasAgora.eu || vidaMax.eu)[k];
    if (vida <= 0) return;
    const escudo = (escudosAgora.eu || escudoMax.eu || [])[k] || 0;
    pontos.push({ id: 'eu-' + k, dono: 'eu', nome: 'Guerreiro', vidaFrac: Math.max(0, Math.min(1, vida / Math.max(1, vMax))),
      escudoFrac: Math.max(0, Math.min(1, escudo / Math.max(1, (escudoMax.eu || [])[k] || 1))),
      icone: iconeTropa, eu: true, familia: familiaTropa });
  });
  ao.onda.defensores.forEach((d, idx) => {
    const vida = (vidasAgora['monstros'] || vidaMax['monstros'])[idx];
    if (vida <= 0) return;
    const mnn = nn2(d.tipo), temArte = EXISTE && EXISTE.has('monstro-' + mnn + '-d01');
    pontos.push({ id: 'monstro-' + idx, dono: 'monstros', nome: R.CACADA_MONSTROS.find(m => m.n === d.tipo).nome,
      vidaFrac: Math.max(0, Math.min(1, vida / vidaMax['monstros'][idx])), escudoFrac: 0,
      icone: temArte ? 'monstro-' + mnn + '-d01' : 'card-atacar', familia: temArte ? 'monstro-' + mnn : null });
  });
  return pontos;
}
// mapa real da dungeon, preenchendo a tela toda de verdade (pedido do dono, 19/12/2026: "eu quero um
// mapa real... tela inteira... real", sem as faixas azuis vazias do lado — por isso aqui o mapa cobre
// 100% do espaço disponível, cortando a sobra, em vez de encolher pra caber inteiro como o mapa do
// Atacar faz. Marcadores da Caçada em vez das fortalezas dos outros senhores. Toque mostra o status.
// `opts.zoomInicial`/`panXFrac`/`panYFrac` são só usados pela tela de entrada (sugestão minha, aprovada
// pelo dono em 19/12/2026 — "deixar a câmera levemente deslocada/zoomada num ponto diferente a cada
// visita... sem mexer em nada do jogo"): um leve zoom e deslocamento aleatórios, só visual, que nunca
// mostram além da borda da imagem (o deslocamento máximo acompanha o zoom escolhido). Sem `opts`, o
// comportamento é idêntico a sempre (zoom 1, centralizado) — não afeta o mapa durante a caçada em si.
function cacadaMontarMapa(alvo, pontos, opts) {
  opts = opts || {};
  // mapa exclusivo da Caçada, exigido pelo dono (19/12/2026); cai no mapa de Valdora só se ainda não existir
  const fundoCacada = (EXISTE && EXISTE.has('mapa-cacada')) ? 'mapa-cacada' : 'mapa-valdora';
  alvo.innerHTML = `<div class="mapa"><img src="${ART(fundoCacada)}" alt="Terreno da Caçada"></div>
    <div class="cc-zoom${opts.flutuante ? ' cc-zoom-flot' : ''}"><button type="button" id="cc-mais" aria-label="Mais zoom">+</button><button type="button" id="cc-menos" aria-label="Menos zoom">−</button></div>`;
  const caixa = $('.mapa', alvo), wrap = alvo;
  let zoom = opts.zoomInicial || 1;
  const panXFrac = opts.panXFrac || 0, panYFrac = opts.panYFrac || 0;
  function aplicarZoom() {
    const w = parseFloat(caixa.style.width) || 0, h = parseFloat(caixa.style.height) || 0;
    // deslocamento máximo = metade da sobra que o zoom cria além do tamanho normal, com uma margem de
    // segurança (85%) pra nunca revelar fundo vazio nas bordas.
    const maxPanX = w * (zoom - 1) / 2 * 0.85, maxPanY = h * (zoom - 1) / 2 * 0.85;
    const px = panXFrac * maxPanX, py = panYFrac * maxPanY;
    caixa.style.transform = `translate(calc(-50% + ${px}px), calc(-50% + ${py}px)) scale(${zoom})`;
    // janela VISÍVEL do mapa, em fração (0..1) do próprio quadro (mesmo sistema de coordenadas que
    // cacadaAnimTick usa pra andar) — recalculada a cada zoom/redimensionamento, pra nenhum personagem
    // andar pra uma área que o corte "cover" ou o zoom deixaram fora da tela (pedido do dono, 19/12/2026:
    // "sem cortar os personagens"). Sem isso, teria que adivinhar uma faixa seguro fixa; assim ela se ajusta
    // sozinha pra qualquer tamanho de tela e qualquer zoom escolhido.
    if (opts.flutuante && w > 0 && h > 0) {
      const W = wrap.clientWidth, H = wrap.clientHeight;
      const meioX = (W / 2) / (w * zoom), meioY = (H / 2) / (h * zoom);
      const centroX = 0.5 - px / (w * zoom), centroY = 0.5 - py / (h * zoom);
      cacadaVisivel = { minX: centroX - meioX, maxX: centroX + meioX, minY: centroY - meioY, maxY: centroY + meioY };
    }
  }
  function ajustar() {
    const W = wrap.clientWidth, H = wrap.clientHeight;
    // cobre (crop), não encolhe pra caber: pega sempre a maior dimensão, cortando a sobra nas bordas
    let w, h;
    if (W / H > MAPA_PROP) { w = W; h = w / MAPA_PROP; } else { h = H; w = h * MAPA_PROP; }
    caixa.style.width = w + 'px'; caixa.style.height = h + 'px';
    aplicarZoom();
  }
  ajustar(); new ResizeObserver(ajustar).observe(wrap);
  $('#cc-mais', alvo).onclick = () => { zoom = Math.min(2.5, +(zoom + 0.25).toFixed(2)); aplicarZoom(); };
  $('#cc-menos', alvo).onclick = () => { zoom = Math.max(1, +(zoom - 0.25).toFixed(2)); aplicarZoom(); };
  cacadaMarcadores = {};
  cacadaAtualizarDuelo(caixa, pontos);
}
// jitter orgânico estável a partir do próprio id (sempre o mesmo resultado pro mesmo id) — usado só pra
// espalhar o PONTO DE ENTRADA de cada unidade (tropa embaixo, inimigos no alto), pra ninguém nascer
// empilhado no mesmo pixel; depois disso cada um anda sozinho atrás do inimigo mais próximo (cacadaAnimTick).
function cacadaDisperso(id, cx, cy, rx, ry) {
  // dois hashes tipo FNV-1a (sementes/primos diferentes) pra não dar linha reta em ids parecidos
  // (ex.: "eu-s0".."eu-s9" só mudam no último caractere — um hash simples deixava todo mundo enfileirado)
  let h1 = 2166136261, h2 = 374761393;
  for (let k = 0; k < id.length; k++) {
    const c = id.charCodeAt(k);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ (c + 7), 2654435761);
  }
  h1 ^= h1 >>> 15; h2 ^= h2 >>> 13;
  const r1 = ((h1 >>> 0) % 10007) / 10007, r2 = ((h2 >>> 0) % 10007) / 10007;
  return { x: cx + (r1 * 2 - 1) * rx, y: cy + (r2 * 2 - 1) * ry };
}
// cria/atualiza o marcador de cada unidade viva (soldado, monstro, bot), com uma barrinha de vida em cima
// da cabeça (pedido do dono, 19/12/2026) — sem rótulo fixo de nome (com 50+ ao mesmo tempo, um nome
// flutuando em cada um viraria poluição visual); toque mostra quem é no toast. A POSIÇÃO de quem já existe
// não é mexida aqui (isso é trabalho contínuo de cacadaAnimTick) — só a vida, e a entrada/saída da luta:
// quando a vida de verdade (vinda do cálculo) baixa, pisca em vermelho; quando chega a zero, cai com uma
// animação e só depois some de vez (não trava mais a posição de quem continua vivo do lado dele).
function cacadaAtualizarDuelo(caixa, pontos) {
  const vistos = new Set();
  for (const p of pontos) {
    vistos.add(p.id);
    let st = cacadaMarcadores[p.id];
    if (!st) {
      // ponto de entrada (pedido do dono, 20/12/2026: "eu quero os monstros já no mapa, não vindo lá de
      // trás") — todo mundo (comandante, bots, monstros) já nasce espalhado dentro da área VISÍVEL do mapa
      // desde o 1º quadro, sem ninguém entrando andando de fora da tela.
      const centroXVisivel = (cacadaVisivel.minX + cacadaVisivel.maxX) / 2;
      const centroYVisivel = (cacadaVisivel.minY + cacadaVisivel.maxY) / 2;
      const larguraXVisivel = Math.max(0.06, (cacadaVisivel.maxX - cacadaVisivel.minX) * 0.8);
      const alturaYVisivel = Math.max(0.06, (cacadaVisivel.maxY - cacadaVisivel.minY) * 0.8);
      const disp = cacadaDisperso(p.id, centroXVisivel, centroYVisivel, larguraXVisivel / 2, alturaYVisivel / 2);
      const d = document.createElement('div');
      d.className = 'marca cc-bicho' + (p.eu ? ' eu' : '');
      d.innerHTML = '<div class="cc-escudo"><i></i></div><div class="cc-vida"><i></i></div><img alt="">';
      d.onclick = ev => { ev.stopPropagation(); const atual = cacadaMarcadores[p.id]; toast(atual ? atual.nome : p.nome); };
      caixa.appendChild(d);
      // direção inicial 1 (de frente) — cacadaAnimTick ajusta pra virar pro alvo assim que ele existir.
      st = cacadaMarcadores[p.id] = { id: p.id, el: d, img: d.querySelector('img'), barra: d.querySelector('.cc-vida i'), barraEscudo: d.querySelector('.cc-escudo i'),
        nome: p.nome, eu: !!p.eu, dono: p.dono, x: disp.x, y: disp.y, vidaFrac: 1, escudoFrac: 0, lutando: false, proximoGolpe: 0, estado: 'vivo',
        fam: p.familia, dir: 1, transiteAte: 0, passo: 0 };
      d.style.left = st.x * 100 + '%'; d.style.top = st.y * 100 + '%';
      d.style.transform = 'translate(-50%,-80%)';
      definirArte(st.img, cacadaPoseBase(st.fam, st.dir) || p.icone, 'card-atacar');
    }
    st.nome = p.nome;
    const frac = Math.max(0, Math.min(1, p.vidaFrac == null ? 1 : p.vidaFrac));
    const shieldFrac = Math.max(0, Math.min(1, p.escudoFrac == null ? 0 : p.escudoFrac));
    if (st.estado === 'vivo' && (frac < st.vidaFrac - 0.001 || shieldFrac < st.escudoFrac - 0.001)) {
      // perdeu vida de verdade nesta atualização (vindo do cálculo da luta, não do loop de movimento) —
      // este É o instante de impacto de verdade (dado real, não cosmético), então é aqui que a pose de
      // dano troca (pedido do dono, 2º pedido de 19/12/2026: "o dano aplicado tem que cair no quadro de
      // impacto do ataque"). Pisca em vermelho sempre (pedido original); quem tem pose própria de "levar
      // dano" na direção atual mostra ela por um instante em vez de só a cor (cacadaAnimTick cuida de
      // voltar pra pose de base depois, passado `transiteAte`).
      st.el.classList.remove('cc-atingido'); void st.el.offsetWidth; st.el.classList.add('cc-atingido');
      const poseDano = cacadaPoseDano(st.fam, st.dir);
      if (poseDano) { definirArte(st.img, poseDano, 'card-atacar'); st.transiteAte = performance.now() + 320; }
    }
    st.vidaFrac = frac;
    st.escudoFrac = shieldFrac;
    st.el.classList.toggle('cc-sem-escudo', shieldFrac <= 0.001);
    st.barra.style.width = Math.round(frac * 100) + '%';
    st.barra.style.background = cacadaCorBarraVida(frac);
    st.barraEscudo.style.width = Math.round(shieldFrac * 100) + '%';
  }
  for (const id in cacadaMarcadores) {
    const st = cacadaMarcadores[id];
    if (vistos.has(id) || st.estado !== 'vivo') continue;
    // a vida zerou e a unidade saiu da cena — cai com uma animação; o registro fica no histórico
    // (pedido do dono: "quem chega a zero cai com animação e some"). Quem tem pose própria de queda na
    // direção atual (hoje só a tropa/bots) troca pra ela antes de cair; monstro (sem essa arte ainda)
    // continua caindo com a última pose que tinha, só por transform/opacidade.
    st.estado = 'caindo'; st.lutando = false;
    const poseQueda = cacadaPoseQueda(st.fam, st.dir);
    if (poseQueda) definirArte(st.img, poseQueda, 'card-atacar');
    st.img.style.transform = ''; // solta o balanço/inclinação de andar, pra não brigar com a queda
    st.el.style.transform = ''; // solta o posicionamento fixo inline, deixa a classe abaixo animar sozinha
    st.el.classList.add('cc-caindo');
    setTimeout(() => { if (cacadaMarcadores[id] === st) { st.el.remove(); delete cacadaMarcadores[id]; } }, 650);
  }
}
let cacadaMarcadores = {};
function definirArte(img, nome, reserva) {
  const alvo = (EXISTE && !EXISTE.has(nome)) ? reserva : nome;
  // cacadaAnimTick roda em requestAnimationFrame; não recarrega o mesmo sprite a cada quadro.
  if (img.dataset.arteAtual === alvo) return;
  img.dataset.arteAtual = alvo;
  const src = ART(alvo);
  img.onerror = () => {
    // Uma falha atrasada de uma pose antiga não deve substituir uma pose mais nova.
    if (img.dataset.arteAtual !== alvo || img.getAttribute('src') !== src) return;
    img.onerror = null;
    img.src = ART(reserva);
  };
  img.src = src;
}
// poses REAIS por direção (pedido do dono, 2º pedido de 19/12/2026: "duelo real, um de frente pro outro,
// não todos virados pro mesmo lado... movimentação real, não parado tremendo simulando que tá batendo").
// A tropa (recolorida por comandante a partir do conjunto de referência "d01-d08" com 8 poses cada, lido
// por scripts/artes/gera_tropas.py) tem arte de verdade de ataque/defesa/dano/queda EM CADA UMA DAS 8
// DIREÇÕES — por isso quem luta de fato vira pro lado certo, sem precisar espelhar (scaleX) nenhuma pose
// genérica. Monstro ainda não tem essa riqueza (só o `-ataque` de sempre, sem versão por direção nem
// defendendo/cambaleando/caindo) — por isso cai nos fallbacks mais simples abaixo, continuando como antes
// enquanto a arte dele não existir (ver prompt pendente na Bíblia).
function cacadaPoseBase(fam, dir) {
  if (!fam || !EXISTE) return null;
  const nome = fam + '-d' + nn2(dir);
  return EXISTE.has(nome) ? nome : null;
}
function cacadaPoseAtaque(fam, dir) {
  if (!fam || !EXISTE) return null;
  const dd = nn2(dir);
  if (EXISTE.has(fam + '-d' + dd + '-atacando')) return fam + '-d' + dd + '-atacando';
  if (EXISTE.has(fam + '-atacando')) return fam + '-atacando';
  if (EXISTE.has(fam + '-ataque')) return fam + '-ataque';
  return null;
}
function cacadaPoseDefesa(fam, dir) {
  if (!fam || !EXISTE) return null;
  const nome = fam + '-d' + nn2(dir) + '-defendendo';
  return EXISTE.has(nome) ? nome : null;
}
function cacadaPoseDano(fam, dir) {
  if (!fam || !EXISTE) return null;
  const dd = nn2(dir);
  if (EXISTE.has(fam + '-d' + dd + '-cambaleando')) return fam + '-d' + dd + '-cambaleando';
  return EXISTE.has(fam + '-cambaleando') ? fam + '-cambaleando' : null;
}
function cacadaPoseQueda(fam, dir) {
  if (!fam || !EXISTE) return null;
  const dd = nn2(dir);
  if (EXISTE.has(fam + '-d' + dd + '-caindo')) return fam + '-d' + dd + '-caindo';
  return EXISTE.has(fam + '-caindo') ? fam + '-caindo' : null;
}
// --- movimento do duelo (pedido do dono, 19/12/2026): cada unidade viva procura sozinha o inimigo mais
// próximo e anda até ele; ao alcançar, para e golpeia de vez em quando (animação de avanço curto). Isto é
// só COSMÉTICO — gira por cima das posições/estados já calculados acima; não decide quem ganha, quem perde
// vida ou quando alguém sai da luta (isso continua 100% vindo de cacadaResolverUmaOnda/sobrevivaBatalha). ---
const CC_VELOCIDADE = 0.16;   // fração do mapa por segundo
const CC_ALCANCE = 0.055;     // distância (fração do mapa) pra considerar "chegou perto" e golpear
const CC_SEPARACAO = 0.05;    // distância mínima confortável entre aliados, pra não empilhar
// dono, 22/12/2026: "se não tiver guerreiros, os monstros têm que ficar parados" — eles já ficavam
// parados (sem alvo, vx/vy do alvo ficam 0), mas travados bem juntos no ponto onde o último inimigo
// morreu, com poses viradas pra lados diferentes: parado, mas com cara de bagunça/briga. Sem alvo, a
// separação entre aliados usa uma distância bem maior (em vez da CC_SEPARACAO apertada de quem está
// lutando), pra eles se afastarem até um espalhamento confortável e ficarem claramente "descansando".
const CC_SEPARACAO_OCIOSA = 0.16;
const CC_PASSO_FRACAO = 0.045; // fração do mapa percorrida por "passada" (2 balanços), só visual
// janela visível do mapa (fração 0..1), recalculada por cacadaMontarMapa() a cada zoom/redimensionamento —
// o valor aqui é só o chute inicial antes da 1ª medição real.
let cacadaVisivel = { minX: 0, maxX: 1, minY: 0, maxY: 1 };
let cacadaAnimFrame = null, cacadaAnimUltimo = 0, cacadaAnimOnda = null, cacadaAnimSessao = null;
function cacadaAnimParar() {
  if (cacadaAnimFrame) cancelAnimationFrame(cacadaAnimFrame);
  cacadaAnimFrame = null;
}
// (re)liga o loop de movimento. A sincronização recebe um objeto JSON novo a cada consulta, então a onda
// precisa ser identificada por valores estáveis (sessão + início), nunca pela referência do objeto.
function cacadaAnimGarantir(c) {
  const sessao = c.semente ?? c.iniciada ?? null;
  if (sessao !== cacadaAnimSessao) { cacadaAnimSessao = sessao; cacadaAnimOnda = null; }
  const ondaInicio = c.ondaAoVivo?.inicio ?? null;
  if (ondaInicio !== null && ondaInicio !== cacadaAnimOnda) {
    // A prévia já põe as unidades no campo; a primeira resolução transforma essa mesma luta em combate
    // real e deve preservar a posição da tropa. Só ondas seguintes começam uma entrada visual nova.
    if (cacadaAnimOnda !== null) {
      for (const id in cacadaMarcadores) cacadaMarcadores[id].el.remove();
      cacadaMarcadores = {};
    }
    cacadaAnimOnda = ondaInicio;
  }
  if (!cacadaAnimFrame) { cacadaAnimUltimo = performance.now(); cacadaAnimFrame = requestAnimationFrame(cacadaAnimTick); }
}
function cacadaAnimTick(ts) {
  if (!cacadaTelaAberta) { cacadaAnimFrame = null; return; }
  const dt = Math.min(0.1, Math.max(0, (ts - cacadaAnimUltimo) / 1000));
  cacadaAnimUltimo = ts;
  const vivos = Object.values(cacadaMarcadores).filter(st => st.estado === 'vivo');
  for (const st of vivos) {
    // procura o inimigo vivo mais próximo (pedido do dono: "procuram o inimigo mais próximo e andam até
    // ele"). Usa a identidade REAL do time (`dono`: 'eu', 'monstros', ou o id de cada bot) — não o rótulo
    // binário `eu` — porque com `eu` só o comandante tinha um time distinto; todo o resto (monstros E
    // todos os bots) caía no mesmo valor (`undefined === undefined`) e virava "aliado" uns dos outros,
    // fazendo todo mundo mirar só no comandante (bug apontado pelo dono, 20/12/2026: "todo mundo me ataca,
    // mas todo mundo ataca todo mundo... o monstro ataca todo mundo, não tem amigo daí").
    let alvo = null, melhorDist = Infinity;
    for (const outro of vivos) {
      if (outro === st || outro.dono === st.dono) continue;
      const d = Math.hypot(outro.x - st.x, outro.y - st.y);
      if (d < melhorDist) { melhorDist = d; alvo = outro; }
    }
    let vx = 0, vy = 0;
    st.lutando = false;
    if (alvo) {
      const dist = melhorDist || 0.0001;
      const dx = (alvo.x - st.x) / dist, dy = (alvo.y - st.y) / dist;
      if (dist > CC_ALCANCE) { vx = dx; vy = dy; }
      else {
        // pedido do dono, 20/12/2026: "não tem como ficar parado. Anda, acha o inimigo, bate, anda... um
        // movimento igual ao MMO" — em alcance de combate, NUNCA fica estático trocando golpe: continua se
        // reposicionando (circula em volta do alvo, igual uma esgrima de verdade), só mais devagar que uma
        // perseguição. O ataque em si (abaixo) acontece independente desse movimento continuar ou não.
        st.lutando = true;
        vx = -dy * 0.6 + dx * 0.2; vy = dx * 0.6 + dy * 0.2;
      }
      // vira pro alvo de verdade (1 de 8 direções, não só espelhar uma pose genérica) antes de atacar — e
      // continua virado pra ele enquanto anda até lá (pedido do dono, 2º pedido de 19/12/2026: "virar para
      // o alvo antes de atacar"; depois reforçado: "duelo real, um de frente pro outro, não todos virados
      // pro mesmo lado"). ângulo medido a partir de "de frente pra câmera" (y crescendo = frente, d01),
      // girando no sentido horário a cada 45°, igual a ordem real das 8 direções da arte
      // (d01 frente, d02 frente-direita, d03 perfil direito, d04 costas-direita, d05 costas,
      // d06 costas-esquerda, d07 perfil esquerdo, d08 frente-esquerda).
      const ang = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
      st.dir = (Math.round(ang / 45) % 8) + 1;
    }
    // separação suave de aliados muito próximos, pra ninguém ficar empilhado no mesmo ponto — sem alvo
    // (ninguém do outro time vivo), usa a distância bem maior CC_SEPARACAO_OCIOSA, pra espalhar de verdade
    // em vez de só desgrudar o mínimo (ver comentário da constante acima).
    const separacao = alvo ? CC_SEPARACAO : CC_SEPARACAO_OCIOSA;
    for (const aliado of vivos) {
      if (aliado === st || aliado.dono !== st.dono) continue;
      const dx = st.x - aliado.x, dy = st.y - aliado.y, d = Math.hypot(dx, dy);
      if (d > 0.0001 && d < separacao) { const f = (separacao - d) / separacao; vx += (dx / d) * f * 0.7; vy += (dy / d) * f * 0.7; }
    }
    // só trava o movimento mesmo durante a própria janela do golpe (pose de ataque mostrando) — pedido do
    // dono: "bate" é um instante parado pro golpe ler bem, não a luta inteira; fora dessa janela, anda.
    const parado = ts < st.movAte;
    if (!parado) {
      const m = Math.hypot(vx, vy);
      if (m > 0.001) {
        // sem alvo (só espalhando dos aliados), vira pra direção de quem anda — sem isso ficava de
        // costas/de lado andando pro espaço vazio, parecia errado mesmo já indo pro lugar certo.
        if (!alvo) { const ang = (Math.atan2(vx, vy) * 180 / Math.PI + 360) % 360; st.dir = (Math.round(ang / 45) % 8) + 1; }
        // nunca anda pra fora da janela VISÍVEL do mapa (pedido do dono: "sem cortar os personagens") —
        // a margem (mg) é a metade da largura do próprio bonequinho, em fração do mapa. Ninguém mais
        // nasce ou anda fora dessa janela (pedido do dono, 20/12/2026: "quero os monstros já no mapa, não
        // vindo lá de trás") — antes a faixa de baixo de `minY` ficava de propósito aberta pra dar tempo de
        // ver a entrada andando de fora da tela; essa folga não existe mais.
        const mg = 0.025;
        let minX = cacadaVisivel.minX + mg, maxX = cacadaVisivel.maxX - mg;
        let minY = cacadaVisivel.minY + mg, maxY = cacadaVisivel.maxY - mg;
        if (minX > maxX) minX = maxX = (cacadaVisivel.minX + cacadaVisivel.maxX) / 2;
        if (minY > maxY) minY = maxY = (cacadaVisivel.minY + cacadaVisivel.maxY) / 2;
        const passoAntes = st.x, passoAntesY = st.y;
        const velocidade = st.lutando ? CC_VELOCIDADE * 0.5 : CC_VELOCIDADE; // circulando em combate: mais devagar que perseguindo
        st.x = Math.max(minX, Math.min(maxX, st.x + (vx / m) * velocidade * dt));
        st.y = Math.max(minY, Math.min(maxY, st.y + (vy / m) * velocidade * dt));
        // fase do passo ligada à DISTÂNCIA realmente percorrida nesta volta, não ao tempo — assim o balanço
        // da perna nunca fica mais rápido/devagar do que o corpo está de fato andando, e some assim que o
        // personagem para (mesmo que o relógio continue), em vez de continuar balançando "no lugar"
        // (pedido do dono, 2º pedido: "os pés não podem deslizar... a velocidade bate com o passo").
        st.passo += Math.hypot(st.x - passoAntes, st.y - passoAntesY);
      }
    }
    if (st.lutando && ts >= st.proximoGolpe) {
      // ataca com animação de golpe (avanço curto); ritmo levemente variado por unidade, pra não bater
      // todo mundo no mesmo instante (pedido do dono: "ao chegar perto, atacam com animação de golpe").
      // Quando existe a pose de ataque de verdade NA DIREÇÃO ATUAL, mostra ela durante o golpe (volta
      // sozinha pra postura de defesa/repouso depois, via `transiteAte`); sem arte própria (monstro ainda
      // não tem), fica só no efeito do avanço/giro por código, como antes. Só nesse instante o movimento
      // pausa de verdade (`movAte`) — o resto do tempo em alcance, continua se mexendo (ver acima).
      st.el.classList.remove('cc-golpe'); void st.el.offsetWidth; st.el.classList.add('cc-golpe');
      const poseAtaque = cacadaPoseAtaque(st.fam, st.dir);
      if (poseAtaque) { definirArte(st.img, poseAtaque, 'card-atacar'); st.transiteAte = ts + 260; }
      st.movAte = ts + 260;
      st.proximoGolpe = ts + 550 + Math.abs(cacadaDisperso(st.nome + st.proximoGolpe, 0, 0, 1, 0).x) * 500;
    }
    st.el.style.left = (st.x * 100) + '%';
    st.el.style.top = (st.y * 100) + '%';
    st.el.style.transform = 'translate(-50%,-80%)'; // sem espelhar: a arte já tem a direção certa desenhada
    if (ts >= st.transiteAte) {
      // fora da janela de uma pose de ataque/dano recém-mostrada: em alcance de luta, fica na postura de
      // defesa (escudo erguido, de frente pro alvo) quando existe; senão, na pose de base da direção atual.
      const nomeBase = st.lutando ? (cacadaPoseDefesa(st.fam, st.dir) || cacadaPoseBase(st.fam, st.dir))
        : cacadaPoseBase(st.fam, st.dir);
      if (nomeBase) definirArte(st.img, nomeBase, 'card-atacar');
    }
    if (!parado) {
      // balanço de passada: sobe/desce 2x por "comprimento de passo" percorrido (CC_PASSO_FRACAO do mapa),
      // nunca por tempo puro — se o personagem for freado (separação, borda do mapa), o balanço freia junto.
      const fase = ((st.passo % CC_PASSO_FRACAO) / CC_PASSO_FRACAO) * Math.PI * 2;
      const bob = -Math.abs(Math.sin(fase)) * 5;
      st.img.style.transform = `translateY(${bob}px)`;
    } else {
      // só solta o balanço de andar durante o instante do golpe em si, sem tremedeira residual
      // (pedido do dono: "nada de tremedeira"); a pose de ataque cuida do resto por cima disso.
      st.img.style.transform = '';
    }
  }
  cacadaAnimFrame = requestAnimationFrame(cacadaAnimTick);
}
// texto flutuante de status (classe/monstros derrotados/farmado), igual nos dois pontos onde é escrito
// (1º desenho e nas atualizações seguintes do mapa já montado).
function cacadaRankingHtml() {
  // Recorde de sempre, entre todos os jogadores (dono, 22/12/2026: "a nível jogo... não é só no mapa
  // que eu tô"), não só desta expedição — por isso vem de cacadaCarregarRanking(), não de `c`.
  if (!cacadaRanking || (!cacadaRanking.classe && !cacadaRanking.monstros)) return '';
  const linhas = [];
  if (cacadaRanking.classe) linhas.push(`Recorde de classe: <b>${cacadaRanking.classe.valor}</b> · ${esc(cacadaRanking.classe.nome)}`);
  if (cacadaRanking.monstros) {
    linhas.push(`Recorde de monstros mortos: <b>${cacadaRanking.monstros.valor}</b> · ${esc(cacadaRanking.monstros.nome)}`);
    linhas.push(`GMC farmado por ele: <b>${cacadaRanking.monstros.gmcTotal}</b>`);
  }
  return `<hr>${linhas.join('<br>')}`;
}
function cacadaStatusFlutuanteHtml(c) {
  const squad = cacadaSquad();
  return `Classe ${c.classe} · ${c.monstrosMortos} monstros derrotados<br>Guerreiros com energia: <b>${squad.vivos.length}/${squad.total}</b><br>Farmado até agora: <b>${c.recompensa} GMC</b>${cacadaRankingHtml()}`;
}
// Mensagem de retorno automático quando a expedição fica sem guerreiros vivos.
function cacadaAvisoMorteHtml(encerrada = false) {
  const texto = encerrada
    ? 'Expedição encerrada: os guerreiros sem energia voltaram ao inventário.'
    : 'Seus guerreiros ficaram sem energia! Coloque guerreiros de reserva ou chame a expedição de volta.';
  return `<div class="cc-flot cc-aviso-morte" id="cc-aviso-morte">${texto}</div>`;
}
async function cacadaUsarCura() {
  if (await executarAcao('hunt.use-item', { item: 'cura' })) { atualizarMoedas(); desenharCacada(); }
}
// repor guerreiros perdidos (dono, 22/12/2026: "se morreu 4, ele pode pôr mais 4, e assim vai") — painel
// à parte, aberto por um botão flutuante, só com reserva livre (fora da formação do comandante/marchas
// e fora da própria Caçada já).
let cacadaReporAberto = false, cacadaReporSelecionados = new Set();
function cacadaReporElegiveis(c) {
  const jaDentro = new Set(c.soldadosIds || []);
  return cacadaOrdenados().filter(s => !jaDentro.has(s.id));
}
function cacadaReporHtml(c) {
  const squad = cacadaSquad();
  const vagas = Math.max(0, P.cacadaMaxSoldados - squad.vivos.length);
  const elegiveis = cacadaReporElegiveis(c);
  cacadaReporSelecionados = new Set([...cacadaReporSelecionados].filter(id => elegiveis.some(s => s.id === id)).slice(0, vagas));
  const rosterHtml = elegiveis.length ? elegiveis.map(s => {
    const chosen = cacadaReporSelecionados.has(s.id);
    return `<button type="button" class="cmd-carta${chosen ? ' sel' : ''}" data-cc-repor="${esc(String(s.id))}">
      <span class="cmd-carta-nome"><b>${esc(nomeMercenario(s))}</b><small>${esc(s.raridade || 'Comum')} · ${Math.round(s.vida)}/${R.energiaMaxGuerreiro(s)} energia</small></span>
      <span class="cmd-carta-estado">${chosen ? 'Escolhido' : 'Reserva'}</span>
    </button>`;
  }).join('') : '<div class="info">Nenhum guerreiro de reserva disponível agora.</div>';
  return `<div class="cc-repor-painel"><b>Repor guerreiros · ${vagas} vaga${vagas === 1 ? '' : 's'}</b>
    <div class="cmd-formacao-lista">${rosterHtml}</div>
    <div class="jan-acoes"><button type="button" class="bt sec" id="cc-repor-fechar">Fechar</button><button type="button" class="bt" id="cc-repor-confirmar" ${cacadaReporSelecionados.size ? '' : 'disabled'}>Repor (${cacadaReporSelecionados.size})</button></div>
  </div>`;
}
function cacadaLigarRepor(el, c) {
  el.querySelectorAll('[data-cc-repor]').forEach(bt => bt.onclick = () => {
    const id = bt.dataset.ccRepor, vagas = Math.max(0, P.cacadaMaxSoldados - cacadaSquad().vivos.length);
    if (cacadaReporSelecionados.has(id)) cacadaReporSelecionados.delete(id);
    else if (cacadaReporSelecionados.size < vagas) cacadaReporSelecionados.add(id);
    desenharCacada();
  });
  $('#cc-repor-fechar', el).onclick = () => { cacadaReporAberto = false; cacadaReporSelecionados = new Set(); desenharCacada(); };
  const btConfirmar = $('#cc-repor-confirmar', el);
  if (btConfirmar) btConfirmar.onclick = async () => {
    const soldierIds = [...cacadaReporSelecionados];
    if (await executarAcao('hunt.repor', { soldierIds })) { cacadaReporAberto = false; cacadaReporSelecionados = new Set(); desenharCacada(); }
  };
}
function cacadaCorBarraVida(frac) {
  if (frac <= 0.3) return 'var(--verm)';
  return frac < 0.999 ? 'var(--ouro)' : 'var(--verde)';
}
function cacadaEstadoDeExibicao(hunt, sessaoVista, agoraMs = agora()) {
  const sessao = hunt ? (hunt.semente ?? hunt.iniciada ?? null) : null;
  const replayAte = hunt?.ondaAoVivo?.replayAte;
  const replayFinal = !!(hunt && !hunt.ativo && Number.isFinite(replayAte) && agoraMs < replayAte);
  const c = hunt && (hunt.ativo || replayFinal) ? hunt : null;
  const terminou = sessaoVista !== null && (!hunt || (sessao === sessaoVista && !c));
  return { c, sessao, terminou };
}
function desenharCacada(auto) {
  if (!cacadaTelaAberta) return;
  const el = $('#cc-corpo');
  if (!el) return;
  const visual = cacadaEstadoDeExibicao(E.cacada, cacadaSessaoVisivel, agora());
  const c = visual.c;
  if (c?.ativo) cacadaSessaoVisivel = visual.sessao;
  else if (visual.terminou) {
    cacadaSessaoVisivel = null;
    cacadaEntrou = false;
    cacadaVendoHistorico = false;
  }
  // tela "crua" = só o mapa, sem caixa/borda ao redor do conteúdo (pedido do dono, 19/12/2026, na entrada) —
  // vale tanto pra entrada (mapa vazio, com a faixa "Caçada"/"Voltar" de sempre no topo) quanto pro duelo em
  // si (tropa ativa); só as telas "de papel" (escolher soldados, histórico) continuam com a caixa normal.
  const mostraCru = (!c && !cacadaVendoHistorico && !cacadaEntrou) || !!c;
  el.classList.toggle('cc-box-crua', mostraCru);
  const secaoTela = el.closest('.cc-tela');
  if (secaoTela) secaoTela.classList.toggle('cc-tela-crua', mostraCru);
  // no duelo em si (não na entrada), o dono pediu ir além: tirar também a faixa escura do topo ("Caçada"/
  // "Voltar") — ela fica escondida e os mesmos botões reaparecem flutuando sobre o mapa, nos cantos, com
  // fundo translúcido (pedido do dono, 19/12/2026: "remover a faixa escura do topo... o mapa ocupa a tela
  // inteira"). A entrada continua com a faixa de sempre (não foi isso que o dono pediu mudar agora).
  const duelCheio = !!c;
  const barraTopo = $('#barra'); if (barraTopo) barraTopo.style.display = duelCheio ? 'none' : '';
  if (!c) {
    cacadaAnimParar();
    if (cacadaVendoHistorico) {
      if (auto && $('.jan-acoes', el)) return; // mesma correção: histórico também não muda sozinho a cada segundo
      el.innerHTML = cacadaHistoricoHtml(); $('#cc-historico-voltar', el).onclick = () => { cacadaVendoHistorico = false; desenharCacada(); }; return;
    }
    if (!cacadaEntrou) {
      if ($('.mapa-wrap', el)) return; // já montado: nada muda até o jogador clicar Entrar
      el.innerHTML = cacadaEntradaHtml(); cacadaLigarEntrada(el); return;
    }
    // BUG (pedido do dono, 19/12/2026: "pisca e volta, pisca e volta"): o loop de 1s (abaixo, no `setInterval`
    // principal) chama desenharCacada() o tempo todo mesmo sem nada mudar aqui — essa tela não depende de
    // tempo real (nada em cacadaConfigHtml muda sozinho), então remontar o HTML a cada segundo só reiniciava
    // a grade de soldados (perdendo foco/scroll e piscando visualmente). Com `auto` (chamada do próprio loop),
    // se a grade já está montada, não mexe; só os cliques de verdade (seleção, Começar caçada) remontam.
    if (auto && $('.cc-grade', el)) return;
    el.innerHTML = cacadaConfigHtml(); cacadaLigarConfig(el); return;
  }
  cacadaAnimGarantir(c);
  const squadAtual = cacadaSquad();
  const curaDesabilitada = !c.ativo || !E.bens.cura || !squadAtual.vivos.some(s => s.vida < R.energiaMaxGuerreiro(s));
  const vagasRepor = Math.max(0, P.cacadaMaxSoldados - squadAtual.vivos.length);
  // Soldados sem energia saem do grupo ativo e ficam livres no inventário. Se todos esgotarem, o servidor
  // encerra a Caçada, registra o progresso e mantém a onda final para replay; o jogador pode voltar ao jogo.
  const encerrouSemEnergia = !c.ativo && c.motivo === 'Guerreiros sem energia — expedição encerrada';
  const avisouMorte = (c.ativo && !!c.pausada) || encerrouSemEnergia;
  const jaMontado = $('.mapa-wrap', el);
  if (jaMontado) {
    // mapa já montado: só atualiza as marcas e os textos, sem recriar o mapa (perderia o zoom/posição)
    cacadaAtualizarDuelo($('.mapa', el), cacadaPontos(c));
    const st = $('#cc-status', el);
    if (st) st.innerHTML = cacadaStatusFlutuanteHtml(c);
    const avisoEl = $('#cc-aviso-morte', el);
    if (avisouMorte && !avisoEl) el.insertAdjacentHTML('beforeend', cacadaAvisoMorteHtml(encerrouSemEnergia));
    else if (!avisouMorte && avisoEl) avisoEl.remove();
    const btParar = $('#cc-parar', el);
    if (btParar) btParar.style.display = c.ativo ? '' : 'none';
    const btCura = $('#cc-usar-cura', el);
    if (btCura) { btCura.textContent = `Carregar energia (${Math.floor(E.bens.cura || 0)})`; btCura.disabled = curaDesabilitada; }
    const btRepor = $('#cc-repor', el);
    if (btRepor) { btRepor.style.display = c.ativo && vagasRepor > 0 ? '' : 'none'; btRepor.textContent = `Repor guerreiros (${vagasRepor})`; }
    const painelRepor = $('.cc-repor-painel', el);
    if (cacadaReporAberto && c.ativo && vagasRepor > 0) {
      if (painelRepor) painelRepor.outerHTML = cacadaReporHtml(c); else el.insertAdjacentHTML('beforeend', cacadaReporHtml(c));
      cacadaLigarRepor(el, c);
    } else if (painelRepor) painelRepor.remove();
    return;
  }
  // layout flutuante (pedido do dono, 19/12/2026): "Voltar", "Chamar a tropa de volta", o contador de
  // classe/monstros, o farmado e o zoom ficam em cantos com fundo translúcido, sem moldura, por cima do
  // mapa em tela cheia — nada de faixa de progresso azul nem caixa amarela de "Farmado até agora".
  el.innerHTML = `<div class="mapa-wrap cc-duelo-cheio"></div>
    <div class="cc-flot cc-flot-tl"><button type="button" id="cc-voltar-flot">Voltar</button></div>
    <div class="cc-status-painel cc-flot-tr" id="cc-status">${cacadaStatusFlutuanteHtml(c)}</div>
    ${avisouMorte ? cacadaAvisoMorteHtml(encerrouSemEnergia) : ''}
    <div class="cc-flot cc-flot-bl"><button type="button" id="cc-parar"${c.ativo ? '' : ' style="display:none"'}>Chamar os guerreiros de volta</button><button type="button" id="cc-usar-cura" ${curaDesabilitada ? 'disabled' : ''}>Carregar energia (${Math.floor(E.bens.cura || 0)})</button><button type="button" id="cc-repor"${c.ativo && vagasRepor > 0 ? '' : ' style="display:none"'}>Repor guerreiros (${vagasRepor})</button></div>
    ${cacadaReporAberto && c.ativo && vagasRepor > 0 ? cacadaReporHtml(c) : ''}`;
  $('#cc-voltar-flot', el).onclick = () => { cacadaTelaAberta = false; cacadaAnimParar(); telaJogo(); };
  $('#cc-parar', el).onclick = async () => { if (await executarAcao('hunt.recall')) desenharCacada(); };
  $('#cc-repor', el).onclick = () => { cacadaReporAberto = !cacadaReporAberto; desenharCacada(); };
  if (cacadaReporAberto && c.ativo && vagasRepor > 0) cacadaLigarRepor(el, c);
  $('#cc-usar-cura', el).onclick = () => cacadaUsarCura();
  cacadaMontarMapa($('.mapa-wrap', el), cacadaPontos(c), { flutuante: true });
}

/* ---------- ataque pelo mapa ---------- */
async function telaAtaque() {
  try { await carregarTerra(); } catch { /* não bloqueia o ataque: o mapa só decora aqui, não valida terreno */ }
  let opponents = [];
  try { opponents = (await apiRequest('/api/idlewar/opponents')).opponents || []; }
  catch (error) { toast(error.message); }
  let mapaAtual = mapaMundoDe(E.base), mapasAberto = false;
  function desenhar() {
    const nesteMapa = opponents.filter(b => mapaMundoDe(b) === mapaAtual);
    const hasRealPlayers = nesteMapa.some(opponent => !opponent.teste);
    const intro = !nesteMapa.length ? 'Nenhum outro jogador com base está disponível neste mapa agora.'
      : hasRealPlayers ? 'Escolha um jogador para PvP ou use os bots de treino para testar o duelo.'
        : 'Bots de treino disponíveis. Eles simulam oponentes e não são jogadores reais.';
    // O botão "Mapas" fica FORA de #mw (de propósito): montarMapa reescreve o innerHTML inteiro de #mw
    // a cada chamada, e isso apagaria o botão se ele estivesse dentro.
    app.innerHTML = `<section class="tela">${mapasFlotHtml(mapaAtual, mapasAberto)}<div class="mapa-wrap" id="mw"></div>
    <div class="aviso-topo aviso"><div class="aviso-cab">Comandante contra comandante</div><div class="aviso-corpo"><span>${intro}</span>
    <button class="bt sec" id="voltar">Voltar</button></div></div><div class="dica aviso" id="dica" style="display:none"></div></section>`;
    $('#voltar').onclick = () => telaJogo();
    const dica = $('#dica'), mw = $('#mw');
    ligarMapasFlot(app.querySelector('.tela'), mapasAberto, () => { mapasAberto = !mapasAberto; desenhar(); }, n => { mapaAtual = n; mapasAberto = false; desenhar(); });
    const info = b => ({ hoje: !R.podeAtacarHoje(E.ultimosAtaques, b.id, agora()), tempo: R.tempoViagemSeg(R.distanciaLeguas(E.base, b, MAPA_PROP), E.acelerar) });
    montarMapa(mw, null, b => abrirAtaquePvP(b, info(b)), (b, el) => {
      if (!b) return dica.style.display = 'none';
      const i = info(b), r = el.getBoundingClientRect(), a = app.getBoundingClientRect();
      dica.innerHTML = `<div class="aviso-cab">${esc(b.nome)}</div><div class="aviso-corpo" style="display:block">Comandante: <b>${esc(cmd(b.comandante).nome)}</b><br>Baú PvP: <b>${esc(pvpBauTexto(b.pvpBau))}</b><br>Tempo de chegada: <b>${fmtTempo(i.tempo)}</b>${i.hoje ? '<br><span class="selo" style="display:inline-block;margin-top:6px">Já atacado hoje</span>' : ''}</div>`;
      dica.style.display = 'block';
      dica.style.left = Math.min(a.width - 220, r.right + 6) + 'px'; dica.style.top = Math.max(8, r.top - 10) + 'px';
    }, nesteMapa);
  }
  desenhar();
}
function nomeAtivo(id) {
  if (id === 'usd') return 'US$';
  if (id === 'gmc') return 'GMC'; if (id === 'ant') return 'ANT'; if (id === 'diamante') return 'Diamante';
  if (id === 'ouro') return 'Ouro'; return R.ITENS_MERCADO[id]?.nome || id;
}
function pvpBauTexto(bau) {
  const parts = Object.entries(bau || {}).filter(([, value]) => Number(value) > 0).map(([key, value]) => `${fmtQuantidade(value)} ${nomeAtivo(key)}`);
  return parts.length ? parts.join(' · ') : 'Baú vazio';
}
function abrirAtaquePvP(b, i) {
  const n = Math.max(1, Math.min(R.COMANDANTES.length, Number(b.comandante) || 1));
  const meuN = Math.max(1, Math.min(R.COMANDANTES.length, Number(E.comandante.n) || 1));
  const j = novaJanela({ titulo: esc(b.nome), sub: 'Comandante contra comandante', icone: 'comandante-' + nn2(n) + '-est1' });
  const stats = R.statsComandante(E.soldados.filter(s => (E.comandante.tropaIds || []).includes(s.id) && s.ativo !== false), E.comandante.equipamento || {});
  const vida = E.comandante.vidaAtual ?? stats.vida;
  j.corpo.innerHTML = secCab('Alvo', 'Seu comandante vai até a ilha e enfrenta o comandante defensor.', i.hoje ? 'Já atacado hoje' : '')
    + `<div class="caixa-sec" style="display:flex;gap:14px;align-items:center"><img src="${ART('comandante-' + nn2(n) + '-est1')}" alt="" style="width:90px;height:110px;object-fit:contain"><div style="flex:1"><div class="linha"><span>Comandante defensor</span><b>${esc(cmd(n).nome)}</b></div><div class="linha"><span>Energia atual</span><b>${Math.round(b.vida)}/${Math.round(b.vidaMax)}</b></div><div class="linha"><span>Baú PvP do defensor</span><b>${esc(pvpBauTexto(b.pvpBau))}</b></div><div class="linha"><span>Chegada à ilha</span><b>${fmtTempo(i.tempo)}</b></div></div></div>`
    + `<div class="caixa-sec" style="display:flex;gap:14px;align-items:flex-start"><img src="${ART('comandante-' + nn2(meuN) + '-est1')}" alt="" style="width:90px;height:110px;object-fit:contain"><div style="flex:1"><div class="linha"><span>Seu comandante</span><b>${esc(cmd(meuN).nome)}</b></div><div class="cmd-atributos-grid">${CC_STAT_ORDEM.map(k => `<div class="cmd-stat"><span><i>${CC_ICONES[k]}</i>${k === 'vida' ? 'Energia máxima' : CC_STAT_NOME[k]}</span><b>${Math.round(stats[k] || 0)}</b></div>`).join('')}</div><div class="linha"><span>Energia restante</span><b>${Math.round(vida)}/${Math.round(stats.vida)}</b></div></div></div>`
    + (i.hoje ? '<div class="info alerta"><b>Você já atacou este jogador hoje.</b> Pode tentar novamente amanhã.</div>' : vida <= 0 ? '<div class="info alerta"><b>Seu comandante está sem energia.</b> Carregue energia na tela do Comandante antes de atacar.</div>' : b.ocupado ? '<div class="info alerta"><b>O comandante defensor está em outra batalha.</b> Tente novamente quando ele voltar.</div>' : b.vida <= 0 ? '<div class="info"><b>O comandante defensor está sem energia.</b> Você vence automaticamente, sem sofrer dano, e recebe 30% do baú dele.</div>' : '<div class="info">Se vencer, recebe 30% do baú do defensor. Os outros 70% continuam guardados. Se perder, o baú não muda. A energia restante dos dois comandantes persiste.</div>')
    + `<div class="jan-acoes"><button class="bt verm" id="ir-pvp" ${i.hoje || vida <= 0 || b.ocupado ? 'disabled' : ''}>Atacar com o comandante</button></div>`;
  const fechar = () => j.s.remove();
  j.aoFechar(fechar);
  j.s.querySelector('#ir-pvp')?.addEventListener('click', () => {
    void executarAcao('attack.pvp', { targetId: b.id }).then(ok => {
      if (!ok) return;
      const battle = E.historico.find(h => h.tipo === 'ataque-pvp' && h.outroId === b.id);
      fechar(); telaJogo(); if (battle) verBatalha(battle);
    });
  });
}

/* ---------- batalha animada ---------- */
function verBatalhaPvP(h) {
  const rp = h.replay, j = novaJanela({ titulo: 'Batalha PvP', sub: `${esc(rp.nomeA)} × ${esc(rp.nomeD)} · comandante contra comandante`, icone: 'card-atacar', larga: true }), s = j.s;
  j.corpo.innerHTML = `<canvas class="batalha" width="960" height="540" aria-label="Duelo entre os comandantes"></canvas><div class="info" id="pvp-res" style="margin:12px 0 0;min-height:1.4em">O comandante está chegando à ilha…</div>`;
  let vivo = true;
  j.aoFechar(() => { vivo = false; s.remove(); });
  const cv = s.querySelector('canvas'), g = cv.getContext('2d'), fundo = img('mapa-valdora');
  const nnA = nn2(rp.comandanteA), nnD = nn2(rp.comandanteD);
  const baseA = img(`base-${Math.max(1, Math.min(10, Number(rp.baseA) || 1))}`), baseD = img(`base-${Math.max(1, Math.min(10, Number(rp.baseD) || 1))}`);
  const idleA = img(`comandante-${nnA}-est1`), idleD = img(`comandante-${nnD}-est1`);
  const attackA = img(arteComandanteDirecional(nnA, 3)), attackD = img(arteComandanteDirecional(nnD, 7));
  const log = Array.isArray(rp.log) ? rp.log : [];
  const inicio = performance.now(), approachMs = 1500, rodadaMs = Math.max(32, 7000 / Math.max(log.length, 1));
  const vidaEm = (entry, id, inicioValor) => {
    const v = entry?.vidas?.[id]; return Array.isArray(v) && Number.isFinite(v[0]) ? v[0] : inicioValor;
  };
  function desenhar(now) {
    if (!vivo) return;
    const elapsed = Math.max(0, now - inicio), fight = Math.max(0, elapsed - approachMs);
    const round = Math.min(log.length, Math.floor(fight / rodadaMs));
    const pulse = elapsed > approachMs && round < log.length && (fight % rodadaMs) < 250;
    const last = round > 0 ? log[round - 1] : null;
    const vidaA = round >= log.length ? rp.vidaFinalA : round > 0 ? vidaEm(last, 'atacante', rp.vidaInicialA) : rp.vidaInicialA;
    const vidaD = round >= log.length ? rp.vidaFinalD : round > 0 ? vidaEm(last, 'defensor', rp.vidaInicialD) : rp.vidaInicialD;
    const entrada = Math.min(1, elapsed / approachMs), ease = entrada * entrada * (3 - 2 * entrada);
    const xA = 170 + 215 * ease, xD = 790 - 215 * ease;
    g.clearRect(0, 0, 960, 540);
    g.fillStyle = '#8db7dd'; g.fillRect(0, 0, 960, 540);
    if (fundo.complete && fundo.naturalWidth) g.drawImage(fundo, 0, 0, 960, 540);
    g.fillStyle = 'rgba(23,42,58,.72)'; g.fillRect(0, 0, 960, 74);
    const bau = pvpBauTexto(rp.bauAntes);
    g.fillStyle = '#fff0af'; g.strokeStyle = '#59411e'; g.lineWidth = 3;
    g.font = '700 19px Fredoka, sans-serif'; g.textAlign = 'center';
    const baulines = `Baú PvP de ${rp.nomeD}: ${bau}`;
    const bw = Math.min(860, g.measureText(baulines).width + 32);
    g.fillRect(480 - bw / 2, 14, bw, 46); g.strokeRect(480 - bw / 2, 14, bw, 46);
    g.fillStyle = '#372b20'; g.fillText(baulines, 480, 44);

    for (const [im, x] of [[baseA, 120], [baseD, 840]]) if (im.complete && im.naturalWidth) g.drawImage(im, x - 90, 300, 180, 120);

    const drawCommander = (im, x, flip) => {
      if (!im.complete || !im.naturalWidth) return;
      g.save(); g.translate(x, 360); if (flip) g.scale(-1, 1); g.drawImage(im, -105, -185, 210, 250); g.restore();
    };
    const imA = pulse ? attackA : idleA, imD = pulse ? attackD : idleD;
    drawCommander(imA, xA, false); drawCommander(imD, xD, true);
    const bar = (x, y, w, fraction, label, align) => {
      g.fillStyle = 'rgba(15,22,31,.8)'; g.fillRect(x, y, w, 22);
      g.fillStyle = fraction > .5 ? '#45c46a' : fraction > .25 ? '#e7b93d' : '#dc554e';
      g.fillRect(x + 2, y + 2, Math.max(0, (w - 4) * Math.max(0, Math.min(1, fraction))), 18);
      g.strokeStyle = '#24313b'; g.lineWidth = 2; g.strokeRect(x, y, w, 22);
      g.fillStyle = '#fff'; g.font = '700 15px Fredoka, sans-serif'; g.textAlign = align; g.fillText(label, align === 'left' ? x : x + w, y - 6);
    };
    bar(44, 101, 300, vidaA / Math.max(1, rp.vidaMaxA), `${rp.nomeA} · Energia ${Math.ceil(vidaA)}/${Math.ceil(rp.vidaMaxA)}`, 'left');
    bar(616, 101, 300, vidaD / Math.max(1, rp.vidaMaxD), `${rp.nomeD} · Energia ${Math.ceil(vidaD)}/${Math.ceil(rp.vidaMaxD)}`, 'right');
    g.fillStyle = 'rgba(255,248,227,.9)'; g.strokeStyle = '#47351f'; g.lineWidth = 2;
    g.fillRect(426, 90, 108, 38); g.strokeRect(426, 90, 108, 38);
    g.fillStyle = '#3b2d1e'; g.font = '700 19px Fredoka, sans-serif'; g.textAlign = 'center';
    g.fillText(elapsed < approachMs ? 'Chegando…' : round < log.length ? `Rodada ${Math.max(1, round)}` : 'Fim', 480, 116);
    if (elapsed >= approachMs + log.length * rodadaMs) {
      const who = rp.venceuA ? rp.nomeA : rp.nomeD, msg = `${who} venceu!`;
      g.font = '700 38px Fredoka, sans-serif'; const w = g.measureText(msg).width + 50;
      g.fillStyle = rp.venceuA ? 'rgba(242,183,47,.95)' : 'rgba(224,87,78,.95)'; g.fillRect(480 - w / 2, 250, w, 72); g.strokeRect(480 - w / 2, 250, w, 72);
      g.fillStyle = '#372b20'; g.textAlign = 'center'; g.fillText(msg, 480, 298);
      const resultado = h.tipo === 'ataque-pvp'
        ? (h.venceu ? `Você recebeu ${textoBens(h.saque)} do baú. Os 70% restantes continuam guardados.` : 'Seu comandante perdeu. O baú do defensor ficou intacto.')
        : (h.venceu ? 'Você defendeu a ilha. O baú ficou intacto.' : `${esc(h.outro)} venceu e recebeu ${textoBens(rp.saque)} do seu baú.`);
      s.querySelector('#pvp-res').textContent = `${resultado} Energia do seu comandante: ${Math.ceil(h.comandanteVida || 0)}/${Math.ceil(h.comandanteVidaMax || 0)}.`;
    }
    requestAnimationFrame(desenhar);
  }
  requestAnimationFrame(desenhar);
}
function verBatalha(h) {
  const rp = h.replay; if (!rp) return;
  if (rp.tipo === 'pvp-comandante') return verBatalhaPvP(h);
  const j = novaJanela({ titulo: 'Batalha', sub: esc(rp.nomeA) + ' × ' + esc(rp.nomeD) + (h.modo === 'eliminar' ? ' · ataque para eliminar' : ' · ataque normal'), icone: 'card-atacar', larga: true }), s = j.s;
  j.corpo.innerHTML = `<canvas class="batalha" width="960" height="540"></canvas><div class="info" id="bt-res" style="margin:12px 0 0;min-height:1.4em">A batalha está acontecendo…</div>`;
  let vivo = true; const fechar = () => { vivo = false; s.remove(); };
  j.aoFechar(fechar);
  const cv = s.querySelector('canvas'), g = cv.getContext('2d');
  const fundo = img('fundo-campo-batalha');
  const poses = n => { const nn = String(n).padStart(2, '0'); return Object.fromEntries(['idle', 'atacando', 'cambaleando', 'caindo'].map(p => [p, img('tropa-' + nn + '-est1-' + p)])); };
  const pA = poses(rp.cmdA), pD = poses(rp.cmdD);
  const figs = (n, lado) => { const k = Math.min(8, n); return Array.from({ length: k }, (_, i) => ({ col: Math.floor(i / 2), lin: i % 2, lado, vivo: true, pose: 'idle' })); };
  const FA = figs(rp.nA, 'A'), FD = figs(rp.nD, 'D');
  const porFig = (n, F) => F.length ? n / F.length : 1;
  const kA = porFig(rp.nA, FA), kD = porFig(rp.nD, FD);
  const R0 = rp.rodadas, dur = R0.length > 12 ? 9000 / R0.length : 750;
  const t0 = performance.now();
  let vA = rp.nA, vD = rp.nD, rodada = 0;
  function aplicarRodada(atual) {
    vA = atual.vivosA; vD = atual.vivosD;
    FA.forEach((f, i) => { if (f.vivo && i >= Math.ceil(vA / kA)) { f.vivo = false; f.pose = 'caindo'; } });
    FD.forEach((f, i) => { if (f.vivo && i >= Math.ceil(vD / kD)) { f.vivo = false; f.pose = 'caindo'; } });
  }
  function desenhar(now) {
    if (!vivo) return;
    const t = now - t0 - 600, r = Math.floor(t / dur), fase = (t % dur) / dur;
    if (t >= 0 && r < R0.length) {
      // aplica as mortes de cada rodada já passada (sem pular nenhuma, mesmo se a aba ficou parada)
      while (rodada < r || (rodada === r && fase > .55)) aplicarRodada(R0[rodada++]);
      for (const F of [FA, FD]) for (const f of F) if (f.vivo) f.pose = fase < .45 ? 'atacando' : fase < .7 ? 'cambaleando' : 'idle';
    } else if (r >= R0.length) { while (rodada < R0.length) aplicarRodada(R0[rodada++]); for (const F of [FA, FD]) for (const f of F) if (f.vivo) f.pose = 'idle'; }
    g.clearRect(0, 0, 960, 540);
    if (fundo.complete && fundo.naturalWidth) g.drawImage(fundo, 0, 0, 960, 540);
    const avan = t >= 0 && r < R0.length ? Math.sin(Math.min(1, fase / .45) * Math.PI) * 26 : 0;
    const todos = [...FA.map(f => ({ ...f, p: pA })), ...FD.map(f => ({ ...f, p: pD }))].sort((a, b) => a.lin - b.lin);
    for (const f of todos) {
      const im = f.p[f.pose]; if (!im.complete || !im.naturalWidth) continue;
      const base = f.lado === 'A' ? 330 - f.col * 70 - f.lin * 30 : 630 + f.col * 70 + f.lin * 30;
      const x = base + (f.vivo ? (f.lado === 'A' ? avan : -avan) : 0), y = 330 + f.lin * 85, tam = 170;
      g.save(); g.translate(x, y);
      if (f.lado === 'D') g.scale(-1, 1);
      g.drawImage(im, -tam / 2, -tam / 2, tam, tam); g.restore();
    }
    g.fillStyle = 'rgba(247,236,210,.92)'; g.strokeStyle = '#3d2a1e'; g.lineWidth = 3;
    const caixa = (x, txt) => { g.font = '700 20px Fredoka, sans-serif'; const w = g.measureText(txt).width + 24; g.fillRect(x - w / 2, 14, w, 36); g.strokeRect(x - w / 2, 14, w, 36); g.fillStyle = '#3d2a1e'; g.textAlign = 'center'; g.fillText(txt, x, 39); g.fillStyle = 'rgba(247,236,210,.92)'; };
    caixa(200, rp.nomeA + ': ' + vA);
    caixa(760, rp.nomeD + ': ' + vD);
    caixa(480, r < R0.length ? 'Rodada ' + Math.max(1, Math.min(R0.length, r + 1)) : 'Fim');
    if (r >= R0.length) {
      const venceu = rp.venceuA, txt = venceu ? (rp.eliminado ? rp.nomeA + ' venceu e a fortaleza caiu!' : rp.nomeA + ' venceu!') : rp.nomeD + ' venceu!';
      g.font = '700 38px Fredoka, sans-serif'; const w = g.measureText(txt).width + 50;
      // faixa dourada quando VOCÊ ganhou (atacando ou defendendo), vermelha quando perdeu
      g.fillStyle = h.venceu ? 'rgba(242,183,47,.95)' : 'rgba(224,87,78,.95)'; g.fillRect(480 - w / 2, 230, w, 70); g.strokeRect(480 - w / 2, 230, w, 70);
      g.fillStyle = '#3d2a1e'; g.textAlign = 'center'; g.fillText(txt, 480, 278);
      const res = s.querySelector('#bt-res');
      if (!res.dataset.ok) res.dataset.ok = 1, res.textContent = (h.tipo === 'atacado' ? (h.venceu ? 'Você defendeu a fortaleza.' : 'Ele levou: ' + textoBens(h.saque) + '.') : (h.venceu ? 'Sua tropa traz: ' + textoBens(h.saque) + ' (chega quando ela voltar).' : 'Sua tropa perdeu.')) + ` Saíram da tropa: ${h.mortosMeus}. Saíram da tropa dele: ${h.mortosDeles}.`;
    }
    requestAnimationFrame(desenhar);
  }
  requestAnimationFrame(desenhar);
}

/* ---------- janelas: um molde só, no padrão aprovado pelo dono (18/12/2026) ----------
   faixa azul com ícone, título e subtítulo; X vermelho redondo; corpo claro com caixas de borda azul-clara,
   etiqueta amarela (selo) e faixa amarela de aviso (info). Toda janela nova do jogo deve usar novaJanela(). */
function novaJanela({ titulo, sub = '', icone = null, larga = false, classe = '' }) {
  const s = document.createElement('div'); s.className = 'sombra ' + classe;
  const idT = 'jt' + (++novaJanela.n);
  const ic = icone && (!EXISTE || EXISTE.has(icone)) ? icone : null;
  s.innerHTML = `<div class="janela${larga ? ' larga' : ''}" role="dialog" aria-modal="true" aria-labelledby="${idT}">
  <div class="jan-cab">${ic ? `<span class="jan-ico"><img src="${ART(ic)}" alt=""></span>` : ''}<div class="jan-tit"><h2 id="${idT}">${titulo}</h2><small class="jan-sub">${sub}</small></div>
  <button class="fechar" aria-label="Fechar">×</button></div><div class="jan-corpo"></div></div>`;
  document.body.appendChild(s);
  return { s, corpo: s.querySelector('.jan-corpo'),
    aoFechar(fn) { s.querySelector('.fechar').addEventListener('click', fn); s.addEventListener('click', ev => { if (ev.target === s) fn(); }); } };
}
novaJanela.n = 0;
function confirmar(titulo, texto, botao, aoOk, sub = 'Confirme para continuar', icone = 'base-1') {
  const j = novaJanela({ titulo, sub, icone });
  j.corpo.innerHTML = `<div class="info">${texto}</div><div class="jan-acoes"><button class="bt sec" id="nao">Voltar</button><button class="bt" id="sim">${botao}</button></div>`;
  j.aoFechar(() => j.s.remove());
  j.s.querySelector('#nao').onclick = () => j.s.remove();
  j.s.querySelector('#sim').onclick = () => { j.s.remove(); aoOk(); };
}
// Depositar ANT (dono, 21/12/2026): o jogador traz o ANTV2 de fora, pela Polygon. Enquanto o servidor responder que está
// fechado, a tela só explica e NÃO mostra a carteira, para ninguém enviar token antes da hora.
async function copiarTexto(texto) {
  try { await navigator.clipboard.writeText(texto); toast('Copiado.'); } catch { toast('Não consegui copiar. Selecione o texto e copie.'); }
}
const campoCopiar = (rotulo, valor) => `<div class="dep-campo"><span>${rotulo}</span><code>${esc(valor)}</code><button class="bt sec" type="button" data-copiar="${esc(valor)}">Copiar</button></div>`;
async function abrirDepositoAnt() {
  const j = novaJanela({ titulo: 'Depositar ANT', sub: 'Traga seu token para o jogo' }), el = j.corpo; j.aoFechar(() => j.s.remove());
  let dados = null, atual = null, aviso = '';
  const carregar = async () => { try { dados = await apiRequest('/api/idlewar/ant-deposit'); } catch (e) { el.innerHTML = `<div class="info alerta">${esc(e.message)}</div>`; return false; } return true; };
  const desenhar = () => {
    const token = `<div class="caixa-sec"><span class="rot-sec">Token certo</span><div class="linha"><span>Símbolo</span><b>${esc(dados.symbol)}</b></div><div class="linha"><span>Rede</span><b>${esc(dados.network)}</b></div>${campoCopiar('Contrato', dados.contract)}
      <p class="ajuda">Existe outro token chamado ANTv2, na rede Ethereum. Ele não serve aqui. Confira o contrato antes de comprar.</p></div>`;
    const regra = `<div class="caixa-sec"><span class="rot-sec">Quanto entra</span><p class="ajuda" style="margin:0">A taxa é de ${dados.feePct}%. Do que sobra, 80% vai para o saldo e 20% para o baú PvP, que pode ser saqueado por outros jogadores.</p><div class="linha"><span>Exemplo: 100 ANT enviados</span><b>76 no saldo + 19 no baú</b></div></div>`;
    if (!dados.enabled) {
      el.innerHTML = `<div class="info alerta"><b>Em breve.</b> O depósito ainda não abriu. Não envie nenhum token agora: ele não seria creditado.</div>${token}${regra}`;
    } else {
      const lista = dados.deposits.map(d => `<div class="hist ${d.status === 'credited' ? 'bom' : ''}"><b>${fmtQuantidade(d.amount)} ANT</b> <span class="ajuda">${fmtData(d.createdAt)}</span><br>${d.status === 'credited' ? `Creditado: ${fmtQuantidade(d.balance)} no saldo e ${fmtQuantidade(d.vault)} no baú.` : `Aguardando pagamento. <button class="bt sec" type="button" data-abrir="${esc(d.id)}">Continuar</button>`}</div>`).join('');
      el.innerHTML = (aviso ? `<div class="info" role="status">${esc(aviso)}</div>` : '') + (atual ? `<div class="caixa-sec"><span class="rot-sec">Envie exatamente este valor</span>${campoCopiar('Valor em ' + esc(dados.symbol), atual.pay)}${campoCopiar('Para a carteira, na rede ' + esc(dados.network), atual.wallet)}
        <p class="ajuda">Envie o valor completo: os números depois do ponto identificam o seu depósito. Com outro valor, outro token ou outra rede, o crédito não entra.</p>
        <form id="dep-conf" class="mercado-form"><label>Código da transação (hash)<input name="tx" required placeholder="0x..." autocomplete="off" spellcheck="false"></label><button class="bt" type="submit">Já enviei, conferir</button></form></div>`
        : `<form id="dep-novo" class="mercado-form caixa-sec"><label>Quantos ANT você vai enviar<input name="valor" type="number" min="1" max="1000000" step="1" value="100" required></label><button class="bt" type="submit">Gerar depósito</button></form>`) + token + regra + (lista ? `<h3>Seus depósitos</h3>${lista}` : '');
    }
    el.querySelectorAll('[data-copiar]').forEach(b => b.onclick = () => void copiarTexto(b.dataset.copiar));
    el.querySelectorAll('[data-abrir]').forEach(b => b.onclick = () => { atual = dados.deposits.find(d => d.id === b.dataset.abrir); aviso = ''; desenhar(); });
    const enviar = (id, acao) => $(id, el)?.addEventListener('submit', async ev => { ev.preventDefault(); const f = new FormData(ev.currentTarget), b = ev.currentTarget.querySelector('button'); b.disabled = true;
      try { await acao(f); } catch (e) { b.disabled = false; toast(e.message, 5000); } });
    enviar('#dep-novo', async f => { atual = (await apiRequest('/api/idlewar/ant-deposit', { method: 'POST', body: JSON.stringify({ amount: Number(f.get('valor')) }) })).deposit; aviso = ''; await carregar(); desenhar(); });
    enviar('#dep-conf', async f => {
      const r = await apiRequest('/api/idlewar/ant-deposit/confirm', { method: 'POST', body: JSON.stringify({ depositId: atual.id, txHash: String(f.get('tx')).trim() }) });
      if (!r.credited) { toast(`Ainda confirmando na rede: ${r.confirmations} de ${r.needed}. Tente de novo em instantes.`, 5000); $('#dep-conf button', el).disabled = false; return; }
      aviso = `Depósito creditado: ${fmtQuantidade(r.deposit.balance)} ANT no saldo e ${fmtQuantidade(r.deposit.vault)} no baú.`; atual = null;
      await syncServerState(); atualizarMoedas(); await carregar(); desenhar();
    });
  };
  el.innerHTML = '<p class="ajuda">Carregando...</p>';
  if (await carregar()) desenhar();
}
function painelTeste() {
  if (!testMode) return;
  const j = novaJanela({ titulo: 'Ferramentas de teste', sub: 'Só para testar esta versão', icone: 'card-producao' });
  j.corpo.innerHTML = `<div class="info">Ferramentas exclusivas desta versão de teste.</div>
  <div class="caixa-sec" style="display:flex;flex-direction:column;gap:8px">
  <button class="bt sec" id="t1">Ganhar 100 GMC e 1000 de ouro</button>
  <button class="bt sec" id="t8">Ganhar 100 diamantes (80 no saldo, 20 no baú)</button>
  <button class="bt sec" id="t7">Ganhar 100 ANT (80 no saldo, 20 no baú)</button>
  <button class="bt sec" id="t2">Viagens ${E.acelerar > 1 ? 'normais' : '10 vezes mais rápidas'}</button>
  <button class="bt sec" id="t3">Simular um ataque contra mim</button>
  <button class="bt sec" id="t5">Ganhar 20 pães e 20 recargas</button>
  <button class="bt sec" id="t6">Simular depósito de US$ 100 (US$ 80 na conta, US$ 20 no baú)</button>
  <button class="bt verm" id="t4">Apagar meu progresso e recomeçar</button></div>`;
  const s = j.s, fechar = () => s.remove(); j.aoFechar(fechar);
  const run = async (action, reset = false) => { if (await executarAcao(action)) { fechar(); if (reset) { aba = null; rotear(); } else { telaJogo(); atualizarMoedas(); atualizarHub(); } } };
  s.querySelector('#t1').onclick = () => void run('test.grant');
  s.querySelector('#t2').onclick = async () => { if (await executarAcao('test.speed')) { fechar(); telaJogo(); toast(E.acelerar > 1 ? 'Viagens 10 vezes mais rápidas (as próximas marchas).' : 'Viagens no tempo normal.'); } };
  s.querySelector('#t3').onclick = () => void run('test.incoming-attack');
  s.querySelector('#t8').onclick = () => void run('test.diamond');
  s.querySelector('#t7').onclick = () => void run('test.ant');
  s.querySelector('#t5').onclick = () => void run('test.supplies');
  s.querySelector('#t6').onclick = () => void run('test.deposit');
  s.querySelector('#t4').onclick = () => { fechar(); confirmar('Apagar tudo?', 'Seu progresso desta conta de teste volta ao começo no servidor.', 'Apagar', () => void run('test.reset', true)); };
}

/* ---------- rotas e relógio ---------- */
function rotear() {
  if (!E) { telaEntrada('entrar'); return; }
  $('#toast').style.display = 'none';
  ({ boasvindas: telaBoasVindas, intro: () => telaIntro(0), base: telaBase, material: telaMaterial, comandante: telaComandante, jogo: telaJogo })[E.fase]();
}
async function atualizarDoServidor() {
  if (!currentUser || !E) return;
  const historicoAntes = new Set((E.historico || []).map(h => String(h.id)));
  const survivalAntes = JSON.stringify(E.sobreviva);
  if (!(await syncServerState())) return;
  if (E.fase !== 'jogo') return;
  atualizarMoedas(); atualizarHub();
  if (['base', 'fortaleza', 'marchas', 'historico'].includes(aba) && !document.querySelector('.sombra:not(.secao)')) desenharAba();
  if (sobrevivaJanela && survivalAntes !== JSON.stringify(E.sobreviva)) desenharSobreviva();
  if (cacadaTelaAberta) desenharCacada(true);
  if (farmMapaAtivo) farmMapaAtivo.atualizar();
  const novo = (E.historico || []).find(h => !historicoAntes.has(String(h.id)));
  if (novo) {
    toast(novo.venceu ? 'Vitória contra ' + novo.outro + '!' : 'Sua tropa perdeu para ' + novo.outro + '.');
    if (!document.querySelector('.sombra:not(.secao)')) verBatalha(novo);
  }
}
setInterval(() => void atualizarDoServidor(), 2500);

async function iniciarJogoServidor() {
  try {
    const me = await apiRequest('/api/me'); currentUser = me.user; testMode = !!me.testMode;
    stateRevision = '0'; applyServerState(await apiRequest('/api/idlewar/state')); rotear();
  } catch (error) {
    if (error.status === 401) telaEntrada('entrar');
    else if (error.status === 403) telaAguardandoAprovacao(error.message);
    else app.innerHTML = `<section class="tela material"><div class="topo"><h1>O servidor do jogo não respondeu</h1><p>${esc(error.message)}</p><button class="bt" onclick="location.reload()">Tentar novamente</button></div></section>`;
  }
}
document.addEventListener('keydown', ev => {   // Esc fecha o menu Base
  const m = $('#menu-base'); if (ev.key !== 'Escape' || !m || m.hidden) return;
  m.hidden = true; const b = $('#bt-base'); b.setAttribute('aria-expanded', 'false'); b.focus();
});
window.__idlewar = { estado: () => E, R }; // para os testes automáticos
fetch('assets/idlewar/arquivos-v5.json').then(r => r.json()).then(l => { EXISTE = new Set(l); }).catch(() => { }).finally(() => void iniciarJogoServidor());
