// Idle War — regras do jogo (sem tela). Fonte das regras: project-docs/IdleWar-Biblia.md.
// Tudo que está em PROVISORIO são números de teste, ainda não decididos pelo dono.

export const CAPACIDADE_INVENTARIO_CARTAS = 80;
// Progressão de carta atualmente aprovada para a raridade comum: começa no nível 1 e o Bridge
// pode elevar uma carta em um nível por operação, até o nível 10. As outras raridades ficam fora.
export const NIVEL_MAX_MERCENARIO_COMUM = 10;
export const CAPACIDADE_COMANDANTE_POR_NIVEL = Object.freeze([10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50]);
export function capacidadeComandantePorNivel(nivel) {
  const indice = Number.isInteger(nivel) ? Math.max(0, Math.min(CAPACIDADE_COMANDANTE_POR_NIVEL.length - 1, nivel)) : 0;
  return CAPACIDADE_COMANDANTE_POR_NIVEL[indice];
}
// Bug encontrado em auditoria (20/12/2026, relato do dono: comandante com "Vida restante 0/333" e
// "Usar Cura" sem resolver): `commander.heal`/`hunt.use-item('cura')` usavam o mesmo PROVISORIO.curaVida
// (25) criado para repor a vida de UM soldado (pool de até 100) — só que a vida do comandante é a SOMA
// da vida de até 10+ soldados da formação (300+ facilmente), então 1 Cura virava quase nada nesse pool
// maior (ex.: 25 de 333 = ~7,5%), deixando o comandante praticamente preso perto de 0 depois de perder
// vida de verdade em combate. Esta função escala a cura do comandante na MESMA proporção da cura do
// soldado (25 em cima de um máximo de 100 = 25%), em vez do valor fixo, para que "Usar Cura" continue
// tendo o mesmo peso relativo nos dois casos.
export function curaVidaComandante(vidaMaxComandante) {
  const max = Math.max(0, Number(vidaMaxComandante) || 0);
  return Math.round(max * (PROVISORIO.curaVida / PROVISORIO.vidaMax));
}

export const PROVISORIO = {
  // Nenhuma moeda de graça no início (pedido do dono, 23/12/2026): só comandante + 10 guerreiros.
  moedasIniciais: { gmc: 0, ouro: 0, diamante: 0, ant: 0 },
  custoSoldado: { gmc: 2, ouro: 20 },      // tropa normal: só GMC + ouro (regra do dono); valores provisórios
  ataqueSoldado: 10,
  vidaMax: 100,
  escudoMax: 100,
  // Defesa/Crítico/Bônus/Sorte/Resistência ligados no motor de luta (dono, 21/12/2026, depois de
  // perguntar "todos os atributos dele estão sendo usado no jogo?"): multiplicador do golpe crítico.
  golpeCriticoMultiplicador: 1.5,
  energiaMax: 100,
  bonusComum: 0.10,                       // comandante comum soma 10% no ataque da tropa dele
  paoEnergia: 25,                          // 1 pão repõe 25 de energia de um soldado
  curaVida: 25,                            // 1 cura repõe 25 de vida de um soldado
  leguasLargura: 100,                      // o mapa tem 100 léguas de largura
  leguasPorMinuto: 20,                     // velocidade da tropa
  energiaPorLegua: 0.8,                    // ida e volta
  energiaMinima: 5,
  rodadasAtaqueNormal: 6,
  rodadasMaxEliminar: 200,

  // "Sobreviva e ganhe" (decisão do dono, 18/12/2026; reestruturado em 18/12/2026 para etapas de 5 mapas
  // sequenciais, sem relógio automático — só começa a contar quando alguém clica para iniciar um mapa).
  sobrevivaMapasPorEtapa: 5,            // 5 mapas por etapa; ao completar os 5, abre nova etapa com mapas novos
  sobrevivaEntradaMs: 3 * 60 * 1000,    // 3 minutos de inscrição depois que alguém inicia o mapa
  sobrevivaLutaMs: 5 * 60 * 1000,       // a luta dura 5 minutos
  sobrevivaCustoGmc: 1,                 // custo de entrada (provisório)
  sobrevivaMaxPersonagens: 10,          // até 10 personagens por jogador
  sobrevivaMaxJogadores: 5,             // 5 jogadores por mapa; o que faltar quando o tempo acabar, entra bot
  sobrevivaMaxRecargas: 5,              // um personagem pode ser recarregado até 5 vezes; na 6ª queda, morre de vez
  sobrevivaVidaMax: 100,
  sobrevivaRodadas: 30,                 // rodadas da luta livre, espalhadas pelos 5 minutos
  sobrevivaBotBonusMin: 0.08,            // bots batem de 8% a 18% mais forte que o jogador real (nunca igual, nunca mais fraco)
  sobrevivaBotBonusMax: 0.18,
  farmMapaIntervaloMs: 30 * 1000,         // ritmo inicial do farm persistente; pode ser rebalanceado após telemetria

  // Loja → Invocar mercenários (decisão do dono, 18/12/2026): substitui "Criar soldados" da Tropa.
  // Custo por invocação = mesmo custo que o soldado já tinha (GMC + ouro); números provisórios.
  invocarCustoGmc: 2,
  invocarCustoOuro: 20,
  invocarComumCustoGmc: 100, // primeira aba Invocar: custo por carta Comum, definido pelo dono em 22/12/2026
  invocarComumCustoOuro: 20,
  invocarPity: { incomum: 15, raro: 50, epico: 100 }, // garantido: no máximo esse nº de invocações sem sair essa raridade (ou melhor)

  // Comandante: o inicial comum começa com 10 tropas. A capacidade por raridade está em
  // CAPACIDADE_COMANDANTE_POR_NIVEL; o inventário do jogador comporta até CAPACIDADE_INVENTARIO_CARTAS.
  comandanteTropaInicial: capacidadeComandantePorNivel(0),
  capacidadeTropaBase: capacidadeComandantePorNivel(0), // compatibilidade com estado antigo salvo
  comandanteEstrelasMax: 5, // barra de evolução em estrelas, visual por enquanto; mecânica fica para depois

  // "Caçada" (decisão do dono, 19/12/2026; redesenhada 22/12/2026): dungeon fixa, solo (sem outros
  // jogadores/bots), contra monstros, automática — o tempo passa de verdade mesmo com a tela fechada
  // (igual a produção). Os guerreiros enviados são reservas do inventário, NUNCA os vinculados à
  // formação do comandante (regra do dono, 22/12/2026): "esses guerreiros que vão pra caçada... não
  // pode estar na ficha do comandante... somente os guerreiros que não tiver vinculado ao comandante."
  // Cada um tem vida própria de verdade: se zerar, sai da Caçada e volta pro inventário pra curar —
  // o jogador pode repor outro guerreiro livre no lugar (pode mandar até cacadaMaxSoldados por vez; o
  // dono já avisou que esse teto deve subir pra 20 numa leva futura, por enquanto fica 10).
  cacadaMaxSoldados: 10,          // até 10 soldados por expedição (meta futura do dono: até 20)
  // vida/quantidade do monstro aumentadas (19/12/2026): com os números antigos (60 de vida, só 4 monstros)
  // a tropa de verdade matava tudo quase sempre dentro da mesma onda de 20s, e o dono nunca chegava a VER
  // um monstro vivo na tela ("cadê os monstros?"). Resistência maior deixa sempre sobrar algum por um tempo.
  cacadaVidaBase: 85,              // vida de cada monstro na classe 1
  cacadaVidaPorClasse: 20,        // vida extra por classe
  cacadaBonusBase: 0,             // bônus de dano do monstro na classe 1
  cacadaBonusPorClasse: 0.05,     // bônus extra por classe
  cacadaQtdBase: 7,               // quantidade de monstros na classe 1
  cacadaQtdPorClasses: 3,         // a cada 3 classes, +1 monstro na onda
  // Recompensa (dono, 22/12/2026: "vai farmar somente GMC, mais nada... 40% caindo até 5%"): cada
  // monstro morto tem uma CHANCE de deixar 1 GMC (não mais material fixo) — ver cacadaChanceGmc.
  cacadaGmcChanceBase: 0.40,
  cacadaGmcChanceMin: 0.05,
  cacadaGmcChanceDecaimentoPorClasse: 0.025,
  cacadaEnergiaPorOnda: 6,        // energia gasta por soldado vivo a cada onda vencida
  cacadaRodadas: 8,               // rodadas de cada onda (reduzidas de 14: com tanta gente lutando de uma vez
                                   // só — tropa + monstros — 14 rodadas matava TUDO do lado mais fraco
                                   // quase sempre, inclusive os monstros; 8 deixa sempre sobrar algum vivo)
  cacadaOndaDuracaoMs: 20 * 1000, // cada onda "dura" 20s de tempo real — é o que conta pra avançar sozinha
  pvpCreditoBau: 0.20,             // 20% de cada crédito novo elegível vai ao baú individual PvP
  pvpSaqueBau: 0.30,               // vitória do atacante transfere 30% do baú do defensor; 70% permanece
};

export const SAQUE = 0.30;                 // regra do dono: quem vence leva 30% de tudo
export const FICA_COM_ELIMINADO = 0.70;    // regra do dono: o eliminado fica com 70%

const ic = n => 'recurso-' + n;
export const MATERIAIS = [
  { id: 'madeira', nome: 'Madeira', icone: ic('madeira'),
    produtos: [['tabua', 'Tábua'], ['haste', 'Haste'], ['carvao', 'Carvão'], ['arco', 'Arco']],
    serve: 'Melhorar escudos, lanças e arcos. O carvão é usado por quem melhora peças de ferro.',
    bom: 'Vender muito: quase todo mundo precisa de madeira.' },
  { id: 'pedra', nome: 'Pedra', icone: ic('pedra'),
    produtos: [['amolar', 'Pedra de amolar'], ['bloco', 'Bloco de pedra'], ['polida', 'Pedra polida']],
    serve: 'Afiar e melhorar espadas e machados, e dar acabamento.',
    bom: 'Fortalecer o ataque dos comandantes.' },
  { id: 'ferro', nome: 'Ferro', icone: ic('minerio-ferro'),
    produtos: [['barra', 'Barra de ferro'], ['placa', 'Placa de ferro'], ['aneis', 'Anéis de malha'], ['rebites', 'Rebites']],
    serve: 'Melhorar armas, armaduras e elmos.',
    bom: 'O material mais procurado da guerra. Também é o mais atacado.' },
  { id: 'tecido', nome: 'Tecido', icone: ic('tecido'),
    produtos: [['acolchoado', 'Acolchoado'], ['capa', 'Capa'], ['faixa', 'Faixa'], ['estandarte', 'Estandarte']],
    serve: 'Melhorar a armadura por dentro, a capa do comandante, e fazer estandartes.',
    bom: 'Equipar comandantes e deixar a fortaleza bonita.' },
  { id: 'couro', nome: 'Couro', icone: ic('couro-curtido'),
    produtos: [['correia', 'Correia'], ['endurecido', 'Couro endurecido'], ['luva', 'Luva'], ['bota', 'Bota'], ['bainha', 'Bainha']],
    serve: 'Melhorar escudos, armaduras leves e as peças do comandante.',
    bom: 'Proteger a tropa.' },
  { id: 'diversos', nome: 'Diversos', icone: ic('trigo'),
    produtos: [['pao', 'Pão'], ['cura', 'Recarga'], ['tinta', 'Tinta'], ['farinha', 'Farinha'], ['palha', 'Palha'], ['pocao', 'Poção']],
    serve: 'O pão repõe a energia para marchar; a recarga repõe a energia de combate dos soldados; a tinta pinta capas e estandartes.',
    bom: 'Manter os exércitos vivos. Todo senhor em guerra vai precisar de você.' },
];

export const PRODUTOS = {};
for (const m of MATERIAIS) for (const [id, nome] of m.produtos) {
  let icone = m.icone;
  if (m.id === 'diversos') icone = ['cura', 'tinta', 'pocao'].includes(id) ? ic('ervas-plantas') : ic('trigo');
  PRODUTOS[id] = { id, nome, material: m.id, icone };
}
// ---------- Oficina (dono, 21/12/2026) ----------
// A terra não produz mais sozinha. O jogador farma o material BRUTO nos mapas que tiverem o item (hoje, na Caçada) e a
// máquina da Produção transforma o bruto em produto na hora. Custos PROVISÓRIOS, em unidades de bruto por item.
export const BRUTOS = Object.fromEntries([['madeira', 'Madeira bruta'], ['pedra', 'Pedra bruta'], ['ferro', 'Minério de ferro'], ['tecido', 'Tecido bruto'],
  ['couro', 'Couro cru'], ['diversos', 'Colheita']].map(([m, nome]) => [m, { id: 'bruto-' + m, nome, material: m, icone: MATERIAIS.find(x => x.id === m).icone }]));
export const CUSTO_OFICINA = { tabua: 2, haste: 3, carvao: 4, arco: 6, amolar: 2, bloco: 3, polida: 4, barra: 2, rebites: 3, placa: 4, aneis: 6,
  faixa: 2, acolchoado: 3, capa: 4, estandarte: 6, correia: 2, endurecido: 3, bainha: 4, luva: 4, bota: 6, palha: 2, farinha: 2, pao: 3, tinta: 3, cura: 4, pocao: 6 };
export const OFICINA_MAXIMO = 100; // itens por vez
export const MOEDAS = [['gmc', 'GMC'], ['ouro', 'Ouro'], ['diamante', 'Diamante'], ['ant', 'ANT']];

export const COMANDANTES = [
  { n: 1, nome: 'General Veterano', tipo: 'espada', cor: '#b3302a', emblema: 'leao' },
  { n: 2, nome: 'Capitão de Cavalaria', tipo: 'cavaleiro', cor: '#4f86c6', emblema: 'aguia' },
  { n: 3, nome: 'Patrulheiro', tipo: 'arqueiro', cor: '#7c838a', emblema: 'lobo' },
  { n: 4, nome: 'Senhora da Guerra', tipo: 'espada', cor: '#2f7d3a', emblema: 'dragao' },
  { n: 5, nome: 'Bruto', tipo: 'machado', cor: '#7a4a2a', emblema: 'urso' },
  { n: 6, nome: 'Cavaleiro Nobre', tipo: 'espada', cor: '#d9c48a', emblema: 'coroa' },
  { n: 7, nome: 'Comandante Encapuzado', tipo: 'espada', cor: '#e0702a', emblema: 'chama' },
  { n: 8, nome: 'Duelista', tipo: 'espada', cor: '#7b3fa0', emblema: 'espadas-cruzadas' },
  { n: 9, nome: 'Defensor', tipo: 'martelo', cor: '#5f7590', emblema: 'torre' },
  { n: 10, nome: 'Comandante do Deserto', tipo: 'espada', cor: '#c9a45c', emblema: 'serpente' },
  { n: 11, nome: 'Valen, Sentinela do Vale', tipo: 'espada', cor: '#315f82', emblema: 'aguia' },
];
// Ofertas da Loja (decisão do dono, 20/12/2026): itens para teste com preço visível em Ouro e ANT.
// Poções ficam no inventário sem efeito até a regra de uso ser definida; comandantes são únicos por tipo.
// Diamante só se consegue comprando na Loja (Ouro ou ANT) ou em eventos (dono, 21/12/2026). Preço por unidade aprovado pelo dono: 10 por 50 Ouro ou 50 ANT.
export const PRECO_DIAMANTE = 5;
export const OFERTAS_LOJA = [
  { id: 'pocao-vida-pequena', tipo: 'pocao', nome: 'Poção de Vida Pequena', itemId: 'pocao-vida-pequena', arte: 'pocao-vida-pequena-loja-v1', precos: { ouro: 50, ant: 50 } },
  { id: 'pocao-vida-grande', tipo: 'pocao', nome: 'Poção de Vida Grande', itemId: 'pocao-vida-grande', arte: 'pocao-vida-grande-loja-v1', precos: { ouro: 50, ant: 50 } },
  { id: 'pocao-vida-suprema', tipo: 'pocao', nome: 'Poção de Vida Suprema', itemId: 'pocao-vida-suprema', arte: 'pocao-vida-suprema-loja-v1', precos: { ouro: 50, ant: 50 } },
  { id: 'pocao-reviver', tipo: 'pocao', nome: 'Poção de Reviver', itemId: 'pocao-reviver', arte: 'pocao-reviver-loja-v1', precos: { ouro: 50, ant: 50 } },
  ...COMANDANTES.map(c => ({ id: 'comandante-' + c.n, tipo: 'comandante', nome: c.nome, comandanteN: c.n,
    arte: 'comandante-' + String(c.n).padStart(2, '0') + '-est1', precos: { ouro: 50, ant: 50 } })),
  ...[100, 200, 300].map(quantidade => ({ id: 'bolsa-ouro-' + quantidade, tipo: 'ouro', nome: 'Bolsa de ' + quantidade + ' Ouro',
    quantidade, arte: 'recurso-moedas-ouro', precos: { ant: quantidade } })),
  ...[10, 50, 100].map(quantidade => ({ id: 'diamante-' + quantidade, tipo: 'diamante', nome: quantidade + ' Diamantes',
    quantidade, arte: null, precos: { ouro: quantidade * PRECO_DIAMANTE, ant: quantidade * PRECO_DIAMANTE } })),
  // Pacotes GMC comprados com Ouro (pedido do dono nesta atualização).
  ...[[5000, 150], [10000, 280], [50000, 1300]].map(([quantidade, precoOuro]) => ({
    id: 'pacote-gmc-' + quantidade, tipo: 'gmc', nome: 'Pacote de ' + quantidade.toLocaleString('pt-BR') + ' GMC',
    quantidade, arte: null, precos: { ouro: precoOuro },
  })),
];
export const EQUIPAMENTO_SLOTS = [
  ['capacete', 'Capacete'], ['armadura', 'Armadura'], ['luva', 'Luva'], ['calca', 'Calça'], ['bota', 'Bota'],
  ['espada', 'Arma'], ['escudo', 'Escudo'], ['colar', 'Colar'], ['brinco', 'Brinco'], ['anel', 'Anel'],
];
// ---------- Fragmentos (dono, 21/12/2026) ----------
// Pedaços comuns das 10 peças do comandante, que virão do farm nos mapas. Ainda não existem no jogo: uso e arte dependem do dono.
export const FRAGMENTOS = EQUIPAMENTO_SLOTS.map(([slot, nome]) => ({ id: 'frag-' + slot, nome: 'Fragmento de ' + nome, slot }));
// Fragmento de ovo (dono, 22/12/2026): cai do chefe do mapa, guardado no inventário. Ainda não existe
// mascote/pet no jogo — só o item guardado por ora, mesmo espírito dos FRAGMENTOS acima.
export const FRAGMENTO_OVO = { id: 'frag-ovo', nome: 'Fragmento de Ovo' };
// ---------- Mercado entre jogadores: o que pode ser anunciado e em que moeda (decisão do dono, 21/12/2026) ----------
// Entram todos os itens que o jogador guarda por quantidade: os produtos de cada material, as poções da Loja,
// Ouro e GMC. Ouro e GMC são pagos só em ANT. O baú PvP, os guerreiros e os comandantes ficam fora até terem regra própria.
export const ITENS_MERCADO = Object.fromEntries([
  ...[...Object.values(BRUTOS), ...Object.values(PRODUTOS)].map(p => ({ id: p.id, nome: p.nome, categoria: p.material, icone: p.icone, moedas: ['ouro', 'ant'] })),
  ...OFERTAS_LOJA.filter(o => o.tipo === 'pocao').map(o => ({ id: o.itemId, nome: o.nome, categoria: 'pocoes', icone: o.arte, moedas: ['ouro', 'ant'] })),
  { id: 'ouro', nome: 'Ouro', categoria: 'moedas', icone: 'recurso-moedas-ouro', moedas: ['ant'] },
  { id: 'gmc', nome: 'GMC', categoria: 'moedas', icone: null, moedas: ['ant'] },
].map(item => [item.id, item]));
// ---------- Mapas (dono, 21/12/2026) ----------
// 50 mapas de farm no mapa mundial; só os primeiros MAPAS_LIBERADOS abrem, os outros ficam em breve. São 10 regiões de
// 5 mapas: 1, 11, 21, 31 e 41 são da mesma região, e assim por diante. Posição do pino em pixels do mapa mundial (1672 x 941).
// Mapa 10 fechado (dono, 22/12/2026: "cada mapa é exclusivo de uma profissão... não existe isso [o
// mapa 10 ter todos os materiais]. Tem que fechar o mapa 10 e deixar só os 9 mapas de profissão").
// Antes aceitava os 6 materiais (bug); agora fica "em breve" igual o 11+, até o dono decidir seu uso.
export const MAPAS_LIBERADOS = 9;
export const MAPAS = [
  ['Clareira dos Lobos', 448, 632], ['Ruínas da Sentinela', 757, 262], ['Brejo das Lanternas', 1010, 622],
  ['Dunas do Sol Partido', 1235, 490], ['Passo da Geada', 402, 97], ['Gruta dos Cristais', 140, 318],
  ['Campo de Brasas', 1265, 188], ['Templo das Marés', 835, 770], ['Cemitério dos Reis', 1415, 397],
  ['Ilhas do Véu', 847, 97], ['Bosque de Outono', 278, 665], ['Aldeia Queimada', 778, 410],
  ['Charco dos Ossos', 885, 560], ['Cânion Vermelho', 1335, 545], ['Lago Congelado', 625, 180],
  ['Mina Abandonada', 190, 242], ['Cratera de Enxofre', 1565, 222], ['Cemitério de Navios', 1395, 770],
  ['Vale das Almas', 1157, 292], ['Observatório Estelar', 1172, 72], ['Selva Perdida', 172, 467],
  ['Fortaleza Tomada', 935, 312], ['Pântano Venenoso', 1018, 530], ['Oásis Proibido', 1290, 632],
  ['Fortaleza de Gelo', 328, 160], ['Ninho das Aranhas', 347, 274], ['Ponte de Obsidiana', 1580, 120],
  ['Recife Exposto', 565, 835], ['Catacumbas', 1525, 347], ['Biblioteca Arcana', 1007, 68],
  ['Floresta de Bambu', 325, 552], ['Coliseu Esquecido', 650, 369], ['Manguezal Sombrio', 720, 550],
  ['Tumba do Faraó', 1528, 613], ['Pico da Nevasca', 180, 80], ['Lago Subterrâneo', 272, 362],
  ['Covil do Dragão', 1437, 172], ['Porto Fantasma', 365, 765], ['Vila Amaldiçoada', 1315, 320],
  ['Jardim Celestial', 915, 167], ['Raiz do Mundo', 383, 435], ['Campo de Batalha Antigo', 1003, 385],
  ['Lodo Corrompido', 737, 625], ['Tempestade de Areia', 1482, 492], ['Abismo Glacial', 573, 107],
  ['Coração de Cristal', 463, 302], ['Trono das Cinzas', 1337, 92], ['Cidade Submersa', 1145, 805],
  ['Portão do Submundo', 1465, 274], ['Fenda do Vazio', 1087, 167],
].map(([nome, x, y], i) => ({ n: i + 1, nome, x: x / 1672, y: y / 941 }));

// Farm nos mapas (dono, 21/12/2026). SÓ O ESQUELETO: o farm está fechado até o dono definir o formato. Dificuldade cresce do 1 ao 10.
// Regra: cada jogador só farma no mapa que tem o material da profissão dele, e recebe só esse material.
// Mapa 10 removido (dono, 22/12/2026, ver comentário em MAPAS_LIBERADOS acima): tinha os 6 materiais ao
// mesmo tempo, o que quebrava a exclusividade por profissão dos outros 9.
export const MAPA_MATERIAIS = { 1: ['madeira'], 2: ['pedra'], 3: ['diversos'], 4: ['tecido'], 5: ['couro'], 6: ['ferro', 'pedra'], 7: ['ferro'],
  8: ['tecido', 'diversos'], 9: ['couro', 'pedra'] };
// Chance por monstro derrotado, igual nos 9 mapas; cada sorteio vale 1 unidade. O fragmento sorteia 1 das 10 peças.
// Revisado pelo dono em 21/12/2026, depois de jogar a prévia: "tá demorando muito pra cair" (depois
// corrigido para "só um pouquinho") — valores antigos (gmc 0.05, fragmento 0.01, ouro 0.0001) subiram
// só um pouco, não triplicado/quadruplicado como na 1ª tentativa.
// Revisado de novo pelo dono em 22/12/2026, jogando o mapa: "não está dropando os itens deles [o material
// bruto]... faltou os drops de cada mapa. Mapa de madeira cair madeira, mapa de pedra cair pedra". Pedido:
// (1) material bruto do mapa (o mesmo da profissão de quem está farmando ali) passa a cair — "mas não
// libera muito, dificulta um pouco também, pra não ser tão fácil", por isso a chance fica modesta (0.03,
// mesma ordem de grandeza do fragmento, não mais que isso); (2) "sobe bem pouquinho o drop de fragmentos"
// (0.02 → 0.03); (3) "o GCM sobe um pouquinho" (0.08 → 0.10); (4) "o ouro não, o diamante também não,
// mantém como está" — ouro aqui e diamante em PREMIOS_CHEFE continuam sem mudança.
export const PREMIOS_MAPA = { gmc: 0.10, fragmento: 0.03, ouro: 0.0003, material: 0.03 };
export const podeFarmarMapa = (n, materialId) => Number.isInteger(n) && n >= 1 && n <= MAPAS_LIBERADOS && !!MAPA_MATERIAIS[n]?.includes(materialId);

// ---------- Chefe do mapa (dono, 22/12/2026) ----------
// Depois da onda 10 (todos os 10 tipos de monstro já liberados), para de vir monstro comum: só fica o
// chefe, sem fim (derrota um, vem outro). Cada um dos 50 mapas tem SEU PRÓPRIO dragão (dono, correção
// de 22/12/2026: "não é pra usar o dragão soberano... os 50 dragões é que são pra usar nos mapas") —
// nomes e cores definidos em project-docs/IdleWar-Prompts-Chefes-Dragao.md. O Dragão Soberano NÃO é
// um desses 50; fica reservado, de fora por enquanto. Arte de cada um dos 50 ainda não foi gerada/
// aprovada pelo dono — até lá, cai no placeholder de praxe (igual qualquer arte que ainda não existe
// em assets/idlewar/), sem travar o resto da mecânica. Chances por chefe derrotado — igual ao espírito
// de PREMIOS_MAPA (uma rolagem por item, 1 unidade cada); fragmento de armadura comum é garantido
// (sorteia 1 das 10 peças, nunca falha), os outros rolam a própria chance abaixo.
export const CHEFES_MAPA = {
  1: { id: 'dragao-01', nome: 'Dragão de Barro', artPrefixo: 'chefe-01' },
  2: { id: 'dragao-02', nome: 'Dragão das Dunas', artPrefixo: 'chefe-02' },
  3: { id: 'dragao-03', nome: 'Dragão da Ferrugem', artPrefixo: 'chefe-03' },
  4: { id: 'dragao-04', nome: 'Dragão de Pedra', artPrefixo: 'chefe-04' },
  5: { id: 'dragao-05', nome: 'Dragão Oliva', artPrefixo: 'chefe-05' },
  6: { id: 'dragao-06', nome: 'Dragão Caramelo', artPrefixo: 'chefe-06' },
  7: { id: 'dragao-07', nome: 'Dragão do Café', artPrefixo: 'chefe-07' },
  8: { id: 'dragao-08', nome: 'Dragão da Argila', artPrefixo: 'chefe-08' },
  9: { id: 'dragao-09', nome: 'Dragão de Ocre', artPrefixo: 'chefe-09' },
  10: { id: 'dragao-10', nome: 'Dragão da Terra Queimada', artPrefixo: 'chefe-10' },
  11: { id: 'dragao-11', nome: 'Dragão de Gelo', artPrefixo: 'chefe-11' },
  12: { id: 'dragao-12', nome: 'Dragão Petróleo', artPrefixo: 'chefe-12' },
  13: { id: 'dragao-13', nome: 'Dragão Turquesa', artPrefixo: 'chefe-13' },
  14: { id: 'dragao-14', nome: 'Dragão Real', artPrefixo: 'chefe-14' },
  15: { id: 'dragao-15', nome: 'Dragão Anil', artPrefixo: 'chefe-15' },
  16: { id: 'dragao-16', nome: 'Dragão Ciano', artPrefixo: 'chefe-16' },
  17: { id: 'dragao-17', nome: 'Dragão de Aço', artPrefixo: 'chefe-17' },
  18: { id: 'dragao-18', nome: 'Dragão Marinho', artPrefixo: 'chefe-18' },
  19: { id: 'dragao-19', nome: 'Dragão Ártico', artPrefixo: 'chefe-19' },
  20: { id: 'dragao-20', nome: 'Dragão do Abismo Gelado', artPrefixo: 'chefe-20' },
  21: { id: 'dragao-21', nome: 'Dragão Musgo', artPrefixo: 'chefe-21' },
  22: { id: 'dragao-22', nome: 'Dragão Oliva-Floresta', artPrefixo: 'chefe-22' },
  23: { id: 'dragao-23', nome: 'Dragão Esmeralda', artPrefixo: 'chefe-23' },
  24: { id: 'dragao-24', nome: 'Dragão Lima', artPrefixo: 'chefe-24' },
  25: { id: 'dragao-25', nome: 'Dragão Jade', artPrefixo: 'chefe-25' },
  26: { id: 'dragao-26', nome: 'Dragão da Floresta Negra', artPrefixo: 'chefe-26' },
  27: { id: 'dragao-27', nome: 'Dragão Ácido', artPrefixo: 'chefe-27' },
  28: { id: 'dragao-28', nome: 'Dragão Teal', artPrefixo: 'chefe-28' },
  29: { id: 'dragao-29', nome: 'Dragão do Pântano', artPrefixo: 'chefe-29' },
  30: { id: 'dragao-30', nome: 'Dragão do Veneno Denso', artPrefixo: 'chefe-30' },
  31: { id: 'dragao-31', nome: 'Dragão Elétrico', artPrefixo: 'chefe-31' },
  32: { id: 'dragao-32', nome: 'Dragão Violeta', artPrefixo: 'chefe-32' },
  33: { id: 'dragao-33', nome: 'Dragão Ametista', artPrefixo: 'chefe-33' },
  34: { id: 'dragao-34', nome: 'Dragão Lilás', artPrefixo: 'chefe-34' },
  35: { id: 'dragao-35', nome: 'Dragão Ardósia', artPrefixo: 'chefe-35' },
  36: { id: 'dragao-36', nome: 'Dragão Magenta', artPrefixo: 'chefe-36' },
  37: { id: 'dragao-37', nome: 'Dragão Índigo', artPrefixo: 'chefe-37' },
  38: { id: 'dragao-38', nome: 'Dragão Ultravioleta', artPrefixo: 'chefe-38' },
  39: { id: 'dragao-39', nome: 'Dragão da Tempestade', artPrefixo: 'chefe-39' },
  40: { id: 'dragao-40', nome: 'Dragão da Tempestade Pesada', artPrefixo: 'chefe-40' },
  41: { id: 'dragao-41', nome: 'Dragão Sombrio', artPrefixo: 'chefe-41' },
  42: { id: 'dragao-42', nome: 'Dragão de Chumbo', artPrefixo: 'chefe-42' },
  43: { id: 'dragao-43', nome: 'Dragão Negro-Azulado', artPrefixo: 'chefe-43' },
  44: { id: 'dragao-44', nome: 'Dragão Sombra', artPrefixo: 'chefe-44' },
  45: { id: 'dragao-45', nome: 'Dragão Ossos', artPrefixo: 'chefe-45' },
  46: { id: 'dragao-46', nome: 'Dragão Negro-Esverdeado', artPrefixo: 'chefe-46' },
  47: { id: 'dragao-47', nome: 'Dragão Bordô', artPrefixo: 'chefe-47' },
  48: { id: 'dragao-48', nome: 'Dragão Fumaça', artPrefixo: 'chefe-48' },
  49: { id: 'dragao-49', nome: 'Dragão Violeta Profundo', artPrefixo: 'chefe-49' },
  50: { id: 'dragao-50', nome: 'Dragão Negro Supremo', artPrefixo: 'chefe-50' },
};
export const PREMIOS_CHEFE = { ouro: 0.10, gmc: 0.20, diamante: 0.01, ovo: 0.01 };
export const XP_POR_CONTRATO = 20;
const niveisConta = [
  [0, 'Recruta'], [20, 'Aprendiz'], [60, 'Explorador'],
  [140, 'Veterano'], [280, 'Pioneiro de Valdora'],
];
export function progressoConta(total = 0) {
  const i = niveisConta.findLastIndex(([inicio]) => total >= inicio);
  const [inicio, titulo] = niveisConta[i];
  const proximo = niveisConta[i + 1];
  return { nivel: i + 1, titulo, total, ganho: total - inicio,
    meta: proximo ? proximo[0] - inicio : 0, proximo: proximo?.[1] };
}

// Contratos diários provisórios: objetivos verificáveis no servidor e prêmios garantidos ao concluir.
export const CONTRATOS_DIARIOS = [
  { id: 'monstros', nome: 'Derrote 5 monstros', objetivo: 5, gmc: 50 },
  { id: 'vitoria', nome: 'Vença 1 combate', objetivo: 1, gmc: 100 },
  { id: 'chefe', nome: 'Derrote 1 chefe de mapa', objetivo: 1, gmc: 150 },
];

// ---------- Inventário (decisão do dono, 21/12/2026) ----------
// Cada tipo de item ocupa um espaço e a quantidade empilha; moedas não ocupam espaço. Começa com 1 bolsa de 10.
// Cada bolsa pode chegar a 100 e o jogador pode ter até 5, compradas ou ganhas em torneios e eventos (em breve).
// Espaços da Bolsa 1 são vendidos de 10 em 10 por Ouro e diamante; as bolsas 2 a 5 serão só prêmio de torneio e evento.
export const INVENTARIO = { espacosIniciais: 10, espacosMaximo: 100, bolsasMaximo: 5, espacosPorCompra: 10,
  custoInicial: { ouro: 50, diamante: 5 }, custoAumento: { ouro: 30, diamante: 3 } };
export function espacosInventario(estado) {
  const n = Number(estado?.inventario?.espacos);
  return Number.isInteger(n) ? Math.min(INVENTARIO.espacosMaximo, Math.max(INVENTARIO.espacosIniciais, n)) : INVENTARIO.espacosIniciais;
}
// preço da próxima compra de espaços; null quando a bolsa já está no máximo
export function custoEspacos(espacos) {
  const I = INVENTARIO; if (espacos >= I.espacosMaximo) return null;
  const n = Math.floor((espacos - I.espacosIniciais) / I.espacosPorCompra);
  return { ouro: I.custoInicial.ouro + I.custoAumento.ouro * n, diamante: I.custoInicial.diamante + I.custoAumento.diamante * n };
}
// tipo que já está na bolsa sempre cabe (empilha); tipo novo precisa de um espaço livre; moeda não ocupa espaço
export function cabeNoInventario(estado, id) {
  const item = ITENS_MERCADO[id]; if (!item || item.categoria === 'moedas') return true;
  return (Number(estado.bens?.[id]) || 0) >= 1 || itensInventario(estado.bens).length < espacosInventario(estado);
}
export function itensInventario(bens = {}) {
  return Object.values(ITENS_MERCADO).filter(i => i.categoria !== 'moedas' && (Number(bens[i.id]) || 0) >= 1)
    .map(i => ({ id: i.id, nome: i.nome, icone: i.icone, quantidade: Math.floor(bens[i.id]) }));
}
export const TIPO_NOME = { espada: 'de espada', cavaleiro: 'cavaleiro', arqueiro: 'arqueiro', machado: 'de machado', martelo: 'de martelo' };
export const RARIDADES = ['Comum', 'Incomum', 'Super incomum', 'Raro', 'Super raro', 'Épico', 'Super épico', 'Lendário', 'Super lendário', 'Místico', 'Super místico'];

// ---------- Tela do Comandante: esqueleto de equipamento, habilidades, poções e bônus ----------
// (decisão do dono, 19/12/2026). Os 10 slots de equipamento e os 7 de baixo (3 habilidades, 3
// poções, 1 bônus extra) ainda não têm itens de verdade — só os espaços reservados, para o
// sistema entrar por cima depois sem precisar redesenhar a tela.
export const COMANDANTE_HABILIDADE_SLOTS = 3;
export const COMANDANTE_POCAO_SLOTS = 3;

// ---------- Loja → Invocar mercenários (decisão do dono, 18/12/2026) ----------
// Escala própria de 6 raridades, separada da escala de 11 níveis do comandante acima (essa é só
// dos comandantes). Chances e cor de cada raridade seguem a referência que o dono mandou.
export const MERC_RARIDADES = ['Comum', 'Incomum', 'Raro', 'Épico', 'Lendário', 'Mítico'];
export const MERCENARIO_NOMES = ['Aldric', 'Bram', 'Corwin', 'Doran', 'Edmar', 'Faelan', 'Garrett', 'Hale', 'Ivor', 'Jorund',
  'Kade', 'Loren', 'Magnus', 'Niles', 'Osric', 'Perrin', 'Quinlan', 'Roderic', 'Soren', 'Tobin',
  'Ulric', 'Varen', 'Wulfric', 'Aldous', 'Brennan', 'Caelum', 'Dagen', 'Elric', 'Finnian', 'Gareth'];
function hashMercenario(value) { let hash = 0; for (const char of String(value)) hash = (hash * 31 + char.charCodeAt(0)) | 0; return Math.abs(hash); }
export function nomeMercenario(id) { return MERCENARIO_NOMES[hashMercenario(id) % MERCENARIO_NOMES.length]; }
// A carta selecionada é sempre o resultado e fica fora do custo. A receita exige cartas comuns
// do mesmo nome: nível 2 usa três nível 1; nível 3 usa duas nível 2 e três nível 1; do nível 4
// em diante são duas cartas de cada nível anterior.
export function bridgeMateriais(nivelAtual) {
  const alvo = nivelAtual + 1;
  if (!Number.isInteger(nivelAtual) || nivelAtual < 1 || alvo > NIVEL_MAX_MERCENARIO_COMUM) return [];
  if (alvo === 2) return [{ nivel: 1, quantidade: 3 }];
  if (alvo === 3) return [{ nivel: 2, quantidade: 2 }, { nivel: 1, quantidade: 3 }];
  return Array.from({ length: alvo - 1 }, (_, i) => ({ nivel: alvo - 1 - i, quantidade: 2 }));
}
export const MERC_COR = { Comum: '#9fb0c2', Incomum: '#3fae5a', Raro: '#3f86d8', Épico: '#9b4fd8', Lendário: '#e0a62a', Mítico: '#e0526a' };
// bônus de dano por raridade (provisório, ainda não decidido pelo dono)
export const MERC_BONUS = { Comum: 0, Incomum: 0.08, Raro: 0.18, Épico: 0.32, Lendário: 0.50, Mítico: 0.75 };
// chance de cada raridade em 1 invocação (%, soma 100 — mesma tabela da referência do dono)
export const MERC_CHANCE = { Comum: 82.87, Incomum: 10.36, Raro: 5.18, Épico: 1.04, Lendário: 0.51, Mítico: 0.04 };
const MERC_ORDEM = MERC_RARIDADES; // Comum é a pior, Mítico a melhor
function sortearRaridade(rng) {
  const r = rng() * 100;
  let acc = 0;
  for (const nome of MERC_ORDEM) { acc += MERC_CHANCE[nome]; if (r < acc) return nome; }
  return 'Comum';
}
// 1 invocação. `pity` é mutado (contadores de invocações desde a última vez que saiu aquela
// raridade ou melhor); ao bater o garantido da Bíblia (PROVISORIO.invocarPity), força essa
// raridade e zera o contador dela e dos contadores "abaixo" dela.
export function invocarMercenario(rng, pity) {
  let nome = sortearRaridade(rng);
  const forcar = (chave, raridade) => {
    pity[chave] = (pity[chave] || 0) + 1;
    const limite = PROVISORIO.invocarPity[chave];
    if (pity[chave] >= limite && MERC_ORDEM.indexOf(nome) < MERC_ORDEM.indexOf(raridade)) nome = raridade;
  };
  forcar('incomum', 'Incomum'); forcar('raro', 'Raro'); forcar('epico', 'Épico');
  // zera o pity de tudo que já foi garantido por essa invocação (saiu essa raridade ou melhor)
  for (const chave of Object.keys(PROVISORIO.invocarPity)) {
    const raridadeChave = { incomum: 'Incomum', raro: 'Raro', epico: 'Épico' }[chave];
    if (MERC_ORDEM.indexOf(nome) >= MERC_ORDEM.indexOf(raridadeChave)) pity[chave] = 0;
  }
  return { raridade: nome, bonus: MERC_BONUS[nome] };
}

// ---------- Caçada e ficha: stats do guerreiro (pedido do dono, 19/12/2026) ----------
// Os stats numéricos do card partem do valor Comum + incremento por raridade. As habilidades são
// estáveis por ID e têm efeito mecânico no motor comum de combate (marcha, Caçada, Sobreviva, PvP e mapas).
// `soldier.vida` e `soldier.escudo` são os valores de combate salvos; `soldier.energia` é energia de marcha.
export const MERC_STAT_BASE = { ataque: 10, defesa: 30, vida: 30, critico: 10, bonus: 10, sorte: 10, resistencia: 10 };
export const MERC_STAT_INCREMENTO = { Comum: 0, Incomum: 5, Raro: 8, Épico: 10, Lendário: 15, Mítico: 25 };
export function statsCard(raridade) {
  const inc = MERC_STAT_INCREMENTO[raridade] ?? 0, s = {};
  for (const chave of Object.keys(MERC_STAT_BASE)) s[chave] = MERC_STAT_BASE[chave] + inc;
  return s;
}
const MERC_ATRIBUTOS_COMBATE = ['ataque', 'defesa', 'vida', 'critico', 'bonus', 'sorte', 'resistencia'];
function mercHash32(value) { let h = 0; for (let i = 0; i < value.length; i++) h = (h * 31 + value.charCodeAt(i)) | 0; return Math.abs(h); }
// Materiais adicionais, indexados pela quantidade de estrelas de cada reserva.
export const BRIDGE_ESTRELAS = [
  { materiais: [2], chance: 100, gmc: 100, diamante: 0 },
  { materiais: [2,1], chance: 90, gmc: 150, diamante: 2 },
  { materiais: [3,2,1], chance: 70, gmc: 200, diamante: 4 },
  { materiais: [3,1,2,2], chance: 50, gmc: 250, diamante: 8 },
  { materiais: [3,3,3,3,3], chance: 50, gmc: 300, diamante: 16 },
];
// Ataque e energia (%), defesa (%), crítico e resistência (pontos percentuais).
const bonusEstrelas = [[0,0,0,0],[5,3,0,0],[10,6,0,0],[15,10,2,0],[25,15,4,3],[40,25,6,5]];
const efeitos = s => bonusEstrelas[s?.estrelas] || bonusEstrelas[0];
const ampliar = (valor, percentual) => Math.round(valor * (100 + percentual) / 100);
export const energiaMaxGuerreiro = s => ampliar(PROVISORIO.vidaMax, efeitos(s)[0]);

// escolhidosIds: IDs que a interface selecionou automaticamente para a receita. Cada ID só é aceito no
// grupo (nível de estrela) a que pertence; a função também é usada pelo servidor para conferir a receita.
export function previaEstrelas(state, principal, escolhidosIds = []) {
  const etapa = principal.estrelas || 0;
  const receita = BRIDGE_ESTRELAS[etapa];
  if (!receita) return null;
  const formacao = new Set(state.comandante?.tropaIds || []);
  const ocupados = new Set((state.marchas || []).flatMap(m => (m.soldados || []).map(s => s.id)));
  for (const id of state.mapas?.fazenda?.soldierIds || []) ocupados.add(id);
  if (state.sobreviva?.etapa?.mapas) {
    const pessoas = new Map((state.sobreviva.personagens || []).map(p => [p.id, p]));
    for (const mapa of state.sobreviva.etapa.mapas) if (mapa.estado === 'cadastro' || mapa.estado === 'luta') {
      for (const id of mapa.meusIds || []) { const pessoa = pessoas.get(id); if (pessoa?.soldierId) ocupados.add(pessoa.soldierId); }
    }
  }
  if (state.cacada?.ativo) {
    const candidatos = state.cacada.soldadosEmCampoIds || state.cacada.soldadosIds || [];
    const vivos = new Set((state.soldados || []).filter(s => (s.vida || 0) > 0).map(s => s.id));
    for (const id of candidatos) if (vivos.has(id)) ocupados.add(id);
  }
  const nome = nomeMercenario(principal.id);
  const raridade = principal.raridade || 'Comum';
  const disponiveis = state.soldados.filter(s => s.id !== principal.id && !ocupados.has(s.id)
    && !formacao.has(s.id) && (s.nivel || 1) === 1 && (s.raridade || 'Comum') === raridade
    && nomeMercenario(s.id) === nome);
  const disponiveisPorId = new Map(disponiveis.map(s => [s.id, s]));
  const jaUsados = new Set();
  const grupos = receita.materiais.map((qtd, estrelas) => {
    const candidatos = disponiveis.filter(s => (s.estrelas || 0) === estrelas);
    const cartas = [];
    for (const id of escolhidosIds) {
      if (cartas.length >= qtd) break;
      if (jaUsados.has(id)) continue;
      const carta = disponiveisPorId.get(id);
      if (!carta || (carta.estrelas || 0) !== estrelas) continue;
      cartas.push(carta); jaUsados.add(id);
    }
    return { qtd, estrelas, candidatos, cartas };
  });
  const ids = grupos.flatMap(g => g.cartas.map(s => s.id));
  let erro = '';
  if (ocupados.has(principal.id)) erro = 'Aguarde o retorno da carta principal.';
  else if (grupos.some(g => g.cartas.length < g.qtd)) erro = 'Faltam cartas elegíveis para completar esta receita.';
  else if ((state.bens.gmc || 0) < receita.gmc || (state.bens.diamante || 0) < receita.diamante) erro = 'Saldo insuficiente para esta tentativa.';
  return { receita, etapa, nome, raridade, grupos, ids, erro };
}

export function statsMercenario(soldier) {
  const rarityBonus = soldier?.bonus || MERC_BONUS[soldier?.raridade || 'Comum'] || 0;
  const f = rarityBonus / 0.75;
  const j1 = (mercHash32(String(soldier?.id || '') + 'a') % 9) - 4;
  const card = statsCard(soldier?.raridade || 'Comum');
  const [p,d,c,r] = efeitos(soldier);
  const ataque = ampliar(Math.max(1, Math.round(20 + f * 60 + j1)),p);
  card.vida = ampliar(card.vida,p);
  card.defesa = ampliar(card.defesa,d);
  card.critico += c;
  card.resistencia += r;
  const habilidade = indiceHabilidadeMercenario(soldier);
  if (habilidade === 2) card.defesa += 15;       // Guarda de Ferro
  if (habilidade === 3) card.bonus += 3;          // Grito de Guerra
  if (habilidade === 4) card.resistencia += 10;   // Veia Fria
  if (habilidade === 6) card.sorte += 20;         // Sortudo
  return { ...card, atq: ataque, ataque };
}
export function indiceHabilidadeMercenario(soldier) {
  return mercHash32(String(soldier?.id || '') + 'hab') % MERC_HABILIDADES.length;
}
export function habilidadeMercenario(soldier) { return MERC_HABILIDADES[indiceHabilidadeMercenario(soldier)]; }
export function statsComandante(soldiers, equipment = {}) {
  const total = Object.fromEntries(MERC_ATRIBUTOS_COMBATE.map(key => [key, 0]));
  for (const soldier of soldiers || []) {
    const stats = statsMercenario(soldier);
    for (const key of MERC_ATRIBUTOS_COMBATE) total[key] += stats[key] || 0;
  }
  // No PvP entram só os pontos percentuais adicionais, na média da formação.
  if (soldiers?.some(s => s.estrelas > 0)) {
    total.criticoEstrelas = soldiers.reduce((n,s) => n + efeitos(s)[2], 0) / soldiers.length;
    total.resistenciaEstrelas = soldiers.reduce((n,s) => n + efeitos(s)[3], 0) / soldiers.length;
  }
  total.habilidades = (soldiers || []).map(indiceHabilidadeMercenario);
  total.taxas = statsComandanteTaxas(soldiers);
  for (const item of Object.values(equipment || {})) {
    const stats = item?.atributos || item?.stats || item;
    if (!stats || typeof stats !== 'object') continue;
    for (const key of MERC_ATRIBUTOS_COMBATE) if (Number.isFinite(stats[key])) total[key] += stats[key];
  }
  return total;
}
// Crítico/Bônus/Sorte/Resistência ligados na luta de verdade (dono, 21/12/2026): são TAXAS (%), não
// poder bruto — por isso usam a MÉDIA do grupo, não a soma de `statsComandante` (senão uma formação
// de 10 soldados teria, por exemplo, 100% de chance de crítico só pelo tamanho da tropa).
const MERC_ATRIBUTOS_TAXA = ['critico', 'bonus', 'sorte', 'resistencia'];
export function statsComandanteTaxas(soldiers) {
  const lista = soldiers || [];
  const n = Math.max(1, lista.length);
  const total = Object.fromEntries(MERC_ATRIBUTOS_TAXA.map(key => [key, 0]));
  for (const soldier of lista) {
    const card = statsMercenario(soldier);
    for (const key of MERC_ATRIBUTOS_TAXA) total[key] += card[key] || 0;
  }
  return Object.fromEntries(MERC_ATRIBUTOS_TAXA.map(key => [key, total[key] / n]));
}
// força (pedido do dono, 19/12/2026: "a força de cada bonequinho, de poder dele"): o dono não soube
// dizer a conta ("não sei como que vai ser medido a força dele") — decisão minha, registrada na
// Bíblia pra ele corrigir se quiser: soma simples dos 7 stats do card.
export function forcaCard(raridade) {
  const s = statsCard(raridade);
  return Object.values(s).reduce((a, b) => a + b, 0);
}
// Habilidades atribuídas por ID. Valores iniciais são pequenos e visíveis; a direção pode rebalancear.
export const MERC_HABILIDADES = [
  ['Fúria de Batalha', '+20% de ataque enquanto estiver com 40% de vida ou menos.'],
  ['Golpe Duplo', '15% de chance de causar 70% de dano extra no golpe.'],
  ['Guarda de Ferro', '+15 de Defesa.'],
  ['Grito de Guerra', '+3 pontos percentuais de bônus de dano.'],
  ['Veia Fria', '+10 pontos percentuais de Resistência.'],
  ['Vigor', 'Recupera 2% da vida máxima ao fim de cada rodada.'],
  ['Sortudo', '+20 pontos de Sorte.'],
  ['Investida', '+50% de dano no primeiro golpe da luta.'],
];

function bonusHabilidadeDano(personagem, rodada, rng) {
  const ids = Array.isArray(personagem.habilidades) ? personagem.habilidades : [personagem.habilidade];
  let fator = 1;
  const vidaMax = Math.max(1, personagem.vidaMax || personagem.vida || 1);
  const proporcao = indice => ids.filter(id => id === indice).length / Math.max(1, ids.length);
  if (proporcao(0) && personagem.vida / vidaMax <= 0.4) fator *= 1 + 0.2 * proporcao(0);
  if (proporcao(1) && rng() < 0.15 * proporcao(1)) fator *= 1.7;
  if (proporcao(7) && rodada === 0) fator *= 1 + 0.5 * proporcao(7);
  return fator;
}
function curarVigor(personagem) {
  const ids = Array.isArray(personagem.habilidades) ? personagem.habilidades : [personagem.habilidade];
  const proporcao = ids.filter(id => id === 5).length / Math.max(1, ids.length);
  if (!proporcao || personagem.vida <= 0) return;
  personagem.vida = Math.min(personagem.vidaMax || personagem.vida, personagem.vida + Math.max(1, (personagem.vidaMax || personagem.vida) * 0.02 * proporcao));
}

// ---------- aleatório com semente (para bases de teste e batalhas reproduzíveis) ----------
export function rngSemente(s) {
  let a = s >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- mapa: distância, tempo e energia ----------
// posições em fração do mapa (0..1) e proporção largura/altura do mapa
export function distanciaLeguas(a, b, proporcao) {
  const L = PROVISORIO.leguasLargura;
  return Math.hypot((a.x - b.x) * L, (a.y - b.y) * L / proporcao);
}
export function tempoViagemSeg(leguas, acelerar = 1) {
  return Math.max(5, Math.round(leguas / PROVISORIO.leguasPorMinuto * 60 / acelerar));
}
export function energiaViagem(leguas) {                // regra do dono: aumenta com a distância
  return Math.max(PROVISORIO.energiaMinima, Math.ceil(leguas * PROVISORIO.energiaPorLegua));
}

// ---------- 1 ataque por dia contra o mesmo jogador ----------
export function diaLocal(t) { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
export function podeAtacarHoje(ultimosAtaques, alvoId, agora) {
  return ultimosAtaques[alvoId] !== diaLocal(agora);
}

// ---------- saque ----------
// 30% de tudo que o defensor tem (produtos e moedas). Arredonda para baixo.
export function calcularSaque(inv) {
  const s = {};
  for (const [k, v] of Object.entries(inv)) { const q = Math.floor((v || 0) * SAQUE); if (q > 0) s[k] = q; }
  return s;
}
export function tirar(inv, s) { for (const [k, v] of Object.entries(s)) inv[k] = Math.max(0, (inv[k] || 0) - v); }
export function somar(inv, s) { for (const [k, v] of Object.entries(s)) inv[k] = (inv[k] || 0) + v; }

// ---------- batalha ----------
// lados: listas de soldados { vida }. A cada rodada os dois lados acertam ao mesmo tempo;
// o dano vai para os soldados da frente. Vida zerada remove da tropa ativa; o serviço arquiva a baixa no histórico.
// modo 'normal': até PROVISORIO.rodadasAtaqueNormal rodadas; vence quem perdeu proporcionalmente menos.
// modo 'eliminar': até uma das tropas acabar. Defensor só é eliminado se a tropa dele acabar.
export function batalhar(atacantes, defensores, opc = {}) {
  const rng = opc.rng || Math.random;
  const bA = opc.bonusA || 0, bD = opc.bonusD || 0, modo = opc.modo || 'normal';
  const enriquecer = s => {
    const carta = /^s\d+$/i.test(String(s?.id || '')) || s?.raridade || s?.estrelas;
    const m = carta ? statsMercenario(s) : null;
    return { ...s, vidaMax: s.vidaMax || s.vida, ataque: s.ataque ?? m?.ataque ?? PROVISORIO.ataqueSoldado,
      defesa: s.defesa ?? m?.defesa ?? 0, critico: s.critico ?? m?.critico ?? 0,
      bonusDano: s.bonusDano ?? m?.bonus ?? 0, resistencia: s.resistencia ?? m?.resistencia ?? 0,
      habilidade: s.habilidade ?? (carta ? indiceHabilidadeMercenario(s) : undefined) };
  };
  const A = atacantes.map((s, i) => ({ ...enriquecer(s), __indiceOriginal: i })), D = defensores.map((s, i) => ({ ...enriquecer(s), __indiceOriginal: i }));
  const vivos = L => L.filter(s => s.vida > 0);
  const vidaTotal = L => L.reduce((t, s) => t + Math.max(0, s.vida) + Math.max(0, s.escudo || 0), 0);
  const vidaIniA = vidaTotal(A) || 1, vidaIniD = vidaTotal(D) || 1;
  const maxR = modo === 'eliminar' ? PROVISORIO.rodadasMaxEliminar : PROVISORIO.rodadasAtaqueNormal;
  const rodadas = [];
  const golpe = (grupo, alvos, bonus, rodada) => {
    const resistencia = alvos.length ? alvos.reduce((n, s) => n + (s.resistencia || 0), 0) / alvos.length : 0;
    return vivos(grupo).reduce((total, s) => {
      let dano = s.ataque * (1 + bonus) * (1 + (s.bonusDano || 0) / 100) * (0.85 + rng() * 0.3);
      dano *= bonusHabilidadeDano(s, rodada, rng);
      if (rng() * 100 < Math.max(0, (s.critico || 0) - resistencia / 2)) dano *= PROVISORIO.golpeCriticoMultiplicador;
      return total + dano;
    }, 0);
  };
  const aplicar = (L, dano) => {
    let mortos = 0, atingidos = 0;
    for (const s of L) {
      if (dano <= 0) break;
      if (s.vida <= 0) continue;
      const mitigacao = 100 + Math.max(0, s.defesa || 0);
      const aplicado = dano * 100 / mitigacao;
      const absorvido = Math.min(Math.max(0, s.escudo || 0), aplicado);
      s.escudo = Math.max(0, (s.escudo || 0) - absorvido);
      const recebido = Math.min(s.vida, aplicado - absorvido); s.vida -= recebido;
      dano -= (absorvido + recebido) * mitigacao / 100;
      if (absorvido > 0 || recebido > 0) atingidos++;
      if (s.vida <= 0) { s.vida = 0; s.escudo = 0; mortos++; }
    }
    return { mortos, atingidos };
  };
  for (let r = 0; r < maxR; r++) {
    const nA = vivos(A).length, nD = vivos(D).length;
    if (!nA || !nD) break;
    const danoA = golpe(A, D, bA, r), danoD = golpe(D, A, bD, r);
    const emD = aplicar(D, danoA), emA = aplicar(A, danoD);
    for (const s of vivos(A)) curarVigor(s);
    for (const s of vivos(D)) curarVigor(s);
    rodadas.push({ mortosA: emA.mortos, mortosD: emD.mortos, atingidosA: emA.atingidos, atingidosD: emD.atingidos, vivosA: vivos(A).length, vivosD: vivos(D).length });
  }
  const restA = vivos(A).length, restD = vivos(D).length;
  let venceu;
  if (!restD && restA) venceu = true;
  else if (!restA) venceu = false;
  else if (modo === 'eliminar') venceu = false;            // não chegou ao fim: conta como não vencido
  else venceu = vidaTotal(A) / vidaIniA > vidaTotal(D) / vidaIniD;
  const originaisVivos = (grupo, originais) => grupo.filter(s => s.vida > 0).map(s => ({ ...originais[s.__indiceOriginal], vida: s.vida, escudo: s.escudo || 0 }));
  return {
    venceu, rodadas,
    eliminado: modo === 'eliminar' && venceu && restD === 0,
    sobreviventesA: originaisVivos(A, atacantes), sobreviventesD: originaisVivos(D, defensores),
    mortosA: atacantes.length - restA, mortosD: defensores.length - restD,
  };
}

// PvP usa um comandante por lado e o mesmo motor de golpe simultâneo da Caçada. Ataque, vida e
// defesa vêm da formação agregada; taxas e habilidades vêm da média/lista das cartas da formação.
export function dueloComandantes(statsA, statsD, vidaA, vidaD, bonusA = 0, bonusD = 0, rng = Math.random) {
  const taxaA = statsA.taxas || { critico: statsA.criticoEstrelas || statsA.critico || 0, resistencia: statsA.resistenciaEstrelas || statsA.resistencia || 0, bonus: statsA.bonus || 0 };
  const taxaD = statsD.taxas || { critico: statsD.criticoEstrelas || statsD.critico || 0, resistencia: statsD.resistenciaEstrelas || statsD.resistencia || 0, bonus: statsD.bonus || 0 };
  const a = { id: 'atacante', nome: 'Atacante', bonus: bonusA, personagens: [{ vida: Math.max(0, vidaA), vidaMax: Math.max(1, statsA.vida || vidaA), escudo: Math.max(0, statsA.defesa || 0), critico: taxaA.critico || 0, resistencia: taxaA.resistencia || 0, bonusDano: taxaA.bonus || 0, ataque: Math.max(0, statsA.ataque || 0), habilidades: statsA.habilidades || [] }] };
  const d = { id: 'defensor', nome: 'Defensor', bonus: bonusD, personagens: [{ vida: Math.max(0, vidaD), vidaMax: Math.max(1, statsD.vida || vidaD), escudo: Math.max(0, statsD.defesa || 0), critico: taxaD.critico || 0, resistencia: taxaD.resistencia || 0, bonusDano: taxaD.bonus || 0, ataque: Math.max(0, statsD.ataque || 0), habilidades: statsD.habilidades || [] }] };
  const resultado = sobrevivaBatalha([a, d], rng, { desempatarDuelo: true, rodadas: PROVISORIO.rodadasMaxEliminar, duracaoMs: PROVISORIO.cacadaOndaDuracaoMs });
  const finalA = resultado.estadoFinal.find(x => x.id === 'atacante').vivos[0] || { vida: 0, escudo: 0 };
  const finalD = resultado.estadoFinal.find(x => x.id === 'defensor').vivos[0] || { vida: 0, escudo: 0 };
  const vidaRestanteA = Math.max(0, finalA.vida || 0), vidaRestanteD = Math.max(0, finalD.vida || 0);
  const escudoRestanteA = Math.max(0, finalA.escudo || 0), escudoRestanteD = Math.max(0, finalD.escudo || 0);
  const poderA = vidaRestanteA + escudoRestanteA, poderD = vidaRestanteD + escudoRestanteD;
  const venceuA = vidaRestanteA > 0 && (vidaRestanteD <= 0 || poderA > poderD);
  return { venceuA, vidaRestanteA, vidaRestanteD, escudoRestanteA, escudoRestanteD,
    log: resultado.log, vidaMaxA: statsA.vida || 0, vidaMaxD: statsD.vida || 0,
    escudoMaxA: statsA.defesa || 0, escudoMaxD: statsD.defesa || 0,
    statsA: { ...statsA }, statsD: { ...statsD } };
}

// ---------- "Sobreviva e ganhe": etapas de 5 mapas sequenciais, até 5 jogadores por mapa, bots preenchem o que faltar ----------
// Sem relógio automático: cada mapa só começa a contar (3 min de inscrição) quando alguém clica para iniciar.
// O mapa seguinte libera assim que a luta do mapa atual começa a rodar (não precisa esperar terminar).
// Ao completar os 5 mapas de uma etapa, a próxima abre com 5 mapas novos.
export const SOBREVIVA_MAPAS_ETAPA_1 = ['Arena dos Ferros', 'Campo de Cinzas', 'Planície de Valdora', 'Fosso dos Lobos', 'Portal Sombrio'];
const BANCO_NOMES_MAPAS_SOBREVIVA = ['Vale Corvo-Negro', 'Ruínas de Aschen', 'Desfiladeiro Uivante', 'Charco Podre', 'Colina do Juramento',
  'Trincheira Gelada', 'Bosque Cinza', 'Posto Abandonado', 'Garganta do Dragão', 'Campina Vermelha', 'Torre Caída', 'Pântano Sussurrante',
  'Clareira dos Ossos', 'Rochedo Partido', 'Vau do Lamento'];
// nomes dos 5 mapas de uma etapa: a primeira etapa usa os nomes fixos aprovados pelo dono; as seguintes sorteiam do banco.
export function sobrevivaNomesEtapa(numeroEtapa, rng) {
  if (numeroEtapa <= 1) return [...SOBREVIVA_MAPAS_ETAPA_1];
  const banco = [...BANCO_NOMES_MAPAS_SOBREVIVA], nomes = [];
  for (let i = 0; i < PROVISORIO.sobrevivaMapasPorEtapa; i++) {
    if (!banco.length) { nomes.push('Campo de Batalha ' + numeroEtapa + '.' + (i + 1)); continue; }
    nomes.push(banco.splice(Math.floor(rng() * banco.length), 1)[0]);
  }
  return nomes;
}
const NOMES_BOT_SOBREVIVA = ['Esquadrão do Corvo', 'Guarda da Bruma', 'Lâminas de Ferro', 'Punho de Pedra', 'Alcateia Cinzenta', 'Irmandade Vermelha'];
// bots sempre recebem um bônus de dano (sobrevivaBotBonusMin a Max): "um pouco mais superior" que o jogador real,
// qualquer que seja a quantidade ou a vida dos personagens dele (regra do dono: nunca igual, nunca mais fraco).
export function sobrevivaCriarBots(qtd, rng) {
  const bots = [];
  for (let i = 0; i < qtd; i++) {
    const n = 5 + Math.floor(rng() * (PROVISORIO.sobrevivaMaxPersonagens - 4));
    const bonus = PROVISORIO.sobrevivaBotBonusMin + rng() * (PROVISORIO.sobrevivaBotBonusMax - PROVISORIO.sobrevivaBotBonusMin);
    bots.push({ id: 'bot' + i, nome: NOMES_BOT_SOBREVIVA[i % NOMES_BOT_SOBREVIVA.length], bonus,
      personagens: Array.from({ length: n }, () => ({ vida: Math.round(PROVISORIO.sobrevivaVidaMax * (0.7 + rng() * 0.3)), escudo: PROVISORIO.escudoMax })) });
  }
  return bots;
}
// luta livre entre vários jogadores: a cada rodada, sorteia pares de unidades vivas de donos diferentes e trocam golpe.
// jogadores: [{ id, nome, bonus?, personagens: [{ vida, ataque, defesa, crítico, resistência, habilidade }] }].
// bonus (0 a 1) soma % de dano causado por aquele dono; habilidades e taxas pertencem às cartas.
// opc.rodadas/opc.duracaoMs deixam outro modo (ex.: a Caçada) usar lutas mais curtas sem mexer no Sobreviva e ganhe.
export function sobrevivaBatalha(jogadores, rng, opc = {}) {
  const totalRodadas = opc.rodadas || PROVISORIO.sobrevivaRodadas, duracaoTotalMs = opc.duracaoMs || PROVISORIO.sobrevivaLutaMs;
  const estado = jogadores.map(j => ({ id: j.id, nome: j.nome, bonus: j.bonus || 0, vivos: j.personagens.map(p => ({
    id: p.id, vida: p.vida, vidaMax: p.vidaMax || p.vida, escudo: p.escudo || 0, ataque: p.ataque || PROVISORIO.ataqueSoldado,
    // Defesa/Crítico/Bônus/Resistência (dono, 21/12/2026): quem não informa esses 4 campos (monstros,
    // bots) fica em 0 — a conta abaixo então reduz pro exato comportamento de antes, sem crítico nem mitigação.
    defesa: p.defesa || 0, critico: p.critico || 0, bonusDano: p.bonusDano || 0, resistencia: p.resistencia || 0,
    habilidade: p.habilidade, habilidades: p.habilidades,
  })) }));
  // vida de cada um ANTES do primeiro golpe (pedido do dono, 19/12/2026: "barrinha em cima da cabeça" dos
  // duelos da Caçada) — guardado à parte pra servir de referência de "cheio" da barra, sem mudar em nada
  // o cálculo da luta em si (só leitura adicional do que cada personagem já tinha).
  const vidaMax = Object.fromEntries(jogadores.map(j => [j.id, j.personagens.map(p => p.vida)]));
  const escudoMax = Object.fromEntries(jogadores.map(j => [j.id, j.personagens.map(p => p.escudo || 0)]));
  const log = [];
  const duracaoRodadaMs = duracaoTotalMs / totalRodadas;
  const contarVivos = () => Object.fromEntries(estado.map(j => [j.id, j.vivos.filter(p => p.vida > 0).length]));
  // vida de cada um no instante atual (mesma ordem/índice de `vidaMax` e de `personagens`) — permite animar
  // a barrinha descendo de verdade, replay por tempo decorrido, igual já faz `sobrevivaHtmlLuta` com `log`.
  const snapshotVidas = () => Object.fromEntries(estado.map(j => [j.id, j.vivos.map(p => p.vida)]));
  const snapshotEscudos = () => Object.fromEntries(estado.map(j => [j.id, j.vivos.map(p => p.escudo || 0)]));
  for (let r = 0; r < totalRodadas; r++) {
    if (estado.filter(j => j.vivos.some(p => p.vida > 0)).length <= 1) break;
    const unidades = [];
    for (const j of estado) for (const p of j.vivos) if (p.vida > 0) unidades.push({ dono: j.id, p });
    for (let i = unidades.length - 1; i > 0; i--) { const k = Math.floor(rng() * (i + 1));[unidades[i], unidades[k]] = [unidades[k], unidades[i]]; }
    const usados = new Set(), eventos = [];
    for (const u of unidades) {
      if (usados.has(u)) continue;
      const alvo = unidades.find(o => o !== u && !usados.has(o) && o.dono !== u.dono);
      if (!alvo) continue;
      usados.add(u); usados.add(alvo);
      const donoU = estado.find(j => j.id === u.dono), donoAlvo = estado.find(j => j.id === alvo.dono);
      // Golpe: Bônus aumenta o dano causado; Defesa de quem apanha reduz (mitigação); Crítico do
      // atacante menos metade da Resistência de quem apanha vira a chance de sair crítico (x1.5).
      const golpe = (atacante, dono, alvoP) => {
        let dano = atacante.ataque * (0.85 + rng() * 0.3) * (1 + dono.bonus) * (1 + (atacante.bonusDano || 0) / 100);
        dano *= bonusHabilidadeDano(atacante, r, rng);
        dano *= 100 / (100 + (alvoP.defesa || 0));
        const chanceCritico = Math.max(0, (atacante.critico || 0) - (alvoP.resistencia || 0) / 2);
        if (rng() * 100 < chanceCritico) dano *= PROVISORIO.golpeCriticoMultiplicador;
        return dano;
      };
      const dParaAlvo = golpe(u.p, donoU, alvo.p);
      const dParaU = golpe(alvo.p, donoAlvo, u.p);
      const aplicarDano = (personagem, dano) => {
        const absorvido = Math.min(personagem.escudo || 0, dano);
        personagem.escudo = Math.max(0, (personagem.escudo || 0) - absorvido);
        personagem.vida = Math.max(0, personagem.vida - Math.max(0, dano - absorvido));
        if (personagem.vida <= 0) personagem.escudo = 0;
      };
      // Só no duelo de comandantes. Se ambos cairiam, interrompe o golpe
      // do perdedor na fração da rodada em que ele ficou sem energia.
      const reservaU = u.p.vida + u.p.escudo;
      const reservaAlvo = alvo.p.vida + alvo.p.escudo;
      if (opc.desempatarDuelo && dParaU >= reservaU && dParaAlvo >= reservaAlvo) {
        const tempoU = reservaU / dParaU;
        const tempoAlvo = reservaAlvo / dParaAlvo;
        const venceU = tempoU > tempoAlvo || (tempoU === tempoAlvo && rng() < 0.5);
        const vencedor = venceU ? u.p : alvo.p;
        const perdedor = venceU ? alvo.p : u.p;
        const recebido = venceU ? dParaU : dParaAlvo;
        // Evita exibir zero no replay sem recuperar energia de quem já tinha menos de 1.
        const piso = Math.min(1, vencedor.vida);
        aplicarDano(vencedor, recebido * Math.min(tempoU, tempoAlvo));
        vencedor.vida = Math.max(piso, vencedor.vida);
        perdedor.vida = perdedor.escudo = 0;
      } else {
        aplicarDano(u.p, dParaU);
        aplicarDano(alvo.p, dParaAlvo);
      }
      curarVigor(u.p); curarVigor(alvo.p);
      eventos.push({ a: u.dono, d: alvo.dono, mortoA: u.p.vida <= 0, mortoD: alvo.p.vida <= 0 });
    }
    log.push({ r, t: r * duracaoRodadaMs, eventos, sobreviventes: contarVivos(), vidas: snapshotVidas(), escudos: snapshotEscudos() });
  }
  return { log, estadoFinal: estado, sobreviventes: contarVivos(), vidaMax, escudoMax, duracaoRodadaMs };
}
// desempate: quem tem mais sobreviventes ganha; empatando, os 2 com mais vida somada se enfrentam até o fim.
export function sobrevivaVencedor(resultado, rng) {
  const vivos = Object.entries(resultado.sobreviventes);
  const max = Math.max(...vivos.map(([, n]) => n));
  const empatados = vivos.filter(([, n]) => n === max).map(([id]) => id);
  if (empatados.length <= 1) return { vencedorId: empatados[0] ?? null, desempate: null };
  const porVida = empatados.map(id => {
    const j = resultado.estadoFinal.find(x => x.id === id), v = j.vivos.filter(p => p.vida > 0);
    return { id, nome: j.nome, vida: v.reduce((t, p) => t + p.vida + (p.escudo || 0), 0), vivos: v };
  }).sort((a, b) => b.vida - a.vida);
  const [j1, j2] = porVida;
  const duelo = batalhar(j1.vivos, j2.vivos, { modo: 'eliminar', rng });
  return { vencedorId: duelo.venceu ? j1.id : j2.id, desempate: { aId: j1.id, aNome: j1.nome, dId: j2.id, dNome: j2.nome, duelo } };
}

// ---------- "Caçada": guerreiros de reserva (fora da formação do comandante) lutam agregados ----------
export const CACADA_MONSTROS = [
  { n: 1, nome: 'Esqueleto Guerreiro' },
  { n: 2, nome: 'Esqueleto Arqueiro' },
  { n: 3, nome: 'Lobo Sombrio' },
  { n: 4, nome: 'Goblin' },
  { n: 5, nome: 'Zumbi' },
  { n: 6, nome: 'Aranha Gigante' },
  { n: 7, nome: 'Orc' },
  { n: 8, nome: 'Bandido Encapuzado' },
  { n: 9, nome: 'Slime' },
  { n: 10, nome: 'Espectro' },
];
// uma onda de monstros para a classe dada. A classe só define a FORÇA (vida/bônus/quantidade); o DONO pediu
// (19/12/2026, depois de ver só 1 tipo de cada vez: "eu quero misturado... nós criamos aranha, lobo, cadê?")
// pra onda trazer vários tipos de monstro JUNTOS, não um só — por isso cada onda sorteia 1 a 3 tipos (sempre
// incluindo o "principal" da classe atual, pra ainda ter sentido de progressão) e reparte os defensores entre eles.
export function cacadaOnda(classe, qtdSoldadosEnviados, rng) {
  const vida = Math.round(PROVISORIO.cacadaVidaBase + (classe - 1) * PROVISORIO.cacadaVidaPorClasse);
  const bonus = PROVISORIO.cacadaBonusBase + (classe - 1) * PROVISORIO.cacadaBonusPorClasse;
  const qtd = Math.max(1, Math.min(Math.max(1, qtdSoldadosEnviados), PROVISORIO.cacadaQtdBase + Math.floor((classe - 1) / PROVISORIO.cacadaQtdPorClasses)));
  const principal = CACADA_MONSTROS[(classe - 1) % CACADA_MONSTROS.length];
  const tipos = [principal];
  const qtdTipos = qtd >= 3 ? 2 + Math.floor(rng() * 2) : qtd >= 2 ? 2 : 1; // 1 a 3 tipos, limitado por quantos monstros cabem
  while (tipos.length < Math.min(qtdTipos, qtd, CACADA_MONSTROS.length)) {
    const cand = CACADA_MONSTROS[Math.floor(rng() * CACADA_MONSTROS.length)];
    if (!tipos.includes(cand)) tipos.push(cand);
  }
  const defensores = Array.from({ length: qtd }, (_, k) => ({ vida, tipo: tipos[k % tipos.length].n }));
  return { classe, tipos, bonus, defensores };
}
// Chance de a Caçada deixar cair GMC, por monstro morto (dono, 22/12/2026: "farma somente GMC, mais
// nada... pode colocar 40% e vai diminuindo até chegar 5%"). Cai conforme a classe sobe (dungeon
// infinita, sempre mais difícil) e nunca passa do piso mínimo. Decaimento escolhido por mim pra chegar
// no piso por volta da classe 15 (1,5 ciclo dos 10 tipos de monstro) — ajustável pelo dono.
export function cacadaChanceGmc(classe) {
  const queda = (classe - 1) * PROVISORIO.cacadaGmcChanceDecaimentoPorClasse;
  return Math.max(PROVISORIO.cacadaGmcChanceMin, PROVISORIO.cacadaGmcChanceBase - queda);
}
// 1 onda da dungeon (dono, 22/12/2026: "não vai ser outros jogadores, vai ser solo" — tira os times de
// bot que existiam antes; "cada um dos guerreiros tem vida própria de verdade" — cada guerreiro VIVO
// enviado pra Caçada (soldadosVivos, já sem os que morreram) entra como seu PRÓPRIO personagem na luta
// (mesmo padrão de statsMercenario já usado em todo o resto do jogo), não mais somados numa unidade só —
// por isso cada um pode levar dano e morrer de verdade, individualmente, dentro da própria onda (o
// chamador aplica vida/escudo finais de volta em cada soldado real — ver resolveHuntWave em
// idlewar-service.mjs). Monstros continuam unidades próprias; não tem mais bots. Sorte (média do grupo)
// aumenta a CHANCE de cada monstro morto deixar 1 GMC cair (único prêmio da Caçada agora), não a
// quantidade — igual ao farm dos mapas (1+sorte/100), diferente da versão anterior (recompensa fixa).
export function cacadaRodada(classe, soldadosVivos, bonusEu, rng) {
  const onda = cacadaOnda(classe, PROVISORIO.cacadaMaxSoldados, rng);
  const taxas = statsComandanteTaxas(soldadosVivos);
  const personagensEu = (soldadosVivos || []).map(s => {
    const m = statsMercenario(s);
    return { id: s.id, vida: Math.max(0, s.vida || 0), vidaMax: energiaMaxGuerreiro(s), escudo: Math.max(0, s.escudo || 0), ataque: m.ataque,
      defesa: m.defesa || 0, critico: m.critico || 0, bonusDano: m.bonus || 0, resistencia: m.resistencia || 0,
      habilidade: indiceHabilidadeMercenario(s) };
  });
  const jogadores = [
    { id: 'eu', nome: 'Comandante', bonus: bonusEu, personagens: personagensEu },
    { id: 'monstros', nome: 'Monstros', bonus: onda.bonus, personagens: onda.defensores },
  ];
  const resultado = sobrevivaBatalha(jogadores, rng, { rodadas: PROVISORIO.cacadaRodadas, duracaoMs: PROVISORIO.cacadaOndaDuracaoMs });
  const monstrosFinal = resultado.estadoFinal.find(j => j.id === 'monstros').vivos;
  const killed = monstrosFinal.filter(m => m.vida <= 0).length;
  const chance = Math.min(1, cacadaChanceGmc(classe) * (1 + (taxas.sorte || 0) / 100));
  let gmc = 0;
  for (let i = 0; i < killed; i++) if (rng() < chance) gmc++;
  return { onda, resultado, killed, gmc };
}
