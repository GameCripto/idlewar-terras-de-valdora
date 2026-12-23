// Idle War — estado e regras executados no servidor.
// O cliente envia somente comandos; nenhum saldo, resultado, soldado ou tempo vem dele.
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as R from './monstrinhos/regras.js';

const P = R.PROVISORIO;
const MAP_RATIO = 1672 / 941;
// Dono, 23/12/2026: "o bloqueio tem que ser mínimo, só para não colocar uma em cima da outra... reduz" —
// ver o mesmo comentário em ESPACO (monstrinhos/jogo.js); 7 léguas somava zonas de exclusão grandes perto
// das pontes, onde várias fortalezas já existiam. 3 léguas já evita o ícone de uma fortaleza (56px) ficar
// em cima do de outra, sem bloquear uma faixa enorme ao redor de cada uma.
const MIN_SPACING = 3;
const TERRAIN = JSON.parse(readFileSync(new URL('./assets/idlewar/mapa-terra.json', import.meta.url), 'utf8'));
const BOT_NAMES = ['Aldric de Pedravale', 'Beatriz Ventoforte', 'Corvo Negro', 'Duarte Mão-de-Ferro', 'Elvira das Colinas', 'Fausto Rubro', 'Gualter, o Velho', 'Helena Brasaviva', 'Ivo Martelo', 'Joana Lâmina', 'Leonel Trovão', 'Mirela do Vale', 'Nuno Escudo-Alto', 'Olga Ventania', 'Paio Cinzento', 'Rui Lobo-Bravo'];
const SURVIVAL_BOT_NAMES = ['Esquadrão do Corvo', 'Guarda da Bruma', 'Lâminas de Ferro', 'Punho de Pedra', 'Alcateia Cinzenta', 'Irmandade Vermelha'];

const err = (message, status = 400, code) => Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
const MERCADO_TAXA = 0.10;
const serverRng = () => R.rngSemente(randomBytes(4).readUInt32LE());
const material = id => R.MATERIAIS.find(x => x.id === id);
const bonusCommander = () => P.bonusComum;
const avgBonus = soldiers => soldiers?.length ? soldiers.reduce((n, s) => n + (s.bonus || 0), 0) / soldiers.length : 0;
const troopBonus = soldiers => bonusCommander() + avgBonus(soldiers);
function comandanteComAtributos(state) {
  const ids = new Set(state.comandante?.tropaIds || []);
  const soldados = (state.soldados || []).filter(s => ids.has(s.id) && s.ativo !== false);
  // taxas (Crítico/Bônus/Sorte/Resistência): dono, 21/12/2026 — ligados na luta de verdade, ver regras.js.
  return { soldados, atributos: R.statsComandante(soldados, state.comandante?.equipamento || {}), taxas: R.statsComandanteTaxas(soldados) };
}
// Guerreiros elegíveis pra Caçada (dono, 22/12/2026): "esses guerreiros que vão pra caçada... não pode
// estar na ficha do comandante... somente os guerreiros que não tiver vinculado ao comandante" — são
// reservas do inventário, nunca os da formação (state.comandante.tropaIds), e nunca os já ocupados numa
// marcha ou já dentro da própria Caçada.
function soldadosOcupadosForaCacada(state) {
  const ids = new Set(state.comandante?.tropaIds || []);
  for (const march of state.marchas || []) for (const s of march.soldados || []) ids.add(s.id);
  for (const id of soldadosEmSobreviva(state)) ids.add(id);
  for (const id of soldadosEmFazenda(state)) ids.add(id);
  return ids;
}
function soldadosEmSobreviva(state) {
  const ativos = new Set();
  const sv = state.sobreviva;
  if (!sv?.etapa?.mapas) return ativos;
  const personagens = new Map((sv.personagens || []).map(p => [p.id, p]));
  for (const mapa of sv.etapa.mapas) if (mapa.estado === 'cadastro' || mapa.estado === 'luta') {
    for (const id of mapa.meusIds || []) { const p = personagens.get(id); if (p?.soldierId) ativos.add(p.soldierId); }
  }
  return ativos;
}
function soldadosEmFazenda(state) {
  return new Set(state.mapas?.fazenda && !state.mapas.fazenda.pausada ? state.mapas.fazenda.soldierIds || [] : []);
}
function ensureMapProgress(state) {
  state.mapas ||= { progresso: {}, fazenda: null };
  state.mapas.progresso ||= {};
  if (state.mapas.fazenda && (!Array.isArray(state.mapas.fazenda.soldierIds) || !state.mapas.fazenda.mapIndex)) state.mapas.fazenda = null;
  return state.mapas;
}
function ensureContracts(state, now = Date.now()) {
  const day = R.diaLocal(now);
  if (!state.contratosDiarios || state.contratosDiarios.dia !== day) {
    state.contratosDiarios = { dia: day, progresso: {}, resgatados: [] };
    for (const contract of R.CONTRATOS_DIARIOS) state.contratosDiarios.progresso[contract.id] = 0;
  }
  state.contratosDiarios.progresso ||= {};
  state.contratosDiarios.resgatados ||= [];
  return state.contratosDiarios;
}
function progressoContrato(state, id, amount = 1, now = Date.now()) {
  const contracts = ensureContracts(state, now), contract = R.CONTRATOS_DIARIOS.find(x => x.id === id);
  if (!contract) return;
  contracts.progresso[id] = Math.min(contract.objetivo, (contracts.progresso[id] || 0) + amount);
}
function activeHuntSoldierIds(state, hunt = state.cacada) {
  if (!hunt?.soldadosIds?.length) return [];
  const registrados = new Set(hunt.soldadosIds);
  const candidatos = Array.isArray(hunt.soldadosEmCampoIds) ? hunt.soldadosEmCampoIds : [...registrados];
  const vivos = new Set((state.soldados || []).filter(s => (s.vida || 0) > 0).map(s => s.id));
  return [...new Set(candidatos)].filter(id => registrados.has(id) && vivos.has(id));
}
function liveHuntSoldiers(state, hunt) {
  const ids = new Set(activeHuntSoldierIds(state, hunt));
  return (state.soldados || []).filter(s => ids.has(s.id));
}
const deepCopy = value => JSON.parse(JSON.stringify(value));
const isFiniteUnit = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
const ensureSurvival = state => {
  if (!state.sobreviva) {
    const nomes = R.sobrevivaNomesEtapa(1, R.rngSemente(1));
    state.sobreviva = {
      personagens: Array.from({ length: P.sobrevivaMaxPersonagens }, (_, i) => ({ id: 'p' + (i + 1), nome: 'Guerreiro ' + (i + 1), vida: P.sobrevivaVidaMax, recargas: P.sobrevivaMaxRecargas, morto: false })),
      etapa: { numero: 1, mapas: nomes.map((nome, i) => ({ nome, estado: i === 0 ? 'aberto' : 'bloqueado', cadastroFim: null, meusIds: null, jogadores: null, partida: null })) },
      historico: [],
    };
  }
  const people = state.sobreviva.personagens ||= [];
  const soldiers = state.soldados || [];
  const bySoldier = new Map(people.filter(p => p.soldierId).map(p => [p.soldierId, p]));
  const unlinked = people.filter(p => !p.soldierId);
  const alreadyUsed = new Set(bySoldier.keys());
  for (const person of unlinked) {
    const soldier = soldiers.find(s => !alreadyUsed.has(s.id));
    if (!soldier) continue;
    person.soldierId = soldier.id;
    person.nome = R.nomeMercenario(soldier.id);
    soldier.vida = Math.min(Math.max(0, soldier.vida || 0), Math.max(0, person.vida ?? P.sobrevivaVidaMax));
    person.vida = soldier.vida;
    alreadyUsed.add(soldier.id); bySoldier.set(soldier.id, person);
  }
  for (const soldier of soldiers) {
    if (bySoldier.has(soldier.id)) {
      const person = bySoldier.get(soldier.id);
      person.vida = Math.max(0, soldier.vida || 0);
      person.morto ||= person.recargas <= 0 && person.vida <= 0;
      continue;
    }
    const person = { id: 'sv-' + soldier.id, soldierId: soldier.id, nome: R.nomeMercenario(soldier.id), vida: Math.max(0, soldier.vida || 0), recargas: P.sobrevivaMaxRecargas, morto: false };
    people.push(person); bySoldier.set(soldier.id, person);
  }
  state.sobreviva.etapa ||= makeSurvivalStage(1);
  state.sobreviva.historico ||= [];
  return state.sobreviva;
};

function tileIsLand(x, y) {
  if (!isFiniteUnit(x) || !isFiniteUnit(y)) return false;
  const cx = Math.floor(x * TERRAIN.w), cy = Math.floor(y * TERRAIN.h);
  return cx >= 0 && cy >= 0 && cx < TERRAIN.w && cy < TERRAIN.h && TERRAIN.terra[cy * TERRAIN.w + cx] === '1';
}
// Dono, 23/12/2026: 10 mapas (ver MUNDOS_MAPA em jogo.js) — cada um é um canvas separado pra espalhar
// fortaleza, então a distância mínima só vale DENTRO do mesmo mapaMundo (bases de mapas diferentes nunca
// colidem entre si, mesmo com x/y parecido).
const MUNDOS_MAPA = 10;
const mapaMundoDe = b => Math.min(MUNDOS_MAPA, Math.max(1, Number.isInteger(b?.mapaMundo) ? b.mapaMundo : 1));
function placeIsFree(state, x, y, mapaMundo, ignoreId = null) {
  if (!tileIsLand(x, y)) return false;
  const bases = [...(state.bots || []), ...(state.base ? [{ id: 'eu', ...state.base }] : [])];
  return bases.every(b => b.id === ignoreId || mapaMundoDe(b) !== mapaMundo || R.distanciaLeguas({ x, y }, b, MAP_RATIO) >= MIN_SPACING);
}
// Dono, 23/12/2026: "muitas vezes não aparece outro jogador e eu acabo colocando em cima dele" —
// placeIsFree (acima) só olha os BOTS e a própria base do jogador (state.bots/state.base), nunca os
// outros jogadores de verdade, porque essa função nunca teve acesso ao banco. Antes desta correção,
// base.place não tinha NENHUMA checagem contra jogadores reais, nem no cliente nem no servidor — dava
// pra colocar a fortaleza em cima de outro jogador de verdade sem erro nenhum. Esta checagem roda só na
// ação base.place, dentro da mesma transação, consultando as bases de todos os outros jogadores com fase
// 'jogo' já em andamento, no mesmo mapaMundo.
async function assertSpotFreeOfRealPlayers(client, playerId, payload) {
  const x = payload?.x, y = payload?.y;
  const mapaMundo = Math.min(MUNDOS_MAPA, Math.max(1, Number.isInteger(payload?.mapaMundo) ? payload.mapaMundo : 1));
  if (!isFiniteUnit(x) || !isFiniteUnit(y)) return; // applyIdleWarAction rejeita x/y inválidos
  const { rows } = await client.query(
    `SELECT s.state->'base'->>'x' AS x, s.state->'base'->>'y' AS y, s.state->'base'->>'mapaMundo' AS mapamundo
     FROM idlewar_game_state s
     WHERE s.player_id <> $1 AND s.state->>'fase' = 'jogo' AND s.state->'base' IS NOT NULL`,
    [playerId]);
  for (const row of rows) {
    const bx = Number(row.x), by = Number(row.y), bMapa = Number.isInteger(Number(row.mapamundo)) ? Number(row.mapamundo) : 1;
    if (!Number.isFinite(bx) || !Number.isFinite(by) || bMapa !== mapaMundo) continue;
    if (R.distanciaLeguas({ x, y }, { x: bx, y: by }, MAP_RATIO) < MIN_SPACING) throw err('Escolha um espaço livre em terra firme.', 409);
  }
}
function randomFreePlace(state, rng, mapaMundo = 1, ignoreId = null) {
  for (let i = 0; i < 4000; i++) {
    const x = rng(), y = rng();
    if (placeIsFree(state, x, y, mapaMundo, ignoreId)) return { x, y };
  }
  return null;
}
function createBots(state, seed = 20261217) {
  const rng = R.rngSemente(seed);
  state.bots = [];
  BOT_NAMES.forEach((name, i) => {
    const spot = randomFreePlace(state, rng);
    if (!spot) return;
    const mat = R.MATERIAIS[Math.floor(rng() * R.MATERIAIS.length)];
    const goods = { gmc: 10 + Math.floor(rng() * 50), ouro: 100 + Math.floor(rng() * 500), diamante: 0, ant: 0 };
    for (const [id] of mat.produtos) goods[id] = 30 + Math.floor(rng() * 120);
    const n = 6 + Math.floor(rng() * 25);
    state.bots.push({ id: 'b' + i, nome: name, ...spot, material: mat.id, cmd: 1 + Math.floor(rng() * 10), nivel: 1 + Math.floor(rng() * 6), bens: goods,
      soldados: Array.from({ length: n }, () => ({ vida: 70 + Math.floor(rng() * 31), escudo: P.escudoMax })), maxSold: n, desde: state.criado,
      pvpVidaAtual: null, pvpBau: { gmc: 100, ouro: 100, diamante: 10, ant: 20 } });
  });
}
export function createInitialIdleWarState(now = Date.now()) {
  const state = { fase: 'boasvindas', criado: now, base: null, material: null, comandante: null, colecaoComandantes: [], bens: { ...P.moedasIniciais }, pvpBau: {},
    soldados: [], favoritosSoldados: [], mapas: { progresso: {}, fazenda: null }, contratosDiarios: null, xpConta: 0,
    marchas: [], historico: [], ultimosAtaques: {}, bots: [], acelerar: 1, seq: 1, cacadaRecorde: 0, cacada: null, loja: { pity: {} }, sobreviva: null, cacadaHistorico: [], cacadaRecordeTempoMs: 0 };
  createBots(state);
  return state;
}
function newSoldier(state, rarity = 'Comum', bonus = 0) {
  return { id: 's' + (state.seq++), vida: P.vidaMax, escudo: P.escudoMax, energia: P.energiaMax, raridade: rarity, bonus, estrelas: 0, nivel: 1, ativo: true };
}
function normalizeSoldiers(state) {
  let changed = false;
  const normalize = soldier => {
    if (!soldier || typeof soldier !== 'object') return;
    if (!Number.isInteger(soldier.nivel) || soldier.nivel < 1) { soldier.nivel = 1; changed = true; }
    if (soldier.raridade === 'Comum' && soldier.nivel > R.NIVEL_MAX_MERCENARIO_COMUM) {
      soldier.nivel = R.NIVEL_MAX_MERCENARIO_COMUM; changed = true;
    }
    if (!Number.isFinite(soldier.escudo) || soldier.escudo < 0) { soldier.escudo = P.escudoMax; changed = true; }
    else if (soldier.escudo > P.escudoMax) { soldier.escudo = P.escudoMax; changed = true; }
    // Cartas que já existiam antes do campo de ativação preservam o uso atual do jogador.
    if (typeof soldier.ativo !== 'boolean') { soldier.ativo = true; changed = true; }
  };
  for (const soldier of state.soldados || []) normalize(soldier);
  for (const march of state.marchas || []) for (const soldier of march.soldados || []) normalize(soldier);
  for (const bot of state.bots || []) for (const soldier of bot.soldados || []) {
    if (!Number.isFinite(soldier.escudo) || soldier.escudo < 0) { soldier.escudo = P.escudoMax; changed = true; }
    else if (soldier.escudo > P.escudoMax) { soldier.escudo = P.escudoMax; changed = true; }
  }
  // O erro antigo criava 1★. Esta migração roda antes da primeira tentativa e uma única vez.
  if (!state.estrelasSoldadoCorrigidasV1) {
    for (const soldier of state.soldados || []) if (soldier && soldier.estrelas === 1) { soldier.estrelas = 0; changed = true; }
    for (const march of state.marchas || []) for (const soldier of march.soldados || []) if (soldier && soldier.estrelas === 1) { soldier.estrelas = 0; changed = true; }
    state.estrelasSoldadoCorrigidasV1 = true;
    changed = true;
  }
  return changed;
}
function ownedSoldierCount(state) {
  return (state.soldados || []).length + (state.marchas || []).reduce((n, march) => n + (march.soldados || []).length, 0);
}
function normalizeCommanderRoster(state) {
  const commander = state.comandante;
  if (!commander) return false;
  let changed = false;
  const capacity = R.capacidadeComandantePorNivel(commander.raridade);
  if (commander.capacidade !== capacity) { commander.capacidade = capacity; changed = true; }
  const ownedIds = new Set([
    ...(state.soldados || []).map(s => s.id),
    ...(state.marchas || []).flatMap(m => (m.soldados || []).map(s => s.id)),
  ]);
  const activeIds = new Set([
    ...(state.soldados || []).filter(s => s.ativo !== false).map(s => s.id),
    ...(state.marchas || []).flatMap(m => (m.soldados || []).filter(s => s.ativo !== false).map(s => s.id)),
  ]);
  const hasRoster = Array.isArray(commander.tropaIds);
  const source = hasRoster ? commander.tropaIds : (state.soldados || []).slice(0, capacity).map(s => s.id);
  const seen = new Set();
  const roster = source.filter(id => {
    if (!ownedIds.has(id) || !activeIds.has(id) || seen.has(id) || seen.size >= capacity) return false;
    seen.add(id); return true;
  });
  if (!hasRoster || roster.length !== commander.tropaIds.length || roster.some((id, i) => id !== commander.tropaIds[i])) {
    commander.tropaIds = roster;
    changed = true;
  }
  return changed;
}
function addHistory(state, item, now) {
  state.historico.unshift({ id: state.seq++, t: now, ...item });
  if (state.historico.length > 100) state.historico.length = 100;
}
function soldadosEliminados(antes, depois, now) {
  const vivos = new Set((depois || []).map(s => s.id));
  return (antes || []).filter(s => !vivos.has(s.id)).map(s => ({ ...s, vida: 0, eliminadoEm: now }));
}
function floorGoods(goods) {
  return Object.fromEntries(Object.entries(goods || {}).map(([k, v]) => [k, Math.floor(v || 0)]));
}
function roundAsset(value) { return Math.round((value + Number.EPSILON) * 1e8) / 1e8; }
// Bolsa cheia (regra do dono, 21/12/2026): tipo de item novo não entra até liberar espaço. O contador faz o cliente avisar.
function avisarBolsaCheia(state, asset) {
  state.inventario ||= {};
  state.inventario.aviso = { n: (state.inventario.aviso?.n || 0) + 1, item: asset };
}
function exigirEspaco(state, asset, fim = 'e tente de novo.') {
  if (!R.cabeNoInventario(state, asset)) throw err('Sua bolsa está cheia. Libere um espaço ou aumente o inventário ' + fim, 409);
}
export function creditIncome(state, asset, grossAmount) {
  const gross = Number(grossAmount);
  if (!Number.isFinite(gross) || gross <= 0) return { player: 0, vault: 0 };
  state.bens ||= {};
  state.pvpBau ||= {};
  if (!R.cabeNoInventario(state, asset)) { avisarBolsaCheia(state, asset); return { player: 0, vault: 0, bolsaCheia: true }; }
  const vault = roundAsset(gross * P.pvpCreditoBau), player = roundAsset(gross - vault);
  state.bens[asset] = roundAsset((state.bens[asset] || 0) + player);
  state.pvpBau[asset] = roundAsset((state.pvpBau[asset] || 0) + vault);
  return { player, vault };
}

function advanceBots(state, now) {
  for (const bot of state.bots || []) {
    const hours = Math.max(0, (now - bot.desde) / 3600000);
    if (hours < 0.01) continue;
    bot.desde = now;
    const selected = material(bot.material);
    for (const [id] of selected.produtos) bot.bens[id] = Math.min(400, (bot.bens[id] || 0) + 4 * hours);
    bot.bens.ouro = (bot.bens.ouro || 0) + 20 * hours;
    bot.bens.gmc = (bot.bens.gmc || 0) + 2 * hours;
    bot.regen = (bot.regen || 0) + hours;
    while (bot.regen >= 1 && bot.soldados.length < bot.maxSold) { bot.regen -= 1; bot.soldados.push({ vida: P.vidaMax, escudo: P.escudoMax }); }
    if (bot.soldados.length >= bot.maxSold) bot.regen = 0;
  }
}
function resolveMarch(state, march, now) {
  const bot = state.bots.find(x => x.id === march.alvoId);
  const result = R.batalhar(march.soldados, bot ? bot.soldados : [], { bonusA: troopBonus(march.soldados), bonusD: bot ? bonusCommander() : 0, modo: march.modo, rng: serverRng() });
  const perdas = soldadosEliminados(march.soldados, result.sobreviventesA, now);
  let loot = {};
  if (bot) {
    if (result.venceu) { loot = R.calcularSaque(floorGoods(bot.bens)); R.tirar(bot.bens, loot); }
    bot.soldados = result.sobreviventesD.map(s => ({ vida: s.vida, escudo: s.escudo || 0 }));
    if (result.eliminado) {
      const place = randomFreePlace(state, serverRng(), 1, bot.id);
      if (place) { bot.x = place.x; bot.y = place.y; }
      bot.nivel = 1; bot.soldados = []; bot.regen = 0; bot.desde = now;
    }
  }
  march.soldados = result.sobreviventesA;
  march.saque = loot; march.estado = 'volta';
  if (result.venceu) progressoContrato(state, 'vitoria', 1, now);
  addHistory(state, { tipo: 'ataquei', outro: march.alvoNome, modo: march.modo, venceu: result.venceu, eliminado: result.eliminado, saque: loot,
    mortosMeus: result.mortosA, mortosDeles: result.mortosD, soldadosPerdidos: perdas,
    replay: { rodadas: result.rodadas, nA: result.mortosA + result.sobreviventesA.length, nD: result.mortosD + result.sobreviventesD.length, cmdA: state.comandante.n, cmdD: bot ? bot.cmd : 1, nomeA: 'Você', nomeD: march.alvoNome, venceuA: result.venceu, eliminado: result.eliminado } }, now);
}
function advanceMarches(state, now) {
  for (const march of state.marchas) {
    if (march.estado === 'ida' && now >= march.chegada) resolveMarch(state, march, now);
    if (march.estado === 'volta' && now >= march.voltaEm) {
      state.soldados.push(...march.soldados);
      for (const [asset, amount] of Object.entries(march.saque || {})) creditIncome(state, asset, amount);
      march.estado = 'fim';
    }
  }
  state.marchas = state.marchas.filter(m => m.estado !== 'fim');
}
function makeSurvivalStage(number) {
  const names = R.sobrevivaNomesEtapa(number, R.rngSemente((number * 7919 + 13) >>> 0));
  return { numero: number, mapas: names.map((nome, i) => ({ nome, estado: i === 0 ? 'aberto' : 'bloqueado', cadastroFim: null, meusIds: null, jogadores: null, partida: null })) };
}
function closeSurvivalRegistration(state, map, now) {
  const sv = state.sobreviva;
  const mine = map.meusIds.map(id => sv.personagens.find(p => p.id === id)).filter(Boolean);
  const soldById = new Map((state.soldados || []).map(s => [s.id, s]));
  const index = sv.etapa.mapas.indexOf(map);
  const rng = R.rngSemente((Math.floor(map.cadastroFim) ^ (sv.etapa.numero * 97 + index)) >>> 0);
  const bots = R.sobrevivaCriarBots(P.sobrevivaMaxJogadores - 1, rng);
  const players = [{ id: 'eu', nome: 'Você', personagens: mine.map(p => {
    const soldier = soldById.get(p.soldierId), stats = soldier ? R.statsMercenario(soldier) : {};
    return { id: p.id, vida: soldier?.vida ?? p.vida, vidaMax: R.energiaMaxGuerreiro(soldier || {}), escudo: soldier?.escudo || 0,
      ataque: stats.ataque, defesa: stats.defesa, critico: stats.critico, bonusDano: stats.bonus, resistencia: stats.resistencia,
      habilidade: soldier ? R.indiceHabilidadeMercenario(soldier) : undefined };
  }) }, ...bots];
  const result = R.sobrevivaBatalha(players, rng);
  const winner = R.sobrevivaVencedor(result, rng);
  const prize = players.length * P.sobrevivaCustoGmc;
  const myFinal = result.estadoFinal.find(j => j.id === 'eu');
  mine.forEach((p, k) => {
    const fighter = myFinal.vivos[k], soldier = soldById.get(p.soldierId), finalLife = Math.max(0, fighter?.vida || 0);
    p.vida = finalLife; p.escudo = Math.max(0, fighter?.escudo || 0);
    if (soldier) { soldier.vida = Math.min(R.energiaMaxGuerreiro(soldier), finalLife); soldier.escudo = p.escudo; }
    if (finalLife <= 0 && p.recargas <= 0) p.morto = true;
  });
  const won = winner.vencedorId === 'eu';
  if (won) { creditIncome(state, 'gmc', prize); progressoContrato(state, 'vitoria', 1, now); }
  const names = Object.fromEntries(players.map(j => [j.id, j.nome]));
  map.jogadores = players.map(j => ({ id: j.id, nome: j.nome, qtd: j.personagens.length }));
  map.partida = { resultado: result, vencedor: winner, premio: prize, inicioLuta: now, fimLuta: now + P.sobrevivaLutaMs };
  map.estado = 'luta';
  sv.historico.unshift({ etapa: sv.etapa.numero, mapaNome: map.nome, t: now, vencedorNome: names[winner.vencedorId] || '—', venceuEu: won, premio: won ? prize : 0 });
  if (sv.historico.length > 8) sv.historico.length = 8;
  if (sv.etapa.mapas[index + 1]) sv.etapa.mapas[index + 1].estado = 'aberto';
}
function advanceSurvival(state, now) {
  if (!state.sobreviva) return;
  for (const map of state.sobreviva.etapa.mapas) {
    if (map.estado === 'cadastro' && now >= map.cadastroFim) closeSurvivalRegistration(state, map, now);
    else if (map.estado === 'luta' && now >= map.partida.fimLuta) map.estado = 'concluido';
  }
  ensureSurvival(state);
}
function recompensaMapa(state, mapIndex, chefe, sorte, now) {
  const mapa = state.mapas.progresso[mapIndex] ||= { onda: 1, monstrosMortos: 0, chefesMortos: 0, recompensas: {} };
  const chances = chefe ? R.PREMIOS_CHEFE : R.PREMIOS_MAPA;
  const multiplicador = 1 + Math.max(0, sorte || 0) / 100;
  const entregar = (asset, chance) => {
    if (serverRng()() >= Math.min(1, chance * multiplicador)) return;
    const recebido = creditIncome(state, asset, 1).player;
    if (recebido > 0) mapa.recompensas[asset] = (mapa.recompensas[asset] || 0) + recebido;
  };
  if (chefe) {
    const fragmento = R.FRAGMENTOS[Math.floor(serverRng()() * R.FRAGMENTOS.length)];
    const entregue = creditIncome(state, fragmento.id, 1).player;
    if (entregue > 0) mapa.recompensas[fragmento.id] = (mapa.recompensas[fragmento.id] || 0) + entregue;
    entregar(R.FRAGMENTO_OVO.id, chances.ovo);
    entregar('ouro', chances.ouro); entregar('gmc', chances.gmc); entregar('diamante', chances.diamante);
  } else {
    entregar('gmc', chances.gmc); entregar('ouro', chances.ouro);
    entregar(R.FRAGMENTOS[Math.floor(serverRng()() * R.FRAGMENTOS.length)].id, chances.fragmento);
    const bruto = R.BRUTOS[state.material];
    if (bruto) entregar(bruto.id, chances.material);
  }
  mapa.ultimaRecompensaEm = now;
}
function resolveMapFarmTick(state, farm, now) {
  const mapIndex = farm.mapIndex, progress = state.mapas.progresso[mapIndex] ||= { onda: 1, monstrosMortos: 0, chefesMortos: 0, recompensas: {} };
  const ids = new Set(farm.soldierIds || []);
  const soldiers = (state.soldados || []).filter(s => ids.has(s.id) && s.ativo !== false && (s.vida || 0) > 0);
  if (!soldiers.length) { farm.pausada = true; farm.motivo = 'A tropa precisa de energia.'; return false; }
  const rng = serverRng(), chefe = progress.onda >= 10;
  const onda = Math.max(1, progress.onda || 1), n = Math.max(1, Math.min(soldiers.length, chefe ? 4 : Math.min(4, 1 + Math.floor(mapIndex / 3))));
  const inimigos = Array.from({ length: n }, () => ({ vida: Math.round((90 + mapIndex * 15 + onda * 8) * (chefe ? 5 : 1)),
    vidaMax: Math.round((90 + mapIndex * 15 + onda * 8) * (chefe ? 5 : 1)), escudo: chefe ? 100 : 30,
    ataque: 12 + mapIndex * 2 + (chefe ? 18 : onda * 2), defesa: 10 + mapIndex * 2, critico: chefe ? 12 : 5, resistencia: chefe ? 10 : 2 }));
  const aliados = soldiers.map(s => {
    const stats = R.statsMercenario(s);
    return { id: s.id, vida: s.vida, vidaMax: R.energiaMaxGuerreiro(s), escudo: s.escudo || 0, ataque: stats.ataque,
      defesa: stats.defesa, critico: stats.critico, bonusDano: stats.bonus, resistencia: stats.resistencia,
      habilidade: R.indiceHabilidadeMercenario(s) };
  });
  const battle = R.sobrevivaBatalha([{ id: 'eu', nome: 'Tropa', bonus: bonusCommander(), personagens: aliados },
    { id: 'monstros', nome: chefe ? R.CHEFES_MAPA[mapIndex]?.nome || 'Chefe' : 'Monstros', personagens: inimigos }], rng,
  { rodadas: 12, duracaoMs: 12_000 });
  const finaisEu = battle.estadoFinal.find(x => x.id === 'eu').vivos;
  soldiers.forEach((s, i) => { const f = finaisEu[i]; if (f) { s.vida = Math.max(0, Math.min(R.energiaMaxGuerreiro(s), f.vida)); s.escudo = Math.max(0, f.escudo || 0); } });
  const venceu = battle.sobreviventes.eu > 0 && battle.sobreviventes.monstros === 0;
  if (!venceu) { farm.pausada = true; farm.motivo = 'Tropa derrotada ou combate inconclusivo; cure e retome.'; return false; }
  if (chefe) {
    progress.chefesMortos++; progressoContrato(state, 'chefe', 1, now);
  } else {
    progress.monstrosMortos++; progress.onda = Math.min(10, onda + 1); progressoContrato(state, 'monstros', 1, now);
  }
  recompensaMapa(state, mapIndex, chefe, R.statsComandanteTaxas(soldiers).sorte, now);
  return true;
}
function advanceMapFarm(state, now) {
  const maps = ensureMapProgress(state), farm = maps.fazenda;
  if (!farm || farm.pausada) return;
  const intervalo = P.farmMapaIntervaloMs;
  let processados = 0;
  while (now - farm.ultimoTick >= intervalo && processados < 30) {
    farm.ultimoTick += intervalo; processados++;
    if (!resolveMapFarmTick(state, farm, now)) { farm.ultimoTick = now; break; }
  }
  if (processados >= 30 && now - farm.ultimoTick >= intervalo) farm.ultimoTick = now;
}
function endHunt(state, reason, now) {
  const hunt = state.cacada;
  if (!hunt || !hunt.ativo) return;
  const duration = Math.max(0, now - hunt.iniciada);
  if (duration > (state.cacadaRecordeTempoMs || 0)) state.cacadaRecordeTempoMs = duration;
  const vivos = liveHuntSoldiers(state, hunt);
  const vivosIds = new Set(vivos.map(s => s.id));
  const total = (hunt.soldadosIds || []).length;
  const soldadosPerdidos = (hunt.soldadosIds || []).filter(id => !vivosIds.has(id)).map(id => ({ id, vida: 0, eliminadoEm: now }));
  state.cacadaHistorico ||= [];
  state.cacadaHistorico.push({ quando: now, classe: hunt.classe, monstrosMortos: hunt.monstrosMortos, recompensa: hunt.recompensa,
    meusVivos: vivos.length, meusTotal: total, motivo: reason, duracaoMs: duration, soldadosPerdidos });
  if (state.cacadaHistorico.length > 20) state.cacadaHistorico = state.cacadaHistorico.slice(-20);
  hunt.motivo = reason;
  hunt.encerradaEm = now;
  hunt.ativo = false;
}
function monstrosResumo(onda, monstersFinal) {
  const byType = new Map();
  onda.defensores.forEach((defender, index) => {
    if (!byType.has(defender.tipo)) byType.set(defender.tipo, { total: 0, vivos: 0 });
    const entry = byType.get(defender.tipo); entry.total++;
    if (monstersFinal[index].vida > 0) entry.vivos++;
  });
  return [...byType.entries()].map(([n, totals]) => ({ n, nome: R.CACADA_MONSTROS.find(m => m.n === n).nome, ...totals }));
}
// Prévia (não consome a onda): mesma semente/índice que o resolveHuntWave seguinte vai usar, então o
// resultado mostrado aqui é exatamente o que vai acontecer quando a onda for resolvida de verdade.
function previewHuntWave(state, hunt) {
  const vivos = liveHuntSoldiers(state, hunt);
  if (!vivos.length) return null;
  const rng = R.rngSemente((hunt.semente + hunt.ondaIndex * 97) >>> 0);
  const { onda, resultado } = R.cacadaRodada(hunt.classe, vivos, P.bonusComum, rng);
  const monstersFinal = resultado.estadoFinal.find(j => j.id === 'monstros').vivos;
  return { monstros: monstrosResumo(onda, monstersFinal), qtdMonstros: onda.defensores.length,
    monstrosVivos: monstersFinal.filter(m => m.vida > 0).length, meusVivos: vivos.length, meusTotal: (hunt.soldadosIds || []).length };
}
// Resolve 1 onda de verdade (dono, 22/12/2026: guerreiros de reserva, vida própria real, solo, só GMC).
// Os guerreiros vivos lutam agregados pra decidir a onda (mesmo motor de sempre), e a fração de vida/
// escudo final de CADA personagem "eu" (mesmo índice de vivosAntes — cacadaRodada manda 1 personagem
// por guerreiro vivo) volta direto pro guerreiro real correspondente — quem zerar sai da Caçada (fica
// no inventário, cura normal já funciona nele) e pode ser reposto (hunt.repor) por outro guerreiro de
// reserva livre.
function resolveHuntWave(state, now) {
  const hunt = state.cacada;
  const vivosAntes = liveHuntSoldiers(state, hunt);
  if (!vivosAntes.length) {
    // Sem guerreiros vivos, encerra automaticamente e libera as cartas no inventário.
    hunt.soldadosEmCampoIds = [];
    hunt.pausada = true;
    hunt.ultimaOnda = now;
    endHunt(state, 'Guerreiros sem energia — expedição encerrada', now);
    return;
  }
  hunt.pausada = false;
  const rng = R.rngSemente((hunt.semente + hunt.ondaIndex * 97) >>> 0);
  const { onda, resultado, killed, gmc } = R.cacadaRodada(hunt.classe, vivosAntes, P.bonusComum, rng);
  const meusFinais = resultado.estadoFinal.find(j => j.id === 'eu').vivos;
  vivosAntes.forEach((s, i) => {
    s.vida = Math.max(0, Math.round(meusFinais[i]?.vida || 0));
    s.escudo = Math.max(0, Math.round(meusFinais[i]?.escudo || 0));
  });
  const monstersFinal = resultado.estadoFinal.find(j => j.id === 'monstros').vivos;
  const liveMonsters = monstersFinal.filter(m => m.vida > 0).length;
  hunt.soldadosEmCampoIds = activeHuntSoldierIds(state, hunt);
  const vivosDepois = liveHuntSoldiers(state, hunt);
  hunt.monstrosMortos += killed;
  if (killed > 0) progressoContrato(state, 'monstros', killed, now);
  // Totais de sempre (dono, 22/12/2026: ranking "a nível jogo", não só desta expedição) — nunca zeram
  // entre Caçadas, ao contrário de hunt.monstrosMortos/hunt.recompensa (por expedição).
  state.cacadaMonstrosMortosTotal = (state.cacadaMonstrosMortosTotal || 0) + killed;
  if (gmc > 0) { creditIncome(state, 'gmc', gmc); hunt.recompensa += gmc; state.cacadaGmcTotalFarmado = (state.cacadaGmcTotalFarmado || 0) + gmc; }
  hunt.ultimaOndaInfo = { monstros: monstrosResumo(onda, monstersFinal), qtdMonstros: onda.defensores.length,
    monstrosVivos: liveMonsters, meusVivos: vivosDepois.length, meusTotal: (hunt.soldadosIds || []).length };
  hunt.ondaIndex++; hunt.ultimaOnda += P.cacadaOndaDuracaoMs;
  hunt.ondaAoVivo = { resultado, onda, inicio: hunt.ultimaOnda };
  if (!vivosDepois.length) {
    // The server knows the result now; give the UI a full window to replay this last wave.
    hunt.ondaAoVivo.replayInicio = now;
    hunt.ondaAoVivo.replayAte = now + P.cacadaOndaDuracaoMs;
    // A última onda fica disponível para replay, mas todos já voltaram ao inventário.
    hunt.pausada = true;
    endHunt(state, 'Guerreiros sem energia — expedição encerrada', now);
  }
  else if (liveMonsters <= 0) hunt.classe++;
  if (hunt.classe > (state.cacadaRecorde || 0)) state.cacadaRecorde = hunt.classe;
}
function advanceHunt(state, now) {
  const hunt = state.cacada;
  if (!hunt || !hunt.ativo) return;
  // Caçada de antes da reformulação de 22/12/2026 (modelo antigo, 1 vida só pro comandante inteiro):
  // encerra graciosamente, sem perder nenhum guerreiro (eles nunca saíram do inventário nesse modelo).
  if (hunt.comandante && !Array.isArray(hunt.soldadosIds)) { endHunt(state, 'Caçada atualizada — comece uma nova expedição', now); return; }
  // Canonicaliza também estados legados e cartas que perderam energia fora da resolução da onda.
  // Uma carta eliminada não volta à expedição se receber energia depois.
  hunt.soldadosEmCampoIds = activeHuntSoldierIds(state, hunt);
  if (!liveHuntSoldiers(state, hunt).length) {
    hunt.soldadosEmCampoIds = [];
    hunt.pausada = true;
    endHunt(state, 'Guerreiros sem energia — expedição encerrada', now);
    return;
  }
  let turns = 0;
  while (hunt.ativo && now - hunt.ultimaOnda >= P.cacadaOndaDuracaoMs && turns < 200) { resolveHuntWave(state, now); turns++; }
}
function completarHistoricoCacadaAntigo(state) {
  const hunt = state.cacada, historico = state.cacadaHistorico || [];
  let changed = false;
  // v0.05.5 removed these soldiers from state.soldados even though their full snapshot was saved
  // in the hunt history. Restore that original record once, at zero life, so Tropa can show and
  // cure it. Do not invent missing stats for older ID-only records, and respect the existing cap.
  if (!state.cacadaTropaRecuperadaV1) {
    const snapshots = [
      ...historico.flatMap(registro => Array.isArray(registro.soldadosPerdidos) ? registro.soldadosPerdidos : []),
      ...(Array.isArray(hunt?.soldadosPerdidos) ? hunt.soldadosPerdidos : []),
    ];
    const owned = new Set((state.soldados || []).map(s => s.id));
    state.soldados ||= [];
    for (const snapshot of snapshots) {
      if (!snapshot || snapshot.id == null || owned.has(snapshot.id)) continue;
      const complete = Number.isFinite(snapshot.energia) && Number.isFinite(snapshot.bonus)
        && Number.isFinite(snapshot.estrelas) && typeof snapshot.raridade === 'string';
      if (!complete || ownedSoldierCount(state) >= R.CAPACIDADE_INVENTARIO_CARTAS) continue;
      const { eliminadoEm, ...soldier } = snapshot;
      state.soldados.push({ ...soldier, vida: 0 });
      owned.add(snapshot.id);
      changed = true;
    }
    state.cacadaTropaRecuperadaV1 = true;
    changed = true;
  }
  // Some pre-0.05.4 histories contain only IDs. The owner confirmed that the ten soldiers
  // in the latest fully lost class-1 hunt were the initial common troop, so rebuild that exact
  // group as common soldiers at zero life. Limit this fallback to that one unambiguous pattern.
  if (!state.cacadaTropaRecuperadaV2) {
    const ultimo = historico.at(-1);
    const perdas = Array.isArray(ultimo?.soldadosPerdidos) ? ultimo.soldadosPerdidos : [];
    const foiTropaInicialCompleta = ultimo?.classe === 1
      && ultimo?.meusTotal === P.comandanteTropaInicial && ultimo?.meusVivos === 0
      && perdas.length === P.comandanteTropaInicial;
    if (foiTropaInicialCompleta) {
      const owned = new Set((state.soldados || []).map(s => s.id));
      state.soldados ||= [];
      for (const snapshot of perdas) {
        if (!snapshot || snapshot.id == null || owned.has(snapshot.id)
          || ownedSoldierCount(state) >= R.CAPACIDADE_INVENTARIO_CARTAS) continue;
        const { eliminadoEm, ...saved } = snapshot;
        state.soldados.push({
          ...saved,
          vida: 0,
          energia: Number.isFinite(snapshot.energia) ? snapshot.energia : P.energiaMax,
          raridade: 'Comum',
          bonus: Number.isFinite(snapshot.bonus) ? snapshot.bonus : 0,
          estrelas: Number.isFinite(snapshot.estrelas) ? snapshot.estrelas : 1,
        });
        owned.add(snapshot.id);
        const idNumber = /^s(\d+)$/.exec(String(snapshot.id));
        if (idNumber) state.seq = Math.max(Number(state.seq) || 1, Number(idNumber[1]) + 1);
        changed = true;
      }
    }
    state.cacadaTropaRecuperadaV2 = true;
    changed = true;
  }
  for (const registro of historico) if (registro.motivo === 'Tropa eliminada') { registro.motivo = 'Sem soldados ativos'; changed = true; }
  const ultimo = historico.at(-1);
  if (!ultimo || !['Tropa eliminada', 'Sem soldados ativos'].includes(ultimo.motivo)) return changed;
  if (!hunt || hunt.ativo || !Array.isArray(hunt.soldadosIds)) return changed;
  if (Array.isArray(ultimo.soldadosPerdidos)) {
    if (hunt.motivo !== ultimo.motivo) { hunt.motivo = ultimo.motivo; changed = true; }
    return changed;
  }
  const vivos = new Set((state.soldados || []).map(s => s.id));
  const perdas = hunt.soldadosIds.filter(id => !vivos.has(id)).map(id => ({ id, vida: 0, eliminadoEm: ultimo.quando }));
  ultimo.soldadosPerdidos = perdas;
  hunt.soldadosPerdidos = perdas;
  hunt.motivo = 'Sem soldados ativos';
  hunt.encerradaEm = ultimo.quando;
  return true;
}
export function advanceIdleWarState(state, now = Date.now()) {
  if (!state || !Number.isFinite(now)) throw err('Estado inválido.', 500);
  normalizeSoldiers(state);
  normalizeCommanderRoster(state);
  normalizeCommanderLife(state);
  normalizeCommanderCollection(state);
  if (state.fase === 'jogo') {
    ensureSurvival(state); ensureMapProgress(state); ensureContracts(state, now);
    state.favoritosSoldados = Array.isArray(state.favoritosSoldados) ? state.favoritosSoldados.filter(id => state.soldados.some(s => s.id === id)) : [];
    advanceBots(state, now);
    advanceMarches(state, now);
    advanceSurvival(state, now);
    advanceMapFarm(state, now);
    advanceHunt(state, now);
    completarHistoricoCacadaAntigo(state);
  }
  return state;
}

function aplicarDueloPvP(atacante, defensor, atacanteId, defensorId, nomeAtacante, nomeDefensor, now) {
  if (atacante.fase !== 'jogo' || defensor.fase !== 'jogo' || !atacante.base || !defensor.base || !atacante.comandante || !defensor.comandante) {
    throw err('Os dois senhores precisam ter entrado no jogo e construído uma base.', 409);
  }
  // Caçada (reformulada 22/12/2026) usa guerreiros de reserva, não o comandante — não ocupa mais ele.
  if (atacante.marchas?.length) throw err('O comandante está ocupado e não pode iniciar outro combate.', 409);
  if (defensor.marchas?.length) throw err('O comandante defensor está ocupado agora.', 409);
  normalizeCommanderLife(atacante); normalizeCommanderLife(defensor);
  if (atacante.comandante.vidaAtual <= 0) throw err('Seu comandante está sem energia. Carregue energia antes de atacar.', 409);
  // Regra do dono (20/12/2026): se o comandante DEFENSOR estiver sem vida, o problema é
  // dele — o ataque prossegue e o atacante vence automaticamente, sem sofrer dano
  // (R.dueloComandantes já faz isso sozinho quando vidaD=0: nenhuma rodada de combate
  // real acontece), recebendo os 30% do baú normalmente.
  atacante.ultimosAtaques ||= {};
  if (!R.podeAtacarHoje(atacante.ultimosAtaques, defensorId, now)) throw err('Você já atacou este senhor hoje.', 409);

  const { atributos: attrsA, taxas: taxasA } = comandanteComAtributos(atacante);
  const { atributos: attrsD, taxas: taxasD } = comandanteComAtributos(defensor);
  const statsA = { ...attrsA, taxas: taxasA }, statsD = { ...attrsD, taxas: taxasD };
  const vidaInicialA = atacante.comandante.vidaAtual, vidaInicialD = defensor.comandante.vidaAtual;
  const duelo = R.dueloComandantes(statsA, statsD, atacante.comandante.vidaAtual, defensor.comandante.vidaAtual,
    bonusCommander(), bonusCommander(), serverRng());
  atacante.comandante.vidaAtual = duelo.vidaRestanteA;
  defensor.comandante.vidaAtual = duelo.vidaRestanteD;
  if (duelo.venceuA) progressoContrato(atacante, 'vitoria', 1, now);

  const saque = {}, bauAntes = { ...(defensor.pvpBau || {}) };
  atacante.pvpBau ||= {}; defensor.pvpBau ||= {};
  if (duelo.venceuA) {
    for (const [asset, stored] of Object.entries(defensor.pvpBau)) {
      const amount = roundAsset(Math.max(0, Number(stored) || 0) * P.pvpSaqueBau);
      if (amount <= 0) continue;
      if (!R.cabeNoInventario(atacante, asset)) { avisarBolsaCheia(atacante, asset); continue; } // fica no baú do defensor
      defensor.pvpBau[asset] = roundAsset(Math.max(0, (Number(stored) || 0) - amount));
      atacante.bens[asset] = roundAsset((atacante.bens[asset] || 0) + amount);
      saque[asset] = amount;
    }
  }
  const battle = { tipo: 'pvp-comandante', nomeA: nomeAtacante, nomeD: nomeDefensor,
    comandanteA: atacante.comandante.n, comandanteD: defensor.comandante.n,
    baseA: atacante.base.nivel || 1, baseD: defensor.base.nivel || 1,
    statsA: duelo.statsA, statsD: duelo.statsD, vidaMaxA: duelo.vidaMaxA, vidaMaxD: duelo.vidaMaxD,
    vidaInicialA, vidaInicialD,
    vidaFinalA: duelo.vidaRestanteA, vidaFinalD: duelo.vidaRestanteD,
    escudoMaxA: duelo.escudoMaxA, escudoMaxD: duelo.escudoMaxD,
    escudoFinalA: duelo.escudoRestanteA, escudoFinalD: duelo.escudoRestanteD,
    venceuA: duelo.venceuA, log: duelo.log, bauAntes, bauDepois: { ...defensor.pvpBau }, saque: { ...saque } };
  atacante.ultimosAtaques[defensorId] = R.diaLocal(now);
  addHistory(atacante, { tipo: 'ataque-pvp', outroId: defensorId, outro: nomeDefensor, modo: 'comandante', venceu: duelo.venceuA,
    saque, comandanteVida: duelo.vidaRestanteA, comandanteVidaMax: statsA.vida, replay: battle }, now);
  addHistory(defensor, { tipo: 'defesa-pvp', outroId: atacanteId, outro: nomeAtacante, modo: 'comandante', venceu: !duelo.venceuA,
    saque: {}, comandanteVida: duelo.vidaRestanteD, comandanteVidaMax: statsD.vida, replay: battle }, now);
  return { venceu: duelo.venceuA, saque, atacanteVida: duelo.vidaRestanteA, defensorVida: duelo.vidaRestanteD };
}

function prepararBotPvP(bot) {
  const soldiers = Array.from({ length: R.capacidadeComandantePorNivel(0) }, (_, index) => ({
    id: `${bot.id}-pvp-${index}`, raridade: 'Comum', bonus: 0, nivel: 1, ativo: true,
  }));
  const commander = { n: bot.cmd, raridade: 0, equipamento: {}, tropaIds: soldiers.map(s => s.id), vidaAtual: bot.pvpVidaAtual };
  const state = { fase: 'jogo', base: { x: bot.x, y: bot.y, nivel: bot.nivel || 1 }, material: bot.material,
    comandante: commander, soldados: soldiers, pvpBau: bot.pvpBau || { gmc: 100, ouro: 100, diamante: 10, ant: 20 } };
  normalizeCommanderLife(state);
  bot.pvpVidaAtual = commander.vidaAtual;
  bot.pvpBau = { ...state.pvpBau };
  return state;
}

export function applyTestBotPvP(state, botId, playerId, playerName, now = Date.now()) {
  if (!state?.base || state.fase !== 'jogo' || !state.comandante) throw err('Entre no jogo antes.', 409);
  if (state.marchas?.length) throw err('Seu comandante está ocupado agora.', 409);
  const bot = (state.bots || []).find(item => item.id === botId);
  if (!bot) throw err('Bot de treino não encontrado.', 404);
  normalizeCommanderLife(state);
  if (state.comandante.vidaAtual <= 0) throw err('Seu comandante está sem energia. Carregue energia antes de atacar.', 409);
  state.ultimosAtaques ||= {};
  const opponentId = `test-bot:${playerId}:${bot.id}`;
  if (!R.podeAtacarHoje(state.ultimosAtaques, opponentId, now)) throw err('Você já atacou este bot hoje.', 409);
  const defender = prepararBotPvP(bot);
  const { atributos: attrsA, taxas: taxasA } = comandanteComAtributos(state);
  const { atributos: attrsD, taxas: taxasD } = comandanteComAtributos(defender);
  const statsA = { ...attrsA, taxas: taxasA }, statsD = { ...attrsD, taxas: taxasD };
  const vidaInicialA = state.comandante.vidaAtual, vidaInicialD = defender.comandante.vidaAtual;
  const duelo = R.dueloComandantes(statsA, statsD, vidaInicialA, vidaInicialD, bonusCommander(), bonusCommander(), serverRng());
  state.comandante.vidaAtual = duelo.vidaRestanteA;
  bot.pvpVidaAtual = duelo.vidaRestanteD;
  if (duelo.venceuA) progressoContrato(state, 'vitoria', 1, now);
  const saque = {}, bauAntes = { ...bot.pvpBau };
  state.pvpBau ||= {};
  if (duelo.venceuA) {
    for (const [asset, stored] of Object.entries(bot.pvpBau)) {
      const amount = roundAsset(Math.max(0, Number(stored) || 0) * P.pvpSaqueBau);
      if (!amount) continue;
      if (!R.cabeNoInventario(state, asset)) { avisarBolsaCheia(state, asset); continue; }
      bot.pvpBau[asset] = roundAsset(Math.max(0, (Number(stored) || 0) - amount));
      state.bens[asset] = roundAsset((state.bens[asset] || 0) + amount);
      saque[asset] = amount;
    }
  }
  const battle = { tipo: 'pvp-comandante', teste: true, nomeA: playerName, nomeD: `Bot de treino · ${bot.nome}`,
    comandanteA: state.comandante.n, comandanteD: bot.cmd, baseA: state.base.nivel || 1, baseD: bot.nivel || 1,
    statsA: duelo.statsA, statsD: duelo.statsD, vidaMaxA: duelo.vidaMaxA, vidaMaxD: duelo.vidaMaxD,
    vidaInicialA, vidaInicialD, vidaFinalA: duelo.vidaRestanteA, vidaFinalD: duelo.vidaRestanteD,
    escudoMaxA: duelo.escudoMaxA, escudoMaxD: duelo.escudoMaxD,
    escudoFinalA: duelo.escudoRestanteA, escudoFinalD: duelo.escudoRestanteD,
    venceuA: duelo.venceuA, log: duelo.log, bauAntes, bauDepois: { ...bot.pvpBau }, saque: { ...saque } };
  state.ultimosAtaques[opponentId] = R.diaLocal(now);
  addHistory(state, { tipo: 'ataque-pvp', outroId: opponentId, outro: `Bot de treino · ${bot.nome}`, modo: 'comandante',
    venceu: duelo.venceuA, saque, comandanteVida: duelo.vidaRestanteA, comandanteVidaMax: statsA.vida, replay: battle }, now);
  return { venceu: duelo.venceuA, saque, atacanteVida: duelo.vidaRestanteA, defensorVida: duelo.vidaRestanteD };
}

async function runPvPAttackAction(pool, attackerId, { requestId, action, payload = {} }, now) {
  onlyKeys(payload, ['targetId']);
  const targetId = payload.targetId;
  if (typeof targetId !== 'string' || targetId.length > 64 || targetId === attackerId) throw err('Alvo PvP inválido.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: accountRows } = await client.query('SELECT id,nickname FROM idlewar_players WHERE id=ANY($1::text[])', [[attackerId, targetId]]);
    const target = accountRows.find(row => row.id === targetId), attackerAccount = accountRows.find(row => row.id === attackerId);
    if (!target || !attackerAccount) throw err('Esse jogador não existe.', 404);
    const playerIds = [attackerId, targetId].sort();
    for (const id of playerIds) await client.query('INSERT INTO idlewar_game_state(player_id,state,last_tick_at) VALUES($1,$2::jsonb,to_timestamp($3/1000.0)) ON CONFLICT(player_id) DO NOTHING', [id, JSON.stringify(createInitialIdleWarState(now)), now]);
    const { rows } = await client.query('SELECT player_id,state,revision,last_tick_at FROM idlewar_game_state WHERE player_id=ANY($1::text[]) ORDER BY player_id FOR UPDATE', [playerIds]);
    const attackerRow = rows.find(row => row.player_id === attackerId), defenderRow = rows.find(row => row.player_id === targetId);
    if (!attackerRow || !defenderRow) throw err('Não foi possível carregar os dois senhores.', 500);
    const { rows: receipts } = await client.query('SELECT action FROM idlewar_action_receipts WHERE player_id=$1 AND request_id=$2', [attackerId, requestId]);
    if (receipts[0] && receipts[0].action !== action) throw err('O identificador da ação já foi usado para outro comando.', 409);
    let attacker = advanceIdleWarState(attackerRow.state, now), defender = advanceIdleWarState(defenderRow.state, now);
    if (!receipts.length) {
      aplicarDueloPvP(attacker, defender, attackerId, targetId, attackerAccount.nickname, target.nickname, now);
      await client.query('INSERT INTO idlewar_action_receipts(player_id,request_id,action) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [attackerId, requestId, action]);
    }
    const revision = await saveState(client, attackerId, attacker, attackerRow.revision, now);
    await saveState(client, targetId, defender, defenderRow.revision, now);
    await client.query("DELETE FROM idlewar_action_receipts WHERE player_id=$1 AND created_at < clock_timestamp()-interval '30 days'", [attackerId]);
    await client.query('COMMIT');
    return { state: attacker, revision, duplicate: receipts.length > 0 };
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

async function runPvPTestBotAction(pool, playerId, request, now, testMode) {
  if (!testMode) throw err('Os bots de treino só existem no modo de teste.', 404);
  const { requestId, action, payload = {} } = request;
  onlyKeys(payload, ['targetId']);
  const prefix = `test-bot:${playerId}:`;
  if (typeof payload.targetId !== 'string' || !payload.targetId.startsWith(prefix)) throw err('Alvo de treino inválido.');
  const botId = payload.targetId.slice(prefix.length);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const row = await lockOrCreateState(client, playerId, now);
    let state = advanceIdleWarState(row.state, now);
    const { rows: accountRows } = await client.query('SELECT nickname FROM idlewar_players WHERE id=$1', [playerId]);
    const { rows: receipts } = await client.query('SELECT action FROM idlewar_action_receipts WHERE player_id=$1 AND request_id=$2', [playerId, requestId]);
    if (receipts[0] && receipts[0].action !== action) throw err('O identificador da ação já foi usado para outro comando.', 409);
    if (!receipts.length) {
      applyTestBotPvP(state, botId, playerId, accountRows[0]?.nickname || 'Você', now);
      await client.query('INSERT INTO idlewar_action_receipts(player_id,request_id,action) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [playerId, requestId, action]);
    }
    const revision = await saveState(client, playerId, state, row.revision, now);
    await client.query("DELETE FROM idlewar_action_receipts WHERE player_id=$1 AND created_at < clock_timestamp()-interval '30 days'", [playerId]);
    await client.query('COMMIT');
    return { state, revision, duplicate: receipts.length > 0 };
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

// Ranking global da Caçada (dono, 22/12/2026: "não é só no mapa que eu tô, a nível jogo... o nome do
// jogador"): quem já chegou na classe mais alta e quem já matou mais monstros de sempre (nunca zera),
// com o nick de cada recordista; junto com o recorde de monstros vai o total de GMC que ESSE mesmo
// jogador já farmou na Caçada (leitura mais próxima do pedido: "o nome do jogador... e embaixo o GMC
// que ele está conseguindo farmar" — "ele" = o recordista de monstros mortos, mencionado por último).
export async function getCacadaRanking(pool) {
  const { rows } = await pool.query('SELECT p.nickname, s.state FROM idlewar_players p JOIN idlewar_game_state s ON s.player_id = p.id');
  let classe = null, monstros = null;
  for (const row of rows) {
    const st = row.state;
    if (!st) continue;
    const classeValor = st.cacadaRecorde || 0;
    if (classeValor > 0 && (!classe || classeValor > classe.valor)) classe = { nome: row.nickname, valor: classeValor };
    const monstrosValor = st.cacadaMonstrosMortosTotal || 0;
    if (monstrosValor > 0 && (!monstros || monstrosValor > monstros.valor)) {
      monstros = { nome: row.nickname, valor: monstrosValor, gmcTotal: st.cacadaGmcTotalFarmado || 0 };
    }
  }
  return { classe, monstros };
}
export async function listIdleWarOpponents(pool, playerId, { testMode = false } = {}) {
  const { rows } = await pool.query(`SELECT p.id,p.nickname,s.state FROM idlewar_players p
    JOIN idlewar_game_state s ON s.player_id=p.id WHERE p.id<>$1 ORDER BY p.nickname`, [playerId]);
  const out = [];
  for (const row of rows) {
    const state = row.state;
    if (state?.fase !== 'jogo' || !state.base || !state.comandante) continue;
    normalizeSoldiers(state); normalizeCommanderRoster(state); normalizeCommanderLife(state);
    const { atributos } = comandanteComAtributos(state);
    out.push({ id: row.id, nome: row.nickname, x: state.base.x, y: state.base.y, mapaMundo: mapaMundoDe(state.base),
      nivel: state.base.nivel || 1, material: state.material, comandante: state.comandante.n,
      vida: state.comandante.vidaAtual, vidaMax: atributos.vida,
      ocupado: !!state.marchas?.length,
      pvpBau: { ...(state.pvpBau || {}) } });
  }
  if (testMode) {
    const { rows: ownRows } = await pool.query('SELECT state FROM idlewar_game_state WHERE player_id=$1', [playerId]);
    const state = ownRows[0]?.state;
    if (state?.fase === 'jogo' && state.base && state.comandante) {
      for (const bot of state.bots || []) {
        if (!Number.isFinite(bot.x) || !Number.isFinite(bot.y)) continue;
        const defender = prepararBotPvP(bot);
        const { atributos } = comandanteComAtributos(defender);
        out.push({ id: `test-bot:${playerId}:${bot.id}`, nome: `Bot de treino · ${bot.nome}`, x: bot.x, y: bot.y, mapaMundo: mapaMundoDe(bot),
          nivel: bot.nivel || 1, material: bot.material, comandante: bot.cmd,
          vida: defender.comandante.vidaAtual, vidaMax: atributos.vida, ocupado: false,
          pvpBau: { ...bot.pvpBau }, teste: true });
      }
    }
  }
  return { opponents: out };
}

function onlyKeys(data, allowed) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some(k => !allowed.includes(k))) throw err('A ação contém campos não permitidos.');

}
function normalizeCommanderLife(state) {
  const commander = state.comandante;
  if (!commander) return false;
  const { atributos } = comandanteComAtributos(state);
  const max = Math.max(0, Number(atributos.vida) || 0);
  let changed = false;
  if (!Number.isFinite(commander.vidaAtual)) { commander.vidaAtual = max; changed = true; }
  // A vida máxima do comandante depende da formação/equipamento atuais e pode mudar sem
  // nenhum combate acontecer (ex.: trocar soldados na formação). Quando isso acontece,
  // preservamos o DANO já sofrido (diferença absoluta em relação ao máximo anterior),
  // em vez de travar a vida atual no número absoluto antigo — que só fazia sentido para
  // a formação anterior. Assim, reorganizar a tropa nunca zera a vida de um comandante
  // que não sofreu dano real, e dano de combate real continua persistindo normalmente.
  // Formação momentaneamente sem nenhum soldado (max=0): não dá pra comparar "vida
  // máxima" nenhuma agora, então não mexe em nada (nem vidaAtual nem a referência),
  // preservando o dano real de antes pra quando a formação deixar de estar vazia.
  if (max <= 0) return changed;
  const lastMax = Number.isFinite(commander.vidaMaxRef) ? commander.vidaMaxRef : max;
  if (lastMax !== max) {
    const dano = Math.max(0, lastMax - commander.vidaAtual);
    commander.vidaAtual = Math.max(0, max - dano);
    changed = true;
  }
  commander.vidaMaxRef = max;
  if (commander.vidaAtual > max) { commander.vidaAtual = max; changed = true; }
  if (commander.vidaAtual < 0) { commander.vidaAtual = 0; changed = true; }
  return changed;
}
function normalizeCommanderCollection(state) {
  let changed = false;
  if (!Array.isArray(state.colecaoComandantes)) { state.colecaoComandantes = []; changed = true; }
  const validos = state.colecaoComandantes.filter((n, i, all) => Number.isInteger(n)
    && R.COMANDANTES.some(c => c.n === n) && all.indexOf(n) === i);
  if (validos.length !== state.colecaoComandantes.length) { state.colecaoComandantes = validos; changed = true; }
  const ativo = state.comandante?.n;
  if (Number.isInteger(ativo) && R.COMANDANTES.some(c => c.n === ativo) && !state.colecaoComandantes.includes(ativo)) {
    state.colecaoComandantes.push(ativo); changed = true;
  }
  return changed;
}
function requirePhase(state, phase) { if (state.fase !== phase) throw err('Esta ação não está disponível nesta etapa.', 409); }
function makeNextStage(number) { return { numero: number, mapas: R.sobrevivaNomesEtapa(number, R.rngSemente((number * 7919 + 13) >>> 0)).map((nome, i) => ({ nome, estado: i === 0 ? 'aberto' : 'bloqueado', cadastroFim: null, meusIds: null, jogadores: null, partida: null })) }; }
function simulateIncomingAttack(state, now) {
  const candidates = (state.bots || []).filter(x => x.soldados.length);
  const bot = candidates[Math.floor(serverRng()() * candidates.length)] || state.bots[0];
  if (!bot || !state.comandante) throw err('Não há senhores de teste disponíveis agora.', 409);
  const assignedIds = new Set(state.comandante.tropaIds || []);
  const tropasAntes = state.soldados.filter(s => assignedIds.has(s.id));
  const reservas = state.soldados.filter(s => !assignedIds.has(s.id));
  const result = R.batalhar(bot.soldados, tropasAntes, { bonusA: bonusCommander(), bonusD: troopBonus(tropasAntes), modo: 'normal', rng: serverRng() });
  let loot = {};
  if (result.venceu) { loot = R.calcularSaque(state.bens); R.tirar(state.bens, loot); R.somar(bot.bens, loot); }
  bot.soldados = result.sobreviventesA.map(s => ({ vida: s.vida, escudo: s.escudo || 0 }));
  state.soldados = [...reservas, ...result.sobreviventesD];
  addHistory(state, { tipo: 'atacado', outro: bot.nome, modo: 'normal', venceu: !result.venceu, saque: loot, mortosMeus: result.mortosD, mortosDeles: result.mortosA,
    soldadosPerdidos: soldadosEliminados(tropasAntes, result.sobreviventesD, now),
    replay: { rodadas: result.rodadas, nA: result.mortosA + result.sobreviventesA.length, nD: result.mortosD + result.sobreviventesD.length, cmdA: bot.cmd, cmdD: state.comandante.n, nomeA: bot.nome, nomeD: 'Você', venceuA: result.venceu, eliminado: false } }, now);
}

export function applyIdleWarAction(source, rawAction, payload = {}, now = Date.now(), { testMode = false, sortearEstrela = () => serverRng()() } = {}) {
  const state = deepCopy(source);
  normalizeSoldiers(state);
  normalizeCommanderRoster(state);
  normalizeCommanderLife(state);
  normalizeCommanderCollection(state);
  if (state.fase === 'jogo') {
    ensureSurvival(state); ensureMapProgress(state); ensureContracts(state, now);
    state.favoritosSoldados = Array.isArray(state.favoritosSoldados) ? state.favoritosSoldados.filter(id => state.soldados.some(s => s.id === id)) : [];
  }
  if (typeof rawAction !== 'string' || rawAction.length > 48) throw err('Ação inválida.');
  switch (rawAction) {
    case 'intro.start':
      onlyKeys(payload, []); requirePhase(state, 'boasvindas'); state.fase = 'intro'; break;
    case 'intro.finish':
      onlyKeys(payload, []); requirePhase(state, 'intro'); state.fase = 'base'; break;
    case 'base.place': {
      onlyKeys(payload, ['x', 'y', 'mapaMundo']); requirePhase(state, 'base');
      const mapaMundo = payload.mapaMundo === undefined ? 1 : payload.mapaMundo;
      if (!Number.isInteger(mapaMundo) || mapaMundo < 1 || mapaMundo > MUNDOS_MAPA) throw err('Mapa inválido.', 409);
      if (!isFiniteUnit(payload.x) || !isFiniteUnit(payload.y) || !placeIsFree(state, payload.x, payload.y, mapaMundo)) throw err('Escolha um espaço livre em terra firme.', 409);
      state.base = { x: payload.x, y: payload.y, mapaMundo }; state.fase = 'material'; break;
    }
    case 'material.choose':
      onlyKeys(payload, ['material']); requirePhase(state, 'material');
      if (!material(payload.material)) throw err('Material inválido.');
      state.material = payload.material; state.fase = 'comandante'; break;
    case 'commander.claim':
      onlyKeys(payload, []); requirePhase(state, 'comandante');
      if (state.comandante) throw err('O comandante inicial já foi concedido.', 409);
      state.comandante = { n: 1 + Math.floor(serverRng()() * R.COMANDANTES.length), raridade: 0, estrelas: 0, capacidade: R.capacidadeComandantePorNivel(0), tropaIds: [],
        equipamento: {}, skills: Array(R.COMANDANTE_HABILIDADE_SLOTS).fill(null), pocoes: Array(R.COMANDANTE_POCAO_SLOTS).fill(null), bonusExtra: null };
      state.colecaoComandantes = [state.comandante.n];
      for (let i = 0; i < P.comandanteTropaInicial; i++) state.soldados.push(newSoldier(state));
      state.comandante.tropaIds = state.soldados.slice(0, P.comandanteTropaInicial).map(s => s.id);
      state.comandante.vidaAtual = R.statsComandante(state.soldados, state.comandante.equipamento).vida;
      break;
    case 'commander.enter-game':
      onlyKeys(payload, []); requirePhase(state, 'comandante');
      if (!state.comandante || state.soldados.length < P.comandanteTropaInicial) throw err('O comandante e os 10 guerreiros ainda não foram concedidos.', 409);
      state.fase = 'jogo'; ensureSurvival(state); ensureMapProgress(state); ensureContracts(state, now); break;
    case 'troop.use-item': {
      onlyKeys(payload, ['soldierId', 'item']);
      if (state.fase !== 'jogo') throw err('Entre no jogo antes. ', 409);
      const soldier = state.soldados.find(x => x.id === payload.soldierId);
      if (!soldier) throw err('Mercenário não encontrado.', 404);
      if (soldier.ativo === false) throw err('Ative este guerreiro antes de usar itens.', 409);
      if (payload.item === 'pao') { if ((state.bens.pao || 0) < 1 || soldier.energia >= P.energiaMax) throw err('Pão ou energia insuficiente.', 409); soldier.energia = Math.min(P.energiaMax, soldier.energia + P.paoEnergia); }
      else if (payload.item === 'cura') { if ((state.bens.cura || 0) < 1 || soldier.vida >= R.energiaMaxGuerreiro(soldier)) throw err('Cura ou vida insuficiente.', 409); soldier.vida = Math.min(R.energiaMaxGuerreiro(soldier), soldier.vida + P.curaVida); }
      else throw err('Item inválido.');
      state.bens[payload.item]--;
      break;
    }
    case 'commander.heal': {
      onlyKeys(payload, []);
      if (state.fase !== 'jogo' || !state.comandante) throw err('Comandante indisponível.', 409);
      const maxVida = comandanteComAtributos(state).atributos.vida;
      if ((state.bens.cura || 0) < 1 || state.comandante.vidaAtual >= maxVida) throw err('Cura ou vida insuficiente.', 409);
      state.bens.cura--;
      state.comandante.vidaAtual = Math.min(maxVida, state.comandante.vidaAtual + R.curaVidaComandante(maxVida));
      break;
    }
    case 'commander.select': {
      onlyKeys(payload, ['commanderN']);
      const n = payload.commanderN;
      if (state.fase !== 'jogo' || !state.comandante) throw err('Comandante indisponível.', 409);
      if (!Number.isInteger(n) || !R.COMANDANTES.some(c => c.n === n)) throw err('Comandante inválido.', 409);
      if (!state.colecaoComandantes?.includes(n)) throw err('Você ainda não possui este comandante.', 409);
      if (state.comandante.n === n) throw err('Este comandante já está em uso.', 409);
      const dueloSobreviva = (state.sobreviva?.etapa?.mapas || []).some(mapa => mapa.estado === 'luta');
      if ((state.marchas || []).length || state.cacada?.ativo || state.mapas?.fazenda || dueloSobreviva) {
        throw err('Conclua suas expedições e lutas antes de trocar de comandante.', 409);
      }
      // A troca altera somente a identidade visual. Raridade, energia, tropa e equipamento ficam com o ativo.
      state.comandante.n = n;
      break;
    }
    case 'troop.dismiss': {
      onlyKeys(payload, ['soldierId']); if (state.fase !== 'jogo') throw err('Entre no jogo antes.', 409);
      const index = state.soldados.findIndex(s => s.id === payload.soldierId);
      if (index < 0) throw err('Mercenário não encontrado.', 404);
      if (state.cacada?.ativo && activeHuntSoldierIds(state).includes(payload.soldierId)) throw err('Este guerreiro está na Caçada e não pode ser dispensado até sair de lá.', 409);
      if (soldadosEmSobreviva(state).has(payload.soldierId) || soldadosEmFazenda(state).has(payload.soldierId)) throw err('Este guerreiro está em combate e precisa voltar antes de ser dispensado.', 409);
      state.soldados.splice(index, 1); break;
    }
    case 'troop.set-active': {
      onlyKeys(payload, ['soldierId', 'ativo']);
      if (state.fase !== 'jogo' || typeof payload.ativo !== 'boolean') throw err('Estado do guerreiro inválido.', 409);
      const soldier = state.soldados.find(s => s.id === payload.soldierId);
      if (!soldier) throw err('Mercenário não encontrado.', 404);
      if ((state.cacada?.ativo && activeHuntSoldierIds(state).includes(soldier.id))
        || soldadosEmSobreviva(state).has(soldier.id) || soldadosEmFazenda(state).has(soldier.id)
        || (state.marchas || []).some(march => march.soldados.some(s => s.id === soldier.id))) {
        throw err('Este guerreiro precisa voltar da expedição antes de mudar a ativação.', 409);
      }
      soldier.ativo = payload.ativo;
      if (!soldier.ativo && state.comandante) state.comandante.tropaIds = (state.comandante.tropaIds || []).filter(id => id !== soldier.id);
      break;
    }
    case 'troop.favorite': {
      onlyKeys(payload, ['soldierId', 'favorited']);
      if (state.fase !== 'jogo' || typeof payload.favorited !== 'boolean') throw err('Favorito inválido.', 409);
      if (!state.soldados.some(s => s.id === payload.soldierId)) throw err('Guerreiro não encontrado.', 404);
      state.favoritosSoldados ||= [];
      state.favoritosSoldados = payload.favorited
        ? [...new Set([...state.favoritosSoldados, payload.soldierId])]
        : state.favoritosSoldados.filter(id => id !== payload.soldierId);
      break;
    }
    case 'troop.star': {
      requirePhase(state, 'jogo');
      onlyKeys(payload, ['soldierId', 'etapa', 'materiais']);
      const principal = state.soldados.find(s => s.id === payload.soldierId);
      if (!principal) throw err('Guerreiro não encontrado.', 404);
      if (soldadosEmSobreviva(state).has(principal.id) || soldadosEmFazenda(state).has(principal.id)) throw err('Este guerreiro está em combate e não pode evoluir agora.', 409);
      if (!Array.isArray(payload.materiais) || payload.materiais.some(id => typeof id !== 'string'))
        throw err('Seleção de materiais inválida.', 400);
      // O jogador escolhe as cartas (quadrados clicáveis); o servidor recalcula com a MESMA escolha e só aceita
      // se cada carta enviada realmente coube num quadrado elegível — não dá pra forjar carta inválida/ocupada.
      const plano = R.previaEstrelas(state, principal, payload.materiais);
      if (!plano) throw err('O guerreiro já tem cinco estrelas.', 409);
      if (plano.erro) throw err(plano.erro, 409);
      const { receita, etapa, ids } = plano;
      if (payload.etapa !== etapa || new Set(payload.materiais).size !== payload.materiais.length
        || ids.length !== payload.materiais.length || !payload.materiais.every(id => ids.includes(id)))
        throw err('A seleção mudou. Confira as cartas novamente.', 409);
      state.bens.gmc = roundAsset(state.bens.gmc - receita.gmc);
      if (receita.diamante) state.bens.diamante = roundAsset(state.bens.diamante - receita.diamante);
      if (receita.chance === 100 || sortearEstrela() * 100 < receita.chance) {
        principal.estrelas = etapa + 1;
        const usadas = new Set(ids);
        state.soldados = state.soldados.filter(s => !usadas.has(s.id));
        // Aumentar o máximo não recarrega o comandante nem o guerreiro.
        if (state.comandante?.tropaIds?.includes(principal.id))
          state.comandante.vidaMaxRef = comandanteComAtributos(state).atributos.vida;
      }
      break;
    }
    case 'troop.bridge': {
      onlyKeys(payload, ['soldierId']);
      if (state.fase !== 'jogo') throw err('Entre no jogo antes.', 409);
      const target = state.soldados.find(s => s.id === payload.soldierId);
      if (!target) throw err('Mercenário escolhido não encontrado no inventário.', 404);
      if ((target.raridade || 'Comum') !== 'Comum') throw err('O Bridge de raridade superior será definido depois.', 409);
      const currentLevel = target.nivel || 1, nextLevel = currentLevel + 1;
      if (currentLevel >= R.NIVEL_MAX_MERCENARIO_COMUM) throw err('O guerreiro comum já está no nível máximo 10.', 409);
      const busyIds = new Set([
        ...(state.cacada?.ativo ? activeHuntSoldierIds(state) : []),
        ...(state.marchas || []).flatMap(march => march.soldados.map(s => s.id)),
        ...soldadosEmSobreviva(state), ...soldadosEmFazenda(state),
      ]);
      if (busyIds.has(target.id)) throw err('Este guerreiro precisa voltar da expedição antes do Bridge.', 409);
      const recipe = R.bridgeMateriais(currentLevel), name = R.nomeMercenario(target.id), consumableIds = [];
      for (const requirement of recipe) {
        const matches = state.soldados.filter(s => s.id !== target.id && !s.estrelas && !busyIds.has(s.id)
          && (s.raridade || 'Comum') === 'Comum' && (s.nivel || 1) === requirement.nivel
          && R.nomeMercenario(s.id) === name && !consumableIds.includes(s.id));
        if (matches.length < requirement.quantidade) {
          const falta = requirement.quantidade - matches.length;
          throw err(`Faltam ${falta} carta${falta === 1 ? '' : 's'} comum de ${name} no nível ${requirement.nivel}.`, 409);
        }
        consumableIds.push(...matches.slice(0, requirement.quantidade).map(s => s.id));
      }
      // Nível 5 ou superior: 50% de sucesso. A carta escolhida fica sempre; só as cartas
      // exigidas pela receita são consumidas, inclusive quando o Bridge falha.
      const succeeds = nextLevel < 5 || serverRng()() < 0.5;
      const consumed = new Set(consumableIds);
      state.soldados = state.soldados.filter(s => !consumed.has(s.id));
      if (state.comandante) state.comandante.tropaIds = (state.comandante.tropaIds || []).filter(id => !consumed.has(id));
      if (succeeds) target.nivel = nextLevel;
      break;
    }
    case 'commander.set-troop': {
      onlyKeys(payload, ['soldierIds']);
      if (state.fase !== 'jogo' || !state.comandante || !Array.isArray(payload.soldierIds)) throw err('Formação indisponível.', 409);
      if ((state.marchas || []).length) throw err('A formação só pode ser trocada quando suas tropas voltarem das expedições.', 409);
      const capacity = R.capacidadeComandantePorNivel(state.comandante.raridade);
      const ids = [...new Set(payload.soldierIds)];
      if (ids.length !== payload.soldierIds.length || ids.length > capacity || ids.some(id => !state.soldados.some(s => s.id === id && s.ativo))) {
        throw err('Escolha inválida. A formação aceita até ' + capacity + ' cartas do seu inventário.', 409);
      }
      // Caçada usa só guerreiros de reserva (dono, 22/12/2026) — não pode levar pra formação do
      // comandante um guerreiro que está lá numa expedição de Caçada agora.
      const emCacada = new Set(state.cacada?.ativo ? activeHuntSoldierIds(state) : []);
      if (ids.some(id => emCacada.has(id))) throw err('Um guerreiro em Caçada não pode entrar na formação do comandante agora.', 409);
      if (ids.some(id => soldadosEmSobreviva(state).has(id) || soldadosEmFazenda(state).has(id))) throw err('Um guerreiro em combate não pode trocar de formação agora.', 409);
      state.comandante.capacidade = capacity;
      state.comandante.tropaIds = ids;
      break;
    }
    case 'shop.summon': {
      onlyKeys(payload, ['quantity']); if (state.fase !== 'jogo' || !state.comandante) throw err('Loja indisponível.', 409);
      const quantity = payload.quantity;
      if (![1, 5, 10, 15].includes(quantity)) throw err('Quantidade inválida.');
      const priceGmc = (P.invocarCustoGmc ?? P.custoSoldado.gmc) * quantity, priceGold = (P.invocarCustoOuro ?? P.custoSoldado.ouro) * quantity;
      const totalSoldiers = ownedSoldierCount(state);
      if (totalSoldiers + quantity > R.CAPACIDADE_INVENTARIO_CARTAS) throw err('O inventário atingiu o limite de 80 cartas.', 409);
      if ((state.bens.gmc || 0) < priceGmc || (state.bens.ouro || 0) < priceGold) throw err('GMC ou ouro insuficiente.', 409);
      state.bens.gmc -= priceGmc; state.bens.ouro -= priceGold; state.loja ||= { pity: {} }; state.loja.pity ||= {};
      for (let i = 0; i < quantity; i++) { const result = R.invocarMercenario(serverRng(), state.loja.pity); state.soldados.push(newSoldier(state, result.raridade, result.bonus)); }
      break;
    }
    case 'shop.summon.common': {
      onlyKeys(payload, ['quantity']); if (state.fase !== 'jogo' || !state.comandante) throw err('Loja indisponível.', 409);
      const quantity = payload.quantity;
      if (![1, 5, 10, 15].includes(quantity)) throw err('Quantidade inválida.');
      const priceGmc = P.invocarComumCustoGmc * quantity, priceGold = P.invocarComumCustoOuro * quantity;
      const totalSoldiers = ownedSoldierCount(state);
      if (totalSoldiers + quantity > R.CAPACIDADE_INVENTARIO_CARTAS) throw err('O inventário atingiu o limite de 80 cartas.', 409);
      if ((state.bens.gmc || 0) < priceGmc || (state.bens.ouro || 0) < priceGold) throw err('GMC ou ouro insuficiente.', 409);
      state.bens.gmc -= priceGmc; state.bens.ouro -= priceGold;
      for (let i = 0; i < quantity; i++) state.soldados.push(newSoldier(state, 'Comum', R.MERC_BONUS.Comum));
      break;
    }
    case 'shop.offer.buy': {
      onlyKeys(payload, ['offerId', 'currency']);
      if (state.fase !== 'jogo' || !state.comandante) throw err('Loja indisponível.', 409);
      if (typeof payload.offerId !== 'string' || payload.offerId.length > 48) throw err('Oferta inválida.');
      const offer = R.OFERTAS_LOJA.find(item => item.id === payload.offerId);
      if (!offer) throw err('Oferta não encontrada.', 404);
      const currency = payload.currency, price = offer.precos[currency];
      if (!['ouro', 'ant'].includes(currency) || !Number.isSafeInteger(price) || price < 1) throw err('Moeda inválida para esta oferta.');
      if ((state.bens[currency] || 0) < price) throw err(`Você não tem ${currency === 'ouro' ? 'Ouro' : 'ANT'} suficiente.`, 409);
      if (offer.tipo === 'pocao') exigirEspaco(state, offer.itemId);
      if (offer.tipo === 'comandante') {
        state.colecaoComandantes ||= [state.comandante.n];
        if (!state.colecaoComandantes.includes(state.comandante.n)) state.colecaoComandantes.push(state.comandante.n);
        if (state.colecaoComandantes.includes(offer.comandanteN)) throw err('Você já possui este comandante na coleção.', 409);
      }
      state.bens[currency] -= price;
      if (offer.tipo === 'pocao') state.bens[offer.itemId] = (state.bens[offer.itemId] || 0) + 1;
      else if (offer.tipo === 'ouro') state.bens.ouro = (state.bens.ouro || 0) + offer.quantidade;
      else if (offer.tipo === 'diamante') state.bens.diamante = roundAsset((state.bens.diamante || 0) + offer.quantidade);
      else if (offer.tipo === 'gmc') state.bens.gmc = roundAsset((state.bens.gmc || 0) + offer.quantidade);
      else if (offer.tipo === 'comandante') state.colecaoComandantes.push(offer.comandanteN);
      else throw err('Tipo de oferta inválido.', 409);
      break;
    }
    case 'attack.send': {
      onlyKeys(payload, ['targetId', 'quantity', 'mode']); if (state.fase !== 'jogo' || !state.base || !state.comandante) throw err('Ataque indisponível.', 409);
      const bot = state.bots.find(x => x.id === payload.targetId);
      if (!bot || !['normal', 'eliminar'].includes(payload.mode)) throw err('Alvo ou modo inválido.');
      if (!Number.isInteger(payload.quantity) || payload.quantity < 1) throw err('Quantidade de soldados inválida.');
      const distance = R.distanciaLeguas(state.base, bot, MAP_RATIO), cost = R.energiaViagem(distance);
      const huntIds = new Set([...soldadosEmSobreviva(state), ...soldadosEmFazenda(state), ...(state.cacada?.ativo ? activeHuntSoldierIds(state) : [])]);
      const rosterIds = new Set(state.comandante.tropaIds || []);
      const eligible = state.soldados.filter(s => s.ativo && rosterIds.has(s.id) && s.vida > 0 && !huntIds.has(s.id) && s.energia >= cost).sort((a, b) => b.vida - a.vida);
      if (payload.quantity > eligible.length) throw err('Você não tem soldados suficientes com energia para essa distância.', 409);
      if (!R.podeAtacarHoje(state.ultimosAtaques, bot.id, now)) throw err('Você já atacou este senhor hoje.', 409);
      const soldiers = eligible.slice(0, payload.quantity), ids = new Set(soldiers.map(s => s.id));
      state.soldados = state.soldados.filter(s => !ids.has(s.id));
      soldiers.forEach(s => { s.energia -= cost; });
      const travelMs = R.tempoViagemSeg(distance, state.acelerar) * 1000;
      state.marchas.push({ id: state.seq++, alvoId: bot.id, alvoNome: bot.nome, modo: payload.mode, soldados: soldiers, saida: now, chegada: now + travelMs, voltaEm: now + travelMs * 2, estado: 'ida' });
      state.ultimosAtaques[bot.id] = R.diaLocal(now); break;
    }
    case 'map.farm.start': {
      onlyKeys(payload, ['mapIndex']);
      const mapIndex = payload.mapIndex;
      if (state.fase !== 'jogo' || !Number.isInteger(mapIndex) || mapIndex < 1 || mapIndex > R.MAPAS_LIBERADOS) throw err('Mapa indisponível.', 409);
      if (!R.podeFarmarMapa(mapIndex, state.material)) throw err('Esse mapa não é da sua profissão.', 409);
      const current = state.mapas.fazenda;
      if (current && !current.pausada && current.mapIndex !== mapIndex) throw err(`Você já está farmando o mapa ${current.mapIndex}. Encerre essa sessão antes de trocar.`, 409);
      if (current && !current.pausada && current.mapIndex === mapIndex) break;
      const ids = (state.comandante?.tropaIds || []).filter(id => state.soldados.some(s => s.id === id && s.ativo !== false && (s.vida || 0) > 0));
      if (!ids.length) throw err('Monte uma formação com ao menos um guerreiro ativo e com energia.', 409);
      const marchas = new Set((state.marchas || []).flatMap(m => (m.soldados || []).map(s => s.id)));
      const hunt = new Set(state.cacada?.ativo ? activeHuntSoldierIds(state) : []);
      const survival = soldadosEmSobreviva(state);
      if (ids.some(id => marchas.has(id) || hunt.has(id) || survival.has(id))) throw err('Um guerreiro da formação está ocupado em outra atividade.', 409);
      ensureMapProgress(state);
      state.mapas.fazenda = { mapIndex, soldierIds: ids, inicio: now, ultimoTick: now, pausada: false, motivo: null };
      state.mapas.progresso[mapIndex] ||= { onda: 1, monstrosMortos: 0, chefesMortos: 0, recompensas: {} };
      break;
    }
    case 'map.farm.stop': {
      onlyKeys(payload, []);
      if (state.fase !== 'jogo') throw err('Farm indisponível.', 409);
      state.mapas.fazenda = null;
      break;
    }
    case 'contracts.claim': {
      onlyKeys(payload, ['contractId']);
      if (state.fase !== 'jogo') throw err('Contratos indisponíveis.', 409);
      const contracts = ensureContracts(state, now), contract = R.CONTRATOS_DIARIOS.find(x => x.id === payload.contractId);
      if (!contract) throw err('Contrato não encontrado.', 404);
      if ((contracts.progresso[contract.id] || 0) < contract.objetivo) throw err('Conclua o objetivo antes de resgatar.', 409);
      if (contracts.resgatados.includes(contract.id)) throw err('Essa recompensa já foi resgatada hoje.', 409);
      creditIncome(state, 'gmc', contract.gmc);
      state.xpConta = (state.xpConta ?? 0) + R.XP_POR_CONTRATO;
      contracts.resgatados.push(contract.id);
      break;
    }
    case 'survival.open':
      onlyKeys(payload, []); if (state.fase !== 'jogo') throw err('Modo indisponível.', 409); ensureSurvival(state); break;
    case 'survival.new-stage': {
      onlyKeys(payload, []); if (state.fase !== 'jogo') throw err('Modo indisponível.', 409); ensureSurvival(state);
      const maps = state.sobreviva.etapa.mapas;
      if (!maps.every(m => m.estado === 'concluido')) throw err('Aguarde todas as lutas da etapa terminarem antes de abrir a próxima.', 409);
      state.sobreviva.etapa = makeNextStage(state.sobreviva.etapa.numero + 1); break;
    }
    case 'survival.start': {
      onlyKeys(payload, ['mapIndex', 'characterIds']); if (state.fase !== 'jogo' || !Array.isArray(payload.characterIds)) throw err('Inscrição inválida.'); ensureSurvival(state);
      const index = payload.mapIndex, map = state.sobreviva.etapa.mapas[index];
      if (!Number.isInteger(index) || !map || map.estado !== 'aberto') throw err('Este mapa não está disponível.', 409);
      const ids = [...new Set(payload.characterIds)];
      if (!ids.length || ids.length > P.sobrevivaMaxPersonagens || ids.length !== payload.characterIds.length) throw err('Escolha de guerreiros inválida.');
      if ((state.bens.gmc || 0) < P.sobrevivaCustoGmc) throw err('GMC insuficiente.', 409);
      const people = new Map(state.sobreviva.personagens.map(p => [p.id, p]));
      const soldiers = new Map(state.soldados.map(s => [s.id, s]));
      const busy = new Set([...(state.marchas || []).flatMap(m => (m.soldados || []).map(s => s.id)),
        ...(state.cacada?.ativo ? activeHuntSoldierIds(state) : []), ...soldadosEmFazenda(state), ...soldadosEmSobreviva(state)]);
      if (ids.some(id => {
        const person = people.get(id), soldier = soldiers.get(person?.soldierId);
        return !person || person.morto || person.vida <= 0 || !soldier || soldier.ativo === false || soldier.vida <= 0 || busy.has(soldier.id);
      })) throw err('Escolha cartas ativas, com energia e livres de outra atividade.', 409);
      state.bens.gmc -= P.sobrevivaCustoGmc; map.meusIds = ids; map.estado = 'cadastro'; map.cadastroFim = now + P.sobrevivaEntradaMs; break;
    }
    case 'survival.recharge': {
      onlyKeys(payload, ['characterId']); if (state.fase !== 'jogo') throw err('Modo indisponível.', 409); ensureSurvival(state);
      const person = state.sobreviva.personagens.find(p => p.id === payload.characterId);
      if (!person || person.morto || person.vida > 0 || person.recargas <= 0) throw err('Este guerreiro não pode ser recarregado.', 409);
      if (soldadosEmSobreviva(state).has(person.soldierId)) throw err('Aguarde o fim do combate antes de recarregar o guerreiro.', 409);
      const soldier = state.soldados.find(s => s.id === person.soldierId);
      if (!soldier) throw err('A carta deste guerreiro não está mais no inventário.', 409);
      person.recargas--; person.vida = R.energiaMaxGuerreiro(soldier); person.escudo = P.escudoMax;
      soldier.vida = person.vida; soldier.escudo = person.escudo; break;
    }
    case 'hunt.start': {
      onlyKeys(payload, ['soldierIds']); if (state.fase !== 'jogo' || !state.comandante) throw err('Caçada indisponível.', 409);
      if (state.cacada?.ativo) throw err('Já existe uma caçada ativa.', 409);
      const ids = [...new Set(Array.isArray(payload.soldierIds) ? payload.soldierIds : [])];
      if (!ids.length) throw err('Escolha ao menos um guerreiro de reserva pra Caçada.', 409);
      if (ids.length > P.cacadaMaxSoldados) throw err('No máximo ' + P.cacadaMaxSoldados + ' guerreiros por Caçada.', 409);
      // Guerreiros de reserva (dono, 22/12/2026): nunca os vinculados à formação do comandante,
      // nem os já ocupados numa marcha.
      const ocupados = soldadosOcupadosForaCacada(state);
      const porId = new Map(state.soldados.map(s => [s.id, s]));
      for (const id of ids) {
        const s = porId.get(id);
        if (!s || s.ativo === false || (s.vida || 0) <= 0) throw err('Guerreiro inválido ou sem energia.', 409);
        if (ocupados.has(id)) throw err('Guerreiros da formação do comandante ou em expedição não podem ir pra Caçada.', 409);
      }
      // A primeira onda começa junto da expedição; o ajuste faz a rotina normal do relógio do servidor
      // calcular a onda na próxima leitura, em vez de deixar 20 segundos de luta apenas cosmética.
      state.cacada = { ativo: true, classe: 1, soldadosIds: ids, soldadosEmCampoIds: [...ids], iniciada: now, ultimaOnda: now - P.cacadaOndaDuracaoMs, ondaIndex: 0,
        semente: randomBytes(4).readUInt32LE() & 0x7fffffff, monstrosMortos: 0, recompensa: 0, ultimaOndaInfo: null };
      state.cacada.ultimaOndaInfo = previewHuntWave(state, state.cacada);
      break;
    }
    // Repor guerreiros perdidos (dono, 22/12/2026: "se morreu 4, ele pode pôr mais 4, e assim vai").
    case 'hunt.repor': {
      onlyKeys(payload, ['soldierIds']);
      const hunt = state.cacada;
      if (state.fase !== 'jogo' || !hunt?.ativo) throw err('Não há caçada ativa.', 409);
      const jaDentro = new Set(hunt.soldadosIds || []);
      const ids = [...new Set(Array.isArray(payload.soldierIds) ? payload.soldierIds : [])].filter(id => !jaDentro.has(id));
      if (!ids.length) throw err('Nenhum guerreiro novo pra repor.', 409);
      // O teto vale pros guerreiros VIVOS agora (dono, 22/12/2026: "se morreu 4, pode pôr mais 4") — os
      // que já morreram nesta Caçada continuam em soldadosIds só pro histórico, sem ocupar vaga.
      if (liveHuntSoldiers(state, hunt).length + ids.length > P.cacadaMaxSoldados) throw err('No máximo ' + P.cacadaMaxSoldados + ' guerreiros vivos por Caçada.', 409);
      const ocupados = soldadosOcupadosForaCacada(state);
      const porId = new Map(state.soldados.map(s => [s.id, s]));
      for (const id of ids) {
        const s = porId.get(id);
        if (!s || s.ativo === false || (s.vida || 0) <= 0) throw err('Guerreiro inválido ou sem energia.', 409);
        if (ocupados.has(id)) throw err('Guerreiros da formação do comandante ou em expedição não podem ir pra Caçada.', 409);
      }
      const emCampo = activeHuntSoldierIds(state, hunt);
      hunt.soldadosIds.push(...ids);
      hunt.soldadosEmCampoIds = [...emCampo, ...ids];
      hunt.pausada = false; // repôs guerreiros ainda há alguém vivo: a expedição segue
      hunt.ultimaOndaInfo = previewHuntWave(state, hunt);
      break;
    }
    case 'hunt.use-item': {
      onlyKeys(payload, ['item']);
      const hunt = state.cacada;
      if (state.fase !== 'jogo' || !hunt?.ativo) throw err('O comandante não está numa Caçada ativa.', 409);
      if (payload.item !== 'cura') throw err('Item de Caçada inválido.');
      // Cura o guerreiro vivo mais ferido da Caçada (dono, 22/12/2026: vida própria por guerreiro,
      // igual à cura normal de qualquer soldado — mesmo valor, P.curaVida).
      const ferido = liveHuntSoldiers(state, hunt).filter(s => s.vida < R.energiaMaxGuerreiro(s)).sort((a, b) => a.vida - b.vida)[0];
      if ((state.bens.cura || 0) < 1 || !ferido) throw err('Cura ou vida insuficiente.', 409);
      state.bens.cura--;
      ferido.vida = Math.min(R.energiaMaxGuerreiro(ferido), ferido.vida + P.curaVida);
      hunt.ultimaOndaInfo = previewHuntWave(state, hunt);
      break;
    }
    case 'hunt.recall':
      onlyKeys(payload, []); if (!state.cacada?.ativo) throw err('Não há caçada ativa.', 409);
      endHunt(state, state.cacada.pausada ? 'Guerreiros sem energia — expedição encerrada' : 'Caçada interrompida', now); break;
    case 'test.grant':
      onlyKeys(payload, []); if (!testMode || state.fase !== 'jogo') throw err('Ação de teste indisponível.', 403);
      creditIncome(state, 'gmc', 100); creditIncome(state, 'ouro', 1000); break;
    case 'workshop.craft': {
      onlyKeys(payload, ['productId', 'quantity']); if (state.fase !== 'jogo') throw err('Oficina indisponível.', 409);
      const produto = typeof payload.productId === 'string' && Object.hasOwn(R.PRODUTOS, payload.productId) ? R.PRODUTOS[payload.productId] : null;
      if (!produto || produto.material !== state.material) throw err('Sua oficina não faz esse item.');
      const n = payload.quantity; if (!Number.isSafeInteger(n) || n < 1 || n > R.OFICINA_MAXIMO) throw err('Quantidade inválida.');
      const bruto = R.BRUTOS[state.material], custo = R.CUSTO_OFICINA[produto.id] * n;
      if ((state.bens[bruto.id] || 0) < custo) throw err(`Você não tem ${bruto.nome} suficiente.`, 409);
      state.bens[bruto.id] = roundAsset(state.bens[bruto.id] - custo); // gasta antes de conferir: pode liberar o espaço do bruto
      exigirEspaco(state, produto.id);
      state.bens[produto.id] = roundAsset((state.bens[produto.id] || 0) + n); // o bruto já pagou os 20% do baú ao ser farmado
      break;
    }
    case 'inventory.upgrade': {
      onlyKeys(payload, ['espacos']); if (state.fase !== 'jogo') throw err('Inventário indisponível.', 409);
      const espacos = R.espacosInventario(state), custo = R.custoEspacos(espacos);
      if (!custo) throw err('Sua bolsa já está no tamanho máximo.', 409);
      if (payload.espacos !== espacos) throw err('O preço mudou. Confira de novo antes de comprar.', 409);
      if ((state.bens.ouro || 0) < custo.ouro || (state.bens.diamante || 0) < custo.diamante) throw err('Ouro ou diamante insuficiente.', 409);
      state.bens.ouro = roundAsset(state.bens.ouro - custo.ouro); state.bens.diamante = roundAsset(state.bens.diamante - custo.diamante);
      state.inventario = { ...(state.inventario || {}), espacos: espacos + R.INVENTARIO.espacosPorCompra };
      break;
    }
    case 'test.diamond':
      onlyKeys(payload, []); if (!testMode || state.fase !== 'jogo') throw err('Ação de teste indisponível.', 403);
      creditIncome(state, 'diamante', 100); break;
    case 'test.ant':
      onlyKeys(payload, []); if (!testMode || state.fase !== 'jogo') throw err('Ação de teste indisponível.', 403);
      creditIncome(state, 'ant', 100); break;
    case 'test.deposit':
      onlyKeys(payload, []); if (!testMode || state.fase !== 'jogo') throw err('Depósito simulado indisponível.', 403);
      creditIncome(state, 'usd', 100); break;
    case 'test.speed':
      onlyKeys(payload, []); if (!testMode || state.fase !== 'jogo') throw err('Ação de teste indisponível.', 403);
      state.acelerar = state.acelerar > 1 ? 1 : 10; break;
    case 'test.incoming-attack':
      onlyKeys(payload, []); if (!testMode || state.fase !== 'jogo') throw err('Ação de teste indisponível.', 403); simulateIncomingAttack(state, now); break;
    case 'test.supplies':
      onlyKeys(payload, []); if (!testMode || state.fase !== 'jogo') throw err('Ação de teste indisponível.', 403);
      creditIncome(state, 'pao', 20); creditIncome(state, 'cura', 20); break;
    case 'test.reset':
      onlyKeys(payload, []); if (!testMode) throw err('Ação de teste indisponível.', 403);
      return createInitialIdleWarState(now);
    default: throw err('Ação do Idle War desconhecida.', 404);
  }
  normalizeSoldiers(state);
  normalizeCommanderRoster(state);
  // Resincroniza a vida máxima/atual do comandante já com a formação final desta ação
  // (não só com a formação de ANTES dela), para que trocar soldados na formação nunca
  // fique "um passo atrasado" em relação ao máximo real.
  normalizeCommanderLife(state);
  return state;
}

export async function migrateIdleWarState(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS idlewar_game_state (
    player_id text PRIMARY KEY REFERENCES idlewar_players(id) ON DELETE CASCADE,
    state jsonb NOT NULL,
    revision bigint NOT NULL DEFAULT 1,
    last_tick_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS idlewar_action_receipts (
    player_id text NOT NULL REFERENCES idlewar_players(id) ON DELETE CASCADE,
    request_id text NOT NULL,
    action text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(player_id, request_id)
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS idlewar_market_listings (
    id text PRIMARY KEY,
    seller_id text NOT NULL REFERENCES idlewar_players(id),
    product_id text NOT NULL,
    quantity integer NOT NULL CHECK (quantity > 0),
    unit_price bigint NOT NULL CHECK (unit_price > 0),
    currency text NOT NULL CHECK (currency IN ('ouro','ant')),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','sold','cancelled')),
    buyer_id text REFERENCES idlewar_players(id),
    sale_total bigint,
    fee_amount bigint,
    created_at timestamptz NOT NULL DEFAULT now(),
    sold_at timestamptz
  )`);
  await pool.query("CREATE INDEX IF NOT EXISTS idlewar_market_active_idx ON idlewar_market_listings(status,created_at DESC)");
  await pool.query('CREATE INDEX IF NOT EXISTS idlewar_market_seller_idx ON idlewar_market_listings(seller_id,created_at DESC)');
  await pool.query('CREATE INDEX IF NOT EXISTS idlewar_action_receipts_created_idx ON idlewar_action_receipts(created_at)');
}
export async function lockOrCreateState(client, playerId, now) {
  await client.query('INSERT INTO idlewar_game_state(player_id,state,last_tick_at) VALUES($1,$2::jsonb,to_timestamp($3/1000.0)) ON CONFLICT(player_id) DO NOTHING', [playerId, JSON.stringify(createInitialIdleWarState(now)), now]);
  const { rows } = await client.query('SELECT state,revision,last_tick_at FROM idlewar_game_state WHERE player_id=$1 FOR UPDATE', [playerId]);
  if (!rows[0]) throw err('Não foi possível abrir o progresso do jogo.', 500);
  return rows[0];
}
export async function saveState(client, playerId, state, previousRevision, now) {
  const { rows } = await client.query(`UPDATE idlewar_game_state SET state=$2::jsonb, revision=$3, last_tick_at=to_timestamp($4/1000.0), updated_at=clock_timestamp()
    WHERE player_id=$1 RETURNING revision`, [playerId, JSON.stringify(state), String(BigInt(previousRevision) + 1n), now]);
  return String(rows[0]?.revision || previousRevision);
}
function marketProduct(productId) {
  if (typeof productId !== 'string' || !Object.hasOwn(R.ITENS_MERCADO, productId)) throw err('Produto inválido para anunciar.');
  return R.ITENS_MERCADO[productId];
}
export async function listIdleWarMarket(pool, playerId) {
  const { rows } = await pool.query(`SELECT l.id,l.seller_id,p.nickname AS seller_name,l.buyer_id,b.nickname AS buyer_name,l.product_id,l.quantity,l.unit_price,l.currency,l.status,l.created_at,l.sold_at,l.sale_total,l.fee_amount
    FROM idlewar_market_listings l JOIN idlewar_players p ON p.id=l.seller_id LEFT JOIN idlewar_players b ON b.id=l.buyer_id
    WHERE l.status='active' OR l.seller_id=$1 OR l.buyer_id=$1
    ORDER BY CASE WHEN l.status='active' THEN 0 ELSE 1 END,l.created_at DESC`, [playerId]);
  return { listings: rows.map(row => ({ id: row.id, sellerId: row.seller_id, sellerName: row.seller_name,
    productId: row.product_id, quantity: Number(row.quantity), unitPrice: Number(row.unit_price), currency: row.currency,
    totalPrice: Number(row.quantity) * Number(row.unit_price), status: row.status, buyerName: row.buyer_name || null,
    saleTotal: row.sale_total == null ? null : Number(row.sale_total), feeAmount: row.fee_amount == null ? null : Number(row.fee_amount),
    createdAt: new Date(row.created_at).getTime(), soldAt: row.sold_at ? new Date(row.sold_at).getTime() : null, mine: row.seller_id === playerId, bought: row.buyer_id === playerId })) };
}
async function marketReceipt(client, playerId, requestId, action) {
  const { rows } = await client.query('SELECT action FROM idlewar_action_receipts WHERE player_id=$1 AND request_id=$2', [playerId, requestId]);
  if (rows[0] && rows[0].action !== action) throw err('O identificador da ação já foi usado para outro comando.', 409);
  return rows.length > 0;
}
async function saveMarketReceipt(client, playerId, requestId, action) {
  await client.query('INSERT INTO idlewar_action_receipts(player_id,request_id,action) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [playerId, requestId, action]);
}
async function runMarketAction(pool, playerId, request, now) {
  const { requestId, action, payload = {} } = request;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (action === 'market.post' || action === 'market.cancel') {
      const row = await lockOrCreateState(client, playerId, now);
      const state = advanceIdleWarState(row.state, now);
      const duplicate = await marketReceipt(client, playerId, requestId, action);
      if (!duplicate) {
        if (state.fase !== 'jogo') throw err('Entre no jogo antes de usar o Mercado.', 409);
        if (action === 'market.post') {
          onlyKeys(payload, ['productId', 'quantity', 'unitPrice', 'currency']);
          const product = marketProduct(payload.productId);
          if (!['ouro','ant'].includes(payload.currency)) throw err('Escolha Ouro ou ANT para o anúncio.');
          if (!product.moedas.includes(payload.currency)) throw err(`${product.nome} só pode ser vendido por ANT.`);
          if (!Number.isSafeInteger(payload.quantity) || payload.quantity < 1 || payload.quantity > 1_000_000
            || !Number.isSafeInteger(payload.unitPrice) || payload.unitPrice < 1 || payload.unitPrice > 1_000_000_000) {
            throw err('Informe uma quantidade e um preço válidos.');
          }
          if ((state.bens[payload.productId] || 0) < payload.quantity) throw err('Você não tem essa quantidade disponível no inventário.', 409);
          state.bens[payload.productId] -= payload.quantity;
          await client.query(`INSERT INTO idlewar_market_listings(id,seller_id,product_id,quantity,unit_price,currency,status,created_at)
            VALUES($1,$2,$3,$4,$5,$6,'active',to_timestamp($7/1000.0))`, [randomUUID(), playerId, payload.productId, payload.quantity, payload.unitPrice, payload.currency, now]);
        } else {
          onlyKeys(payload, ['listingId']);
          if (typeof payload.listingId !== 'string' || payload.listingId.length > 64) throw err('Anúncio inválido.');
          const { rows } = await client.query('SELECT id,product_id,quantity,status FROM idlewar_market_listings WHERE id=$1 AND seller_id=$2 FOR UPDATE', [payload.listingId, playerId]);
          const listing = rows[0];
          if (!listing) throw err('Anúncio não encontrado.', 404);
          if (listing.status !== 'active') throw err('Este anúncio já foi encerrado.', 409);
          exigirEspaco(state, listing.product_id, 'antes de cancelar o anúncio.');
          state.bens[listing.product_id] = (state.bens[listing.product_id] || 0) + Number(listing.quantity);
          await client.query("UPDATE idlewar_market_listings SET status='cancelled' WHERE id=$1", [listing.id]);
        }
        await saveMarketReceipt(client, playerId, requestId, action);
      }
      const revision = await saveState(client, playerId, state, row.revision, now);
      await client.query("DELETE FROM idlewar_action_receipts WHERE player_id=$1 AND created_at < clock_timestamp()-interval '30 days'", [playerId]);
      await client.query('COMMIT');
      return { state, revision, duplicate };
    }
    if (action !== 'market.buy') throw err('Ação de Mercado desconhecida.', 404);
    onlyKeys(payload, ['listingId']);
    if (typeof payload.listingId !== 'string' || payload.listingId.length > 64) throw err('Anúncio inválido.');
    const { rows: initialRows } = await client.query('SELECT seller_id FROM idlewar_market_listings WHERE id=$1', [payload.listingId]);
    const sellerId = initialRows[0]?.seller_id;
    if (!sellerId) throw err('Anúncio não encontrado.', 404);
    if (sellerId === playerId) throw err('Você não pode comprar o próprio anúncio.', 409);
    const ids = [playerId, sellerId].sort();
    for (const id of ids) await client.query('INSERT INTO idlewar_game_state(player_id,state,last_tick_at) VALUES($1,$2::jsonb,to_timestamp($3/1000.0)) ON CONFLICT(player_id) DO NOTHING', [id, JSON.stringify(createInitialIdleWarState(now)), now]);
    const { rows: stateRows } = await client.query('SELECT player_id,state,revision,last_tick_at FROM idlewar_game_state WHERE player_id=ANY($1::text[]) ORDER BY player_id FOR UPDATE', [ids]);
    const buyerRow = stateRows.find(row => row.player_id === playerId), sellerRow = stateRows.find(row => row.player_id === sellerId);
    if (!buyerRow || !sellerRow) throw err('Não foi possível carregar os dois senhores.', 500);
    const duplicate = await marketReceipt(client, playerId, requestId, action);
    const buyer = advanceIdleWarState(buyerRow.state, now), seller = advanceIdleWarState(sellerRow.state, now);
    if (!duplicate) {
      if (buyer.fase !== 'jogo' || seller.fase !== 'jogo') throw err('O Mercado está disponível apenas para senhores que já entraram no jogo.', 409);
      const { rows } = await client.query('SELECT id,seller_id,product_id,quantity,unit_price,currency,status FROM idlewar_market_listings WHERE id=$1 FOR UPDATE', [payload.listingId]);
      const listing = rows[0];
      if (!listing || listing.seller_id !== sellerId) throw err('Anúncio não encontrado.', 404);
      if (listing.status !== 'active') throw err('Este anúncio já foi comprado ou cancelado.', 409);
      const product = marketProduct(listing.product_id), quantity = Number(listing.quantity), currency = listing.currency, gross = quantity * Number(listing.unit_price);
      if (!['ouro','ant'].includes(currency)) throw err('A moeda deste anúncio é inválida.', 409);
      if (!Number.isSafeInteger(gross) || gross < 1) throw err('O preço deste anúncio é inválido.', 409);
      if ((buyer.bens[currency] || 0) < gross) throw err(`Você não tem ${currency === 'ouro' ? 'Ouro' : 'ANT'} suficiente.`, 409);
      exigirEspaco(buyer, product.id, 'antes de comprar.');
      const fee = Math.floor(gross * MERCADO_TAXA), net = gross - fee;
      buyer.bens[currency] -= gross;
      buyer.bens[product.id] = (buyer.bens[product.id] || 0) + quantity;
      seller.bens[currency] = (seller.bens[currency] || 0) + net;
      await client.query("UPDATE idlewar_market_listings SET status='sold',buyer_id=$2,sold_at=to_timestamp($3/1000.0),sale_total=$4,fee_amount=$5 WHERE id=$1", [listing.id, playerId, now, gross, fee]);
      await saveMarketReceipt(client, playerId, requestId, action);
    }
    const revision = await saveState(client, playerId, buyer, buyerRow.revision, now);
    await saveState(client, sellerId, seller, sellerRow.revision, now);
    await client.query("DELETE FROM idlewar_action_receipts WHERE player_id=$1 AND created_at < clock_timestamp()-interval '30 days'", [playerId]);
    await client.query('COMMIT');
    return { state: buyer, revision, duplicate };
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}
export async function readIdleWarState(pool, playerId, now = Date.now()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const row = await lockOrCreateState(client, playerId, now);
    const lastTick = new Date(row.last_tick_at).getTime();
    let state = row.state;
    let revision = String(row.revision);
    if (now - lastTick >= 1000) {
      state = advanceIdleWarState(state, now);
      revision = await saveState(client, playerId, state, row.revision, now);
    } else {
      const soldiersChanged = normalizeSoldiers(state);
      const rosterChanged = normalizeCommanderRoster(state);
      const healthChanged = normalizeCommanderLife(state);
      const commandersChanged = normalizeCommanderCollection(state);
      const historyChanged = completarHistoricoCacadaAntigo(state);
      if (soldiersChanged || rosterChanged || healthChanged || commandersChanged || historyChanged) revision = await saveState(client, playerId, state, row.revision, now);
    }
    await client.query('COMMIT');
    return { state, revision };
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}
export async function runIdleWarAction(pool, playerId, { requestId, action, payload = {} }, { testMode = false, now = Date.now() } = {}) {
  if (typeof requestId !== 'string' || !/^[0-9a-f-]{32,36}$/i.test(requestId)) throw err('Identificador de ação inválido.');
  if (typeof action !== 'string' || action.length > 48) throw err('Ação inválida.');
  if (action === 'attack.pvp') {
    const isTestBot = typeof payload?.targetId === 'string' && payload.targetId.startsWith(`test-bot:${playerId}:`);
    return isTestBot ? runPvPTestBotAction(pool, playerId, { requestId, action, payload }, now, testMode)
      : runPvPAttackAction(pool, playerId, { requestId, action, payload }, now);
  }
  if (action === 'market.post' || action === 'market.cancel' || action === 'market.buy') {
    return runMarketAction(pool, playerId, { requestId, action, payload }, now);
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const row = await lockOrCreateState(client, playerId, now);
    let state = advanceIdleWarState(row.state, now);
    const { rows: receipts } = await client.query('SELECT action FROM idlewar_action_receipts WHERE player_id=$1 AND request_id=$2', [playerId, requestId]);
    if (receipts[0] && receipts[0].action !== action) throw err('O identificador da ação já foi usado para outro comando.', 409);
    if (!receipts.length) {
      if (action === 'base.place') await assertSpotFreeOfRealPlayers(client, playerId, payload);
      state = applyIdleWarAction(state, action, payload, now, { testMode });
      await client.query('INSERT INTO idlewar_action_receipts(player_id,request_id,action) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [playerId, requestId, action]);
    }
    const revision = await saveState(client, playerId, state, row.revision, now);
    await client.query("DELETE FROM idlewar_action_receipts WHERE player_id=$1 AND created_at < clock_timestamp()-interval '30 days'", [playerId]);
    await client.query('COMMIT');
    return { state, revision, duplicate: receipts.length > 0 };
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}
