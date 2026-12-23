import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import * as R from '../monstrinhos/regras.js';

const jogo = await readFile(new URL('../monstrinhos/jogo.js', import.meta.url), 'utf8');
const regras = await readFile(new URL('../monstrinhos/regras.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../monstrinhos/index.html', import.meta.url), 'utf8');
const aviso = await readFile(new URL('../game-update-notice.js', import.meta.url), 'utf8');
const caddyfile = await readFile(new URL('../Caddyfile', import.meta.url), 'utf8');
const version = JSON.parse(await readFile(new URL('../monstrinhos/versao.json', import.meta.url), 'utf8'));

function iniciarAtualizador({ versaoPagina = '0.05.6', versaoServidor = '0.05.8', session = new Map() } = {}) {
  const children = {}, styles = [];
  const listeners = {};
  const elemento = () => ({ textContent: '', disabled: false, hidden: false, setAttribute() {}, addEventListener(tipo, fn) { listeners[tipo] = fn; } });
  const dialog = elemento();
  dialog.open = false;
  dialog.classList = { add() {}, remove() {} };
  dialog.show = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  dialog.querySelector = seletor => children[seletor] ||= elemento();
  dialog.innerHTML = '';
  const reminder = elemento();
  const document = {
    visibilityState: 'visible',
    querySelector: seletor => seletor.includes('game-updater') ? { content: 'monstrinhos' }
      : seletor.includes('game-version') ? { content: versaoPagina }
        : seletor.includes('game-release') ? { content: '' } : null,
    createElement(tag) {
      if (tag === 'style') { const style = { textContent: '' }; styles.push(style); return style; }
      if (tag === 'dialog') return dialog;
      if (tag === 'button') return reminder;
      return elemento();
    },
    head: { append() {} }, body: { append() {} }, addEventListener() {},
  };
  const local = new Map();
  const context = {
    document,
    location: { pathname: '/index.html', search: '', origin: 'https://game.test', href: 'https://game.test/index.html', assign() {}, replace() {} },
    URL, URLSearchParams, AbortController, DOMParser: class {}, Event: class {},
    localStorage: { getItem: key => local.get(key) ?? null, setItem: (key, value) => local.set(key, value) },
    sessionStorage: { getItem: key => session.get(key) ?? null, setItem: (key, value) => session.set(key, value), removeItem: key => session.delete(key) },
    fetch: async () => ({ ok: true, json: async () => ({ versao: versaoServidor, projeto: 'idle-war-valdora' }) }),
    setInterval() {}, setTimeout, clearTimeout, requestAnimationFrame() {},
    window: { addEventListener() {}, dispatchEvent() {} }, console,
  };
  runInNewContext(aviso, context);
  return new Promise(resolve => setImmediate(() => resolve({ dialog, reminder, styles, listeners })));
}

test('a página 0.05.6 abre o aviso e mantém um botão destacado para a 0.05.8', async () => {
  const { dialog, reminder, styles } = await iniciarAtualizador();
  assert.equal(dialog.open, true, 'a versão nova deve abrir o aviso ao ser detectada');
  assert.equal(reminder.hidden, false, 'o botão de atualização fica disponível junto do aviso');
  assert.match(reminder.textContent, /0\.05\.8/);
  assert.match(styles[1].textContent, /top:max\(/, 'o botão persistente fica no topo da tela');
  assert.match(styles[1].textContent, /z-index:2147483647/);
});

test('a atualização é manual (22/12/2026): não reabre sozinha quando o jogador já dispensou, mas o botão continua na página', async () => {
  // Correção de 22/12/2026, pedido do dono sem ambiguidade: "Eu não te pedi para deixar nada
  // automático. Eu quero clicar lá e fazer a atualização." Volta pra AUTO_UPDATE=false: quem já
  // dispensou o aviso ("Continuar jogando") não é interrompido de novo, mas o botão/lembrete
  // flutuante continua disponível na página pra atualizar quando o jogador quiser.
  const session = new Map([
    ['monstrinhos-update-seen-version', '0.05.8'],
    ['monstrinhos-game-update-dismissed:0.05.8', '1'],
  ]);
  const { dialog, reminder } = await iniciarAtualizador({ session });
  assert.equal(dialog.open, false, 'uma dispensa anterior não deve reabrir o aviso sozinho');
  assert.equal(reminder.hidden, false, 'o botão de atualizar continua visível na página');
  assert.match(reminder.textContent, /0\.05\.8/);
});

test('Idle War usa uma única implementação do aviso de atualização', () => {
  assert.doesNotMatch(jogo, /checarVersaoNova|versao-nova-bt/);
  assert.match(html, /<script src="\/game-update-notice\.js" defer><\/script>/);
});

test('a tela do Comandante mostra os sete totais da formação e os dados de equipamento', () => {
  const inicio = jogo.indexOf('function desenharComandante(c)');
  const fim = jogo.indexOf('\nfunction desenharAba()', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'desenharComandante precisa existir');
  let statsInputs = null;
  const atributosGuerreiro = { ataque: 31, defesa: 38, vida: 50, critico: 18, bonus: 18, sorte: 18, resistencia: 18 };
  const contexto = {
      E: { comandante: { raridade: 0, estrelas: 0, capacidade: 10, tropaIds: ['s1'], equipamento: { capacete: { stats: { ataque: 10, vida: 5 } } } }, soldados: [{ id: 's1', nivel: 3, raridade: 'Raro', vida: 80 }], marchas: [], cacada: null },
    P: { comandanteEstrelasMax: 5, comandanteTropaInicial: 10, bonusComum: 0.1, vidaMax: 100 },
    R: {
      energiaMaxGuerreiro: () => 100,
      COMANDANTES: [{ n: 1, nome: 'General Veterano' }, { n: 2, nome: 'Capitão de Cavalaria' }],
      EQUIPAMENTO_SLOTS: [['capacete', 'Capacete']],
      COMANDANTE_HABILIDADE_SLOTS: 3,
      COMANDANTE_POCAO_SLOTS: 3,
      TIPO_NOME: { cavaleiro: 'cavaleiro' },
      RARIDADES: ['Comum'],
      CAPACIDADE_INVENTARIO_CARTAS: 80,
      capacidadeComandantePorNivel: () => 10,
      MERC_COR: { Comum: '#777', Raro: '#c90' },
      statsMercenario: () => ({ ...atributosGuerreiro, atq: atributosGuerreiro.ataque }),
      statsComandante: (soldiers, equipment) => {
        statsInputs = { soldiers, equipment };
        const total = Object.fromEntries(Object.keys(atributosGuerreiro).map(key => [key, 0]));
        for (const soldier of soldiers) for (const key of Object.keys(total)) total[key] += atributosGuerreiro[key];
        for (const item of Object.values(equipment)) for (const key of Object.keys(total)) total[key] += item.stats?.[key] || 0;
        return total;
      },
    },
    CC_STAT_ORDEM: ['ataque', 'defesa', 'vida', 'critico', 'bonus', 'sorte', 'resistencia'],
    CC_STAT_NOME: { ataque: 'Ataque', defesa: 'Defesa', vida: 'Energia', critico: 'Crítico', bonus: 'Bônus', sorte: 'Sorte', resistencia: 'Resistência' },
    CC_ICONES: { ataque: '⚔', defesa: '🛡', vida: '❤', critico: '🎯', bonus: '✨', sorte: '🍀', resistencia: '🧿' },
    ART: nome => '/' + nome,
    nn2: numero => String(numero).padStart(2, '0'),
    nomeMercenario: soldier => String(soldier.id),
    esc: texto => String(texto),
    cmdSlotVazio: rotulo => '<div>' + rotulo + '</div>',
    secCab: (titulo, ajuda, selo) => '<header>' + titulo + ' ' + ajuda + ' ' + selo + '</header>',
  };
  runInNewContext(jogo.slice(inicio, fim) + '\nglobalThis.renderCommander = desenharComandante;', contexto);
  const html = contexto.renderCommander({ n: 2, nome: 'Capitão de Cavalaria', tipo: 'cavaleiro', emblema: 'aguia' });
  assert.match(html, /Capitão de Cavalaria/);
  assert.match(html, /Equipamento/);
  assert.match(html, /\+10% de ataque/);
  assert.match(html, /Atributos do comandante/);
  assert.match(html, /Soma de 1 guerreiro \+ equipamento/);
  assert.match(html, /Ataque<\/span><b>41<\/b>/);
  assert.match(html, /Defesa<\/span><b>38<\/b>/);
  assert.match(html, /Energia máxima<\/span><b>55<\/b>/);
  assert.equal(statsInputs.soldiers.length, 1);
  assert.equal(statsInputs.equipment.capacete.stats.ataque, 10);
  assert.match(html, /Tropa do comandante/);
  assert.match(html, /class="cmd-tropa-card"/);
  assert.match(html, /class="cmd-tropa-stats"/);
  assert.match(html, /title="Ataque individual: 31; contribuição ao comandante: \+31"><i>⚔<\/i><b>31<\/b>/);
  assert.match(html, /contribuição ao comandante: \+31/);
  assert.match(html, /<small>\+31<\/small>/);
  assert.match(html, /Valor grande: atributo individual\. Valor com \+: quanto o guerreiro acrescenta ao total do comandante\./);
  assert.match(html, /title="Defesa individual: 38; contribuição ao comandante: \+38"><i>🛡<\/i><b>38<\/b>/);
  assert.match(html, /title="Energia individual: 50; contribuição ao comandante: \+50"><i>❤<\/i><b>50<\/b>/);
  assert.match(html, /Ataque<\/span><b>41<\/b>/);
  assert.match(html, /Energia máxima<\/span><b>55<\/b>/);
  assert.match(html, /Escolha até 10 guerreiros/);
  assert.match(html, /80 cartas/);
  assert.match(html, /Raro · Nível 3 · Força 31 · 80\/100 energia/);
});

test('a tela do Comandante mostra barras de vida e escudo no topo, com o botão de Cura ao lado (21/12/2026)', () => {
  // Pedido do dono: "coloque em cima do comandante a barra de vida e de escudo, e ao lado dessa
  // barra coloque curar". Fora de uma Caçada ativa, o escudo mostrado é sempre o valor cheio da
  // Defesa (ele é restaurado por inteiro no início de cada duelo/Caçada; não existe um "escudo
  // guardado" fora de combate). Dentro de uma Caçada ativa, mostra o escudo real que sobrou na luta.
  const inicio = jogo.indexOf('function desenharComandante(c)');
  const fim = jogo.indexOf('\nfunction desenharAba()', inicio);
  const atributosGuerreiro = { ataque: 31, defesa: 38, vida: 50, critico: 18, bonus: 18, sorte: 18, resistencia: 18 };
  const statsComandante = (soldiers, equipment) => {
    const total = Object.fromEntries(Object.keys(atributosGuerreiro).map(key => [key, 0]));
    for (const soldier of soldiers) for (const key of Object.keys(total)) total[key] += atributosGuerreiro[key];
    for (const item of Object.values(equipment)) for (const key of Object.keys(total)) total[key] += item.stats?.[key] || 0;
    return total;
  };
  const baseR = {
    energiaMaxGuerreiro: () => 100,
    COMANDANTES: [{ n: 1, nome: 'General Veterano' }, { n: 2, nome: 'Capitão de Cavalaria' }],
    EQUIPAMENTO_SLOTS: [], COMANDANTE_HABILIDADE_SLOTS: 0, COMANDANTE_POCAO_SLOTS: 0,
    TIPO_NOME: { cavaleiro: 'cavaleiro' }, RARIDADES: ['Comum'], CAPACIDADE_INVENTARIO_CARTAS: 80,
    capacidadeComandantePorNivel: () => 10, MERC_COR: { Raro: '#c90' },
    statsMercenario: () => ({ ...atributosGuerreiro, atq: atributosGuerreiro.ataque }),
    statsComandante,
  };
  const baseHelpers = {
    CC_STAT_ORDEM: ['ataque', 'defesa', 'vida', 'critico', 'bonus', 'sorte', 'resistencia'],
    CC_STAT_NOME: { ataque: 'Ataque', defesa: 'Defesa', vida: 'Energia', critico: 'Crítico', bonus: 'Bônus', sorte: 'Sorte', resistencia: 'Resistência' },
    CC_ICONES: { ataque: '⚔', defesa: '🛡', vida: '❤', critico: '🎯', bonus: '✨', sorte: '🍀', resistencia: '🧿' },
    ART: nome => '/' + nome, nn2: numero => String(numero).padStart(2, '0'), nomeMercenario: soldier => String(soldier.id),
    esc: texto => String(texto), cmdSlotVazio: rotulo => '<div>' + rotulo + '</div>',
    secCab: (titulo, ajuda, selo) => '<header>' + titulo + ' ' + ajuda + ' ' + selo + '</header>',
    P: { comandanteEstrelasMax: 5, comandanteTropaInicial: 10, bonusComum: 0.1, vidaMax: 100 },
  };
  // Fora de Caçada: comandante com dano real (vidaAtual menor que o máximo) e cura disponível.
  const contextoForaDeCacada = {
    E: { bens: { cura: 3 }, comandante: { raridade: 0, estrelas: 0, capacidade: 10, tropaIds: ['s1'], vidaAtual: 20, equipamento: {} }, soldados: [{ id: 's1', nivel: 3, raridade: 'Raro', vida: 80 }], marchas: [], cacada: null },
    R: baseR, ...baseHelpers,
  };
  runInNewContext(jogo.slice(inicio, fim) + '\nglobalThis.renderCommander = desenharComandante;', contextoForaDeCacada);
  const htmlForaDeCacada = contextoForaDeCacada.renderCommander({ n: 2, nome: 'Capitão de Cavalaria', tipo: 'cavaleiro', emblema: 'aguia' });
  assert.match(htmlForaDeCacada, /class="cmd-barras"/);
  assert.match(htmlForaDeCacada, /❤ Energia<\/span><b>20\/50<\/b>/);
  assert.match(htmlForaDeCacada, /🛡 Escudo<\/span><b>38\/38<\/b>/, 'fora de Caçada, o escudo aparece sempre cheio (igual à Defesa)');
  assert.match(htmlForaDeCacada, /id="cmd-cura"[^>]*>Carregar energia \(3\)/);
  assert.doesNotMatch(htmlForaDeCacada, /id="cmd-cura" disabled/);

  // Caçada reformulada (22/12/2026): usa guerreiros de reserva, não mexe mais na vida/escudo do
  // comandante — o escudo continua cheio e a Cura do comandante continua disponível com uma Caçada ativa.
  const contextoComCacadaAtiva = {
    E: { bens: { cura: 1 }, comandante: { raridade: 0, estrelas: 0, capacidade: 10, tropaIds: ['s1'], vidaAtual: 40, equipamento: {} }, soldados: [{ id: 's1', nivel: 3, raridade: 'Raro', vida: 80 }], marchas: [],
      cacada: { ativo: true } },
    R: baseR, ...baseHelpers,
  };
  runInNewContext(jogo.slice(inicio, fim) + '\nglobalThis.renderCommander = desenharComandante;', contextoComCacadaAtiva);
  const htmlComCacadaAtiva = contextoComCacadaAtiva.renderCommander({ n: 2, nome: 'Capitão de Cavalaria', tipo: 'cavaleiro', emblema: 'aguia' });
  assert.match(htmlComCacadaAtiva, /🛡 Escudo<\/span><b>38\/38<\/b>/, 'a Caçada é desacoplada do comandante — o escudo dele continua cheio');
  assert.match(htmlComCacadaAtiva, /id="cmd-cura"[^>]*>Carregar energia \(1\)/);
  assert.doesNotMatch(htmlComCacadaAtiva, /id="cmd-cura" disabled/, 'a Caçada ativa não trava mais a Cura do comandante');
});

test('a contratação de comandantes pela aba Herói fica bloqueada até o custo ser definido', () => {
  assert.match(jogo, /Contratação bloqueada/);
  assert.match(jogo, /será liberada quando o custo for definido/);
});

test('Loja: quatro abas mostram Invocar e abrem o mesmo painel sem quadro Garantido', () => {
  const bloco = jogo.match(/const LOJA_ABAS = \[([\s\S]*?)\];/)?.[1];
  assert.ok(bloco, 'a lista de abas da Loja precisa existir');
  const invocacoes = [...bloco.matchAll(/\['([^']+)', 'Invocar'\]/g)].map(match => match[1]);
  assert.deepEqual(invocacoes, ['invocar', 'fusao', 'heroi', 'reparo']);
  const ordem = [...bloco.matchAll(/\['([^']+)'/g)].map(match => match[1]);
  assert.deepEqual(ordem, ['invocar', 'fusao', 'heroi', 'reparo', 'castelo', 'pajem', 'cavalos', 'visuais', 'loja-mercado', 'ofertas']);
  assert.match(jogo, /const LOJA_ABAS_INVOCAO = new Set\(\['invocar', 'fusao', 'heroi', 'reparo'\]\);/);
  assert.match(jogo, /const estaNaAbaInvocacao = LOJA_ABAS_INVOCAO\.has\(lojaAba\);/);
  assert.match(jogo, /!estaNaAbaInvocacao \? conteudoLojaVazio/);
  assert.doesNotMatch(jogo, /<b>GARANTIDO<\/b>/);
  assert.match(jogo, /<div class=\"loja-caixa\"><b>RARIDADE<\/b>/);
});

test('primeira aba Invocar mostra apenas Comum, usa o preço próprio e a ação do servidor', () => {
  assert.match(jogo, /const invocarSomenteComum = lojaAba === 'invocar';/);
  assert.match(jogo, /R\.PROVISORIO\.invocarComumCustoGmc/);
  assert.match(jogo, /nome === 'Comum' \? 100 : 0/);
  assert.match(jogo, /Invocar Mercenários\$\{invocarSomenteComum \? ' Comum' : ''\}/);
  assert.match(jogo, /lojaAba === 'invocar' \? 'shop\.summon\.common' : 'shop\.summon'/);
});

test('clones do mesmo estado da Caçada não reiniciam as posições dos guerreiros', () => {
  const inicio = jogo.indexOf('let cacadaAnimFrame = null');
  const fim = jogo.indexOf('\nfunction cacadaAnimTick', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'o controlador da animação da Caçada precisa existir');
  const contexto = { performance: { now: () => 100 }, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, cacadaAnimTick() {}, removidos: 0 };
  const codigo = jogo.slice(inicio, fim) + `
    let cacadaMarcadores = {};
    globalThis.definirMarcador = () => { cacadaMarcadores = { soldado: { el: { remove: () => globalThis.removidos++ } } }; };
    globalThis.garantirAnimacao = c => cacadaAnimGarantir(c);
  `;
  runInNewContext(codigo, contexto);
  contexto.definirMarcador();
  contexto.garantirAnimacao({ iniciada: 1000, semente: 71, ondaAoVivo: null });
  contexto.garantirAnimacao({ iniciada: 1000, semente: 71, ondaAoVivo: { inicio: 1000 } });
  assert.equal(contexto.removidos, 0, 'a primeira onda deve continuar do ponto onde a prévia já estava');
  contexto.definirMarcador();
  contexto.garantirAnimacao({ iniciada: 1000, semente: 71, ondaAoVivo: { inicio: 1000, resultado: {} } });
  assert.equal(contexto.removidos, 0, 'um novo objeto JSON da mesma onda não deve apagar os marcadores');
  contexto.garantirAnimacao({ iniciada: 1000, semente: 71, ondaAoVivo: { inicio: 21_000 } });
  assert.equal(contexto.removidos, 1, 'uma onda nova pode reiniciar sua entrada uma única vez');
  contexto.garantirAnimacao({ iniciada: 1000, semente: 71, ondaAoVivo: { inicio: 21_000, resultado: {} } });
  assert.equal(contexto.removidos, 1, 'sincronizações seguintes da onda nova devem preservar as posições');
});

test('a onda final permanece visível até o replay acabar e uma caçada antiga não bloqueia Entrar', () => {
  const inicio = jogo.indexOf('function cacadaEstadoDeExibicao(');
  const fim = jogo.indexOf('\nfunction desenharCacada', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'o estado visual da Caçada precisa existir');
  const contexto = { agora: () => 0 };
  runInNewContext(jogo.slice(inicio, fim) + '\nglobalThis.ver = cacadaEstadoDeExibicao;', contexto);
  const final = { ativo: false, semente: 71, ondaAoVivo: { replayInicio: 1000, replayAte: 21_000 } };
  assert.equal(contexto.ver(final, 71, 1000).c, final, 'a derrota mantém o campo até o replay terminar');
  assert.equal(contexto.ver(final, 71, 20_999).c, final);
  const depois = contexto.ver(final, 71, 21_000);
  assert.equal(depois.c, null);
  assert.equal(depois.terminou, true, 'ao fim do replay a tela pode voltar ao mapa vazio');
  assert.equal(contexto.ver({ ativo: false, semente: 71 }, null, 1000).terminou, false,
    'um estado inativo antigo não pode expulsar o jogador da tela de seleção');
});

test('qualquer dano visível muda a barra verde e a largura tem tempo para drenar entre sincronizações', async () => {
  const inicio = jogo.indexOf('function cacadaCorBarraVida(');
  const fim = jogo.indexOf('\nfunction cacadaEstadoDeExibicao', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'a regra de cor da barra precisa existir');
  const contexto = {};
  runInNewContext(jogo.slice(inicio, fim) + '\nglobalThis.cor = cacadaCorBarraVida;', contexto);
  assert.equal(contexto.cor(1), 'var(--verde)');
  assert.equal(contexto.cor(0.9), 'var(--ouro)');
  assert.equal(contexto.cor(0.3), 'var(--verm)');
  assert.match(await readFile(new URL('../monstrinhos/index.html', import.meta.url), 'utf8'), /transition:width 2\.2s linear/);
});

test('o histórico da Caçada continua acessível quando não restam guerreiros de reserva', () => {
  const inicio = jogo.indexOf('function cacadaConfigHtml()');
  const fim = jogo.indexOf('\nfunction cacadaLigarConfig', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'a configuração da Caçada precisa existir');
  const contexto = {
    cacadaOrdenados: () => [],
    cacadaSelecionados: new Set(),
    E: { comandante: { n: 1, equipamento: {}, raridade: 0 }, cacadaRecorde: 0, cacadaHistorico: [{ motivo: 'Comandante derrotado' }] },
    P: { cacadaMaxSoldados: 10, cacadaQtdBase: 3, cacadaQtdPorClasses: 5, vidaMax: 100 },
    R: { energiaMaxGuerreiro: () => 100, statsComandante: () => ({ ataque: 0, defesa: 0, vida: 0, critico: 0, bonus: 0, sorte: 0, resistencia: 0 }),
      TIPO_NOME: { espada: 'de espada' }, RARIDADES: ['Comum'], MERC_COR: { Comum: '#ddd' }, CACADA_MONSTROS: [{ n: 1, nome: 'Goblin' }] },
    CC_STAT_ORDEM: ['ataque', 'defesa', 'vida', 'critico', 'bonus', 'sorte', 'resistencia'],
    CC_STAT_NOME: { ataque: 'Ataque', defesa: 'Defesa', vida: 'Energia', critico: 'Crítico', bonus: 'Bônus', sorte: 'Sorte', resistencia: 'Resistência' },
    CC_ICONES: { ataque: '⚔', defesa: '🛡', vida: '❤', critico: '🎯', bonus: '✨', sorte: '🍀', resistencia: '🧿' },
    secCab: () => '<header>Caçada</header>',
    nomeMercenario: s => String(s.id),
    cacadaClasseResumo: () => ({ qtd: 4, principal: 'Goblin' }),
    esc: String,
  };
  runInNewContext(jogo.slice(inicio, fim) + '\nglobalThis.html = cacadaConfigHtml();', contexto);
  assert.match(contexto.html, /Ver histórico da Caçada/);
  assert.match(contexto.html, /id="cc-historico"/);
  assert.match(contexto.html, /Você não tem guerreiros de reserva disponíveis/);
});

test('o histórico da Caçada lista os soldados que saíram com vida zerada', () => {
  const inicio = jogo.indexOf('function cacadaHistoricoHtml()');
  const fim = jogo.indexOf('\nasync function cacadaIniciar', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'a tela de histórico precisa existir');
  const contexto = {
    E: { cacadaHistorico: [{ quando: 1_000, classe: 1, monstrosMortos: 2, recompensa: 4, material: 'madeira', meusVivos: 0, meusTotal: 2, motivo: 'Sem soldados ativos', soldadosPerdidos: [{ id: 's1' }, { id: 's2' }] }], material: 'madeira' },
    secCab: () => '<header>Histórico da Caçada</header>',
    material: () => ({ produtos: [['tabua', 'Tábua']] }), R: { ITENS_MERCADO: {}, BRUTOS: { madeira: { nome: 'Madeira bruta' } } },
    nomeMercenario: soldier => soldier.id === 's1' ? 'Aldric' : 'Bram',
    esc: text => String(text),
    cacadaFormatarDuracao: () => '1m 0s',
  };
  runInNewContext(jogo.slice(inicio, fim) + '\nglobalThis.html = cacadaHistoricoHtml();', contexto);
  assert.match(contexto.html, /Saíram da Caçada por energia zerada: Aldric, Bram/);
  assert.match(contexto.html, /Sem soldados ativos/);
  assert.doesNotMatch(contexto.html, /Tropa eliminada/);
});

test('a Tropa mostra como feridos os guerreiros que zeraram a vida e mantém o histórico da Caçada', () => {
  const inicio = jogo.indexOf('function tropaBaixasCacadaHtml()');
  const fim = jogo.indexOf('\nfunction desenharComandante', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'o histórico precisa estar integrado à tela Tropa');
  const contexto = {
    E: { soldados: [{ id: 's1', vida: 0, energia: 50, raridade: 'Comum', bonus: 0, estrelas: 1 }, { id: 's2', vida: 0, energia: 50, raridade: 'Comum', bonus: 0, estrelas: 1 }], favoritosSoldados: [], marchas: [], cacadaHistorico: [{ quando: 1_000, classe: 2, soldadosPerdidos: [{ id: 's1' }, { id: 's2' }] }], bens: { cura: 2, pao: 2 } },
    R: { ...R, energiaMaxGuerreiro: () => 100, MERC_RARIDADES: ['Comum'], MERC_COR: { Comum: '#ddd' }, CONTRATOS_DIARIOS: [], bridgeMateriais: () => [], statsMercenario: () => ({ atq: 5 }), habilidadeMercenario: () => ['Vigor', 'Cura'] },
    P: { vidaMax: 100, energiaMax: 100, paoEnergia: 25 },
    secCab: (titulo, ajuda, selo) => `<header>${titulo} ${ajuda} ${selo}</header>`,
    statsMercenario: () => ({ atq: 5, velAtq: 55 }),
    estadoMercenario: () => ['ferido', 'Ferido'],
    medidor: () => '<meter></meter>',
    ART: nome => '/' + nome,
    nn2: numero => String(numero).padStart(2, '0'),
    tropaSel: null,
    tropaFiltros: { busca: '', raridade: '', estrelas: '', nivel: '', favoritos: false },
    estrelaAnimarId: null,
    bridgeEstrelaHtml: () => '',
    wireBridgeEstrela: () => {},
    nomeMercenario: soldier => soldier.id === 's1' ? 'Aldric' : 'Bram',
    esc: value => String(value),
    fmtData: () => '20/12 08:00',
    habilidadeMercenario: () => ['Corte', 'Pronto'],
    $: () => null,
  };
  const el = { innerHTML: '', querySelectorAll: () => [] };
  runInNewContext(jogo.slice(inicio, fim) + '\ndesenharTropa(globalThis.el, { n: 1 });', { ...contexto, el });
  assert.doesNotMatch(el.innerHTML, /xp-painel|data-contrato|xp-quests/);
  assert.match(el.innerHTML, /2 na fortaleza/);
  assert.equal((el.innerHTML.match(/class="tp-linha/g) || []).length, 2);
  assert.match(el.innerHTML, /class="tp-detalhe"/);
  assert.match(el.innerHTML, /ATQ/);
  assert.doesNotMatch(el.innerHTML, /VEL ATQ/);
  assert.match(el.innerHTML, /Ferido/);
  assert.match(el.innerHTML, /Carregar energia/);
  assert.match(el.innerHTML, /Energia de marcha: 50\/100/);
  assert.match(el.innerHTML, /id="tp-pao"[^>]*>Usar pão \(\+25 energia de marcha\) · 2/);
  assert.match(el.innerHTML, /Histórico da Caçada/);
  assert.match(el.innerHTML, /Aldric/);
  assert.match(el.innerHTML, /Bram/);
  assert.match(el.innerHTML, /Na Tropa · precisa de energia/);
  assert.match(el.innerHTML, /Na Tropa · precisa de energia/);
  assert.doesNotMatch(el.innerHTML, /Fora da tropa ativa/);
});

test('a Caçada deixa escolher guerreiros de reserva e mostra a vida real deles (não uma vida de expedição à parte)', () => {
  const inicio = jogo.indexOf('function cacadaConfigHtml()');
  const fim = jogo.indexOf('\nfunction cacadaLigarConfig', inicio);
  const contexto = {
    cacadaOrdenados: () => [{ id: 's1', vida: 40, raridade: 'Comum', nivel: 2 }],
    cacadaSelecionados: new Set(['s1']),
    E: { comandante: { n: 1, equipamento: {}, raridade: 0 }, soldados: [{ id: 's1', vida: 40 }], cacadaRecorde: 0, cacadaHistorico: [] },
    P: { cacadaMaxSoldados: 10, cacadaQtdBase: 3, cacadaQtdPorClasses: 5, vidaMax: 100 },
    R: { energiaMaxGuerreiro: () => 100, statsComandante: () => ({ ataque: 20, defesa: 30, vida: 30, critico: 10, bonus: 10, sorte: 10, resistencia: 10 }),
      TIPO_NOME: { espada: 'de espada' }, RARIDADES: ['Comum'], MERC_COR: { Comum: '#ddd' }, CACADA_MONSTROS: [{ n: 1, nome: 'Goblin' }] },
    CC_STAT_ORDEM: ['ataque', 'defesa', 'vida', 'critico', 'bonus', 'sorte', 'resistencia'],
    CC_STAT_NOME: { ataque: 'Ataque', defesa: 'Defesa', vida: 'Energia', critico: 'Crítico', bonus: 'Bônus', sorte: 'Sorte', resistencia: 'Resistência' },
    CC_ICONES: { ataque: '⚔', defesa: '🛡', vida: '❤', critico: '🎯', bonus: '✨', sorte: '🍀', resistencia: '🧿' },
    secCab: () => '<header>Caçada</header>',
    cacadaClasseResumo: () => ({ qtd: 4, principal: 'Goblin' }),
    esc: String,
    nomeMercenario: s => String(s.id),
  };
  runInNewContext(jogo.slice(inicio, fim) + '\nglobalThis.html = cacadaConfigHtml();', contexto);
  assert.match(contexto.html, /Atributos totais dos guerreiros escolhidos/);
  assert.match(contexto.html, /Energia real na Caçada: 40\/100/, 'usa a vida REAL do soldado escolhido, não um pool agregado à parte');
  assert.match(contexto.html, /Cada guerreiro tem energia própria/);
  assert.doesNotMatch(contexto.html, /class="foto-cmd"/, 'a tela de escolher a Caçada não é mais a ficha do comandante');
  assert.match(contexto.html, /data-cc-soldier="s1"/);
});

test('a trilha usa URL do mesmo domínio, versão no cache e retry na apresentação', () => {
  assert.match(jogo, /const MUSICA_INTRO_SRC = `\/assets\/idlewar\/musica-intro\.mp3\?v=\$\{encodeURIComponent\(VERSAO_JOGO\)\}`;/);
  assert.ok(jogo.includes('function criarMusicaIntro()'));
  assert.ok(jogo.includes('function tocarMusicaIntro()'));
  assert.ok(jogo.includes('function pararMusicaIntro()'));
  assert.ok(jogo.includes('musicaIntro.loop = true;'));
  assert.ok(jogo.includes('musicaIntro.addEventListener(\'playing\''));
});

test('falhas de áudio ficam visíveis sem controle de som', () => {
  assert.ok(jogo.includes('function registrarFalhaMusicaIntro(error'));
  assert.ok(jogo.includes('NotAllowedError'));
  assert.ok(jogo.includes('O jogo tentará novamente quando você avançar.'));
  assert.doesNotMatch(jogo, /id="som-intro"|alternarMusicaIntro/);
  assert.ok(jogo.includes('function controleMusicaIntroHtml()'));
  assert.ok(jogo.includes('aria-live="polite"'));
  assert.ok(jogo.includes('musicaIntro.addEventListener(\'error\''));
});

test('o cabeçalho de mídia permite somente a origem do jogo', () => {
  // número de versão em si não é o foco deste teste (ele muda a cada publicação, via
  // `npm run release:monstrinhos`) — só confere o formato, para não travar a cada bump de versão.
  assert.match(version.versao, /^\d+\.\d+\.\d+$/);

  // Site oficial (Hostinger/Caddy): autoplay não é restringido na Permissions-Policy do Caddyfile,
  // o que já permite autoplay (diferente do Render, que precisa listar "autoplay=(self)" explicitamente).
  assert.match(caddyfile, /Permissions-Policy /);
  assert.doesNotMatch(caddyfile, /autoplay=\(\)/);
});

test('o botão inicial começa a música antes da ação do servidor', () => {
  const inicio = jogo.indexOf('function telaBoasVindas()');
  const fim = jogo.indexOf('\n}', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'telaBoasVindas precisa existir');
  const boasVindas = jogo.slice(inicio, fim);
  const chamadaMusica = boasVindas.indexOf('tocarMusicaIntro();');
  const chamadaServidor = boasVindas.indexOf("await executarAcao('intro.start')");
  assert.ok(chamadaMusica >= 0 && chamadaServidor > chamadaMusica);
  assert.ok(!boasVindas.includes('globalThis.tocarMusicaIntro'));
});

test('avançar a apresentação tenta novamente se a música não está tocando', () => {
  assert.ok(jogo.includes('if (!musicaIntroTocando || musicaIntro?.paused) tocarMusicaIntro();'));
});

test('encerrar ou pular a apresentação faz fade-out da música', () => {
  assert.ok(jogo.includes("const terminar = async () => { pararMusicaIntro(); if (await executarAcao('intro.finish')) rotear(); };"));
  assert.ok(jogo.includes('a.volume = Math.max(0, volumeInicial * (1 - progresso));'));
});

test('o aviso de atualização identifica a versão como Idle War', () => {
  assert.match(aviso, /const numericGameName=isAntiAtaqueUpdater\?'Anti-Ataque':'Idle War'/);
  assert.match(aviso, /' do '\+numericGameName\+' já está pronta/);
  assert.doesNotMatch(aviso, /' da Fazendinha'/);
});

test('Mercado mostra anúncios, filtra produtos e oferece pagamento em Ouro ou ANT', () => {
  assert.ok(jogo.includes('/api/idlewar/market'));
  for (const aba of ['Comprar', 'Vender', 'Minhas compras', 'Minhas vendas']) assert.ok(jogo.includes(`'${aba}']`), 'aba ' + aba);
  assert.match(jogo, /d\.get\('currency'\)/);
  assert.match(jogo, /market\.post/);
  assert.match(jogo, /market\.buy/);
  assert.match(jogo, /market\.cancel/);
  assert.match(jogo, /Você recebe 90% do pagamento/);
  assert.match(html, /\.mercado-grade/);
});

test('Mercado mostra o saldo, pede confirmação antes de comprar e bloqueia compra sem saldo', () => {
  assert.match(jogo, /data-market-balance="\$\{id\}"/);
  const compra = jogo.slice(jogo.indexOf("$('#market-buy', el)"));
  assert.ok(compra.indexOf("confirmar('Confirmar compra'") > 0 && compra.indexOf("confirmar('Confirmar compra'") < compra.indexOf("executarAcao('market.buy'"), 'a compra só é enviada depois da confirmação');
  assert.match(jogo, /id="market-buy" type="button" \$\{falta > 0 \? 'disabled'/);
});

test('ícones novos de navegação existem e estão na lista de artes', async () => {
  const { readFile: ler, stat } = await import('node:fs/promises');
  const lista = JSON.parse(await ler(new URL('../assets/idlewar/arquivos-v4.json', import.meta.url), 'utf8'));
  for (const n of ['loja', 'mercado', 'mapas', 'fragmentos']) {
    assert.ok(lista.includes(`icone-${n}-v1`)); assert.ok(jogo.includes(`icone-${n}-v1`));
    assert.ok((await stat(new URL(`../assets/idlewar/icone-${n}-v1.webp`, import.meta.url))).size > 1000);
  }
});

test('Chefe do mapa (Dragão Soberano): 24 imagens (8 direções x 3 poses) existem e estão na lista de artes', async () => {
  const { readFile: ler, stat } = await import('node:fs/promises');
  const lista = JSON.parse(await ler(new URL('../assets/idlewar/arquivos-v4.json', import.meta.url), 'utf8'));
  for (let d = 1; d <= 8; d++) for (const pose of ['parado', 'atacando', 'fogo']) {
    const nome = `chefe-soberano-d${String(d).padStart(2, '0')}-${pose}`;
    assert.ok(lista.includes(nome), nome);
    assert.ok((await stat(new URL(`../assets/idlewar/${nome}.webp`, import.meta.url))).size > 1000, nome);
  }
});

test('Chefes dos mapas 1 a 3 (dragões de barro/dunas/ferrugem): 24 imagens cada (8 direções x 3 poses) existem, e CHEFES_MAPA aponta pro prefixo certo', async () => {
  // Arte recebida do dono em 22/12/2026 (branch artes/sprites-vila, commit 7cd19e2f, 72 PNGs) e
  // convertida com scripts/artes/prepara_web.py (normaliza "ataque"/"atacando" pro mesmo nome final).
  const { readFile: ler, stat } = await import('node:fs/promises');
  const lista = JSON.parse(await ler(new URL('../assets/idlewar/arquivos-v4.json', import.meta.url), 'utf8'));
  const prefixos = { 1: 'chefe-01', 2: 'chefe-02', 3: 'chefe-03' };
  for (const [mapa, prefixo] of Object.entries(prefixos)) {
    const nn = String(mapa).padStart(2, '0');
    assert.match(regras, new RegExp(`${mapa}: \\{ id: 'dragao-${nn}', nome: '[^']+', artPrefixo: '${prefixo}' \\}`));
    for (let d = 1; d <= 8; d++) for (const pose of ['parado', 'atacando', 'poder']) {
      const nome = `${prefixo}-d${String(d).padStart(2, '0')}-${pose}`;
      assert.ok(lista.includes(nome), nome);
      assert.ok((await stat(new URL(`../assets/idlewar/${nome}.webp`, import.meta.url))).size > 1000, nome);
    }
  }
});

test('Inventário fica no menu Base, com 10 espaços, até 5 bolsas de 100 e sem perder itens', async () => {
  const R = await import('../monstrinhos/regras.js');
  assert.deepEqual([R.INVENTARIO.espacosIniciais, R.INVENTARIO.espacosMaximo, R.INVENTARIO.bolsasMaximo], [10, 100, 5]);
  assert.match(jogo, /\['inventario', 'Inventário'/);
  const itens = R.itensInventario({ ouro: 500, gmc: 50, ant: 10, tabua: 3.7, 'pocao-reviver': 2, haste: 0.4 });
  assert.deepEqual(itens.map(i => [i.id, i.quantidade]), [['tabua', 3], ['pocao-reviver', 2]], 'moedas e frações não ocupam espaço');
  assert.match(jogo, /Fora da bolsa/); assert.match(jogo, /Aumentar a Bolsa 1/); assert.match(jogo, /serão ganhas em torneios e eventos/);
});

test('Depositar ANT fechado avisa para não enviar e não mostra a carteira', () => {
  const tela = jogo.slice(jogo.indexOf('async function abrirDepositoAnt()'), jogo.indexOf('function painelTeste()'));
  const fechado = tela.slice(tela.indexOf('if (!dados.enabled)'), tela.indexOf('} else {'));
  assert.match(fechado, /Não envie nenhum token agora/); assert.doesNotMatch(fechado, /wallet/);
  assert.doesNotMatch(jogo + html, /0xFf55B41C640685c366DD978E42401da1B96f9fd3/i, 'a carteira não fica no código público');
});

test('menu Base tem só Produção, Tropa, Comandante, Histórico e Inventário', () => {
  assert.match(jogo, /const MENU_BASE = \['fortaleza', 'tropa', 'comandante', 'historico'\];/);
  assert.match(jogo, /const MENU_ITENS = \[\.\.\.CARTOES\.filter\(\(\[id\]\) => MENU_BASE\.includes\(id\)\), \['inventario'/);
  for (const id of ['atacar', 'sobreviva', 'cacada', 'mercado', 'loja']) assert.match(jogo, new RegExp(`\\n  \\['${id}', `), id + ' continua nos cartões');
});

test('Produção é a oficina, sem lista de itens conquistados', () => {
  assert.doesNotMatch(jogo, /Conquistado em batalha/); assert.doesNotMatch(jogo, /producaoPorHora/);
  assert.match(jogo, /id="ofi-concluir"/); assert.match(jogo, /workshop\.craft/);
});

test('Mapas: 50 no mapa mundial, 9 abertos com arte (mapa 10 fechado), pinos separados e dentro da imagem', async () => {
  const R = await import('../monstrinhos/regras.js'), { stat } = await import('node:fs/promises');
  assert.equal(R.MAPAS.length, 50); assert.equal(R.MAPAS_LIBERADOS, 9); assert.equal(new Set(R.MAPAS.map(m => m.nome)).size, 50);
  for (const m of R.MAPAS) assert.ok(m.x > .05 && m.x < .97 && m.y > .05 && m.y < .92, m.nome);
  for (const a of R.MAPAS) for (const b of R.MAPAS) if (a.n < b.n) assert.ok(Math.hypot((a.x - b.x) * 1672, (a.y - b.y) * 941) > 60, a.nome + ' x ' + b.nome);
  for (const n of ['mapa-mundi-v1', ...R.MAPAS.slice(0, 9).map(m => `mapa-dungeon-${String(m.n).padStart(2, '0')}-v1`)]) assert.ok((await stat(new URL(`../assets/idlewar/${n}.webp`, import.meta.url))).size > 100000, n);
});

test('farm dos mapas: progresso e recompensas ficam no servidor; mapa 10 continua fechado e exclusivo por profissão', async () => {
  const R = await import('../monstrinhos/regras.js'), { readFile: ler } = await import('node:fs/promises');
  assert.deepEqual(R.PREMIOS_MAPA, { gmc: 0.10, fragmento: 0.03, ouro: 0.0003, material: 0.03 }); assert.equal(R.FRAGMENTOS.length, 10);
  const de = m => R.MAPAS.filter(x => R.podeFarmarMapa(x.n, m)).map(x => x.n);
  assert.deepEqual(['madeira', 'pedra', 'ferro', 'tecido', 'couro', 'diversos'].map(de), [[1], [2, 6, 9], [6, 7], [4, 8], [5, 9], [3, 8]]);
  assert.equal(R.podeFarmarMapa(10, 'madeira'), false); assert.equal(R.podeFarmarMapa(11, 'madeira'), false);
  assert.equal(R.MAPA_MATERIAIS[10], undefined);
  // Chefe do mapa (dono, 22/12/2026): depois da onda 10, só o chefe (sem fim); prêmios próprios, fragmento
  // de armadura comum garantido (não entra na chance abaixo) + ovo/ouro/gmc/diamante por chance.
  assert.deepEqual(R.PREMIOS_CHEFE, { ouro: 0.10, gmc: 0.20, diamante: 0.01, ovo: 0.01 });
  // Cada um dos 50 mapas tem seu próprio dragão (dono, 22/12/2026: não é o Soberano, que fica de fora/reservado)
  assert.equal(Object.keys(R.CHEFES_MAPA).length, 50);
  assert.equal(R.CHEFES_MAPA[1].artPrefixo, 'chefe-01'); assert.equal(R.CHEFES_MAPA[50].artPrefixo, 'chefe-50');
  assert.ok(Object.values(R.CHEFES_MAPA).every(c => c.nome.startsWith('Dragão')));
  assert.equal(R.FRAGMENTO_OVO.id, 'frag-ovo');
  const tela = jogo.slice(jogo.indexOf('function telaMapa(n)'), jogo.indexOf('// Produção = oficina'));
  assert.match(tela, /Entrar no farm/); assert.match(tela, /executarAcao\('map\.farm\.start'/);
  assert.match(tela, /iniciarFarmMapa/); assert.match(tela, /CACADA_MONSTROS/);
  // Trava de verdade (dono, 22/12/2026: "eu só posso entrar no mapa que eu farmo... não colocou essa trava"):
  // botão desabilitado e clique não inicia o farm quando o mapa não é da profissão do jogador.
  assert.match(tela, /\$\('#vm-farmar'\)\.onclick = \(\) => \{ if \(pode\) void entrarFarmMapa/);
  assert.match(tela, /pode \? '' : ' disabled'/);
  assert.match(tela, /O farm grava progresso e recompensas no servidor/);
  const service = await ler(new URL('../idlewar-service.mjs', import.meta.url), 'utf8');
  assert.match(service, /function resolveMapFarmTick/); assert.match(service, /function advanceMapFarm/);
  assert.match(service, /recompensaMapa\(state, mapIndex, chefe/);
  assert.match(service, /R\.PREMIOS_MAPA/); assert.match(service, /R\.PREMIOS_CHEFE/);
});

test('Loja Ofertas mostra poções, comandantes, bolsas de Ouro e os pacotes de GMC por Ouro', () => {
  assert.match(jogo, /function desenharOfertasLoja\(\)/);
  assert.match(jogo, /LOJA_CATEGORIAS = .*\['ouro', 'Ouro'\]/);
  assert.match(jogo, /shop\.offer\.buy/);
  assert.match(jogo, /Comprar por \$\{fmtQuantidade\(price\)\} \$\{nomeMoeda\}/);
  assert.match(jogo, /Comandantes na coleção:/);
  assert.match(jogo, /Poções ficam no inventário/);
  assert.match(jogo, /R\.OFERTAS_LOJA/);
  assert.deepEqual(R.OFERTAS_LOJA.filter(o => o.tipo === 'gmc').map(o => [o.quantidade, o.precos.ouro]), [[5000, 150], [10000, 280], [50000, 1300]]);
  assert.match(jogo, /\['gmc', 'GMC'\]/);
  assert.match(jogo, /o\.tipo === 'gmc' \? `Seu saldo:/);
  assert.match(jogo, /Pacotes de GMC: pague em Ouro/);
  assert.match(html, /\.loja-ofertas-grade\{display:grid;grid-template-columns:repeat\(3/);
  assert.match(html, /@media\(max-width:560px\)\{\.loja-ofertas-grade\{grid-template-columns:repeat\(2/);
});

test('cartões de pacotes GMC mostram os três saldos, quantidades e preços aprovados', () => {
  const inicio = jogo.indexOf('function desenharOfertasLoja()');
  const fim = jogo.indexOf('\nfunction abrirLoja()', inicio);
  assert.ok(inicio >= 0 && fim > inicio);
  const funcao = jogo.slice(inicio, fim);
  const conteudo = runInNewContext(`(() => { ${funcao}; return desenharOfertasLoja(); })()`, {
    E: { comandante: { n: 1 }, colecaoComandantes: [1], bens: { gmc: 348.4, ouro: 3880, ant: 0, diamante: 0 } },
    R,
    LOJA_CATEGORIAS: [['todos', 'Todos'], ['pocao', 'Poções'], ['comandante', 'Comandantes'], ['ouro', 'Ouro'], ['diamante', 'Diamantes'], ['gmc', 'GMC']],
    lojaOfertaBusca: '', lojaOfertaCategoria: 'todos',
    COR_MOEDA: { gmc: ['#6fb3ff', 'GMC'], ouro: ['#f2b72f', ''], diamante: ['#b8f0ff', 'DIA'], ant: ['#e08a5a', 'ANT'] },
    fmtQuantidade: value => String(value),
    esc: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    ART: name => `/assets/${name}.webp`,
  });
  for (const [quantidade, preco] of [[5000, 150], [10000, 280], [50000, 1300]]) {
    assert.match(conteudo, new RegExp(`Pacote de ${quantidade.toLocaleString('pt-BR')} GMC`));
    assert.match(conteudo, new RegExp(`Comprar por ${preco} Ouro`));
  }
  assert.match(conteudo, /Seu saldo: 348\.4 GMC/);
});

test('Bridge de estrelas: botão global sempre visível escolhe alvo e materiais automaticamente', () => {
  assert.match(jogo, /function bridgeEstrelaHtml\(\)/);
  assert.match(jogo, /function wireBridgeEstrela\(el\)/);
  assert.doesNotMatch(jogo, /id="tp-estrela"/, 'o botão que abria o pop-up não deve mais existir');
  assert.doesNotMatch(jogo, /novaJanela\(\{ titulo: 'Bridge de estrelas'/, 'o Bridge de estrelas não pode mais ser um pop-up');
  assert.doesNotMatch(jogo, /class="be-picker"/, 'não existe mais uma lista separada de escolha de carta');
  assert.match(jogo, /function previaBridgeEstrelasAutomatica\(principal\)/);
  assert.match(jogo, /function encontrarBridgeEstrelasAutomatico\(principalId\)/);
  assert.match(jogo, /id="be-evoluir-auto"/, 'o botão executa a evolução com os materiais escolhidos pelo jogo');
  assert.doesNotMatch(jogo, /data-g="\$\{g\.estrelas\}"/, 'não há seleção manual dos materiais');
  assert.match(jogo, /const ids = base\.grupos\.flatMap/);
  assert.match(jogo, /Escolher automático e evoluir/);
  assert.match(jogo, /Guerreiro selecionado/);
  assert.match(html, /src="jogo\.js\?v=__IDLEWAR_VERSION__"/, 'o navegador busca um arquivo novo a cada versão');
  assert.match(jogo, /\$\{bridgeEstrelaHtml\(\)\}<\/div>\$\{detalheHtml\}<\/div>`/, 'o bloco fica embaixo da lista, não dentro da ficha do lado direito');
  assert.match(jogo, /Média estatística até o sucesso/);
  assert.match(jogo, /Energia máxima/);
  assert.match(jogo, /class="be-anim-caixa\$\{animClasse\}"><img src="\$\{foto\}" alt=""><\/div>/, 'área de animação fixa, sempre visível, embaixo dos quadrados');
  assert.match(jogo, /if \(subiu\) \{ estrelaAnimarId = principal\.id; setTimeout\(\(\) => \{ estrelaAnimarId = null; \}, 1300\); \}/);
  assert.match(jogo, /class="tp-grau\$\{sel\.id === estrelaAnimarId \? ' be-ganhou' : ''\}"/);
  assert.match(html, /\.tp-grau\.be-ganhou\{animation:be-estrela-ganha/);
  assert.match(html, /@keyframes be-estrela-ganha/);
  assert.match(html, /@media\(prefers-reduced-motion:reduce\)\{\.tp-grau\.be-ganhou\{animation:none\}\}/);
  assert.match(html, /\.be-anim-caixa\.be-anim-sucesso img\{animation:be-estrela-ganha/);
  assert.match(html, /\.be-anim-caixa\.be-anim-falha img\{animation:be-anim-falha-shake/);
  assert.match(html, /\.be-grupos\{display:grid/);
  assert.match(html, /\.tp-coluna-esq/);
});

test('Bridge automático seleciona a quantidade exata e prioriza reservas com menos energia', () => {
  const inicio = jogo.indexOf('function previaBridgeEstrelasAutomatica(principal)');
  const fim = jogo.indexOf('\nfunction encontrarBridgeEstrelasAutomatico', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'a seleção automática precisa existir como função isolada');
  const principal = { id: 'principal-bridge-ui', estrelas: 0, raridade: 'Comum', nivel: 2, vida: 100 };
  const materiais = [];
  for (let i = 0; materiais.length < 3 && i < 20_000; i++) {
    const id = `reserva-bridge-ui-${i}`;
    if (R.nomeMercenario(id) === R.nomeMercenario(principal.id))
      materiais.push({ id, estrelas: 0, raridade: 'Comum', nivel: 1, vida: [10, 90, 50][materiais.length], energia: [80, 20, 50][materiais.length] });
  }
  assert.equal(materiais.length, 3, 'o ensaio encontra cópias com o mesmo nome');
  const estado = { soldados: [principal, ...materiais], comandante: { tropaIds: [principal.id] }, marchas: [], bens: { gmc: 500, diamante: 10 } };
  const escolher = new Function('E', 'R', `${jogo.slice(inicio, fim)}; return previaBridgeEstrelasAutomatica;`)(estado, R);
  const plano = escolher(principal);
  assert.equal(plano.erro, '');
  assert.deepEqual(plano.ids, [materiais[1].id, materiais[2].id], 'usa as duas reservas com menos energia');
  assert.deepEqual(escolher(principal).ids, plano.ids, 'a escolha é estável enquanto o inventário não muda');
  estado.soldados = [principal, materiais[1]];
  const incompleto = escolher(principal);
  assert.equal(incompleto.grupos[0].cartas.length, 1);
  assert.match(incompleto.erro, /Faltam cartas elegíveis/);
});

test('o Bridge respeita a carta clicada como alvo e recalcula as reservas para cada nome', () => {
  const inicio = jogo.indexOf('function previaBridgeEstrelasAutomatica(principal)');
  const fim = jogo.indexOf('\nfunction bridgeEstrelaHtml()', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'o seletor global de alvo precisa existir');
  const idPrincipal4 = 'alvo-quatro-estrelas';
  const nome = R.nomeMercenario(idPrincipal4);
  const ids = [];
  for (let i = 0; ids.length < 17 && i < 20_000; i++) {
    const id = `material-bridge-prioridade-${i}`;
    if (id !== idPrincipal4 && R.nomeMercenario(id) === nome) ids.push(id);
  }
  assert.equal(ids.length, 17, 'o cenário encontra cartas com o mesmo nome');
  const principal4 = { id: idPrincipal4, estrelas: 4, raridade: 'Comum', nivel: 1, vida: 100 };
  const principal0 = { id: ids[0], estrelas: 0, raridade: 'Comum', nivel: 1, vida: 100 };
  const soldados = [principal4, principal0];
  const porEstrelas = [3, 3, 3, 3, 3];
  let proximo = 1;
  for (let estrelas = 0; estrelas < porEstrelas.length; estrelas++) {
    for (let n = 0; n < porEstrelas[estrelas]; n++) {
      soldados.push({ id: ids[proximo++], estrelas, raridade: 'Comum', nivel: 1, vida: 80 - n });
    }
  }
  const E = { soldados, comandante: { tropaIds: [] }, marchas: [], bens: { gmc: 10000, diamante: 100 } };
  const escolher = new Function('E', 'R', `${jogo.slice(inicio, fim)}\n; return encontrarBridgeEstrelasAutomatico;`)(E, R);
  const alvoBaixo = escolher(principal0.id);
  assert.equal(alvoBaixo.principal.id, principal0.id, 'o alvo é o guerreiro clicado, mesmo havendo outra receita completa');
  assert.equal(alvoBaixo.plano.etapa, 0);
  const alvoAlto = escolher(principal4.id);
  assert.equal(alvoAlto.principal.id, principal4.id, 'ao escolher outra carta, a receita passa a pertencer a ela');
  assert.equal(alvoAlto.plano.etapa, 4);
  assert.equal(alvoAlto.plano.ids.length, 15);
});

test('o resumo automático mostra contagens e só libera o botão quando materiais e saldo bastam', () => {
  const inicio = jogo.indexOf('function previaBridgeEstrelasAutomatica(principal)');
  const fim = jogo.indexOf('\nfunction wireBridgeEstrela(el)', inicio);
  const principal = { id: 'principal-bridge-html', estrelas: 0, raridade: 'Comum', nivel: 2, vida: 100 };
  const candidatos = [];
  for (let i = 0; candidatos.length < 2 && i < 20_000; i++) {
    const id = `reserva-bridge-html-${i}`;
    if (R.nomeMercenario(id) === R.nomeMercenario(principal.id))
      candidatos.push({ id, estrelas: 0, raridade: 'Comum', nivel: 1, vida: 90 - i % 20 });
  }
  const estado = { soldados: [principal, ...candidatos], comandante: { n: 1, tropaIds: [principal.id] }, marchas: [], bens: { gmc: 500, diamante: 10 } };
  const montar = new Function('E', 'R', 'ART', 'nn2', 'esc', 'nomeMercenario', `
    let tropaSel = E.soldados[0]?.id ?? null;
    let estrelaResultado = null;
    ${jogo.slice(inicio, fim)}
    return bridgeEstrelaHtml();
  `);
  const htmlOk = montar(estado, R, () => 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', n => String(n).padStart(2, '0'), s => String(s), s => R.nomeMercenario(s.id));
  assert.match(htmlOk, /2\/2 materiais/);
  assert.match(htmlOk, /Escolher automático e evoluir · 100%/);
  assert.doesNotMatch(htmlOk, /id="be-evoluir-auto" disabled/);
  estado.soldados = [principal, candidatos[0]];
  const htmlFaltando = montar(estado, R, () => 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', n => String(n).padStart(2, '0'), s => String(s), s => R.nomeMercenario(s.id));
  assert.match(htmlFaltando, /1\/2 materiais/);
  assert.match(htmlFaltando, /id="be-evoluir-auto" disabled/);
  assert.match(htmlFaltando, /Faltam cartas elegíveis/);
  estado.soldados = [];
  const htmlSemAlvo = montar(estado, R, () => 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', n => String(n).padStart(2, '0'), s => String(s), s => R.nomeMercenario(s.id));
  assert.match(htmlSemAlvo, /id="be-evoluir-auto" disabled/);
  assert.match(htmlSemAlvo, /Escolher automático e evoluir/);
});

test('o botão de evolução envia ao servidor a receita automática e consome as cartas após sucesso', async () => {
  const inicio = jogo.indexOf('function previaBridgeEstrelasAutomatica(principal)');
  const fim = jogo.indexOf('\nfunction bridgeMercenario', inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'a seleção automática e o manipulador do botão precisam existir');
  const principal = { id: 'principal-bridge-click', estrelas: 0, raridade: 'Comum', nivel: 2, vida: 100 };
  const materiais = [];
  for (let i = 0; materiais.length < 2 && i < 20_000; i++) {
    const id = `reserva-bridge-click-${i}`;
    if (R.nomeMercenario(id) === R.nomeMercenario(principal.id))
      materiais.push({ id, estrelas: 0, raridade: 'Comum', nivel: 1, vida: [80, 20][materiais.length] });
  }
  const E = { soldados: [principal, ...materiais], comandante: { tropaIds: [principal.id] }, marchas: [], bens: { gmc: 500, diamante: 10 } };
  const calls = [];
  const btnEvoluir = { onclick: null, disabled: false };
  const el = { querySelector: selector => selector === '#be-evoluir-auto' ? btnEvoluir : null, querySelectorAll: () => [] };
  const source = jogo.slice(inicio, fim);
  const wire = new Function('E', 'R', 'el', 'executarAcao', 'atualizarHub', 'desenharAba', 'toast', 'setTimeout', `
    let tropaSel = E.soldados[0].id, estrelaAnimarId = null, estrelaResultado = null;
    ${source}
    wireBridgeEstrela(el);
  `)(E, R, el, async (acao, payload) => {
    calls.push({ acao, payload });
    const alvo = E.soldados.find(s => s.id === payload.soldierId);
    alvo.estrelas = payload.etapa + 1;
    E.soldados = E.soldados.filter(s => !payload.materiais.includes(s.id));
    return true;
  }, () => {}, () => {}, () => {}, () => 0);
  await btnEvoluir.onclick({ currentTarget: btnEvoluir });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].acao, 'troop.star');
  assert.deepEqual(calls[0].payload.materiais, [materiais[1].id, materiais[0].id]);
  assert.equal(E.soldados[0].estrelas, 1);
  assert.equal(E.soldados.length, 1);
});

test('Mapas (base e PvP): botão "Mapas" com 10 opções, telaBase busca oponentes reais e lugarLivre também olha pra eles (dono, 23/12/2026)', () => {
  // Dono: "muitas vezes não aparece outro jogador e eu acabo colocando em cima dele" (telaBase só olhava
  // E.bots) + "abrir um botãozinho em cima escrito mapas... vamos começar com 10 mapas" + "esses mapas
  // tem que estar interligados... não pode ser isolado" (oponentes continuam na mesma lista global,
  // o botão só troca qual mapa está sendo olhado).
  assert.match(jogo, /const MAPAS_MUNDO = 10;/);
  assert.match(jogo, /function mapaMundoDe\(b\) \{ return Math\.min\(MAPAS_MUNDO/);
  assert.match(jogo, /function mapasFlotHtml\(atual, aberto\)/);
  assert.match(jogo, /function ligarMapasFlot\(el, aberto, aoAbrir, aoEscolher\)/);
  assert.match(jogo, /function lugarLivre\(x, y, ignorar, extras = \[\], mapaMundo = 1\)/);
  // telaBase busca os oponentes de verdade (mesma rota da tela de Atacar) antes de deixar escolher.
  const inicioBase = jogo.indexOf('async function telaBase()'), fimBase = jogo.indexOf('\n}', jogo.indexOf('function mostrarBarra'));
  const fonteBase = jogo.slice(inicioBase, fimBase);
  assert.match(fonteBase, /apiRequest\('\/api\/idlewar\/opponents'\)/);
  assert.match(fonteBase, /lugarLivre\(x, y, null, nesteMapa, mapaAtual\)/);
  assert.match(fonteBase, /mapasFlotHtml\(mapaAtual, mapasAberto\)/);
  assert.match(fonteBase, /mapaMundo: mapaAtual/);
  // telaAtaque também ganhou o seletor, e filtra os pinos mostrados pelo mapa escolhido.
  const inicioAtaque = jogo.indexOf('async function telaAtaque()'), fimAtaque = jogo.indexOf('\nfunction nomeAtivo');
  const fonteAtaque = jogo.slice(inicioAtaque, fimAtaque);
  assert.match(fonteAtaque, /mapaMundoDe\(E\.base\)/);
  assert.match(fonteAtaque, /opponents\.filter\(b => mapaMundoDe\(b\) === mapaAtual\)/);
  // CSS do botão/lista existe.
  assert.match(html, /\.mapas-bt\{/);
  assert.match(html, /\.mapas-item\.sel\{/);
});

test('Minha base mostra XP e mantém Quests abertas ao atualizar o saldo', () => {
  const inicio = jogo.indexOf('function desenharMinhaBase(el)');
  const fim = jogo.indexOf('\n}', inicio) + 2;
  const el = { dataset: {}, querySelectorAll: () => [] };
  const contexto = { R, el, E: { xpConta: 40, comandante: { n: 1 } },
    material: () => ({ nome: 'Madeira' }), cmd: () => ({ nome: 'Aldric' }),
    esc: String, $: () => ({ open: true }) };
  runInNewContext(jogo.slice(inicio, fim) + '\ndesenharMinhaBase(el);', contexto);
  assert.match(el.innerHTML, /40 XP/);
  assert.match(el.innerHTML, /Nível 2</);
  assert.doesNotMatch(el.innerHTML, /Nível 1</);
  assert.match(el.innerHTML, /Faltam para o nível 3.*20 XP/);
  assert.match(el.innerHTML, /Meta: 60 XP/);
  assert.match(el.innerHTML, /value="20" max="40"/);
  assert.match(el.innerHTML, /id="xp-quests" open/);
  assert.equal((el.innerHTML.match(/data-contrato=/g) || []).length, R.CONTRATOS_DIARIOS.length);
  contexto.E.xpConta = 300;
  runInNewContext('desenharMinhaBase(el);', contexto);
  assert.match(el.innerHTML, /300 XP/);
  assert.match(el.innerHTML, /Nível 5</);
  assert.match(el.innerHTML, /Nível máximo/);
  assert.doesNotMatch(el.innerHTML, /Faltam/);
});

test('carregarTerra tenta de novo se a busca do terreno falhar, e telaBase não bloqueia o mapa inteiro pra sempre (dono, 23/12/2026, bug real: "não estou conseguindo colocar a base... mesmo estando vazio")', () => {
  // Causa raiz encontrada: carregarTerra() buscava o terreno uma vez, sem nova tentativa nem aviso; se
  // a busca falhasse (rede lenta, por exemplo), `terra` ficava null pra sempre naquela aba, e ehTerra
  // trata null como "não é terra" em QUALQUER ponto — todo clique, em qualquer lugar do mapa vazio,
  // passava a dar bloqueado, idêntico ao bloqueio por estar perto de outra fortaleza. Por isso o dono via
  // bloqueio em toda parte mesmo com o mapa praticamente vazio.
  assert.match(jogo, /async function carregarTerra\(\) \{/);
  const inicioCarregar = jogo.indexOf('async function carregarTerra()'), fimCarregar = jogo.indexOf('\nfunction ehTerra');
  const fonteCarregar = jogo.slice(inicioCarregar, fimCarregar);
  assert.match(fonteCarregar, /for \(let tentativa = 1; tentativa <= 3; tentativa\+\+\)/, 'tenta de novo em vez de desistir na primeira falha');
  assert.match(fonteCarregar, /if \(tentativa === 3\) throw error;/);
  // telaBase trata a falha mostrando um aviso com botão de tentar de novo, em vez de deixar `terra` como
  // null pra sempre (o que bloquearia todo clique no mapa, em qualquer lugar, sem explicação).
  const inicioBase = jogo.indexOf('async function telaBase()');
  const fonteBaseInicio = jogo.slice(inicioBase, inicioBase + 700);
  assert.match(fonteBaseInicio, /catch \{/);
  assert.match(fonteBaseInicio, /id="tentar-de-novo"/);
  assert.match(fonteBaseInicio, /\$\('#tentar-de-novo'\)\.onclick = \(\) => telaBase\(\);/);
  // a mensagem de bloqueio agora diz a causa (terreno x fortaleza perto), não uma frase genérica só.
  assert.match(jogo, /!ehTerra\(x, y\) \? 'Aqui não dá: isso é água ou montanha\. Escolha um lugar na grama\.'/);
  assert.match(jogo, /'Aqui não dá: tem outra fortaleza perto demais\. Escolha um lugar mais afastado\.'/);
});
