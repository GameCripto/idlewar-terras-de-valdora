// Rede simulada: nenhum token real. Os testes de banco rodam só com IDLEWAR_TEST_DB apontando para um Postgres descartável.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ANT_CONTRATO, configDeposito, criarDeposito, confirmarDeposito, lerDepositos, migrarDepositos } from '../idlewar-deposito.mjs';
const CARTEIRA = '0x' + 'ab'.repeat(20), cfg = { ativo: true, carteira: CARTEIRA }, semBanco = !process.env.IDLEWAR_TEST_DB;
test('depósito de ANT nasce desligado e não liga no modo de teste', async () => {
  assert.equal(configDeposito({}).ativo, false);
  assert.equal(configDeposito({ IDLEWAR_ANT_DEPOSIT_ADDRESS: 'errado' }).ativo, false);
  assert.equal(configDeposito({ IDLEWAR_ANT_DEPOSIT_ADDRESS: ANT_CONTRATO }).ativo, false);
  assert.equal(configDeposito({ IDLEWAR_ANT_DEPOSIT_ADDRESS: CARTEIRA, IDLEWAR_TEST_MODE: '1' }).ativo, false);
  assert.equal(configDeposito({ IDLEWAR_ANT_DEPOSIT_ADDRESS: CARTEIRA }).ativo, true);
  await assert.rejects(criarDeposito(null, 'x', { amount: 10 }, { ativo: false }), /ainda não está aberto/);
});
test('depósito credita uma vez, com 5% de taxa e 80/20, e recusa pagamento errado', { skip: semBanco }, async () => {
  const pg = (await import('pg')).default, pool = new pg.Pool({ connectionString: process.env.IDLEWAR_TEST_DB });
  try {
    const { migrateIdleWarState } = await import('../idlewar-service.mjs');
    await pool.query('CREATE TABLE IF NOT EXISTS idlewar_players(id text PRIMARY KEY,nickname text NOT NULL,nickname_key text NOT NULL UNIQUE,password_salt text NOT NULL,password_hash text NOT NULL,created_at timestamptz NOT NULL DEFAULT now())');
    await migrateIdleWarState(pool); await migrarDepositos(pool); await migrarDepositos(pool);
    const sufixo = Date.now().toString(36), A = 'depA' + sufixo, B = 'depB' + sufixo;
    for (const id of [A, B]) await pool.query("INSERT INTO idlewar_players(id,nickname,nickname_key,password_salt,password_hash) VALUES($1,$1,$1,'','')", [id]);
    const hash = n => '0x' + (sufixo.split('').map(c => c.charCodeAt(0).toString(16)).join('') + n).padStart(64, '0');
    const rede = (dep, o = {}) => async m => m === 'eth_blockNumber' ? '0x' + (1000 + (o.conf ?? 30) - 1).toString(16)
      : m === 'eth_getBlockByNumber' ? { hash: o.outroBloco ? '0xoutro' : '0xb', timestamp: '0x' + Math.floor(Date.now() / 1000 - (o.idade || 0)).toString(16) }
      : o.semRecibo ? null : { status: o.status || '0x1', blockNumber: '0x3e8', blockHash: '0xb', logs: [{ address: o.token || ANT_CONTRATO,
        topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', '0x' + '0'.repeat(24) + 'cd'.repeat(20), '0x' + '0'.repeat(24) + (o.para || CARTEIRA).slice(2)],
        data: '0x' + (BigInt(dep.raw) + BigInt(o.extra || 0)).toString(16) }] };
    const novo = async (id, amount) => { const d = (await criarDeposito(pool, id, { amount }, cfg)).deposit; d.raw = (await pool.query('SELECT pay_raw FROM idlewar_ant_deposits WHERE id=$1', [d.id])).rows[0].pay_raw; return d; };
    const d = await novo(A, 100), conf = (o, quem = A, n = '1') => confirmarDeposito(pool, quem, { depositId: d.id, txHash: hash(n) }, { rpc: rede(d, o) });
    assert.match(d.pay, /^100\.00\d+$/); assert.equal((await novo(A, 100)).id, d.id, 'mesmo pedido não duplica');
    for (const o of [{ token: CARTEIRA }, { para: '0x' + 'ee'.repeat(20) }, { extra: 1 }, { extra: -1 }]) await assert.rejects(conf(o), /não é o pagamento/);
    await assert.rejects(conf({ status: '0x0' }), /falhou/); await assert.rejects(conf({ idade: 9999 }), /anterior/); await assert.rejects(conf({ outroBloco: true }), /confirmando/);
    await assert.rejects(conf({}, B), /não encontrado/);
    assert.equal((await conf({ conf: 29 })).credited, false); assert.equal((await conf({ semRecibo: true })).credited, false);
    const juntos = await Promise.all([conf({}), conf({}), conf({})]); assert.ok(juntos.every(r => r.credited));
    const { rows: [s] } = await pool.query('SELECT state FROM idlewar_game_state WHERE player_id=$1', [A]);
    assert.deepEqual([s.state.bens.ant, s.state.pvpBau.ant], [76, 19], 'três confirmações juntas creditam uma vez só');
    const e = await novo(B, 7);
    await assert.rejects(confirmarDeposito(pool, B, { depositId: e.id, txHash: hash('1') }, { rpc: rede(e) }), /já foi usada/);
    assert.equal((await pool.query('SELECT 1 FROM idlewar_game_state WHERE player_id=$1', [B])).rows.length, 0, 'recusa não deixa crédito');
    const lista = (await lerDepositos(pool, A, cfg)).deposits; assert.deepEqual([lista[0].fee, lista[0].balance, lista[0].vault], [5, 76, 19]);
    for (const amount of [0, 1.5, -1, 1_000_001, '10']) await assert.rejects(criarDeposito(pool, A, { amount }, cfg), /inteiro/);
  } finally { await pool.end(); }
});
