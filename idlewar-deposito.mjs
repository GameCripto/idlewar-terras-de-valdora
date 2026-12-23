// Entrada de ANT real no Idle War (regras do dono, 21/12/2026): token ANTV2 na Polygon, taxa de 5% e, do líquido,
// 80% no saldo e 20% no baú PvP. O servidor só LÊ a rede: não tem chave e nunca assina nem envia nada.
// O pedido recebe um valor exato e único; o crédito só acontece quando a rede confirma token, destino e valor.
// DESLIGADO por padrão: exige IDLEWAR_ANT_DEPOSIT_ADDRESS e recusa ligar no modo de teste, onde existe ANT de mentira.
import { randomInt, randomUUID } from 'node:crypto';
import { advanceIdleWarState, creditIncome, lockOrCreateState, saveState } from './idlewar-service.mjs';

export const ANT_CONTRATO_EXIBIR = '0xFF9DdC8AA72227c7A20868d0dFC525338ef9c952', ANT_CONTRATO = ANT_CONTRATO_EXIBIR.toLowerCase();
export const TAXA_DEPOSITO_PCT = 5;
const CASAS = 18n, UNIDADE = 10n ** CASAS, PASSO_IDENT = 10n ** 12n, CONFIRMACOES = 30, MAXIMO = 1_000_000;
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const RPCS = ['https://polygon-bor-rpc.publicnode.com', 'https://polygon.drpc.org'];
const falha = (message, status = 400) => Object.assign(new Error(message), { status });
const soChaves = (d, chaves) => { if (!d || typeof d !== 'object' || Array.isArray(d) || Object.keys(d).some(k => !chaves.includes(k))) throw falha('A requisição contém campos não permitidos.'); };
const enderecoDoTopico = t => '0x' + String(t || '').slice(-40).toLowerCase();

export function configDeposito(env = process.env) {
  const carteira = String(env.IDLEWAR_ANT_DEPOSIT_ADDRESS || '').trim().toLowerCase();
  const ativo = /^0x[a-f0-9]{40}$/.test(carteira) && carteira !== ANT_CONTRATO && env.IDLEWAR_TEST_MODE !== '1';
  return { ativo, carteira: ativo ? carteira : null };
}
export async function rpcPolygon(method, params) {
  let ultimo;
  for (const url of RPCS) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
      const d = await r.json(); if (d.error || !('result' in d)) throw new Error('erro da rede'); return d.result;
    } catch (e) { ultimo = e; }
  }
  throw Object.assign(falha('A rede Polygon não respondeu agora. Tente de novo em instantes.', 503), { cause: ultimo });
}
export async function migrarDepositos(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS idlewar_ant_deposits(
    id text PRIMARY KEY, player_id text NOT NULL REFERENCES idlewar_players(id),
    amount integer NOT NULL CHECK(amount > 0), pay_raw numeric(40,0) NOT NULL, wallet text NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','credited')), tx_hash text UNIQUE, from_address text,
    fee numeric(20,8), balance_credit numeric(20,8), vault_credit numeric(20,8),
    created_at timestamptz NOT NULL DEFAULT now(), credited_at timestamptz)`);
  // 23/12/2026: a exclusão de conta (ver auth-idlewar.mjs, ação "erase") desvincula os depósitos do jogador
  // apagado para preservar o histórico financeiro sem travar na forma exclusão — por isso a coluna
  // player_id precisa aceitar NULL aqui.
  await pool.query('ALTER TABLE idlewar_ant_deposits ALTER COLUMN player_id DROP NOT NULL');
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS idlewar_ant_deposits_pending ON idlewar_ant_deposits(wallet,pay_raw) WHERE status='pending'");
  await pool.query('CREATE INDEX IF NOT EXISTS idlewar_ant_deposits_player ON idlewar_ant_deposits(player_id,created_at DESC)');
}
const valorExato = raw => { const n = BigInt(raw), f = (n % UNIDADE).toString().padStart(18, '0').replace(/0+$/, ''); return (n / UNIDADE).toString() + (f ? '.' + f : ''); };
const visao = r => ({ id: r.id, amount: Number(r.amount), pay: valorExato(r.pay_raw), wallet: r.wallet, status: r.status, txHash: r.tx_hash,
  fee: r.fee == null ? null : Number(r.fee), balance: r.balance_credit == null ? null : Number(r.balance_credit), vault: r.vault_credit == null ? null : Number(r.vault_credit),
  createdAt: new Date(r.created_at).getTime() });

export async function lerDepositos(pool, playerId, cfg = configDeposito()) {
  const { rows } = await pool.query('SELECT * FROM idlewar_ant_deposits WHERE player_id=$1 ORDER BY created_at DESC LIMIT 20', [playerId]);
  return { enabled: cfg.ativo, network: 'Polygon', symbol: 'ANTV2', contract: ANT_CONTRATO_EXIBIR, feePct: TAXA_DEPOSITO_PCT, deposits: rows.map(visao) };
}
export async function criarDeposito(pool, playerId, dados, cfg = configDeposito()) {
  if (!cfg.ativo) throw falha('O depósito de ANT ainda não está aberto.', 409);
  soChaves(dados, ['amount']);
  if (!Number.isSafeInteger(dados.amount) || dados.amount < 1 || dados.amount > MAXIMO) throw falha('Informe um valor inteiro de 1 a 1.000.000 ANT.');
  const { rows: [aberto] } = await pool.query("SELECT * FROM idlewar_ant_deposits WHERE player_id=$1 AND status='pending' AND amount=$2 AND wallet=$3 LIMIT 1", [playerId, dados.amount, cfg.carteira]);
  if (aberto) return { deposit: visao(aberto) };
  const { rows: [{ c }] } = await pool.query("SELECT count(*)::int AS c FROM idlewar_ant_deposits WHERE player_id=$1 AND status='pending'", [playerId]);
  if (c >= 5) throw falha('Você já tem 5 depósitos pendentes. Conclua um deles antes.', 429);
  for (let i = 0; i < 30; i++) {
    const pagar = BigInt(dados.amount) * UNIDADE + BigInt(randomInt(1, 10_000)) * PASSO_IDENT;
    const { rows } = await pool.query(`INSERT INTO idlewar_ant_deposits(id,player_id,amount,pay_raw,wallet) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT DO NOTHING RETURNING *`, [randomUUID(), playerId, dados.amount, pagar.toString(), cfg.carteira]);
    if (rows[0]) return { deposit: visao(rows[0]) };
  }
  throw falha('Não consegui reservar esse valor. Tente outro.', 409);
}
// O destino vem do pedido gravado, não da configuração: trocar a carteira depois não perde depósito já enviado.
export async function confirmarDeposito(pool, playerId, dados, { rpc = rpcPolygon, now = Date.now() } = {}) {
  soChaves(dados, ['depositId', 'txHash']);
  const hash = String(dados.txHash || '').trim().toLowerCase();
  if (!/^0x[a-f0-9]{64}$/.test(hash)) throw falha('Código da transação inválido (0x e 64 caracteres).');
  if (typeof dados.depositId !== 'string' || dados.depositId.length > 64) throw falha('Depósito inválido.');
  const { rows: [dep] } = await pool.query('SELECT * FROM idlewar_ant_deposits WHERE id=$1 AND player_id=$2', [dados.depositId, playerId]);
  if (!dep) throw falha('Depósito não encontrado.', 404);
  if (dep.status === 'credited') { if (dep.tx_hash !== hash) throw falha('Este depósito já foi creditado por outra transação.', 409); return { deposit: visao(dep), credited: true }; }
  const recibo = await rpc('eth_getTransactionReceipt', [hash]);
  if (!recibo) return { deposit: visao(dep), credited: false, confirmations: 0, needed: CONFIRMACOES };
  if (recibo.status !== '0x1') throw falha('Essa transação falhou na Polygon. Nenhum valor foi transferido.', 409);
  const pagos = (recibo.logs || []).filter(l => l.removed !== true && String(l.address).toLowerCase() === ANT_CONTRATO && l.topics?.length === 3
    && l.topics[0] === TRANSFER && enderecoDoTopico(l.topics[2]) === dep.wallet && BigInt(l.data) === BigInt(dep.pay_raw));
  if (pagos.length !== 1) throw falha('Essa transação não é o pagamento deste pedido (token, destino ou valor diferente).', 409);
  const confirmacoes = Number(BigInt(await rpc('eth_blockNumber', [])) - BigInt(recibo.blockNumber) + 1n);
  if (confirmacoes < CONFIRMACOES) return { deposit: visao(dep), credited: false, confirmations: Math.max(0, confirmacoes), needed: CONFIRMACOES };
  const bloco = await rpc('eth_getBlockByNumber', [recibo.blockNumber, false]);
  if (!bloco || bloco.hash !== recibo.blockHash) throw falha('A rede ainda está confirmando essa transação. Tente de novo em instantes.', 409);
  if (Number(BigInt(bloco.timestamp)) < Math.floor(new Date(dep.created_at).getTime() / 1000) - 120) throw falha('Essa transação é anterior ao pedido.', 409);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [trava] } = await client.query('SELECT * FROM idlewar_ant_deposits WHERE id=$1 AND player_id=$2 FOR UPDATE', [dep.id, playerId]);
    if (trava.status === 'credited') { await client.query('COMMIT'); return { deposit: visao(trava), credited: true }; }
    const taxa = trava.amount * TAXA_DEPOSITO_PCT / 100;
    const linha = await lockOrCreateState(client, playerId, now), estado = advanceIdleWarState(linha.state, now);
    const { player, vault } = creditIncome(estado, 'ant', trava.amount - taxa);
    await saveState(client, playerId, estado, linha.revision, now);
    const { rows: [pronto] } = await client.query(`UPDATE idlewar_ant_deposits SET status='credited',tx_hash=$2,from_address=$3,fee=$4,balance_credit=$5,vault_credit=$6,credited_at=now()
      WHERE id=$1 RETURNING *`, [trava.id, hash, enderecoDoTopico(pagos[0].topics[1]), taxa, player, vault]);
    await client.query('COMMIT');
    return { deposit: visao(pronto), credited: true };
  } catch (e) { await client.query('ROLLBACK'); if (e.code === '23505') throw falha('Essa transação já foi usada em outro depósito.', 409); throw e; } finally { client.release(); }
}
