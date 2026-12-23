import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialIdleWarState, applyIdleWarAction, advanceIdleWarState, readIdleWarState, runIdleWarAction, creditIncome, listIdleWarOpponents, listIdleWarMarket, applyTestBotPvP, getCacadaRanking } from '../idlewar-service.mjs';
import * as R from '../monstrinhos/regras.js';
import terra from '../assets/idlewar/mapa-terra.json' with { type: 'json' };

const landSpot = state => {
  for (let y = 0; y < terra.h; y++) for (let x = 0; x < terra.w; x++) {
    if (terra.terra[y * terra.w + x] !== '1') continue;
    const spot = { x: (x + .5) / terra.w, y: (y + .5) / terra.h };
    if (state.bots.every(b => R.distanciaLeguas(spot, b, 1672 / 941) >= 3)) return spot;
  }
  throw new Error('mapa sem ponto livre');
};
function startGame(now = 1_000_000) {
  let s = createInitialIdleWarState(now);
  s = applyIdleWarAction(s, 'intro.start', {}, now);
  s = applyIdleWarAction(s, 'intro.finish', {}, now);
  s = applyIdleWarAction(s, 'base.place', landSpot(s), now);
  s = applyIdleWarAction(s, 'material.choose', { material: 'madeira' }, now);
  s = applyIdleWarAction(s, 'commander.claim', {}, now);
  s = applyIdleWarAction(s, 'commander.enter-game', {}, now);
  return s;
}
// A formação inicial do comandante ocupa os 10 guerreiros de onboarding inteiros — não sobra reserva
// pra Caçada (dono, 22/12/2026: só guerreiros fora da ficha do comandante podem ir pra Caçada). Libera
// `n` deles da formação (ficam de reserva) e devolve os ids liberados.
function freeReserve(s, n, now) {
  const manter = s.comandante.tropaIds.slice(0, s.comandante.tropaIds.length - n);
  const liberados = s.comandante.tropaIds.slice(s.comandante.tropaIds.length - n);
  return { s: applyIdleWarAction(s, 'commander.set-troop', { soldierIds: manter }, now), ids: liberados };
}

test('progresso novo começa no servidor, com moedas fixas, e não importa estado do cliente', () => {
  const s = createInitialIdleWarState(1234);
  assert.equal(s.fase, 'boasvindas');
  assert.deepEqual(s.bens, R.PROVISORIO.moedasIniciais);
  assert.equal(s.soldados.length, 0);
  assert.equal(s.base, null);
  assert.ok(Array.isArray(s.bots));
});

test('onboarding valida a sequência e o servidor concede comandante e exatamente 10 guerreiros', () => {
  let s = createInitialIdleWarState(10_000);
  assert.throws(() => applyIdleWarAction(s, 'commander.claim', {}, 10_001), /etapa/);
  s = applyIdleWarAction(s, 'intro.start', {}, 10_001);
  s = applyIdleWarAction(s, 'intro.finish', {}, 10_002);
  // (0.02, 0.02) é água/canto do mapa: bloqueado pelo terreno, não pela distância de outra fortaleza —
  // assim o teste não depende do raio mínimo de espaçamento (ESPACO/MIN_SPACING), que o dono pediu pra
  // reduzir em 23/12/2026 ("o bloqueio tem que ser mínimo, só pra não colocar uma em cima da outra").
  assert.throws(() => applyIdleWarAction(s, 'base.place', { x: .02, y: .02 }, 10_003), /espaço livre/);
  s = applyIdleWarAction(s, 'base.place', landSpot(s), 10_003);
  s = applyIdleWarAction(s, 'material.choose', { material: 'madeira' }, 10_004);
  s = applyIdleWarAction(s, 'commander.claim', {}, 10_005);
  assert.equal(s.soldados.length, 10);
  assert.ok(s.soldados.every(p => p.vida === R.PROVISORIO.vidaMax && p.energia === R.PROVISORIO.energiaMax));
  s = applyIdleWarAction(s, 'commander.enter-game', {}, 10_006);
  assert.equal(s.fase, 'jogo');
  assert.equal(s.sobreviva.personagens.length, 10);
});

test('cliente não pode injetar saldos ou substituir estado; só comandos permitidos alteram a partida', () => {
  const s = startGame();
  assert.throws(() => applyIdleWarAction(s, 'state.replace', { bens: { gmc: 999999 } }, 2_000_000), /desconhecida/);
  assert.throws(() => applyIdleWarAction(s, 'test.grant', {}, 2_000_000, { testMode: false }), /indisponível/);
  assert.equal(s.bens.gmc, R.PROVISORIO.moedasIniciais.gmc);
});

test('créditos de teste também reservam 20% de GMC e moeda ouro no baú', () => {
  const state = applyIdleWarAction(startGame(), 'test.grant', {}, 2_000_000, { testMode: true });
  assert.equal(state.bens.gmc, R.PROVISORIO.moedasIniciais.gmc + 80);
  assert.equal(state.bens.ouro, R.PROVISORIO.moedasIniciais.ouro + 800);
  assert.equal(state.pvpBau.gmc, 20);
  assert.equal(state.pvpBau.ouro, 200);
});

test('depósito de teste de US$ 100 credita US$ 80 e guarda US$ 20 no baú', () => {
  const state = applyIdleWarAction(startGame(), 'test.deposit', {}, 2_000_000, { testMode: true });
  assert.equal(state.bens.usd, 80);
  assert.equal(state.pvpBau.usd, 20);
  assert.throws(() => applyIdleWarAction(startGame(), 'test.deposit', {}, 2_000_000), /indisponível/);
});

test('usar pão consome o item no servidor e respeita os limites de energia', () => {
  const s = startGame();
  s.bens.pao = 1;
  s.soldados[0].energia = 70;
  const next = applyIdleWarAction(s, 'troop.use-item', { soldierId: s.soldados[0].id, item: 'pao' }, 2_000_000);
  assert.equal(next.soldados[0].energia, 95);
  assert.equal(next.bens.pao, 0);
  assert.throws(() => applyIdleWarAction(next, 'troop.use-item', { soldierId: next.soldados[0].id, item: 'pao' }, 2_000_001), /insuficiente/);
});

test('primeira aba Invocar cobra 100 GMC + 20 Ouro e cria apenas mercenários Comuns', () => {
  const state = startGame();
  state.bens.gmc = 1000; state.bens.ouro = 1000;
  state.loja.pity = { incomum: 4, raro: 12, epico: 31 };
  const antes = { gmc: state.bens.gmc, ouro: state.bens.ouro, pity: structuredClone(state.loja.pity), soldados: state.soldados.length };
  const next = applyIdleWarAction(state, 'shop.summon.common', { quantity: 5 }, 2_000_000);
  const criados = next.soldados.slice(antes.soldados);
  assert.equal(criados.length, 5);
  assert.ok(criados.every(soldier => soldier.raridade === 'Comum' && soldier.bonus === R.MERC_BONUS.Comum));
  assert.equal(next.bens.gmc, antes.gmc - 500);
  assert.equal(next.bens.ouro, antes.ouro - 100);
  assert.deepEqual(next.loja.pity, antes.pity, 'a invocação fixa não altera os contadores do sorteio das outras abas');
  assert.throws(() => applyIdleWarAction(next, 'shop.summon.common', { quantity: 1, rarity: 'Mítico' }, 2_000_001), /campos não permitidos/);
});

test('invocação usa o limite de inventário, sem bloquear pela formação do comandante', () => {
  let s = startGame();
  s.pvpBau.gmc = 3;
  s.bens.gmc = 100; s.bens.ouro = 100;
  const before = { gmc: s.bens.gmc, ouro: s.bens.ouro };
  const next = applyIdleWarAction(s, 'shop.summon', { quantity: 1 }, 2_000_000);
  assert.equal(next.soldados.length, 11);
  assert.equal(next.comandante.tropaIds.length, 10);
  assert.equal(next.comandante.tropaIds.includes(next.soldados.at(-1).id), false);
  assert.equal(next.bens.gmc, before.gmc - R.PROVISORIO.invocarCustoGmc);
  assert.equal(next.bens.ouro, before.ouro - R.PROVISORIO.invocarCustoOuro);
  assert.equal(next.pvpBau.gmc, 3, 'gasto de saldo existente não alimenta o baú');
});

test('Ofertas da Loja vendem poções e comandantes por Ouro/ANT e bolsas creditam Ouro sem alimentar o baú', () => {
  let state = startGame(2_300_000);
  const bauAntes = structuredClone(state.pvpBau);
  state.bens.ouro = 1_000;
  state.bens.ant = 500;
  const ouroInicial = state.bens.ouro;
  state = applyIdleWarAction(state, 'shop.offer.buy', { offerId: 'pocao-vida-pequena', currency: 'ouro' }, 2_300_001);
  assert.equal(state.bens.ouro, ouroInicial - 50);
  assert.equal(state.bens['pocao-vida-pequena'], 1, 'a poção comprada fica no inventário');
  const atual = state.comandante.n, alvo = R.COMANDANTES.find(c => c.n !== atual);
  state = applyIdleWarAction(state, 'shop.offer.buy', { offerId: 'comandante-' + alvo.n, currency: 'ant' }, 2_300_002);
  assert.ok(state.colecaoComandantes.includes(atual));
  assert.ok(state.colecaoComandantes.includes(alvo.n), 'o comandante comprado entra na coleção');
  assert.equal(state.comandante.n, atual, 'comprar comandante não troca o comandante ativo');
  assert.equal(state.bens.ant, 450);
  assert.throws(() => applyIdleWarAction(state, 'shop.offer.buy', { offerId: 'comandante-' + alvo.n, currency: 'ouro' }, 2_300_003), /já possui/);
  const ouroAntesBolsa = state.bens.ouro;
  state = applyIdleWarAction(state, 'shop.offer.buy', { offerId: 'bolsa-ouro-100', currency: 'ant' }, 2_300_004);
  assert.equal(state.bens.ant, 350);
  assert.equal(state.bens.ouro, ouroAntesBolsa + 100, 'a bolsa credita os 100 Ouro completos');
  assert.deepEqual(state.pvpBau, bauAntes, 'nenhuma compra da Loja altera o baú PvP');
  assert.throws(() => applyIdleWarAction(state, 'shop.offer.buy', { offerId: 'bolsa-ouro-100', currency: 'ouro' }, 2_300_005), /Moeda inválida/);
});

test('pacotes de GMC debitam Ouro e creditam exatamente 5 mil, 10 mil ou 50 mil GMC', () => {
  let state = startGame(2_310_000);
  state.bens.ouro = 2_000;
  state.bens.gmc = 17;
  const baúAntes = structuredClone(state.pvpBau);
  const casos = [
    ['pacote-gmc-5000', 150, 5_000],
    ['pacote-gmc-10000', 280, 10_000],
    ['pacote-gmc-50000', 1_300, 50_000],
  ];
  for (const [offerId, preco, quantidade] of casos) {
    const ouroAntes = state.bens.ouro, gmcAntes = state.bens.gmc;
    state = applyIdleWarAction(state, 'shop.offer.buy', { offerId, currency: 'ouro' }, 2_310_001);
    assert.equal(state.bens.ouro, ouroAntes - preco, `${offerId}: desconta o preço certo em Ouro`);
    assert.equal(state.bens.gmc, gmcAntes + quantidade, `${offerId}: credita a quantidade certa de GMC`);
    assert.deepEqual(state.pvpBau, baúAntes, 'a compra não altera o baú PvP');
  }
  assert.equal(state.bens.ouro, 270);
  assert.equal(state.bens.gmc, 65_017);
  assert.throws(() => applyIdleWarAction(state, 'shop.offer.buy', { offerId: 'pacote-gmc-50000', currency: 'ouro' }, 2_310_002), /Ouro suficiente/);
  assert.throws(() => applyIdleWarAction(state, 'shop.offer.buy', { offerId: 'pacote-gmc-5000', currency: 'ant' }, 2_310_003), /Moeda inválida/);
});

test('capacidade da formação acompanha o nível e o inventário aceita 80 cartas incluindo marchas', () => {
  const s = startGame();
  assert.equal(s.comandante.capacidade, 10);
  s.bens.gmc = 100; s.bens.ouro = 100;
  s.comandante.raridade = 10;
  s.comandante.capacidade = 10; // valor antigo no estado salvo não pode sobrepor a regra oficial
  s.comandante.tropaIds = [...s.comandante.tropaIds, ...Array.from({ length: 40 }, (_, i) => 'march-' + i)];
  s.marchas.push({ soldados: Array.from({ length: 40 }, (_, i) => ({ id: 'march-' + i })) });
  s.soldados.push(...Array.from({ length: 29 }, (_, i) => ({ id: 'reserve-' + i, vida: 100, energia: 100, raridade: 'Comum', bonus: 0, estrelas: 1 })));
  let next = applyIdleWarAction(s, 'shop.summon', { quantity: 1 }, 2_000_000);
  assert.equal(next.comandante.capacidade, 50);
  assert.equal(next.soldados.length + next.marchas.reduce((n, m) => n + m.soldados.length, 0), 80);
  assert.throws(() => applyIdleWarAction(next, 'shop.summon', { quantity: 1 }, 2_000_001), /limite de 80 cartas/);
});

test('a terra não produz mais sozinha', () => {
  const s = startGame(1_000_000), next = advanceIdleWarState(s, 1_000_000 + 10 * 3_600_000);
  for (const id of ['tabua','haste','carvao','arco','bruto-madeira']) assert.equal(next.bens[id] || 0, 0);
});
test('Caçada é solo (sem bots), só guerreiros de reserva, e dá GMC (80/20 com o baú, igual todo crédito), registrando no histórico', () => {
  const now = 1_000_000;
  let { s, ids } = freeReserve(startGame(now), 5, now);
  const gmcAntes = s.bens.gmc, bauAntes = s.pvpBau.gmc || 0;
  s = applyIdleWarAction(s, 'hunt.start', { soldierIds: ids }, now);
  assert.ok(s.cacada.ultimaOndaInfo.monstros.length > 0);
  assert.equal(s.cacada.ultimaOndaInfo.bots, undefined, 'Caçada não tem mais bots/outros jogadores');
  s = advanceIdleWarState(s, now + 10 * 60_000);
  if (s.cacada?.ativo) s = applyIdleWarAction(s, 'hunt.recall', {}, now + 10 * 60_000);
  const r = s.cacadaHistorico.at(-1);
  assert.ok(r.recompensa >= 0); assert.equal(r.item, undefined); assert.equal(r.material, undefined);
  assert.ok(Math.abs(s.bens.gmc - (gmcAntes + r.recompensa * .8)) < 1e-6);
  assert.ok(Math.abs(s.pvpBau.gmc - (bauAntes + r.recompensa * .2)) < 1e-6);
});
test('oficina transforma bruto em item na hora, só do próprio material e sem gastar quando recusa', () => {
  let s = startGame(); s.bens['bruto-madeira'] = 20.4;
  const fazer = (st, productId, quantity) => applyIdleWarAction(st, 'workshop.craft', { productId, quantity }, 1_000_000);
  s = fazer(s, 'carvao', 3); assert.deepEqual([s.bens['bruto-madeira'], s.bens.carvao, s.pvpBau.carvao || 0], [8.4, 3, 0]);
  assert.throws(() => fazer(s, 'arco', 2), /suficiente/); assert.equal(s.bens['bruto-madeira'], 8.4);
  assert.throws(() => fazer(s, 'barra', 1), /não faz esse item/); assert.throws(() => fazer(s, 'ouro', 1), /não faz esse item/);
  for (const n of [0, -1, 1.5, 101, '2']) assert.throws(() => fazer(s, 'tabua', n), /Quantidade/);
  for (const id of Object.keys(R.PRODUTOS)) assert.ok(R.CUSTO_OFICINA[id] >= 2, id + ' tem custo'); assert.equal(Object.keys(R.CUSTO_OFICINA).length, Object.keys(R.PRODUTOS).length);
  const cheia = startGame(); for (const id of ['amolar','bloco','polida','barra','placa','aneis','rebites','capa','faixa']) cheia.bens[id] = 5;
  cheia.bens['bruto-madeira'] = 10; assert.throws(() => fazer(cheia, 'tabua', 1), /bolsa está cheia/);
  assert.equal(fazer(cheia, 'tabua', 5).bens.tabua, 5, 'gastar todo o bruto libera o espaço dele');
});
test('crédito novo de ANT, GMC, diamante e moeda ouro divide 80/20 sem retocar saldos anteriores', () => {
  const state = { bens: { ant: 12, gmc: 25, diamante: 3, ouro: 10 }, pvpBau: { ant: 2, gmc: 4, diamante: 1, ouro: 3 } };
  creditIncome(state, 'ant', 100);
  creditIncome(state, 'gmc', 100);
  creditIncome(state, 'diamante', 100);
  creditIncome(state, 'ouro', 100);
  assert.deepEqual(state.bens, { ant: 92, gmc: 105, diamante: 83, ouro: 90 });
  assert.deepEqual(state.pvpBau, { ant: 22, gmc: 24, diamante: 21, ouro: 23 });
});

test('a Caçada não mexe na vida do comandante (desacoplada dele) e Cura continua funcionando com ela ativa', () => {
  const now = 1_250_000;
  let { s, ids } = freeReserve(startGame(now), 3, now);
  const soldadosDaFormacao = s.soldados.filter(x => s.comandante.tropaIds.includes(x.id));
  const max = R.statsComandante(soldadosDaFormacao, {}).vida;
  s.comandante.vidaAtual = max - 10;
  s.bens.cura = 1;
  const started = applyIdleWarAction(s, 'hunt.start', { soldierIds: ids }, now + 1);
  assert.equal(started.cacada.ativo, true);
  assert.equal(started.comandante.vidaAtual, max - 10, 'começar uma Caçada não mexe na vida do comandante');
  const healed = applyIdleWarAction(started, 'commander.heal', {}, now + 2);
  assert.equal(healed.comandante.vidaAtual, max, 'cura do comandante funciona com a Caçada ativa');
  assert.equal(healed.bens.cura, 0);
  assert.equal(healed.cacada.ativo, true, 'curar o comandante não interrompe a Caçada');
});

test('Cura do comandante cura proporcional à vida máxima dele, não um valor fixo de soldado (bug 20/12/2026)', () => {
  // Relato do dono: comandante parado em "Vida restante 0/333" mesmo depois de clicar em Usar
  // Cura. Causa: commander.heal usava o mesmo PROVISORIO.curaVida (25) criado para a vida de UM
  // soldado (pool de até 100) — 25 era quase nada em cima da vida bem maior do comandante (soma de
  // até 10+ soldados). Corrigido com R.curaVidaComandante(maxVida), escalado na mesma proporção
  // 25/100 usada para o soldado.
  let s = startGame(1_300_000);
  const max = R.statsComandante(s.soldados, {}).vida;
  assert.ok(max > 100, 'este teste só faz sentido com uma vida máxima de comandante bem maior que a de um soldado');
  s.comandante.vidaAtual = 0;
  s.comandante.vidaMaxRef = max;
  s.bens.cura = 20;
  const healedOnce = applyIdleWarAction(s, 'commander.heal', {}, 1_300_001);
  const esperado = Math.min(max, R.curaVidaComandante(max));
  assert.ok(esperado > 25, 'a cura do comandante precisa ser maior que o valor fixo antigo de 25 quando a vida máxima é grande');
  assert.equal(healedOnce.comandante.vidaAtual, esperado);
  assert.equal(healedOnce.bens.cura, 19);
  // Curas suficientes continuam enchendo a vida até o máximo, sem passar dele.
  let full = healedOnce;
  while (full.comandante.vidaAtual < max && full.bens.cura > 0) {
    full = applyIdleWarAction(full, 'commander.heal', {}, 1_300_002);
  }
  assert.equal(full.comandante.vidaAtual, max);
});

test('trocar a formação do comandante várias vezes não zera a vida sem nenhum combate', () => {
  // Bug relatado pelo dono (20/12/2026): remover e recolocar soldados na formação do
  // comandante, sem nenhuma luta, zerava a vida atual permanentemente. Reproduz o fluxo
  // exato do cliente: uma ação 'commander.set-troop' por clique.
  let s = startGame(5_000_000);
  const max = R.statsComandante(s.soldados, {}).vida;
  assert.equal(s.comandante.vidaAtual, max);
  const ids = s.soldados.map(x => x.id);
  let t = 5_000_000;
  // Remove os soldados da formação um a um.
  for (let i = ids.length - 1; i >= 0; i--) {
    s = applyIdleWarAction(s, 'commander.set-troop', { soldierIds: ids.slice(0, i) }, ++t);
  }
  assert.deepEqual(s.comandante.tropaIds, []);
  // Recoloca todos de volta na formação, um a um.
  for (let i = 1; i <= ids.length; i++) {
    s = applyIdleWarAction(s, 'commander.set-troop', { soldierIds: ids.slice(0, i) }, ++t);
  }
  assert.deepEqual(s.comandante.tropaIds, ids);
  assert.equal(s.comandante.vidaAtual, max, 'a vida deve voltar ao máximo, já que não houve nenhum combate real');
});

test('dano real em combate persiste através de trocas de formação (não é apagado nem inventado)', () => {
  let s = startGame(5_100_000);
  const max = R.statsComandante(s.soldados, {}).vida;
  s.comandante.vidaAtual = max - 40; // simula dano real sofrido em combate
  const ids = s.soldados.map(x => x.id);
  let t = 5_100_000;
  s = applyIdleWarAction(s, 'commander.set-troop', { soldierIds: ids.slice(0, 5) }, ++t);
  s = applyIdleWarAction(s, 'commander.set-troop', { soldierIds: ids }, ++t);
  assert.equal(s.comandante.vidaAtual, max - 40, 'o dano sofrido antes continua o mesmo depois de mexer na formação e voltar ao tamanho original');
});

test('fuzz: nenhuma sequência de ações fora de combate/Cura muda o dano real do comandante', () => {
  // Sugestão registrada na Bíblia (20/12/2026): roda uma sequência aleatória (mas
  // reproduzível, com semente fixa) de ações que NÃO são combate nem Cura, e garante que
  // o "dano" do comandante (vida máxima da formação atual menos vida atual) NUNCA AUMENTA
  // sozinho por causa dessas ações — só formação/inventário mexendo não pode ferir o
  // comandante (é exatamente isso que causava o bug de 20/12/2026: a vida zerava sem
  // nenhum combate). Dano PODE diminuir quando a formação fica momentaneamente pequena
  // demais pra representar o dano todo (não dá pra ter vida negativa) — isso é esperado
  // e seguro (nunca "cura de graça" além do que o próprio máximo permite), só nunca pode
  // piorar.
  let seed = 123456789;
  const rng = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  const pick = arr => arr[Math.floor(rng() * arr.length)];

  let s = startGame(6_000_000);
  let t = 6_000_000;
  const maxAtual = state => {
    const ids = new Set(state.comandante.tropaIds || []);
    const tropa = state.soldados.filter(x => ids.has(x.id) && x.ativo !== false);
    return R.statsComandante(tropa, state.comandante.equipamento || {}).vida;
  };
  const danoAtual = state => Math.max(0, maxAtual(state) - state.comandante.vidaAtual);

  // Dano inicial simulado (sem combate real, só pra garantir que o invariante também vale
  // quando o comandante já começa machucado, não só quando está cheio).
  s.comandante.vidaAtual = Math.max(0, s.comandante.vidaAtual - 37);
  s.comandante.vidaMaxRef = R.statsComandante(s.soldados, {}).vida;

  for (let iter = 0; iter < 150; iter++) {
    const maxAntes = maxAtual(s), danoAntes = danoAtual(s);
    const todosIds = s.soldados.filter(x => x.ativo !== false).map(x => x.id);
    const acao = pick(['set-troop', 'summon', 'pao']);
    try {
      if (acao === 'set-troop') {
        const capacidade = R.capacidadeComandantePorNivel(s.comandante.raridade);
        const tamanho = Math.floor(rng() * (Math.min(capacidade, todosIds.length) + 1));
        const embaralhados = [...todosIds].sort(() => rng() - 0.5);
        s = applyIdleWarAction(s, 'commander.set-troop', { soldierIds: embaralhados.slice(0, tamanho) }, ++t);
      } else if (acao === 'summon') {
        s.bens.gmc = (s.bens.gmc || 0) + 10_000; s.bens.ouro = (s.bens.ouro || 0) + 10_000;
        s = applyIdleWarAction(s, 'shop.summon', { quantity: 1 }, ++t);
      } else if (acao === 'pao') {
        const comPao = s.soldados.find(x => x.ativo !== false && x.energia < 100);
        if (comPao) s = applyIdleWarAction(s, 'troop.use-item', { soldierId: comPao.id, item: 'pao' }, ++t);
      }
    } catch { /* ação inválida neste estado (ex.: pão sem energia pra gastar) — ignora e segue */ }
    const danoDepois = danoAtual(s);
    // Exceção: saindo de uma formação totalmente vazia (max=0), o dano "verdadeiro" guardado
    // internamente pode reaparecer de uma vez — não é o comandante piorando, é só a leitura
    // externa saindo de um estado degenerado (0/0) onde nada dava pra observar de fora.
    if (maxAntes > 0) {
      assert.ok(danoDepois <= danoAntes + 1e-9,
        `ação "${acao}" na iteração ${iter} PIOROU o dano do comandante sem combate/Cura: ${danoAntes} -> ${danoDepois}`);
    }
  }
  // Depois de tudo, o dano nunca deveria ter passado do valor inicial (37) — só diminuir
  // (quando a formação ficou pequena demais pra representá-lo todo) ou ficar igual.
  assert.ok(danoAtual(s) <= 37 + 1e-9, 'o dano nunca deveria superar o valor inicial depois de qualquer sequência de ações fora de combate');
});

test('modo Sobreviva aceita inscrição válida e servidor fecha a janela ao vencer o prazo', () => {
  let s = startGame(3_000_000);
  s.bens.gmc = 50;
  const gmcAntes = s.bens.gmc;
  const ids = s.sobreviva.personagens.slice(0, 3).map(p => p.id);
  s = applyIdleWarAction(s, 'survival.start', { mapIndex: 0, characterIds: ids }, 3_000_000);
  assert.equal(s.sobreviva.etapa.mapas[0].estado, 'cadastro');
  assert.equal(s.bens.gmc, gmcAntes - R.PROVISORIO.sobrevivaCustoGmc);
  const next = advanceIdleWarState(s, 3_000_000 + R.PROVISORIO.sobrevivaEntradaMs);
  assert.equal(next.sobreviva.etapa.mapas[0].estado, 'luta');
  assert.ok(next.sobreviva.etapa.mapas[0].partida.resultado.log.length > 0);
});

test('Sobreviva usa as cartas do inventário e grava nelas a vida e o escudo do combate', () => {
  const now = 3_500_000;
  let s = startGame(now);
  s.bens.gmc = 50;
  const persons = s.sobreviva.personagens;
  assert.equal(new Set(persons.map(p => p.soldierId)).size, 10);
  assert.ok(persons.every(p => s.soldados.some(card => card.id === p.soldierId)));
  const selected = persons[0], soldier = s.soldados.find(card => card.id === selected.soldierId);
  s = applyIdleWarAction(s, 'survival.start', { mapIndex: 0, characterIds: [selected.id] }, now);
  assert.throws(() => applyIdleWarAction(s, 'troop.dismiss', { soldierId: soldier.id }, now + 1), /combate/);
  s = advanceIdleWarState(s, now + R.PROVISORIO.sobrevivaEntradaMs);
  const same = s.soldados.find(card => card.id === soldier.id);
  assert.equal(selected.soldierId, same.id);
  assert.equal(s.sobreviva.personagens.find(p => p.id === selected.id).vida, same.vida);
});

test('Sobreviva não descarta uma luta em andamento ao abrir nova etapa', () => {
  const now = 3_800_000;
  let s = startGame(now);
  s.sobreviva.etapa.mapas = s.sobreviva.etapa.mapas.map(m => ({ ...m, estado: 'luta', meusIds: [] }));
  assert.throws(() => applyIdleWarAction(s, 'survival.new-stage', {}, now), /terminarem/);
  s.sobreviva.etapa.mapas = s.sobreviva.etapa.mapas.map(m => ({ ...m, estado: 'concluido' }));
  const next = applyIdleWarAction(s, 'survival.new-stage', {}, now + 1);
  assert.equal(next.sobreviva.etapa.numero, 2);
  assert.equal(next.sobreviva.etapa.mapas[0].estado, 'aberto');
});

test('farm de mapa valida profissão, salva progresso no servidor e bloqueia cartas ocupadas', () => {
  const now = 4_500_000;
  let s = startGame(now);
  assert.throws(() => applyIdleWarAction({ ...s, material: 'couro' }, 'map.farm.start', { mapIndex: 1 }, now), /profissão/);
  for (const soldier of s.soldados) { soldier.raridade = 'Mítico'; soldier.bonus = .75; soldier.estrelas = 5; soldier.vida = R.energiaMaxGuerreiro(soldier); soldier.escudo = R.PROVISORIO.escudoMax; }
  s = applyIdleWarAction(s, 'map.farm.start', { mapIndex: 1 }, now);
  assert.equal(s.mapas.fazenda.mapIndex, 1);
  assert.throws(() => applyIdleWarAction(s, 'troop.favorite', { soldierId: 'missing', favorited: true }, now), /não encontrado/);
  assert.throws(() => applyIdleWarAction(s, 'troop.star', { soldierId: s.soldados[0].id, etapa: 5, materiais: [] }, now), /combate|estrelas/);
  const after = advanceIdleWarState(s, now + R.PROVISORIO.farmMapaIntervaloMs);
  const progress = after.mapas.progresso[1];
  assert.ok(progress.monstrosMortos > 0, 'a vitória da batalha deve persistir no servidor');
  assert.equal(progress.onda, Math.min(10, progress.monstrosMortos + 1));
  assert.ok(after.mapas.fazenda, 'a sessão continua ativa até o jogador encerrá-la');
  const stopped = applyIdleWarAction(after, 'map.farm.stop', {}, now + R.PROVISORIO.farmMapaIntervaloMs + 1);
  assert.equal(stopped.mapas.fazenda, null);
  assert.equal(stopped.mapas.progresso[1].monstrosMortos, progress.monstrosMortos);
});

test('favoritos e contratos diários são estado do servidor e recompensas só podem ser resgatadas uma vez', () => {
  const now = 5_500_000;
  let s = startGame(now);
  const id = s.soldados[0].id;
  s = applyIdleWarAction(s, 'troop.favorite', { soldierId: id, favorited: true }, now);
  assert.deepEqual(s.favoritosSoldados, [id]);
  s.contratosDiarios.progresso.monstros = 5;
  const before = s.bens.gmc;
  s = applyIdleWarAction(s, 'contracts.claim', { contractId: 'monstros' }, now);
  assert.equal(s.bens.gmc, before + 40, '80% do crédito entra na carteira e 20% vai ao baú PvP');
  assert.equal(s.pvpBau.gmc, 10);
  assert.throws(() => applyIdleWarAction(s, 'contracts.claim', { contractId: 'monstros' }, now + 1), /já foi resgatada/);
});



test('Caçada usa só guerreiros de reserva, cada um com vida própria, sem bots, sem travar a formação do comandante', () => {
  const now = 4_000_000;
  let { s, ids } = freeReserve(startGame(now), 5, now);
  s = applyIdleWarAction(s, 'hunt.start', { soldierIds: ids }, now);
  assert.ok(s.cacada.ultimaOndaInfo.monstros.length > 0);
  assert.equal(s.cacada.ultimaOndaInfo.bots, undefined, 'Caçada é solo (dono, 22/12/2026), sem bots/outros jogadores');
  assert.equal(s.cacada.ultimaOndaInfo.meusTotal, ids.length);
  // a formação do comandante continua livre (Caçada é desacoplada dela) — só não aceita quem está na Caçada.
  assert.doesNotThrow(() => applyIdleWarAction(s, 'commander.set-troop', { soldierIds: [] }, now + 1));
  assert.throws(() => applyIdleWarAction(s, 'commander.set-troop', { soldierIds: [ids[0]] }, now + 1), /Caçada/);
  assert.throws(() => applyIdleWarAction(s, 'troop.dismiss', { soldierId: ids[0] }, now + 1), /Caçada/);
});

test('Usar Cura na Caçada restaura o guerreiro vivo mais ferido da expedição, consome uma unidade e respeita o máximo', () => {
  const agora = 4_100_000;
  let { s, ids } = freeReserve(startGame(agora), 2, agora);
  s.bens.cura = 2;
  s.soldados.find(x => x.id === ids[0]).vida = R.PROVISORIO.vidaMax - 10;
  const iniciado = applyIdleWarAction(s, 'hunt.start', { soldierIds: ids }, agora);
  const curado = applyIdleWarAction(iniciado, 'hunt.use-item', { item: 'cura' }, agora + 1);
  assert.equal(curado.soldados.find(x => x.id === ids[0]).vida, R.PROVISORIO.vidaMax);
  assert.equal(curado.bens.cura, 1);
  for (const id of ids) curado.soldados.find(x => x.id === id).vida = R.PROVISORIO.vidaMax;
  assert.throws(() => applyIdleWarAction(curado, 'hunt.use-item', { item: 'cura' }, agora + 2), /Cura ou vida insuficiente/);
});

test('a primeira onda da Caçada começa junto da expedição, sem 20s de combate só visual', () => {
  const inicio = 4_500_000;
  let { s, ids } = freeReserve(startGame(inicio), 5, inicio);
  s = applyIdleWarAction(s, 'hunt.start', { soldierIds: ids }, inicio);
  assert.equal(s.cacada.ondaIndex, 0);
  const primeiroTick = advanceIdleWarState(s, inicio + 1);
  assert.equal(primeiroTick.cacada.ondaIndex, 1);
  assert.equal(primeiroTick.cacada.ondaAoVivo.inicio, inicio);
});

test('Caçada ativa com guerreiros vivos segue normalmente no tick seguinte, sem reiniciar progresso', () => {
  const agora = 4_550_000;
  let { s, ids } = freeReserve(startGame(agora), 1, agora);
  s.cacada = { ativo: true, classe: 3, soldadosIds: ids, iniciada: agora - 50_000,
    ultimaOnda: agora - R.PROVISORIO.cacadaOndaDuracaoMs, ondaIndex: 2, semente: 71, monstrosMortos: 9, recompensa: 18, ultimaOndaInfo: null };
  const atualizado = advanceIdleWarState(s, agora);
  assert.equal(atualizado.cacada.classe, 3);
  assert.equal(atualizado.cacada.ondaIndex, 3, 'o tick resolveu a onda pendente');
  assert.ok(atualizado.cacada.monstrosMortos >= 9);
  assert.ok(atualizado.cacada.ultimaOndaInfo);
});

test('quando todos os guerreiros caem, a Caçada encerra sozinha e mantém a última onda disponível para reprodução', () => {
  const inicio = 4_600_000;
  let { s, ids } = freeReserve(startGame(inicio), 1, inicio);
  for (const id of ids) s.soldados.find(x => x.id === id).vida = 1;
  const antes = structuredClone(s.soldados);
  const iniciado = applyIdleWarAction(s, 'hunt.start', { soldierIds: ids }, inicio);
  iniciado.cacada.semente = 71;
  const agora = inicio + 65_000; // simula retorno depois de o navegador atrasar a sincronização
  const final = advanceIdleWarState(iniciado, agora);
  assert.equal(final.cacada.ativo, false, 'todos os guerreiros voltam ao inventário e a expedição encerra');
  assert.equal(final.cacada.pausada, true);
  assert.equal(final.cacada.soldadosEmCampoIds.length, 0);
  assert.equal(final.cacada.ondaAoVivo.replayInicio, agora);
  assert.equal(final.cacada.ondaAoVivo.replayAte, agora + R.PROVISORIO.cacadaOndaDuracaoMs);
  assert.equal(final.cacadaHistorico.length, 1, 'a expedição encerrada entra no histórico automaticamente');
  assert.equal(final.cacadaHistorico.at(-1).motivo, 'Guerreiros sem energia — expedição encerrada');
  // guerreiros de vida 1 já entraram fracos de propósito — podem ter morrido de verdade na luta (vida
  // real agora), mas continuam no inventário (nunca removidos de soldados).
  assert.equal(final.soldados.length, antes.length);
});

test('guerreiro novo nasce com 0 estrelas, e um guerreiro antigo que tinha 1 estrela (do default errado) é corrigido pra 0 uma única vez', () => {
  // Dono, 22/12/2026, vendo uma conta de jogo real: "Por que os guerreiros estão vindo já com uma
  // estrela? Não é para vir com estrela nenhuma... já arruma todos lá". Não existe mecanismo de
  // evoluir estrela de verdade ainda, então qualquer estrela > 0 hoje só pode ser do bug antigo.
  const inicio = 4_800_000;
  const s = startGame(inicio);
  for (const soldier of s.soldados) assert.equal(soldier.estrelas, 0, 'guerreiro novo nasce sem estrela');

  // Simula uma conta já existente, salva antes da correção, com soldados em 1 estrela (bug antigo).
  const antigo = structuredClone(s);
  for (const soldier of antigo.soldados) soldier.estrelas = 1;
  delete antigo.estrelasSoldadoCorrigidasV1;
  const corrigido = advanceIdleWarState(antigo, inicio + 2000);
  for (const soldier of corrigido.soldados) assert.equal(soldier.estrelas, 0, 'corrige a estrela do bug antigo na primeira leitura');
  assert.equal(corrigido.estrelasSoldadoCorrigidasV1, true);

  // Depois de corrigido uma vez, uma estrela > 0 (uma evolução legítima futura) não é mais zerada.
  corrigido.soldados[0].estrelas = 2;
  const depois = advanceIdleWarState(corrigido, inicio + 4000);
  assert.equal(depois.soldados[0].estrelas, 2, 'não atropela uma estrela ganha depois da correção única');
});

test('repor guerreiros quando ainda há alguém em campo preserva o progresso e exclui os esgotados', () => {
  const inicio = 4_650_000;
  let { s, ids } = freeReserve(startGame(inicio), 3, inicio);
  s.cacada = { ativo: true, classe: 3, soldadosIds: [ids[0], ids[1]], soldadosEmCampoIds: [ids[0], ids[1]],
    iniciada: inicio, ultimaOnda: inicio + R.PROVISORIO.cacadaOndaDuracaoMs, ondaIndex: 2,
    semente: 71, monstrosMortos: 9, recompensa: 18, ultimaOndaInfo: null };
  s.soldados.find(x => x.id === ids[0]).vida = 0;
  const classeAntes = s.cacada.classe, mortosAntes = s.cacada.monstrosMortos;
  const reposto = applyIdleWarAction(s, 'hunt.repor', { soldierIds: [ids[2]] }, inicio);
  assert.equal(reposto.cacada.pausada, false, 'repor já tira a pausa na hora, sem esperar o próximo tick');
  assert.equal(reposto.cacada.ativo, true);
  assert.equal(reposto.cacada.classe, classeAntes, 'continua a mesma expedição, não reinicia');
  assert.equal(reposto.cacada.monstrosMortos, mortosAntes);
  assert.ok(reposto.cacada.soldadosIds.includes(ids[1]));
  assert.deepEqual(reposto.cacada.soldadosEmCampoIds, [ids[1], ids[2]], 'o guerreiro esgotado saiu do grupo ativo');
});

test('matar monstro na Caçada soma nos totais de sempre (não zeram entre expedições), pro ranking global', () => {
  const inicio = 4_660_000;
  let { s, ids } = freeReserve(startGame(inicio), 5, inicio);
  const iniciado = applyIdleWarAction(s, 'hunt.start', { soldierIds: ids }, inicio);
  iniciado.cacada.semente = 5;
  let estado = iniciado;
  for (let i = 0; i < 40 && !estado.cacadaMonstrosMortosTotal; i++) estado = advanceIdleWarState(estado, inicio + (i + 1) * 20_000);
  assert.ok(estado.cacadaMonstrosMortosTotal > 0, 'acumula monstros mortos de sempre, não só da expedição atual');
  assert.ok(estado.cacadaGmcTotalFarmado >= 0);
});

test('ranking global da Caçada: recorde de classe e de monstros mortos, cada um com o nick de quem detém', async () => {
  // Dono, 22/12/2026: "a nível jogo... o nome do jogador... e embaixo o GMC que ele está conseguindo
  // farmar" — ranking público, entre todos os jogadores (não é por mapa nem por sessão).
  const liderClasse = { cacadaRecorde: 9, cacadaMonstrosMortosTotal: 40, cacadaGmcTotalFarmado: 12 };
  const liderMonstros = { cacadaRecorde: 3, cacadaMonstrosMortosTotal: 200, cacadaGmcTotalFarmado: 77 };
  const semRecorde = { cacadaRecorde: 0, cacadaMonstrosMortosTotal: 0, cacadaGmcTotalFarmado: 0 };
  const pool = { async query(sql) {
    assert.match(sql, /idlewar_game_state/);
    return { rows: [
      { nickname: 'CacadorDeClasse', state: liderClasse },
      { nickname: 'MataMonstro', state: liderMonstros },
      { nickname: 'ContaNova', state: semRecorde },
    ] };
  } };
  const ranking = await getCacadaRanking(pool);
  assert.deepEqual(ranking.classe, { nome: 'CacadorDeClasse', valor: 9 });
  assert.deepEqual(ranking.monstros, { nome: 'MataMonstro', valor: 200, gmcTotal: 77 });
});

test('a Caçada antiga recupera da história os soldados completos como feridos, sem duplicar ou restaurar dispensados', () => {
  const agora = 4_700_000, s = startGame(agora), perdido = { ...s.soldados[0], vida: 0, eliminadoEm: agora };
  s.soldados = s.soldados.filter(x => x.id !== perdido.id);
  s.cacada = { ativo: false, classe: 1, soldadosIds: [perdido.id], semente: 71 };
  s.cacadaHistorico.push({ quando: agora, classe: 1, monstrosMortos: 2, recompensa: 4, material: 'madeira', meusVivos: 0, meusTotal: 1, motivo: 'Sem soldados ativos', soldadosPerdidos: [perdido] });
  const atualizado = advanceIdleWarState(s, agora + 1);
  assert.deepEqual(atualizado.cacadaHistorico.at(-1).soldadosPerdidos.map(x => x.id), [perdido.id]);
  assert.equal(atualizado.cacadaHistorico.at(-1).motivo, 'Sem soldados ativos');
  const recuperado = atualizado.soldados.find(x => x.id === perdido.id);
  assert.equal(recuperado.vida, 0);
  assert.equal(recuperado.raridade, perdido.raridade);
  assert.equal(recuperado.energia, perdido.energia);
  assert.equal(atualizado.soldados.length, 10);
  const novamente = advanceIdleWarState(atualizado, agora + 2);
  assert.equal(novamente.cacadaHistorico.at(-1).soldadosPerdidos.length, 1, 'a recuperação não duplica o registro');
  const dispensado = applyIdleWarAction(novamente, 'troop.dismiss', { soldierId: perdido.id }, agora + 3);
  assert.equal(advanceIdleWarState(dispensado, agora + 4).soldados.some(x => x.id === perdido.id), false, 'a migração única não ressuscita alguém dispensado depois');
});

test('a leitura do estado persiste a lista recuperada dos dez comuns sem esperar o próximo tick', async () => {
  const agora = 4_800_000, s = startGame(agora);
  const perdidos = s.soldados.map((soldier, index) => ({ id: `s${index + 11}`, vida: 0, eliminadoEm: agora }));
  s.soldados = [];
  s.seq = 11;
  s.cacadaTropaRecuperadaV1 = true;
  s.cacada = { ativo: false, classe: 1, soldadosIds: perdidos.map(x => x.id), semente: 71 };
  s.cacadaHistorico.push({ quando: agora, classe: 1, monstrosMortos: 2, recompensa: 4, material: 'madeira', meusVivos: 0, meusTotal: 10, motivo: 'Sem soldados ativos', soldadosPerdidos: perdidos });
  let salvo = null;
  const pool = { async connect() { return { async query(sql, params = []) {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.startsWith('INSERT INTO idlewar_game_state')) return { rows: [] };
    if (sql.startsWith('SELECT state,revision,last_tick_at')) return { rows: [{ state: s, revision: '1', last_tick_at: new Date(agora) }] };
    if (sql.startsWith('UPDATE idlewar_game_state')) { salvo = JSON.parse(params[1]); return { rows: [{ revision: params[2] }] }; }
    throw new Error('SQL não previsto no teste: ' + sql);
  }, release() {} }; } };
  const resultado = await readIdleWarState(pool, 'jogador-teste', agora + 500);
  assert.equal(resultado.revision, '2');
  assert.deepEqual(salvo.cacadaHistorico.at(-1).soldadosPerdidos.map(x => x.id), perdidos.map(x => x.id));
  assert.equal(salvo.cacadaHistorico.at(-1).motivo, 'Sem soldados ativos');
  assert.equal(salvo.soldados.length, 10);
  assert.ok(salvo.soldados.every(x => x.vida === 0 && x.raridade === 'Comum'));
  assert.equal(salvo.seq, 21);
});

test('histórico antigo só com ID continua preservado sem inventar atributos do guerreiro', () => {
  const agora = 4_850_000, s = startGame(agora);
  s.soldados = [];
  s.cacada = { ativo: false, classe: 1, soldadosIds: ['s1'], semente: 71 };
  s.cacadaHistorico.push({ quando: agora, classe: 1, meusVivos: 0, meusTotal: 1, motivo: 'Sem soldados ativos', soldadosPerdidos: [{ id: 's1', vida: 0, eliminadoEm: agora }] });
  const atualizado = advanceIdleWarState(s, agora + 1);
  assert.equal(atualizado.soldados.length, 0);
  assert.equal(atualizado.cacadaHistorico.at(-1).soldadosPerdidos[0].id, 's1');
});

test('guerreiro ferido (vida zerada) não pode ir pra Caçada até ser curado, e só reserva (fora da formação) pode', () => {
  const agora = 4_900_000;
  let { s, ids } = freeReserve(startGame(agora), 1, agora);
  const ferido = s.soldados.find(x => x.id === ids[0]);
  ferido.vida = 0;
  assert.throws(() => applyIdleWarAction(s, 'hunt.start', { soldierIds: [ferido.id] }, agora), /sem energia/);
  // um soldado da FORMAÇÃO do comandante (não reserva) também não pode ir, mesmo com vida cheia.
  const daFormacao = s.comandante.tropaIds[0];
  assert.throws(() => applyIdleWarAction(s, 'hunt.start', { soldierIds: [daFormacao] }, agora), /Caçada/);
  s.bens.cura = 1;
  const curado = applyIdleWarAction(s, 'troop.use-item', { soldierId: ferido.id, item: 'cura' }, agora + 1);
  assert.ok(curado.soldados.find(soldier => soldier.id === ferido.id).vida > 0);
  const deVolta = applyIdleWarAction(curado, 'hunt.start', { soldierIds: [ferido.id] }, agora + 2);
  assert.equal(deVolta.cacada.ativo, true);
});

test('ações repetidas são idempotentes e um identificador não pode executar dois comandos', async () => {
  const now = 5_000_000, poolState = { value: null, revision: 1, lastTick: now, receipts: new Map() };
  const pool = { async connect() { return { async query(sql, params = []) {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.startsWith('INSERT INTO idlewar_game_state')) {
      if (!poolState.value) poolState.value = JSON.parse(params[1]);
      poolState.lastTick = params[2]; return { rows: [] };
    }
    if (sql.startsWith('SELECT state,revision,last_tick_at')) return { rows: [{ state: poolState.value, revision: String(poolState.revision), last_tick_at: new Date(poolState.lastTick) }] };
    if (sql.startsWith('SELECT action FROM idlewar_action_receipts')) {
      const action = poolState.receipts.get(params[1]); return { rows: action ? [{ action }] : [] };
    }
    if (sql.startsWith('UPDATE idlewar_game_state')) {
      poolState.value = JSON.parse(params[1]); poolState.revision = Number(params[2]); poolState.lastTick = params[3];
      return { rows: [{ revision: String(poolState.revision) }] };
    }
    if (sql.startsWith('INSERT INTO idlewar_action_receipts')) { poolState.receipts.set(params[1], params[2]); return { rows: [] }; }
    if (sql.startsWith('DELETE FROM idlewar_action_receipts')) return { rows: [] };
    throw new Error('SQL não previsto no teste: ' + sql);
  }, release() {} }; } };
  const requestId = 'e802bff8-648b-4788-8bc1-77fb19550001';
  const first = await runIdleWarAction(pool, 'p1', { requestId, action: 'intro.start' }, { now });
  const duplicate = await runIdleWarAction(pool, 'p1', { requestId, action: 'intro.start' }, { now: now + 1 });
  assert.equal(first.state.fase, 'intro');
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.state.fase, 'intro');
  await assert.rejects(() => runIdleWarAction(pool, 'p1', { requestId, action: 'intro.finish' }, { now: now + 2 }), /já foi usado/);
  assert.equal(poolState.value.fase, 'intro');
});

test('base.place recusa ficar em cima de um jogador REAL (não só dos próprios bots), e mapas diferentes não colidem (dono, 23/12/2026)', async () => {
  // Antes desta correção, placeIsFree só olhava state.bots/state.base do PRÓPRIO jogador — base.place
  // nunca tinha checado contra outros jogadores de verdade, nem no cliente nem no servidor.
  const now = 6_000_000;
  let s = createInitialIdleWarState(now);
  s = applyIdleWarAction(s, 'intro.start', {}, now);
  s = applyIdleWarAction(s, 'intro.finish', {}, now);
  const spot = landSpot(s);
  const outroJogadorState = { ...createInitialIdleWarState(now), fase: 'jogo', base: { x: spot.x, y: spot.y, mapaMundo: 1 }, comandante: { n: 1 } };
  const poolState = { value: s, revision: 1, lastTick: now, receipts: new Map() };
  const pool = { async connect() { return { async query(sql, params = []) {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.startsWith('INSERT INTO idlewar_game_state')) { if (!poolState.value) poolState.value = JSON.parse(params[1]); poolState.lastTick = params[2]; return { rows: [] }; }
    if (sql.startsWith('SELECT state,revision,last_tick_at')) return { rows: [{ state: poolState.value, revision: String(poolState.revision), last_tick_at: new Date(poolState.lastTick) }] };
    if (sql.startsWith("SELECT s.state->'base'")) return { rows: [{ x: String(outroJogadorState.base.x), y: String(outroJogadorState.base.y), mapamundo: String(outroJogadorState.base.mapaMundo) }] };
    if (sql.startsWith('SELECT action FROM idlewar_action_receipts')) { const action = poolState.receipts.get(params[1]); return { rows: action ? [{ action }] : [] }; }
    if (sql.startsWith('UPDATE idlewar_game_state')) { poolState.value = JSON.parse(params[1]); poolState.revision = Number(params[2]); poolState.lastTick = params[3]; return { rows: [{ revision: String(poolState.revision) }] }; }
    if (sql.startsWith('INSERT INTO idlewar_action_receipts')) { poolState.receipts.set(params[1], params[2]); return { rows: [] }; }
    if (sql.startsWith('DELETE FROM idlewar_action_receipts')) return { rows: [] };
    throw new Error('SQL não previsto no teste: ' + sql);
  }, release() {} }; } };
  // Mesmo mapa (1, implícito): o lugar está exatamente em cima do outro jogador de verdade — rejeitado.
  await assert.rejects(() => runIdleWarAction(pool, 'p1', { requestId: 'e802bff8-648b-4788-8bc1-77fb19550020', action: 'base.place', payload: spot }, { now }), /espaço livre/);
  // Mesmas coordenadas, mas mapa 2: o outro jogador está no mapa 1, então não colide — aceito.
  const aceito = await runIdleWarAction(pool, 'p1', { requestId: 'e802bff8-648b-4788-8bc1-77fb19550021', action: 'base.place', payload: { ...spot, mapaMundo: 2 } }, { now: now + 1 });
  assert.equal(aceito.state.base.mapaMundo, 2);
  assert.equal(aceito.state.base.x, spot.x);
});

test('base.place guarda mapaMundo 1 por padrão quando não enviado, e recusa número de mapa inválido', () => {
  const now = 6_100_000;
  let s = createInitialIdleWarState(now);
  s = applyIdleWarAction(s, 'intro.start', {}, now);
  s = applyIdleWarAction(s, 'intro.finish', {}, now);
  const spot = landSpot(s);
  assert.throws(() => applyIdleWarAction(s, 'base.place', { ...spot, mapaMundo: 11 }, now), /Mapa inválido/);
  assert.throws(() => applyIdleWarAction(s, 'base.place', { ...spot, mapaMundo: 0 }, now), /Mapa inválido/);
  const s2 = applyIdleWarAction(s, 'base.place', spot, now);
  assert.equal(s2.base.mapaMundo, 1);
});

test('PvP locks both accounts, fights with commanders, preserves 70% of the vault and records both histories', async () => {
  const now = 9_000_000, attacker = startGame(now), defender = startGame(now);
  defender.comandante.tropaIds = [defender.soldados[0].id];
  defender.comandante.vidaAtual = R.statsComandante([defender.soldados[0]], {}).vida;
  defender.comandante.vidaMaxRef = defender.comandante.vidaAtual;
  attacker.pvpBau = { gmc: 9, ant: 7, diamante: 2, ouro: 11 };
  defender.pvpBau = { gmc: 100, ant: 50, diamante: 5, ouro: 40 };
  const accounts = new Map([['p1', { id: 'p1', nickname: 'Atacante' }], ['p2', { id: 'p2', nickname: 'Defensor' }]]);
  const states = new Map([['p1', { value: attacker, revision: 1, tick: now }], ['p2', { value: defender, revision: 1, tick: now }]]);
  const receipts = new Map();
  const pool = { async connect() { return { async query(sql, params = []) {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.startsWith('SELECT id,nickname FROM idlewar_players')) return { rows: params[0].map(id => accounts.get(id)).filter(Boolean) };
    if (sql.startsWith('INSERT INTO idlewar_game_state')) return { rows: [] };
    if (sql.startsWith('SELECT player_id,state,revision,last_tick_at')) return { rows: params[0].map(id => { const x = states.get(id); return { player_id: id, state: structuredClone(x.value), revision: String(x.revision), last_tick_at: new Date(x.tick) }; }) };
    if (sql.startsWith('SELECT action FROM idlewar_action_receipts')) { const action = receipts.get(params[1]); return { rows: action ? [{ action }] : [] }; }
    if (sql.startsWith('UPDATE idlewar_game_state')) { const x = states.get(params[0]); x.value = JSON.parse(params[1]); x.revision = Number(params[2]); x.tick = params[3]; return { rows: [{ revision: String(x.revision) }] }; }
    if (sql.startsWith('INSERT INTO idlewar_action_receipts')) { receipts.set(params[1], params[2]); return { rows: [] }; }
    if (sql.startsWith('DELETE FROM idlewar_action_receipts')) return { rows: [] };
    throw new Error('SQL não previsto no teste PvP: ' + sql);
  }, release() {} }; } };
  const result = await runIdleWarAction(pool, 'p1', { requestId: 'e802bff8-648b-4788-8bc1-77fb19550002', action: 'attack.pvp', payload: { targetId: 'p2' } }, { now });
  assert.equal(result.state.historico[0].tipo, 'ataque-pvp');
  assert.equal(result.state.historico[0].venceu, true);
  assert.equal(result.state.bens.gmc, R.PROVISORIO.moedasIniciais.gmc + 30);
  assert.equal(result.state.bens.ant, 15);
  assert.equal(result.state.bens.diamante, 1.5);
  assert.equal(result.state.bens.ouro, R.PROVISORIO.moedasIniciais.ouro + 12);
  const targetAfter = states.get('p2').value;
  assert.equal(targetAfter.pvpBau.gmc, 70);
  assert.equal(targetAfter.pvpBau.ant, 35);
  assert.equal(targetAfter.pvpBau.diamante, 3.5);
  assert.equal(targetAfter.pvpBau.ouro, 28);
  assert.equal(targetAfter.historico[0].tipo, 'defesa-pvp');
  assert.equal(targetAfter.comandante.vidaAtual, 0);
});

test('atacar um comandante defensor sem vida é vitória automática, sem dano, com 30% do baú', async () => {
  // Regra do dono (20/12/2026): "o problema é dele" — se o defensor já está sem vida,
  // o atacante vence automaticamente e recebe o saque, em vez de o ataque ser bloqueado.
  const now = 9_200_000, attacker = startGame(now), defender = startGame(now);
  defender.comandante.vidaAtual = 0;
  defender.comandante.vidaMaxRef = R.statsComandante(defender.soldados, {}).vida;
  attacker.pvpBau = { gmc: 9 };
  defender.pvpBau = { gmc: 100 };
  const accounts = new Map([['p1', { id: 'p1', nickname: 'Atacante' }], ['p2', { id: 'p2', nickname: 'Defensor' }]]);
  const states = new Map([['p1', { value: attacker, revision: 1, tick: now }], ['p2', { value: defender, revision: 1, tick: now }]]);
  const receipts = new Map();
  const pool = { async connect() { return { async query(sql, params = []) {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.startsWith('SELECT id,nickname FROM idlewar_players')) return { rows: params[0].map(id => accounts.get(id)).filter(Boolean) };
    if (sql.startsWith('INSERT INTO idlewar_game_state')) return { rows: [] };
    if (sql.startsWith('SELECT player_id,state,revision,last_tick_at')) return { rows: params[0].map(id => { const x = states.get(id); return { player_id: id, state: structuredClone(x.value), revision: String(x.revision), last_tick_at: new Date(x.tick) }; }) };
    if (sql.startsWith('SELECT action FROM idlewar_action_receipts')) { const action = receipts.get(params[1]); return { rows: action ? [{ action }] : [] }; }
    if (sql.startsWith('UPDATE idlewar_game_state')) { const x = states.get(params[0]); x.value = JSON.parse(params[1]); x.revision = Number(params[2]); x.tick = params[3]; return { rows: [{ revision: String(x.revision) }] }; }
    if (sql.startsWith('INSERT INTO idlewar_action_receipts')) { receipts.set(params[1], params[2]); return { rows: [] }; }
    if (sql.startsWith('DELETE FROM idlewar_action_receipts')) return { rows: [] };
    throw new Error('SQL não previsto no teste PvP: ' + sql);
  }, release() {} }; } };
  const result = await runIdleWarAction(pool, 'p1', { requestId: 'e802bff8-648b-4788-8bc1-77fb19550003', action: 'attack.pvp', payload: { targetId: 'p2' } }, { now });
  assert.equal(result.state.historico[0].venceu, true);
  const maxA = R.statsComandante(attacker.soldados, {}).vida;
  assert.equal(result.state.comandante.vidaAtual, maxA, 'o atacante não sofre nenhum dano contra um defensor sem vida');
  assert.equal(result.state.bens.gmc, R.PROVISORIO.moedasIniciais.gmc + 30);
  const targetAfter = states.get('p2').value;
  assert.equal(targetAfter.pvpBau.gmc, 70);
  assert.equal(targetAfter.comandante.vidaAtual, 0);
});

test('lista PvP expõe apenas jogadores com base e comandante em jogo, incluindo o baú', async () => {
  const active = startGame(9_500_000), unstarted = createInitialIdleWarState(9_500_000);
  active.pvpBau = { ant: 1.25, ouro: 4 };
  const pool = { async query(sql, params) {
    assert.match(sql, /idlewar_game_state/);
    assert.deepEqual(params, ['eu']);
    return { rows: [
      { id: 'p2', nickname: 'JogadorDois', state: active },
      { id: 'p3', nickname: 'ContaNova', state: unstarted },
    ] };
  } };
  const result = await listIdleWarOpponents(pool, 'eu');
  assert.equal(result.opponents.length, 1);
  assert.equal(result.opponents[0].id, 'p2');
  assert.deepEqual(result.opponents[0].pvpBau, { ant: 1.25, ouro: 4 });
});

test('bots antigos aparecem como oponentes PvP apenas no modo de teste', async () => {
  const active = startGame(9_500_000);
  const pool = { async query(sql, params) {
    if (sql.includes('WHERE p.id<>$1')) return { rows: [] };
    if (sql.includes('WHERE player_id=$1')) { assert.deepEqual(params, ['eu']); return { rows: [{ state: active }] }; }
    throw new Error('SQL não previsto ao listar bots: ' + sql);
  } };
  const regular = await listIdleWarOpponents(pool, 'eu');
  const test = await listIdleWarOpponents(pool, 'eu', { testMode: true });
  assert.equal(regular.opponents.length, 0);
  assert.ok(test.opponents.length > 0);
  assert.ok(test.opponents.every(opponent => opponent.teste && opponent.nome.startsWith('Bot de treino · ')));
  assert.deepEqual(test.opponents[0].pvpBau, { gmc: 100, ouro: 100, diamante: 10, ant: 20 });
});

test('duelo com bot de teste usa a mesma luta, persistência de vida e divisão 30/70 do baú', () => {
  const now = 9_700_000, state = startGame(now), bot = state.bots[0];
  state.comandante.equipamento = { treino: { ataque: 10_000, defesa: 1_000, vida: 10_000 } };
  state.comandante.vidaAtual = 10_000;
  const result = applyTestBotPvP(state, bot.id, 'p1', 'Jogador', now);
  assert.equal(result.venceu, true);
  assert.equal(state.historico[0].replay.teste, true);
  assert.equal(state.historico[0].saque.gmc, 30);
  assert.equal(state.historico[0].saque.ouro, 30);
  assert.equal(bot.pvpBau.gmc, 70);
  assert.equal(bot.pvpBau.ouro, 70);
  assert.ok(state.comandante.vidaAtual >= 0);
  assert.ok(bot.pvpVidaAtual >= 0);
  assert.throws(() => applyTestBotPvP(state, bot.id, 'p1', 'Jogador', now + 1), /hoje/);
});

test('ferramenta de teste credita 100 ANT (80 no saldo, 20 no baú) e só existe no modo de teste', () => {
  assert.throws(() => applyIdleWarAction(startGame(), 'test.ant', {}, 2_000_000, { testMode: false }), /indisponível/);
  const state = applyIdleWarAction(startGame(), 'test.ant', {}, 2_000_000, { testMode: true });
  assert.equal(state.bens.ant, 80); assert.equal(state.pvpBau.ant, 20);
});

test('Loja vende diamante por Ouro ou ANT, sem passar pelo baú, e recusa sem saldo', () => {
  let s = startGame(); s.bens.ouro = 50; s.bens.ant = 250;
  s = applyIdleWarAction(s, 'shop.offer.buy', { offerId: 'diamante-10', currency: 'ouro' }, 1_000_000);
  s = applyIdleWarAction(s, 'shop.offer.buy', { offerId: 'diamante-50', currency: 'ant' }, 1_000_000);
  assert.deepEqual([s.bens.ouro, s.bens.ant, s.bens.diamante, s.pvpBau.diamante || 0], [0, 0, 60, 0]);
  assert.throws(() => applyIdleWarAction(s, 'shop.offer.buy', { offerId: 'diamante-10', currency: 'ouro' }, 1_000_000), /suficiente/);
});

const ENCHER = ['tabua','haste','carvao','arco','amolar','bloco','polida','barra','placa','aneis'];
test('bolsa: preço sobe 30 Ouro e 3 diamantes por compra, de 10 até 100 espaços', () => {
  let s = startGame(); s.bens.ouro = 1530; s.bens.diamante = 153;
  assert.deepEqual(R.custoEspacos(10), { ouro: 50, diamante: 5 }); assert.deepEqual(R.custoEspacos(20), { ouro: 80, diamante: 8 });
  assert.deepEqual(R.custoEspacos(90), { ouro: 290, diamante: 29 }); assert.equal(R.custoEspacos(100), null);
  for (let e = 10; e < 100; e += 10) s = applyIdleWarAction(s, 'inventory.upgrade', { espacos: e }, 1_000_000);
  assert.deepEqual([R.espacosInventario(s), s.bens.ouro, s.bens.diamante], [100, 0, 0]);
  assert.throws(() => applyIdleWarAction(s, 'inventory.upgrade', { espacos: 100 }, 1_000_000), /máximo/);
  const pobre = startGame(); pobre.bens.diamante = 4;
  assert.throws(() => applyIdleWarAction(pobre, 'inventory.upgrade', { espacos: 10 }, 1_000_000), /insuficiente/);
  pobre.bens.diamante = 50; assert.throws(() => applyIdleWarAction(pobre, 'inventory.upgrade', { espacos: 20 }, 1_000_000), /preço mudou/);
});
test('bolsa cheia: item novo não entra, item que já está nela soma e moeda sempre entra', () => {
  const s = startGame(); for (const id of ENCHER) s.bens[id] = 5;
  creditIncome(s, 'pao', 10); assert.equal(s.bens.pao || 0, 0); assert.equal(s.pvpBau.pao || 0, 0); assert.equal(s.inventario.aviso.item, 'pao');
  creditIncome(s, 'tabua', 10); assert.equal(s.bens.tabua, 13);
  const ouro = s.bens.ouro; creditIncome(s, 'ouro', 10); assert.equal(s.bens.ouro, ouro + 8);
  s.bens.ouro = 500; assert.throws(() => applyIdleWarAction(s, 'shop.offer.buy', { offerId: 'pocao-reviver', currency: 'ouro' }, 1_000_000), /bolsa está cheia/);
  assert.equal(s.bens.ouro, 500, 'compra recusada não cobra');
  s.bens.diamante = 5; const maior = applyIdleWarAction(s, 'inventory.upgrade', { espacos: 10 }, 1_000_000);
  creditIncome(maior, 'pao', 10); assert.equal(maior.bens.pao, 8, 'com espaço, volta a receber');
});
test('Mercado reserva produtos, vende por Ouro ou ANT com taxa de 10% e devolve item ao cancelar', async () => {
  const now = 9_800_000, states = new Map([
    ['vendedor', { value: startGame(now), revision: 1, tick: now }],
    ['comprador', { value: startGame(now), revision: 1, tick: now }],
  ]);
  states.get('vendedor').value.bens.tabua = 40;
  states.get('comprador').value.bens.ouro = 300;
  const receipts = new Map(), listings = new Map(), accounts = new Map([['vendedor','Vendedora'],['comprador','Comprador']]);
  const pool = {
    async connect() { return { async query(sql, params = []) {
      if (['BEGIN','COMMIT','ROLLBACK'].includes(sql)) return { rows: [] };
      if (sql.startsWith('INSERT INTO idlewar_game_state')) return { rows: [] };
      if (sql.startsWith('SELECT action FROM idlewar_action_receipts')) { const action = receipts.get(params[0] + ':' + params[1]); return { rows: action ? [{ action }] : [] }; }
      if (sql.startsWith('SELECT state,revision,last_tick_at')) { const s = states.get(params[0]); return { rows: [{ state: structuredClone(s.value), revision: String(s.revision), last_tick_at: new Date(s.tick) }] }; }
      if (sql.startsWith('SELECT player_id,state,revision,last_tick_at')) return { rows: params[0].map(id => { const s = states.get(id); return { player_id:id,state:structuredClone(s.value),revision:String(s.revision),last_tick_at:new Date(s.tick) }; }) };
      if (sql.startsWith('UPDATE idlewar_game_state')) { const s=states.get(params[0]); s.value=JSON.parse(params[1]);s.revision=Number(params[2]);s.tick=params[3];return { rows:[{revision:String(s.revision)}] }; }
      if (sql.startsWith('INSERT INTO idlewar_market_listings')) { listings.set(params[0], { id:params[0],seller_id:params[1],product_id:params[2],quantity:params[3],unit_price:params[4],currency:params[5],status:'active',created_at:new Date(params[6]) });return { rows:[] }; }
      if (sql.startsWith('SELECT id,product_id,quantity,status FROM idlewar_market_listings')) { const l=listings.get(params[0]);return { rows:l&&l.seller_id===params[1]?[{...l}]:[] }; }
      if (sql.startsWith('SELECT seller_id FROM idlewar_market_listings')) { const l=listings.get(params[0]);return { rows:l?[{seller_id:l.seller_id}]:[] }; }
      if (sql.startsWith('SELECT id,seller_id,product_id,quantity,unit_price,currency,status FROM idlewar_market_listings')) { const l=listings.get(params[0]);return { rows:l?[{...l}]:[] }; }
      if (sql.startsWith("UPDATE idlewar_market_listings SET status='cancelled'")) { listings.get(params[0]).status='cancelled';return { rows:[] }; }
      if (sql.startsWith("UPDATE idlewar_market_listings SET status='sold'")) { Object.assign(listings.get(params[0]),{status:'sold',buyer_id:params[1],sold_at:new Date(params[2]),sale_total:params[3],fee_amount:params[4]});return { rows:[] }; }
      if (sql.startsWith('INSERT INTO idlewar_action_receipts')) { receipts.set(params[0]+':'+params[1],params[2]);return { rows:[] }; }
      if (sql.startsWith('DELETE FROM idlewar_action_receipts')) return { rows:[] };
      throw new Error('SQL não previsto no teste do Mercado: ' + sql);
    }, release() {} }; },
    async query(sql, params = []) {
      if (sql.includes('FROM idlewar_market_listings l JOIN idlewar_players')) return { rows:[...listings.values()].filter(l=>l.status==='active'||l.seller_id===params[0]||(sql.includes('l.buyer_id=$1')&&l.buyer_id===params[0])).map(l=>({...l,seller_name:accounts.get(l.seller_id)})) };
      throw new Error('SQL de leitura não previsto no teste do Mercado: ' + sql);
    },
  };
  const posted = await runIdleWarAction(pool,'vendedor',{requestId:'e802bff8-648b-4788-8bc1-77fb19550003',action:'market.post',payload:{productId:'tabua',quantity:30,unitPrice:10,currency:'ouro'}},{now});
  const listing = [...listings.values()][0];
  assert.equal(posted.state.bens.tabua,10,'os 30 produtos ficam reservados no anúncio');
  assert.equal(listing.status,'active');
  await assert.rejects(() => runIdleWarAction(pool,'vendedor',{requestId:'e802bff8-648b-4788-8bc1-77fb19550007',action:'market.buy',payload:{listingId:listing.id}},{now}), /próprio anúncio/);
  const offers = await listIdleWarMarket(pool,'comprador');
  assert.equal(offers.listings.length,1);
  assert.equal(offers.listings[0].totalPrice,300);
  const ouroComprador = states.get('comprador').value.bens.ouro;
  states.get('comprador').value.bens.ouro = 100;
  await assert.rejects(() => runIdleWarAction(pool,'comprador',{requestId:'e802bff8-648b-4788-8bc1-77fb19550008',action:'market.buy',payload:{listingId:listing.id}},{now}), /Ouro suficiente/);
  states.get('comprador').value.bens.ouro = ouroComprador;
  const bought = await runIdleWarAction(pool,'comprador',{requestId:'e802bff8-648b-4788-8bc1-77fb19550004',action:'market.buy',payload:{listingId:listing.id}},{now:now+1});
  assert.equal(bought.state.bens.ouro,0);
  assert.equal(bought.state.bens.tabua,30);
  assert.equal(states.get('vendedor').value.bens.ouro,R.PROVISORIO.moedasIniciais.ouro+270,'taxa de 30 Ouro é descontada do vendedor');
  assert.equal(listing.status,'sold');
  const compras = (await listIdleWarMarket(pool,'comprador')).listings.filter(l => l.bought);
  assert.equal(compras.length,1,'a compra aparece no histórico do comprador');
  assert.equal(compras[0].mine,false); assert.equal(compras[0].status,'sold');
  assert.equal((await listIdleWarMarket(pool,'outro')).listings.length,0,'quem não participou não vê a venda');
  const duplicate = await runIdleWarAction(pool,'comprador',{requestId:'e802bff8-648b-4788-8bc1-77fb19550004',action:'market.buy',payload:{listingId:listing.id}},{now:now+2});
  assert.equal(duplicate.duplicate,true);
  assert.equal(duplicate.state.bens.tabua,30,'repetir a requisição não transfere os itens de novo');
  const cancel = await runIdleWarAction(pool,'vendedor',{requestId:'e802bff8-648b-4788-8bc1-77fb19550005',action:'market.post',payload:{productId:'tabua',quantity:5,unitPrice:2,currency:'ouro'}},{now:now+2});
  const second = [...listings.values()].find(l=>l.id!==listing.id);
  assert.equal(cancel.state.bens.tabua,5);
  const returned = await runIdleWarAction(pool,'vendedor',{requestId:'e802bff8-648b-4788-8bc1-77fb19550006',action:'market.cancel',payload:{listingId:second.id}},{now:now+3});
  assert.equal(returned.state.bens.tabua,10,'cancelar devolve os cinco produtos reservados');
  assert.equal(second.status,'cancelled');
  states.get('vendedor').value.bens.ant = 200;
  states.get('comprador').value.bens.ant = 200;
  await runIdleWarAction(pool,'vendedor',{requestId:'e802bff8-648b-4788-8bc1-77fb19550009',action:'market.post',payload:{productId:'tabua',quantity:5,unitPrice:20,currency:'ant'}},{now:now+4});
  const antListing = [...listings.values()].find(l=>l.currency==='ant');
  const boughtAnt = await runIdleWarAction(pool,'comprador',{requestId:'e802bff8-648b-4788-8bc1-77fb19550010',action:'market.buy',payload:{listingId:antListing.id}},{now:now+5});
  assert.equal(boughtAnt.state.bens.ant,100);
  assert.equal(states.get('vendedor').value.bens.ant,290,'a taxa também é descontada quando o pagamento é em ANT');
  assert.equal(antListing.fee_amount,10);
  // Ouro, GMC e poções da Loja também são vendidos; Ouro e GMC só por ANT (decisão do dono, 21/12/2026)
  let serie = 20;
  const agir = (quem, action, payload) => runIdleWarAction(pool,quem,{requestId:'e802bff8-648b-4788-8bc1-77fb195500'+(serie++),action,payload},{now:now+6});
  for (const id of ['ouro','gmc']) await assert.rejects(() => agir('vendedor','market.post',{productId:id,quantity:1,unitPrice:1,currency:'ouro'}), /só pode ser vendido por ANT/);
  for (const id of ['ant','diamante','usd','pvpBau','comandante']) await assert.rejects(() => agir('vendedor','market.post',{productId:id,quantity:1,unitPrice:1,currency:'ant'}), /Produto inválido/);
  Object.assign(states.get('vendedor').value.bens, { gmc: 50, ouro: 500, ant: 0, 'pocao-reviver': 2 });
  Object.assign(states.get('comprador').value.bens, { gmc: 0, ouro: 0, ant: 100, 'pocao-reviver': 0 });
  for (const [id, quantity] of [['ouro',100],['gmc',20],['pocao-reviver',2]]) {
    const antes = states.get('vendedor').value.bens[id];
    await agir('vendedor','market.post',{productId:id,quantity,unitPrice:id==='pocao-reviver'?10:1,currency:'ant'});
    assert.equal(states.get('vendedor').value.bens[id], antes - quantity, id + ' fica reservado');
    const anuncio = [...listings.values()].at(-1);
    if (id === 'ouro') { await agir('comprador','market.buy',{listingId:anuncio.id}); assert.equal(states.get('comprador').value.bens.ouro,100); assert.equal(states.get('comprador').value.bens.ant,0); assert.equal(states.get('vendedor').value.bens.ant,90); states.get('comprador').value.bens.ant = 40; }
    else await agir('comprador','market.buy',{listingId:anuncio.id});
    assert.equal(states.get('comprador').value.bens[id], quantity);
  }
  assert.equal(states.get('comprador').value.bens.ant,0);
  assert.deepEqual(states.get('vendedor').value.pvpBau,{},'transferências do Mercado não alimentam o baú PvP');
  assert.deepEqual(states.get('comprador').value.pvpBau,{},'compras do Mercado não alimentam o baú PvP');
});

test('PvP: dois golpes fatais no primeiro turno salvam vencedor, replay e saque uma vez', () => {
  const now = 9_700_000, state = startGame(now), bot = state.bots[0];
  state.comandante.tropaIds = [state.comandante.tropaIds[0]];
  state.comandante.equipamento = { treino: { ataque: 10000 } };
  const saldo = state.bens.gmc || 0;
  const result = applyTestBotPvP(state, bot.id, 'p1', 'Jogador', now);
  const { replay, saque } = state.historico[0];
  assert.equal(result.venceu, true);
  assert.equal(replay.log.length, 1);
  assert.ok(state.comandante.vidaAtual > 0);
  assert.equal(state.comandante.vidaAtual, replay.log[0].vidas.atacante[0]);
  assert.equal(bot.pvpVidaAtual, 0);
  assert.equal(saque.gmc, 30);
  assert.equal(bot.pvpBau.gmc, 70);
  assert.throws(() => applyTestBotPvP(state, bot.id, 'p1', 'Jogador', now+1), /hoje/);
  assert.equal(state.bens.gmc, saldo+30);
});

function montarEstrelas(etapa, raridade = 'Comum') {
  const s = startGame(), alvo = s.soldados[0];
  Object.assign(alvo, {estrelas: etapa, raridade, vida: 42, nivel: 2});
  s.bens.gmc = 500; s.bens.diamante = 20;
  s.comandante.vidaAtual = 25;
  s.comandante.vidaMaxRef = R.statsComandante(s.soldados).vida;
  const materiais = [];
  let i = 0;
  R.BRIDGE_ESTRELAS[etapa].materiais.forEach((qtd,estrelas) => {
    for (let j=0; j<qtd; j++) {
      let id;
      do { id='reserva'+(++i); } while (R.nomeMercenario(id)!==R.nomeMercenario(alvo.id));
      s.soldados.push({...alvo, id, estrelas, nivel:1});
      materiais.push(id);
    }
  });
  return {s, payload:{soldierId:alvo.id, etapa, materiais}};
}
const tentarEstrela = (s,payload,valor=0) => applyIdleWarAction(s,'troop.star',payload,2_000_000,{sortearEstrela:()=>valor});
test('Bridge de estrelas: cinco etapas, seis raridades, cobrança e proteção na falha', () => {
  for(const raridade of R.MERC_RARIDADES) for(let etapa=0; etapa<5; etapa++){
    const {s,payload}=montarEstrelas(etapa,raridade);
    const chance=[1,.9,.7,.5,.5][etapa];
    const resultado=tentarEstrela(s,payload,chance-.00001);
    assert.equal(resultado.soldados.length,10);
    assert.deepEqual(resultado.soldados[0],{...s.soldados[0],estrelas:etapa+1});
    assert.equal(resultado.comandante.vidaAtual,25);
    assert.equal(resultado.bens.gmc,400-50*etapa);
    assert.equal(resultado.bens.diamante,20-[0,2,4,8,16][etapa]);
    assert.equal(advanceIdleWarState(resultado,2_000_001).soldados[0].estrelas,etapa+1);
    if(etapa){
      const falha=tentarEstrela(s,payload,chance);
      assert.deepEqual(falha.soldados,s.soldados);
      assert.deepEqual(falha.bens,resultado.bens);
    }
    assert.throws(()=>tentarEstrela(resultado,payload));
  }
});
test('Estrelas: rejeita materiais adulterados, protegidos ou ocupados, saldo e etapa incorretos',()=>{
  for(const mudar of [
    (s,p)=>p.materiais.fill(p.soldierId), (s,p)=>p.materiais.fill(p.materiais[0]),
    (s,p)=>p.etapa++, (s,p)=>p.chance=100, s=>s.bens.gmc=0,s=>s.bens.diamante=1,
    s=>s.soldados.at(-1).nivel=3, s=>s.soldados.at(-1).raridade='Raro',
    s=>s.soldados.at(-1).estrelas=0, s=>s.comandante.tropaIds[1]=s.soldados.at(-1).id,
    s=>s.cacada={ativo:true,soldadosIds:[s.soldados.at(-1).id]},
    s=>s.marchas=[{soldados:[s.soldados.at(-1)]}],
    s=>s.cacada={ativo:true,soldadosIds:[s.soldados[0].id]},
    (s,p)=>{const m=s.soldados.at(-1);m.id='x';while(R.nomeMercenario(m.id)===R.nomeMercenario(p.soldierId))m.id+='x';p.materiais[p.materiais.length-1]=m.id;}
  ]){
    const {s,payload}=montarEstrelas(1); mudar(s,payload);
    assert.throws(()=>tentarEstrela(s,payload),e=>e.status===409||e.status===400);
  }
});
test('Estrelas: carta sem energia volta a ficar disponível mesmo durante outra Caçada ativa',()=>{
  const {s,payload}=montarEstrelas(1);
  const materialEsgotado=payload.materiais[0];
  const guerreiroEmCampo={...s.soldados[1],id:'cacada-vivo',vida:42};
  s.soldados.push(guerreiroEmCampo);
  s.soldados.find(x=>x.id===materialEsgotado).vida=0;
  s.cacada={ativo:true,soldadosIds:[materialEsgotado,guerreiroEmCampo.id],soldadosEmCampoIds:[materialEsgotado,guerreiroEmCampo.id],
    iniciada:2_000_000,ultimaOnda:2_000_000+R.PROVISORIO.cacadaOndaDuracaoMs,ondaIndex:1,semente:71,classe:2,monstrosMortos:4,recompensa:8};
  const sincronizado=advanceIdleWarState(s,2_000_000);
  assert.deepEqual(sincronizado.cacada.soldadosEmCampoIds,[guerreiroEmCampo.id]);
  const resultado=tentarEstrela(sincronizado,payload);
  assert.equal(resultado.cacada.ativo,true,'a Caçada de outro guerreiro continua');
  assert.equal(resultado.soldados.find(x=>x.id===materialEsgotado),undefined,'o material esgotado pôde ser consumido pelo Bridge');
  assert.equal(resultado.soldados.find(x=>x.id===payload.soldierId).estrelas,2);
  assert.deepEqual(resultado.cacada.soldadosEmCampoIds,[guerreiroEmCampo.id]);
});
test('Estrelas: bônus não compõem, cura respeita 140, taxas de PvP usam a média',()=>{
  const {s,payload}=montarEstrelas(4);
  const r=tentarEstrela(s,payload), alvo=r.soldados[0], base={...alvo,estrelas:0};
  const a=R.statsMercenario(alvo), b=R.statsMercenario(base);
  assert.deepEqual([a.vida,a.defesa,a.ataque,a.critico,a.resistencia],[42,38,Math.round(b.ataque*1.4),16,15]);
  assert.equal(R.statsComandante([alvo,base]).criticoEstrelas,3);
  assert.equal(R.statsComandanteTaxas([alvo,base]).resistencia,12.5);
  alvo.vida=139; r.bens.cura=1;
  assert.equal(applyIdleWarAction(r,'troop.use-item',{soldierId:alvo.id,item:'cura'}).soldados[0].vida,140);
});

test('Bridge de nível não queima uma reserva com estrela',()=>{
  const {s,payload}=montarEstrelas(0);
  const principal=s.soldados[0];
  principal.nivel=1;
  s.soldados=[principal,...s.soldados.slice(-2).map(c=>({...c,estrelas:1}))];
  assert.throws(()=>applyIdleWarAction(s,'troop.bridge',{soldierId:payload.soldierId}),/Faltam/);
});

test('O bônus de crítico das estrelas entra no duelo, e resistência reduz a chance',()=>{
  const alvo={ataque:5,defesa:0,vida:120};
  const a={ataque:20,defesa:0,vida:120,criticoEstrelas:6};
  const golpe = resistenciaEstrelas => R.dueloComandantes(a,{...alvo,resistenciaEstrelas},120,120,0,0,()=>0.05).log[0].vidas.defensor[0];
  assert.ok(golpe(0)<golpe(5));
});

test('XP da conta começa em zero, respeita os limites e continua além do nível 5', () => {
  assert.equal(startGame().xpConta, 0);
  for (const [xp, nivel] of [[0,1],[19,1],[20,2],[59,2],[60,3],[139,3],[140,4],[279,4],[280,5],[300,5]]) {
    assert.equal(R.progressoConta(xp).nivel, nivel);
  }
  assert.equal(R.progressoConta(280).proximo, undefined);
});

test('conta anterior ao XP ganha 20 por resgate válido e mantém o saldo entre dias', () => {
  const now = 5_500_000;
  let s = startGame(now);
  delete s.xpConta;
  const claim = (id, t = now) => applyIdleWarAction(s, 'contracts.claim', { contractId: id }, t);
  assert.throws(() => claim('monstros'), /Conclua/);
  for (const c of R.CONTRATOS_DIARIOS) {
    s.contratosDiarios.progresso[c.id] = c.objetivo;
    s = claim(c.id);
    assert.throws(() => claim(c.id), /já foi resgatada/);
  }
  assert.equal(s.xpConta, 60);
  const amanha = now + 86_400_000;
  s = structuredClone(s);
  advanceIdleWarState(s, amanha);
  assert.equal(s.xpConta, 60);
  assert.throws(() => claim('monstros', amanha), /Conclua/);
  s.contratosDiarios.progresso.monstros = 5;
  assert.equal(claim('monstros', amanha).xpConta, 80);
});
