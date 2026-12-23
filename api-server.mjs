// API exclusiva da versão Idle War na Hostinger; o navegador não contém regras de saldo/permissão.
import { createHash } from 'node:crypto';
import pg from 'pg';
import { migrateIdleWarState, readIdleWarState, runIdleWarAction, listIdleWarOpponents, listIdleWarMarket } from './idlewar-service.mjs';
import { migrarDepositos, lerDepositos, criarDeposito, confirmarDeposito } from './idlewar-deposito.mjs';
import { getIdleWarSession, requireGameAccess, migrateIdleWarAuth, handleIdleWarAuthRoute, recordIdleWarPlayerActivity } from './auth-idlewar.mjs';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL é obrigatório.');
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 8, connectionTimeoutMillis: 20_000,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined });
pool.on('error', e => console.error('idlewar_pool_error', e?.message || 'erro'));
const port = Number(process.env.PORT || 4174);
const testMode = false;
const publicOrigin = String(process.env.PUBLIC_ORIGIN || 'https://idlewarterrasdevaldora.tech').replace(/\/$/, '');
const origins = new Set([publicOrigin, 'https://www.idlewarterrasdevaldora.tech', 'http://localhost:4173', ...(process.env.WEB_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean)]);
const hash = value => createHash('sha256').update(String(value)).digest('hex');
function send(res, status, value, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
    'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'", ...headers });
  res.end(JSON.stringify(value));
}
function cors(req) {
  const origin = req.headers.origin;
  if (origin && !origins.has(origin)) throw Object.assign(new Error('Origem não autorizada.'), { status: 403 });
  return origin ? { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'Origin' } : {};
}
async function body(req, limit = 16_000) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > limit) throw Object.assign(new Error('Requisição muito grande.'), { status: 413 }); chunks.push(chunk); }
  try { const value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (!value || Array.isArray(value) || typeof value !== 'object') throw Error(); return value;
  } catch { throw Object.assign(new Error('Dados inválidos.'), { status: 400 }); }
}
async function gamePlayer(req) { const player = await getIdleWarSession(pool, req); requireGameAccess(player); return player; }

await migrateIdleWarAuth(pool);
await migrateIdleWarState(pool);
await migrarDepositos(pool);

const server = (await import('node:http')).createServer(async (req, res) => {
  let headers = {};
  try {
    const url = new URL(req.url, 'http://localhost'); headers = cors(req);
    if (req.method === 'OPTIONS') { res.writeHead(204, headers); res.end(); return; }
    if (url.pathname === '/api/health' && req.method === 'GET') { await pool.query('SELECT 1'); send(res, 200, { ok: true, game: 'idlewar', storage: 'postgres' }, headers); return; }
    if (await handleIdleWarAuthRoute(pool, req, res, headers, url)) return;
    if (url.pathname === '/api/idlewar/state' && req.method === 'GET') {
      const player = await gamePlayer(req); send(res, 200, await readIdleWarState(pool, player.id), headers); return;
    }
    if (url.pathname === '/api/idlewar/opponents' && req.method === 'GET') {
      const player = await gamePlayer(req); send(res, 200, await listIdleWarOpponents(pool, player.id, { testMode }), headers); return;
    }
    if (url.pathname === '/api/idlewar/market' && req.method === 'GET') {
      const player = await gamePlayer(req); send(res, 200, await listIdleWarMarket(pool, player.id), headers); return;
    }
    if (url.pathname === '/api/idlewar/ant-deposit' && req.method === 'GET') {
      const player = await gamePlayer(req); send(res, 200, await lerDepositos(pool, player.id), headers); return;
    }
    if (url.pathname === '/api/idlewar/ant-deposit' && req.method === 'POST') {
      const player = await gamePlayer(req); const result = await criarDeposito(pool, player.id, await body(req));
      await recordIdleWarPlayerActivity(pool, player, req, 'deposit.create', { amount: result.deposit?.amount ?? null });
      send(res, 200, result, headers); return;
    }
    if (url.pathname === '/api/idlewar/ant-deposit/confirm' && req.method === 'POST') {
      const player = await gamePlayer(req);
      const minute = new Date(Math.floor(Date.now() / 900_000) * 900_000);
      const keyHash = hash('ant-confirm:' + player.id);
      const { rows } = await pool.query(`INSERT INTO idlewar_auth_attempts(key_hash,window_start,hits) VALUES($1,$2,1)
        ON CONFLICT(key_hash,window_start) DO UPDATE SET hits=idlewar_auth_attempts.hits+1 RETURNING hits`, [keyHash, minute]);
      if (Number(rows[0]?.hits) > 60) throw Object.assign(new Error('Muitas confirmações. Aguarde.'), { status: 429 });
      const result = await confirmarDeposito(pool, player.id, await body(req));
      await recordIdleWarPlayerActivity(pool, player, req, 'deposit.confirm', { credited: Boolean(result.credited) });
      send(res, 200, result, headers); return;
    }
    if (url.pathname === '/api/idlewar/action' && req.method === 'POST') {
      const player = await gamePlayer(req); const data = await body(req);
      const allowed = ['requestId', 'action', 'payload'];
      if (Object.keys(data).some(key => !allowed.includes(key))) throw Object.assign(new Error('A requisição contém campos não permitidos.'), { status: 400 });
      const result = await runIdleWarAction(pool, player.id, data, { testMode });
      await recordIdleWarPlayerActivity(pool, player, req, 'game.action', { action: String(data.action || '').slice(0, 80) });
      send(res, 200, result, headers); return;
    }
    send(res, 404, { error: 'Rota não encontrada.' }, headers);
  } catch (error) {
    const status = Number(error.status) || 500;
    send(res, status, { error: status < 500 ? error.message : 'O servidor não concluiu a operação.' }, headers);
    if (status >= 500) console.error('idlewar_api_error', error?.message || 'erro');
  }
});
server.listen(port, '0.0.0.0', () => console.log('Idle War API ouvindo na porta ' + port));
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.close(() => void pool.end().finally(() => process.exit(0))));
