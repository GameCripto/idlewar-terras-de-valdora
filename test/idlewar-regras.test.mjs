import test from 'node:test';
import assert from 'node:assert/strict';
import { batalhar, dueloComandantes, calcularSaque, energiaViagem, tempoViagemSeg, distanciaLeguas, podeAtacarHoje, diaLocal, rngSemente, PROVISORIO, MATERIAIS, PRODUTOS,
  sobrevivaNomesEtapa, SOBREVIVA_MAPAS_ETAPA_1, sobrevivaCriarBots, sobrevivaBatalha, sobrevivaVencedor,
  invocarMercenario, MERC_RARIDADES, MERC_CHANCE, MERC_BONUS, RARIDADES, CAPACIDADE_INVENTARIO_CARTAS,
  CAPACIDADE_COMANDANTE_POR_NIVEL, capacidadeComandantePorNivel, statsMercenario, statsComandante,
  indiceHabilidadeMercenario, habilidadeMercenario } from '../monstrinhos/regras.js';

const tropa = (n, vida = 100) => Array.from({ length: n }, () => ({ vida }));

test('atributos do comandante são a soma simples dos guerreiros da formação e dos equipamentos', () => {
  const soldados = [{ id: 's1', raridade: 'Comum', bonus: 0 }, { id: 's2', raridade: 'Comum', bonus: 0 }];
  const individuais = soldados.map(statsMercenario);
  const total = statsComandante(soldados, { luva: { atributos: { ataque: 7, sorte: 5 } } });
  for (const atributo of ['ataque', 'defesa', 'vida', 'critico', 'bonus', 'sorte', 'resistencia']) {
    const equipamento = atributo === 'ataque' ? 7 : atributo === 'sorte' ? 5 : 0;
    assert.equal(total[atributo], individuais.reduce((sum, stats) => sum + stats[atributo], 0) + equipamento, atributo);
  }
});

test('habilidades do guerreiro são estáveis por carta e alteram atributos ou combate', () => {
  const porHabilidade = new Map();
  for (let i = 1; i < 1000 && porHabilidade.size < 8; i++) {
    const card = { id: 's' + i, raridade: 'Comum', bonus: 0 };
    porHabilidade.set(indiceHabilidadeMercenario(card), card);
  }
  assert.equal(porHabilidade.size, 8);
  const guarda = statsMercenario(porHabilidade.get(2));
  const grito = statsMercenario(porHabilidade.get(3));
  const veia = statsMercenario(porHabilidade.get(4));
  const sortudo = statsMercenario(porHabilidade.get(6));
  assert.equal(guarda.defesa, 45);
  assert.equal(grito.bonus, 13);
  assert.equal(veia.resistencia, 20);
  assert.equal(sortudo.sorte, 30);
  assert.equal(habilidadeMercenario(porHabilidade.get(7))[0], 'Investida');
  const vigor = { vida: 50, vidaMax: 100, ataque: 1, habilidade: 5 };
  const alvo = { vida: 500, vidaMax: 500, ataque: 1 };
  const luta = sobrevivaBatalha([{ id: 'eu', personagens: [vigor] }, { id: 'alvo', personagens: [alvo] }], () => .5, { rodadas: 1 });
  assert.ok(luta.estadoFinal.find(x => x.id === 'eu').vivos[0].vida > 50, 'Vigor cura ao fim da rodada');
});

test('inventário comporta 80 cartas e capacidade por raridade cresce de 10 até 50', () => {
  assert.deepEqual(CAPACIDADE_COMANDANTE_POR_NIVEL, [10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50]);
  assert.equal(CAPACIDADE_COMANDANTE_POR_NIVEL.length, RARIDADES.length);
  assert.equal(CAPACIDADE_INVENTARIO_CARTAS, 80);
  assert.equal(capacidadeComandantePorNivel(-1), 10);
  assert.equal(capacidadeComandantePorNivel(10), 50);
  assert.equal(capacidadeComandantePorNivel(99), 50);
});

test('saque leva 30% de tudo, arredondando para baixo', () => {
  assert.deepEqual(calcularSaque({ gmc: 100, ouro: 55, tabua: 3, pao: 0 }), { gmc: 30, ouro: 16 });
});

test('energia da viagem aumenta com a distância e tem mínimo', () => {
  assert.equal(energiaViagem(0), PROVISORIO.energiaMinima);
  assert.ok(energiaViagem(80) > energiaViagem(20));
});

test('tempo de viagem cresce com a distância', () => {
  const perto = distanciaLeguas({ x: .1, y: .1 }, { x: .2, y: .1 }, 16 / 9);
  const longe = distanciaLeguas({ x: .1, y: .1 }, { x: .9, y: .9 }, 16 / 9);
  assert.ok(tempoViagemSeg(longe) > tempoViagemSeg(perto));
});

test('só 1 ataque por dia contra o mesmo jogador', () => {
  const agora = Date.now(), ult = {};
  assert.equal(podeAtacarHoje(ult, 'b1', agora), true);
  ult.b1 = diaLocal(agora);
  assert.equal(podeAtacarHoje(ult, 'b1', agora), false);
  assert.equal(podeAtacarHoje(ult, 'b2', agora), true);
  assert.equal(podeAtacarHoje(ult, 'b1', agora + 86400000), true);
});

test('ataque normal: tropa muito maior vence; quem perde só perde soldados', () => {
  const r = batalhar(tropa(40), tropa(5), { rng: rngSemente(1) });
  assert.equal(r.venceu, true);
  assert.equal(r.eliminado, false);
  const r2 = batalhar(tropa(5), tropa(40), { rng: rngSemente(2) });
  assert.equal(r2.venceu, false);
});

test('ataque normal tem limite de rodadas', () => {
  const r = batalhar(tropa(200), tropa(200), { rng: rngSemente(3) });
  assert.ok(r.rodadas.length <= PROVISORIO.rodadasAtaqueNormal);
});

test('ataque para eliminar vai até uma tropa acabar; só elimina se a tropa do defensor acabar', () => {
  const r = batalhar(tropa(30), tropa(10), { modo: 'eliminar', rng: rngSemente(4) });
  assert.equal(r.venceu, true);
  assert.equal(r.eliminado, true);
  assert.equal(r.sobreviventesD.length, 0);
  const r2 = batalhar(tropa(10), tropa(30), { modo: 'eliminar', rng: rngSemente(5) });
  assert.equal(r2.eliminado, false);
  assert.equal(r2.sobreviventesA.length, 0);
});

test('defensor sem soldados: ataque para eliminar elimina', () => {
  const r = batalhar(tropa(3), [], { modo: 'eliminar' });
  assert.equal(r.eliminado, true);
});

test('soldado eliminado sai dos sobreviventes e sobrevivente volta com menos vida', () => {
  const r = batalhar(tropa(20), tropa(15), { rng: rngSemente(6) });
  assert.equal(r.sobreviventesA.length, 20 - r.mortosA);
  assert.ok(r.sobreviventesA.every(s => s.vida > 0 && s.vida <= PROVISORIO.vidaMax));
});

test('bônus do comandante deixa a tropa mais forte', () => {
  let semBonus = 0, comBonus = 0;
  for (let s = 0; s < 40; s++) {
    if (batalhar(tropa(20), tropa(20), { rng: rngSemente(100 + s) }).venceu) semBonus++;
    if (batalhar(tropa(20), tropa(20), { bonusA: .5, rng: rngSemente(100 + s) }).venceu) comBonus++;
  }
  assert.ok(comBonus > semBonus);
});

test('duelo PvP usa os atributos agregados de ataque, defesa e vida dos comandantes', () => {
  const atacante = { ataque: 120, defesa: 20, vida: 180, critico: 10, bonus: 10, sorte: 10, resistencia: 10 };
  const defensor = { ataque: 20, defesa: 0, vida: 30, critico: 10, bonus: 10, sorte: 10, resistencia: 10 };
  const duelo = dueloComandantes(atacante, defensor, atacante.vida, defensor.vida, 0.1, 0.1, rngSemente(901));
  assert.equal(duelo.venceuA, true);
  assert.ok(duelo.vidaRestanteA > 0);
  assert.equal(duelo.vidaRestanteD, 0);
  assert.ok(duelo.log.length > 0);
});

test('6 opções de material, e todo produto pertence a um material', () => {
  assert.deepEqual(MATERIAIS.map(m => m.id), ['madeira', 'pedra', 'ferro', 'tecido', 'couro', 'diversos']);
  assert.ok(PRODUTOS.pao && PRODUTOS.cura);
  for (const p of Object.values(PRODUTOS)) assert.ok(MATERIAIS.some(m => m.id === p.material));
});

test('Sobreviva e ganhe: etapa 1 usa os 5 nomes fixos aprovados pelo dono, nessa ordem', () => {
  assert.deepEqual(sobrevivaNomesEtapa(1, rngSemente(1)), SOBREVIVA_MAPAS_ETAPA_1);
  assert.equal(SOBREVIVA_MAPAS_ETAPA_1.length, PROVISORIO.sobrevivaMapasPorEtapa);
});

test('Sobreviva e ganhe: etapas seguintes sorteiam 5 nomes novos do banco, sem repetir dentro da mesma etapa', () => {
  const nomes = sobrevivaNomesEtapa(2, rngSemente(2));
  assert.equal(nomes.length, 5);
  assert.equal(new Set(nomes).size, 5);
  for (const n of nomes) assert.ok(!SOBREVIVA_MAPAS_ETAPA_1.includes(n));
});

test('Sobreviva e ganhe: bots preenchem até 10 personagens cada, com vida provisória e bônus de dano', () => {
  const bots = sobrevivaCriarBots(4, rngSemente(1));
  assert.equal(bots.length, 4);
  for (const b of bots) {
    assert.ok(b.personagens.length >= 1 && b.personagens.length <= PROVISORIO.sobrevivaMaxPersonagens);
    for (const p of b.personagens) assert.ok(p.vida > 0 && p.vida <= PROVISORIO.sobrevivaVidaMax);
    assert.ok(b.bonus >= PROVISORIO.sobrevivaBotBonusMin && b.bonus <= PROVISORIO.sobrevivaBotBonusMax);
  }
});

test('Sobreviva e ganhe: bots batem mais forte que um jogador real (nunca igual, nunca mais fraco)', () => {
  let venceuBotMaisVezes = 0;
  for (let s = 0; s < 30; s++) {
    const rng = rngSemente(200 + s);
    const bots = sobrevivaCriarBots(1, rng);
    const jogadores = [
      { id: 'eu', nome: 'Você', personagens: Array.from({ length: 6 }, () => ({ vida: 100 })) },
      { id: bots[0].id, nome: bots[0].nome, bonus: bots[0].bonus, personagens: Array.from({ length: 6 }, () => ({ vida: 100 })) },
    ];
    const r = sobrevivaBatalha(jogadores, rng);
    if (r.sobreviventes[bots[0].id] >= r.sobreviventes.eu) venceuBotMaisVezes++;
  }
  assert.ok(venceuBotMaisVezes > 15); // com o mesmo tamanho de tropa, o bônus deve fazer o bot sobrar igual ou melhor na maioria das vezes
});

test('Sobreviva e ganhe: tropa muito maior sobra com mais sobreviventes e vence sem precisar de desempate', () => {
  const jogadores = [
    { id: 'eu', nome: 'Você', personagens: Array.from({ length: 10 }, () => ({ vida: 100 })) },
    { id: 'b1', nome: 'Bot 1', personagens: Array.from({ length: 2 }, () => ({ vida: 100 })) },
    { id: 'b2', nome: 'Bot 2', personagens: Array.from({ length: 2 }, () => ({ vida: 100 })) },
  ];
  const r = sobrevivaBatalha(jogadores, rngSemente(7));
  const v = sobrevivaVencedor(r, rngSemente(7));
  assert.equal(v.vencedorId, 'eu');
  assert.equal(v.desempate, null);
});

test('Sobreviva e ganhe: empate nos sobreviventes decide no duelo dos 2 com mais vida', () => {
  const jogadores = [
    { id: 'a', nome: 'A', personagens: [{ vida: 100 }, { vida: 100 }] },
    { id: 'b', nome: 'B', personagens: [{ vida: 100 }, { vida: 100 }] },
  ];
  // simula um resultado já empatado (2 sobreviventes cada) para testar só o desempate
  const resultado = { estadoFinal: [{ id: 'a', nome: 'A', vivos: [{ vida: 80 }, { vida: 60 }] }, { id: 'b', nome: 'B', vivos: [{ vida: 10 }, { vida: 5 }] }],
    sobreviventes: { a: 2, b: 2 } };
  const v = sobrevivaVencedor(resultado, rngSemente(9));
  assert.equal(v.desempate.aId, 'a'); // A tem mais vida somada, então é quem ataca no desempate
  assert.equal(v.vencedorId, 'a'); // e com folga de vida, deve vencer o duelo
  void jogadores;
});

test('Loja → Invocar: as 6 chances somam 100% e seguem a ordem Comum..Mítico', () => {
  const soma = MERC_RARIDADES.reduce((t, n) => t + MERC_CHANCE[n], 0);
  assert.ok(Math.abs(soma - 100) < 0.001);
  assert.deepEqual(MERC_RARIDADES, ['Comum', 'Incomum', 'Raro', 'Épico', 'Lendário', 'Mítico']);
  for (let i = 1; i < MERC_RARIDADES.length; i++) assert.ok(MERC_BONUS[MERC_RARIDADES[i]] > MERC_BONUS[MERC_RARIDADES[i - 1]]);
});

test('Loja → Invocar: sem pity, a distribuição em muitas invocações bate com a chance de cada raridade', () => {
  const rng = rngSemente(123), pity = {}, contagem = {};
  const N = 20000;
  for (let i = 0; i < N; i++) { const { raridade } = invocarMercenario(rng, pity); contagem[raridade] = (contagem[raridade] || 0) + 1; }
  for (const nome of MERC_RARIDADES) {
    const esperado = MERC_CHANCE[nome] / 100 * N;
    const obtido = contagem[nome] || 0;
    // tolerância generosa: raridades raras têm poucas amostras, e o pity empurra um pouco pra cima
    assert.ok(Math.abs(obtido - esperado) < Math.max(40, esperado * 0.5), `${nome}: esperado ~${esperado}, obtido ${obtido}`);
  }
});

test('Loja → Invocar: garantido força a raridade quando o contador bate o limite da Bíblia', () => {
  const rngNuncaAcerta = () => 0.999; // nunca sorteia nada melhor que Comum sozinho
  const pity = {};
  let ultimaIncomum = -1;
  for (let i = 1; i <= PROVISORIO.invocarPity.incomum; i++) {
    const { raridade } = invocarMercenario(rngNuncaAcerta, pity);
    if (raridade !== 'Comum') ultimaIncomum = i;
  }
  assert.equal(ultimaIncomum, PROVISORIO.invocarPity.incomum); // a invocação nº 15 é garantida Incomum ou melhor
});

test('Loja → Invocar: ao garantir uma raridade, zera o contador dela (não acumula direto pra próxima)', () => {
  const rngNuncaAcerta = () => 0.999;
  const pity = {};
  for (let i = 1; i <= PROVISORIO.invocarPity.incomum; i++) invocarMercenario(rngNuncaAcerta, pity);
  assert.equal(pity.incomum, 0);
});

test('PvP: golpe duplo fatal respeita a fração necessária, inclusive escudo e replay', () => {
  const forte = { ataque: 200, defesa: 20 }, fraco = { ataque: 150, defesa: 0 };
  for (const inverter of [false, true]) {
    const [a,d] = inverter ? [fraco, forte] : [forte, fraco];
    const r = dueloComandantes(a,d,100,100,0,0,()=>0.5);
    assert.equal(r.venceuA, !inverter);
    assert.deepEqual([r.vidaRestanteA,r.vidaRestanteD], inverter ? [0,45] : [45,0]);
    const fim = r.log.at(-1);
    assert.equal(fim.vidas.atacante[0],r.vidaRestanteA);
    assert.equal(fim.vidas.defensor[0],r.vidaRestanteD);
    assert.equal(fim.sobreviventes.atacante+fim.sobreviventes.defensor,1);
    assert.notEqual(fim.eventos[0].mortoA,fim.eventos[0].mortoD);
  }
});

test('PvP: em igualdade exata os dois lados podem vencer sem ganhar energia', () => {
  const s = { ataque: 100, defesa: 0 };
  for (const sorteio of [0.1,0.9]) {
    let n=0;
    const r=dueloComandantes(s,s,0.5,0.5,0,0,()=>++n===6?sorteio:0.5);
    assert.equal(r.venceuA,sorteio<0.5);
    assert.equal(r.vidaRestanteA+r.vidaRestanteD,0.5);
  }
});

test('PvP: preserva golpe fatal unilateral e defensor já sem energia', () => {
  const r=dueloComandantes({ataque:150},{ataque:30},100,100,0,0,()=>0.5);
  assert.equal(r.vidaRestanteA,70);
  const livre=dueloComandantes({ataque:150},{ataque:30},100,0);
  assert.equal(livre.venceuA,true);
  assert.equal(livre.log.length,0);
});

test('Fora do PvP a eliminação simultânea permanece possível', () => {
  const r=sobrevivaBatalha(['a','b'].map(id=>({id,personagens:[{vida:10,ataque:100}]})),()=>0.5);
  assert.deepEqual(r.log[0].sobreviventes,{a:0,b:0});
});
