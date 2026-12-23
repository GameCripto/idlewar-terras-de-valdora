// Autenticação, aprovação e auditoria do Idle War. A sessão sempre aponta para um jogador;
// o servidor deriva papel e permissões do banco, nunca dos dados enviados pelo navegador.
import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { OAuth2Client } from 'google-auth-library';
import { SiweMessage } from 'siwe';

const scrypt = promisify(scryptCallback);
const hash = value => createHash('sha256').update(String(value)).digest('hex');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
// E-mail e senha ficam como segunda opção de entrada, além do Google (pedido do dono, 23/12/2026:
// "Google, ou mesmo do e-mail com senha... deixa essas duas opções por enquanto"). A carteira
// MetaMask (SIWE) fica guardada para depois, de dentro do jogo — as rotas continuam prontas abaixo.
async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64);
  return { salt, hash: derived.toString('hex') };
}
async function verifyPassword(password, salt, expectedHex) {
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const derived = await scrypt(password, salt, expected.length);
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}
function normalizeEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : null;
}
const publicOrigin = String(process.env.PUBLIC_ORIGIN || 'https://idlewarterrasdevaldora.tech').replace(/\/$/, '');
const allowedOrigins = new Set([publicOrigin, ...(process.env.WEB_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean), 'http://localhost:4173']);
const googleClientId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
const adminEmail = String(process.env.ADMIN_EMAIL || 'gamecriptonfts@gmail.com').trim().toLowerCase();
const googleClient = googleClientId ? new OAuth2Client(googleClientId) : null;
const sessionMs = 30 * 24 * 60 * 60 * 1000;

function send(res, status, value, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
    'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'", ...headers });
  res.end(JSON.stringify(value));
}
function secure(req) { return process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true' || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https'; }
function cookie(token, req, admin = false) {
  const name = admin ? 'idlewar_admin_session' : 'idlewar_session';
  const path = admin ? '/api/admin' : '/';
  return name + '=' + encodeURIComponent(token) + '; HttpOnly; SameSite=Lax; Path=' + path + '; Max-Age=' + Math.floor(sessionMs / 1000) + (secure(req) ? '; Secure' : '');
}
function clearCookie(req, admin = false) {
  const name = admin ? 'idlewar_admin_session' : 'idlewar_session';
  const path = admin ? '/api/admin' : '/';
  return name + '=; HttpOnly; SameSite=Lax; Path=' + path + '; Max-Age=0' + (secure(req) ? '; Secure' : '');
}
function readCookie(req, admin = false) {
  const wanted = admin ? 'idlewar_admin_session' : 'idlewar_session';
  for (const item of String(req.headers.cookie || '').split(';')) {
    const [name, ...parts] = item.trim().split('=');
    if (name === wanted) { try { return decodeURIComponent(parts.join('=')); } catch { return ''; } }
  }
  return '';
}
function assertOrigin(req) {
  const origin = req.headers.origin;
  if (!origin || !allowedOrigins.has(origin)) throw fail('Origem da requisição não autorizada.', 403);
}
async function readBody(req, max = 20_000) {
  let size = 0; const chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > max) throw fail('Requisição muito grande.', 413); chunks.push(chunk); }
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw fail('Dados inválidos.', 400); }
  if (!value || Array.isArray(value) || typeof value !== 'object') throw fail('Dados inválidos.', 400);
  return value;
}
function ipKey(req) {
  // O Caddy é o único proxy com acesso ao container da API; usa o IP que ele encaminhou.
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return hash(forwarded || req.socket.remoteAddress || 'unknown');
}
async function rateLimit(pool, key, maximum) {
  const window = new Date(Math.floor(Date.now() / 900_000) * 900_000);
  const { rows } = await pool.query(`INSERT INTO idlewar_auth_attempts(key_hash,window_start,hits) VALUES($1,$2,1)
    ON CONFLICT(key_hash,window_start) DO UPDATE SET hits=idlewar_auth_attempts.hits+1 RETURNING hits`, [hash(key), window]);
  if (Number(rows[0]?.hits) > maximum) throw fail('Muitas tentativas. Aguarde 15 minutos.', 429);
}
function nicknameCandidate(value) {
  const clean = String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 24);
  return clean.length >= 3 ? clean : 'Lorde';
}
async function uniqueNickname(pool, preferred) {
  const base = nicknameCandidate(preferred);
  for (let i = 0; i < 16; i++) {
    const suffix = i ? String(randomBytes(2).readUInt16BE(0) % 9000 + 1000) : '';
    const name = `${base.slice(0, 24 - suffix.length)}${suffix}`;
    const { rows } = await pool.query('SELECT 1 FROM idlewar_players WHERE nickname_key=$1', [name.toLowerCase()]);
    if (!rows.length) return { nickname: name, key: name.toLowerCase() };
  }
  throw fail('Não foi possível reservar um nome. Tente novamente.', 503);
}
function displayName(input, fallback) {
  const name = nicknameCandidate(input || fallback);
  return name.length > 24 ? name.slice(0, 24) : name;
}
function playerUser(row) {
  return { id: row.id, nickname: row.nickname, role: row.role, status: row.status,
    googleLinked: Boolean(row.google_sub), walletLinked: Boolean(row.wallet_address),
    passwordLinked: Boolean(row.password_hash), email: row.email || row.google_email || null,
    // A carteira MetaMask fica para depois (pedido do dono, 23/12/2026): por ora Google ou e-mail/senha bastam.
    profileComplete: row.role === 'admin' || Boolean(row.google_sub) || Boolean(row.password_hash),
    approved: row.role === 'admin' || row.status === 'active', googleEmail: row.google_email || null };
}

export async function migrateIdleWarAuth(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS idlewar_players(
    id text PRIMARY KEY, nickname text NOT NULL, nickname_key text NOT NULL UNIQUE,
    password_salt text, password_hash text, created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query('ALTER TABLE idlewar_players ALTER COLUMN password_salt DROP NOT NULL');
  await pool.query('ALTER TABLE idlewar_players ALTER COLUMN password_hash DROP NOT NULL');
  await pool.query('ALTER TABLE idlewar_players ADD COLUMN IF NOT EXISTS email text');
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS idlewar_players_email_idx ON idlewar_players(lower(email)) WHERE email IS NOT NULL');
  await pool.query('ALTER TABLE idlewar_players ADD COLUMN IF NOT EXISTS google_sub text');
  await pool.query('ALTER TABLE idlewar_players ADD COLUMN IF NOT EXISTS google_email text');
  await pool.query('ALTER TABLE idlewar_players ADD COLUMN IF NOT EXISTS wallet_address text');
  await pool.query("ALTER TABLE idlewar_players ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending'");
  await pool.query("ALTER TABLE idlewar_players ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'player'");
  await pool.query('ALTER TABLE idlewar_players ADD COLUMN IF NOT EXISTS approved_at timestamptz');
  await pool.query('ALTER TABLE idlewar_players ADD COLUMN IF NOT EXISTS last_login_at timestamptz');
  await pool.query('ALTER TABLE idlewar_players ADD COLUMN IF NOT EXISTS deleted_at timestamptz');
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS idlewar_players_google_sub_idx ON idlewar_players(google_sub) WHERE google_sub IS NOT NULL');
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS idlewar_players_wallet_idx ON idlewar_players(lower(wallet_address)) WHERE wallet_address IS NOT NULL');
  await pool.query("DO $$ BEGIN ALTER TABLE idlewar_players ADD CONSTRAINT idlewar_players_status_check CHECK(status IN ('pending','active','rejected','suspended')); EXCEPTION WHEN duplicate_object THEN NULL; END $$");
  await pool.query("DO $$ BEGIN ALTER TABLE idlewar_players ADD CONSTRAINT idlewar_players_role_check CHECK(role IN ('player','admin')); EXCEPTION WHEN duplicate_object THEN NULL; END $$");
  await pool.query(`CREATE TABLE IF NOT EXISTS idlewar_sessions(
    token_hash text PRIMARY KEY, player_id text NOT NULL REFERENCES idlewar_players(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), session_kind text NOT NULL DEFAULT 'player'
  )`);
  await pool.query("ALTER TABLE idlewar_sessions ADD COLUMN IF NOT EXISTS session_kind text NOT NULL DEFAULT 'player'");
  await pool.query('CREATE INDEX IF NOT EXISTS idlewar_sessions_player_idx ON idlewar_sessions(player_id,expires_at)');
  await pool.query(`CREATE TABLE IF NOT EXISTS idlewar_player_activity(
    id bigserial PRIMARY KEY, player_id text NOT NULL REFERENCES idlewar_players(id), event text NOT NULL,
    details jsonb NOT NULL DEFAULT '{}'::jsonb, ip_hash text NOT NULL, user_agent_hash text NOT NULL,
    fingerprint_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query('CREATE INDEX IF NOT EXISTS idlewar_player_activity_player_idx ON idlewar_player_activity(player_id,created_at DESC)');
  await pool.query('CREATE INDEX IF NOT EXISTS idlewar_player_activity_fingerprint_idx ON idlewar_player_activity(fingerprint_hash,created_at DESC)');
  await pool.query(`CREATE TABLE IF NOT EXISTS idlewar_auth_attempts(
    key_hash text NOT NULL, window_start timestamptz NOT NULL, hits integer NOT NULL DEFAULT 0,
    PRIMARY KEY(key_hash,window_start)
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS idlewar_siwe_nonces(
    nonce_hash text PRIMARY KEY, ip_hash text NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS idlewar_admin_audit(
    id bigserial PRIMARY KEY, admin_id text NOT NULL REFERENCES idlewar_players(id), target_player_id text REFERENCES idlewar_players(id),
    event text NOT NULL, details jsonb NOT NULL DEFAULT '{}'::jsonb, ip_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query('CREATE INDEX IF NOT EXISTS idlewar_admin_audit_created_idx ON idlewar_admin_audit(created_at DESC)');
}

async function getSession(pool, req, admin = false) {
  const token = readCookie(req, admin);
  if (!token) throw fail(admin ? 'Entre com a conta ADM para continuar.' : 'Entre na sua conta para continuar.', 401);
  const kind = admin ? 'admin' : 'player';
  const role = admin ? 'admin' : 'player';
  const { rows } = await pool.query("SELECT p.id,p.nickname,p.role,p.status,p.email,p.google_sub,p.google_email,p.wallet_address,p.password_hash,p.approved_at,p.deleted_at " +
    "FROM idlewar_sessions s JOIN idlewar_players p ON p.id=s.player_id " +
    "WHERE s.token_hash=$1 AND s.session_kind=$2 AND s.expires_at>now() AND p.deleted_at IS NULL AND p.role=$3", [hash(token), kind, role]);
  if (!rows[0]) throw fail('Sua sessão expirou. Entre novamente.', 401);
  return rows[0];
}
export async function getIdleWarSession(pool, req) { return getSession(pool, req, false); }
export async function getIdleWarAdminSession(pool, req) { return getSession(pool, req, true); }
export function requireGameAccess(player) {
  if (player.role !== 'player') throw fail('A conta ADM usa o painel administrativo.', 403);
  if (player.deleted_at) throw fail('Esta conta está arquivada. Fale com o ADM.', 403);
  // A carteira MetaMask fica para depois (pedido do dono, 23/12/2026): por ora Google ou e-mail/senha bastam.
  if (!player.google_sub && !player.password_hash) throw fail('Entre com Google ou e-mail/senha para continuar.', 403);
  if (player.status !== 'active') throw fail(player.status === 'suspended' ? 'Sua conta está suspensa. Fale com o suporte.' : 'Sua conta aguarda liberação do ADM.', 403);
}
async function optionalSession(pool, req) {
  try { return await getIdleWarSession(pool, req); } catch (error) { if (error.status === 401) return null; throw error; }
}
async function createSession(pool, playerId, req, res, headers, admin = false) {
  const token = randomBytes(32).toString('base64url');
  const kind = admin ? 'admin' : 'player';
  await pool.query("INSERT INTO idlewar_sessions(token_hash,player_id,expires_at,session_kind) VALUES($1,$2,now()+interval '30 days',$3)", [hash(token), playerId, kind]);
  await pool.query('UPDATE idlewar_players SET last_login_at=now() WHERE id=$1', [playerId]);
  const { rows: [logged] } = await pool.query('SELECT id,role FROM idlewar_players WHERE id=$1', [playerId]);
  if (admin && logged?.role === 'admin') await audit(pool, logged, req, 'admin.login', null, {});
  if (!admin && logged?.role === 'player') await recordIdleWarPlayerActivity(pool, logged, req, 'player.login', {});
  send(res, 200, { ok: true }, { ...headers, 'set-cookie': cookie(token, req, admin) });
}
async function createPlayer(pool, { nickname, googleSub = null, googleEmail = null, walletAddress = null, role = 'player', email = null, passwordSalt = null, passwordHash = null }) {
  const name = await uniqueNickname(pool, nickname);
  const id = randomUUID();
  const status = role === 'admin' ? 'active' : 'pending';
  const approved = role === 'admin' ? new Date() : null;
  const { rows } = await pool.query(`INSERT INTO idlewar_players(id,nickname,nickname_key,google_sub,google_email,wallet_address,role,status,approved_at,email,password_salt,password_hash)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id,nickname,google_sub,google_email,wallet_address,role,status,approved_at,email,password_hash`,
  [id, name.nickname, name.key, googleSub, googleEmail, walletAddress, role, status, approved, email, passwordSalt, passwordHash]);
  return rows[0];
}
async function registerWithPassword(pool, req, res, headers) {
  const data = await readBody(req);
  if (Object.keys(data).some(k => !['email', 'password', 'nickname'].includes(k))) throw fail('Dados inválidos.', 400);
  const email = normalizeEmail(data.email);
  if (!email) throw fail('Informe um e-mail válido.', 400);
  const password = String(data.password || '');
  if (password.length < 10 || password.length > 256) throw fail('A senha precisa ter entre 10 e 256 caracteres.', 400);
  if (email === adminEmail) throw fail('Esta é a conta ADM. Entre pela página /admin.html.', 403);
  await rateLimit(pool, 'password-register:' + ipKey(req), 10);
  const { rows: existing } = await pool.query('SELECT id FROM idlewar_players WHERE lower(email)=$1', [email]);
  if (existing.length) throw fail('Já existe uma conta com este e-mail. Use "Já tenho conta".', 409);
  const { salt, hash: passwordHash } = await hashPassword(password);
  const player = await createPlayer(pool, { nickname: data.nickname || email.split('@')[0], email, passwordSalt: salt, passwordHash });
  await createSession(pool, player.id, req, res, headers, false);
}
async function loginWithPassword(pool, req, res, headers) {
  const data = await readBody(req);
  if (Object.keys(data).some(k => !['email', 'password'].includes(k))) throw fail('Dados inválidos.', 400);
  const email = normalizeEmail(data.email);
  const password = String(data.password || '');
  await rateLimit(pool, 'password-login:' + ipKey(req), 15);
  const generic = () => fail('E-mail ou senha incorretos.', 401);
  if (!email || !password) throw generic();
  const { rows } = await pool.query("SELECT id,role,password_salt,password_hash,deleted_at FROM idlewar_players WHERE lower(email)=$1", [email]);
  const player = rows[0];
  if (!player || player.role !== 'player' || player.deleted_at || !player.password_hash) throw generic();
  if (!(await verifyPassword(password, player.password_salt, player.password_hash))) throw generic();
  await createSession(pool, player.id, req, res, headers, false);
}
async function verifyGoogleCredential(pool, req, data) {
  if (!googleClientId || !googleClient) throw fail('O login Google ainda não foi configurado no servidor.', 503);
  if (Object.keys(data).some(k => !['credential', 'nickname'].includes(k)) || typeof data.credential !== 'string' || data.credential.length > 12_000) throw fail('Credencial Google inválida.', 400);
  await rateLimit(pool, 'google:' + ipKey(req), 15);
  let payload;
  try { const ticket = await googleClient.verifyIdToken({ idToken: data.credential, audience: googleClientId }); payload = ticket.getPayload(); }
  catch { throw fail('Não foi possível validar sua conta Google. Tente novamente.', 401); }
  if (!payload?.sub || !payload.email || payload.email_verified !== true) throw fail('Use uma conta Google com e-mail verificado.', 401);
  return { payload, email: String(payload.email).trim().toLowerCase() };
}
async function googleLogin(pool, req, res, headers) {
  const data = await readBody(req);
  const { payload, email } = await verifyGoogleCredential(pool, req, data);
  if (email === adminEmail) throw fail('Esta é a conta ADM. Entre pela página /admin.html.', 403);
  const current = await optionalSession(pool, req);
  let player;
  if (current) {
    if (current.google_sub && current.google_sub !== payload.sub) throw fail('Esta conta já está vinculada a outro Google.', 409);
    const { rows: used } = await pool.query('SELECT id FROM idlewar_players WHERE google_sub=$1 AND id<>$2', [payload.sub, current.id]);
    if (used.length) throw fail('Este Google já está vinculado a outra conta de jogo.', 409);
    const { rows } = await pool.query("UPDATE idlewar_players SET google_sub=$2,google_email=$3 WHERE id=$1 " +
      "RETURNING id,nickname,google_sub,google_email,wallet_address,role,status,approved_at", [current.id, payload.sub, email]);
    player = rows[0];
  } else {
    const { rows: found } = await pool.query("SELECT id,nickname,google_sub,google_email,wallet_address,role,status,approved_at,deleted_at " +
      'FROM idlewar_players WHERE google_sub=$1', [payload.sub]);
    player = found[0];
    if (player?.role === 'admin') throw fail('A conta ADM deve entrar pela página /admin.html.', 403);
    if (player?.deleted_at) throw fail('Esta conta foi arquivada. Fale com o ADM.', 403);
    if (!player) {
      const base = data.nickname || payload.name || email.split('@')[0];
      player = await createPlayer(pool, { nickname: base, googleSub: payload.sub, googleEmail: email });
    }
  }
  await createSession(pool, player.id, req, res, headers, false);
}
async function adminGoogleLogin(pool, req, res, headers) {
  const data = await readBody(req);
  const { payload, email } = await verifyGoogleCredential(pool, req, data);
  if (email !== adminEmail) throw fail('Use a conta Google autorizada para o acesso ADM.', 403);
  let player;
  const { rows: bySub } = await pool.query("SELECT id,nickname,google_sub,google_email,wallet_address,role,status,deleted_at FROM idlewar_players WHERE google_sub=$1", [payload.sub]);
  player = bySub[0];
  if (player?.deleted_at) throw fail('A conta ADM está arquivada. Contate o suporte técnico.', 403);
  if (!player) {
    const { rows: byEmail } = await pool.query("SELECT id,nickname,google_sub,google_email,wallet_address,role,status,deleted_at FROM idlewar_players WHERE lower(google_email)=$1", [email]);
    player = byEmail[0];
    if (player?.google_sub && player.google_sub !== payload.sub) throw fail('A conta ADM já está vinculada a outro Google.', 409);
    if (player?.deleted_at) throw fail('A conta ADM está arquivada. Contate o suporte técnico.', 403);
  }
  if (player) {
    const { rows } = await pool.query("UPDATE idlewar_players SET google_sub=$2,google_email=$3,role='admin',status='active',approved_at=COALESCE(approved_at,now()) " +
      "WHERE id=$1 RETURNING id,nickname,google_sub,google_email,wallet_address,role,status,approved_at", [player.id, payload.sub, email]);
    player = rows[0];
  } else {
    player = await createPlayer(pool, { nickname: 'GameCryptoAdmin', googleSub: payload.sub, googleEmail: email, role: 'admin' });
  }
  await createSession(pool, player.id, req, res, headers, true);
}
async function siweNonce(pool, req, res, headers) {
  await rateLimit(pool, 'siwe-nonce:' + ipKey(req), 20);
  const nonce = randomBytes(16).toString('hex');
  await pool.query('INSERT INTO idlewar_siwe_nonces(nonce_hash,ip_hash,expires_at) VALUES($1,$2,now()+interval \'5 minutes\')', [hash(nonce), ipKey(req)]);
  send(res, 200, { nonce, domain: new URL(publicOrigin).host, uri: publicOrigin, chainId: 137 }, headers);
}
async function siweVerify(pool, req, res, headers) {
  const data = await readBody(req);
  if (Object.keys(data).some(k => !['message', 'signature', 'nickname'].includes(k)) || typeof data.message !== 'string' || data.message.length > 4096 || typeof data.signature !== 'string' || data.signature.length > 1024) throw fail('Assinatura MetaMask inválida.', 400);
  await rateLimit(pool, 'siwe-verify:' + ipKey(req), 15);
  let message;
  try { message = new SiweMessage(data.message); } catch { throw fail('Mensagem de login inválida.', 400); }
  const expectedDomain = new URL(publicOrigin).host;
  if (message.domain !== expectedDomain || message.uri !== publicOrigin || Number(message.chainId) !== 137 || !/^0x[0-9a-fA-F]{40}$/.test(message.address)) throw fail('Assine a solicitação oficial do Idle War na rede Polygon.', 401);
  const { rows: nonceRows } = await pool.query('DELETE FROM idlewar_siwe_nonces WHERE nonce_hash=$1 AND ip_hash=$2 AND expires_at>now() RETURNING nonce_hash', [hash(message.nonce), ipKey(req)]);
  if (!nonceRows.length) throw fail('Esta solicitação expirou. Peça uma nova assinatura.', 401);
  let verified = false;
  try { const result = await message.verify({ signature: data.signature, domain: expectedDomain, nonce: message.nonce }, { suppressExceptions: true }); verified = Boolean(result?.success); } catch { verified = false; }
  if (!verified) throw fail('A assinatura da carteira não foi validada.', 401);
  const wallet = message.address.toLowerCase();
  const current = await optionalSession(pool, req);
  let player;
  if (current) {
    if (current.role === 'admin') throw fail('O ADM usa o acesso Google e não precisa vincular carteira.', 409);
    if (current.wallet_address && current.wallet_address.toLowerCase() !== wallet) throw fail('Esta conta já está vinculada a outra carteira.', 409);
    const { rows: used } = await pool.query('SELECT id FROM idlewar_players WHERE lower(wallet_address)=$1 AND id<>$2', [wallet, current.id]);
    if (used.length) throw fail('Esta carteira já está vinculada a outra conta de jogo.', 409);
    const { rows } = await pool.query('UPDATE idlewar_players SET wallet_address=$2 WHERE id=$1 RETURNING id,nickname,google_sub,google_email,wallet_address,role,status,approved_at', [current.id, wallet]);
    player = rows[0];
  } else {
    const { rows } = await pool.query('SELECT id,nickname,google_sub,google_email,wallet_address,role,status,approved_at,deleted_at FROM idlewar_players WHERE lower(wallet_address)=$1', [wallet]);
    player = rows[0];
    if (player?.role === 'admin') throw fail('A conta ADM usa o acesso Google e não precisa vincular carteira.', 409);
    if (player?.deleted_at) throw fail('Esta conta foi arquivada. Fale com o ADM.', 403);
    if (!player) player = await createPlayer(pool, { nickname: data.nickname || 'Lorde' + wallet.slice(2, 8), walletAddress: wallet });
  }
  await createSession(pool, player.id, req, res, headers);
}
export async function recordIdleWarPlayerActivity(pool, player, req, event, details = {}) {
  const name = /^[a-z][a-z0-9._-]{0,48}$/i.test(String(event)) ? String(event) : 'unknown';
  const ip = ipKey(req);
  const agent = hash(String(req.headers['user-agent'] || '').slice(0, 512));
  const fingerprint = hash(ip + ':' + agent);
  const safeDetails = details && typeof details === 'object' && !Array.isArray(details) ? details : {};
  try {
    await pool.query('INSERT INTO idlewar_player_activity(player_id,event,details,ip_hash,user_agent_hash,fingerprint_hash) ' +
      'VALUES($1,$2,$3::jsonb,$4,$5,$6)', [player.id, name, JSON.stringify(safeDetails), ip, agent, fingerprint]);
  } catch (error) { console.error('idlewar_activity_log_error', error?.message || 'erro'); }
}
async function audit(pool, admin, req, event, targetId = null, details = {}) {
  await pool.query('INSERT INTO idlewar_admin_audit(admin_id,target_player_id,event,details,ip_hash) VALUES($1,$2,$3,$4::jsonb,$5)', [admin.id, targetId, event, JSON.stringify(details), ipKey(req)]);
}
async function handleAdmin(pool, req, res, headers, url) {
  const admin = await getIdleWarAdminSession(pool, req);
  if (req.method === 'GET' && url.pathname === '/api/admin/me') {
    send(res, 200, { user: { id: admin.id, nickname: admin.nickname, role: 'admin', googleEmail: admin.google_email } }, headers); return true;
  }
  if (req.method === 'GET' && url.pathname === '/api/admin/players') {
    const { rows } = await pool.query("SELECT p.id,p.nickname,p.google_email,p.wallet_address,p.role,p.status,p.created_at,p.approved_at,p.last_login_at,p.deleted_at, " +
      "(p.google_sub IS NOT NULL) AS google_linked, (p.password_hash IS NOT NULL) AS password_linked, " +
      // A carteira MetaMask fica para depois (pedido do dono, 23/12/2026): perfil completo é Google OU senha.
      "(p.google_sub IS NOT NULL OR p.password_hash IS NOT NULL) AS profile_complete " +
      "FROM idlewar_players p WHERE p.role='player' ORDER BY (p.deleted_at IS NOT NULL),CASE p.status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 ELSE 2 END,p.created_at DESC LIMIT 500");
    send(res, 200, { players: rows }, headers); return true;
  }
  if (req.method === 'GET' && url.pathname === '/api/admin/audit') {
    const { rows } = await pool.query("SELECT a.id,a.event,a.target_player_id,a.details,a.created_at,t.nickname AS target_nickname " +
      "FROM idlewar_admin_audit a LEFT JOIN idlewar_players t ON t.id=a.target_player_id ORDER BY a.id DESC LIMIT 200");
    send(res, 200, { events: rows }, headers); return true;
  }
  const detail = url.pathname.match(/^\/api\/admin\/players\/([^/]+)$/);
  if (req.method === 'GET' && detail) {
    const id = decodeURIComponent(detail[1]);
    const { rows } = await pool.query('SELECT p.id,p.nickname,p.email,p.google_email,p.wallet_address,p.role,p.status,p.created_at,p.approved_at,p.last_login_at,p.deleted_at, ' +
      '(p.google_sub IS NOT NULL) AS google_linked, (p.password_hash IS NOT NULL) AS password_linked, ' +
      's.state,s.revision,s.updated_at AS state_updated_at FROM idlewar_players p LEFT JOIN idlewar_game_state s ON s.player_id=p.id WHERE p.id=$1', [id]);
    if (!rows[0]) throw fail('Jogador não encontrado.', 404);
    if (rows[0].role !== 'player') throw fail('Esta conta não é um jogador.', 403);
    await audit(pool, admin, req, 'player.view', id, {});
    send(res, 200, { player: rows[0] }, headers); return true;
  }
  const activityRoute = url.pathname.match(/^\/api\/admin\/players\/([^/]+)\/activity$/);
  if (req.method === 'GET' && activityRoute) {
    const id = decodeURIComponent(activityRoute[1]);
    const { rows: targetRows } = await pool.query("SELECT id FROM idlewar_players WHERE id=$1 AND role='player'", [id]);
    if (!targetRows.length) throw fail('Jogador não encontrado.', 404);
    const { rows: events } = await pool.query('SELECT id,event,details,created_at FROM idlewar_player_activity WHERE player_id=$1 ORDER BY id DESC LIMIT 200', [id]);
    const { rows: summaryRows } = await pool.query("SELECT count(*) FILTER (WHERE event='game.action' AND created_at>now()-interval '1 minute')::int AS actions_1m, " +
      "count(*) FILTER (WHERE event='game.action' AND created_at>now()-interval '1 hour')::int AS actions_1h " +
      "FROM idlewar_player_activity WHERE player_id=$1", [id]);
    const { rows: shared } = await pool.query("SELECT p.id,p.nickname,count(*)::int AS shared_events FROM idlewar_player_activity a " +
      "JOIN idlewar_players p ON p.id=a.player_id WHERE a.player_id<>$1 AND p.role='player' AND a.created_at>now()-interval '24 hours' " +
      "AND a.fingerprint_hash IN (SELECT DISTINCT fingerprint_hash FROM idlewar_player_activity WHERE player_id=$1 AND created_at>now()-interval '24 hours') " +
      "GROUP BY p.id,p.nickname ORDER BY shared_events DESC LIMIT 20", [id]);
    await audit(pool, admin, req, 'player.activity.view', id, {});
    send(res, 200, { events, summary: summaryRows[0] || { actions_1m: 0, actions_1h: 0 }, sharedAccounts: shared }, headers); return true;
  }
  const statusRoute = url.pathname.match(/^\/api\/admin\/players\/([^/]+)\/status$/);
  if (req.method === 'POST' && statusRoute) {
    assertOrigin(req);
    const id = decodeURIComponent(statusRoute[1]); const data = await readBody(req);
    if (Object.keys(data).some(k => k !== 'status') || !['active', 'rejected', 'suspended'].includes(data.status)) throw fail('Ação ADM inválida.', 400);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query('SELECT id,nickname,role,google_sub,wallet_address,password_hash,deleted_at FROM idlewar_players WHERE id=$1 FOR UPDATE', [id]);
      const target = rows[0];
      if (!target || target.role !== 'player') throw fail('Jogador não encontrado.', 404);
      if (target.deleted_at) throw fail('Restaure a conta antes de alterar o estado.', 409);
      if (data.status === 'active' && !target.google_sub && !target.password_hash) throw fail('O jogador precisa entrar com Google ou e-mail/senha antes da aprovação.', 409);
      await client.query("UPDATE idlewar_players SET status=$2,approved_at=CASE WHEN $2='active' THEN COALESCE(approved_at,now()) ELSE approved_at END WHERE id=$1", [id, data.status]);
      if (data.status !== 'active') await client.query("DELETE FROM idlewar_sessions WHERE player_id=$1 AND session_kind='player'", [id]);
      await client.query('INSERT INTO idlewar_admin_audit(admin_id,target_player_id,event,details,ip_hash) VALUES($1,$2,$3,$4::jsonb,$5)', [admin.id, id, 'player.status', JSON.stringify({ status: data.status }), ipKey(req)]);
      await client.query('COMMIT');
      send(res, 200, { ok: true, status: data.status }, headers); return true;
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  }
  const erase = url.pathname.match(/^\/api\/admin\/players\/([^/]+)\/erase$/);
  if (erase && req.method === 'POST') {
    assertOrigin(req);
    const id = decodeURIComponent(erase[1]), data = await readBody(req);
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const {rows:[player]} = await db.query("SELECT nickname FROM idlewar_players WHERE id=$1 AND role='player' FOR UPDATE", [id]);
      if (!player) throw fail('Jogador não encontrado.',404);
      if (data?.confirm !== 'EXCLUIR '+player.nickname) throw fail('Confirmação incorreta.',400);
      const pending = await db.query("SELECT 1 FROM idlewar_ant_deposits WHERE player_id=$1 AND status='pending' LIMIT 1",[id]);
      if (pending.rowCount) throw fail('Há depósito pendente. Confira o pagamento antes de excluir a conta.',409);
      // Preserva apenas o histórico financeiro desvinculado e a unicidade dos pagamentos.
      await db.query("UPDATE idlewar_ant_deposits SET player_id=NULL, from_address=NULL WHERE player_id=$1",[id]);
      await db.query("DELETE FROM idlewar_market_listings WHERE seller_id=$1 AND status<>'sold'",[id]);
      await db.query("UPDATE idlewar_market_listings SET seller_id=NULL WHERE seller_id=$1",[id]);
      await db.query("UPDATE idlewar_market_listings SET buyer_id=NULL WHERE buyer_id=$1",[id]);
      await db.query("DELETE FROM idlewar_player_activity WHERE player_id=$1",[id]);
      await db.query("UPDATE idlewar_admin_audit SET target_player_id=NULL, details='{}' WHERE target_player_id=$1",[id]);
      // Sessões, recibos de ação e estado têm exclusão em cascata.
      await db.query("DELETE FROM idlewar_players WHERE id=$1 AND role='player'",[id]);
      await audit(db,admin,req,'player.erased',null,{});
      await db.query('COMMIT');
    } catch(error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
    send(res,200,{ok:true},headers); return true;
  }
  const archiveRoute = url.pathname.match(/^\/api\/admin\/players\/([^/]+)\/(archive|restore)$/);
  if (req.method === 'POST' && archiveRoute) {
    assertOrigin(req);
    const id = decodeURIComponent(archiveRoute[1]); const action = archiveRoute[2]; const data = await readBody(req);
    if (Object.keys(data).length) throw fail('Ação ADM inválida.', 400);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query('SELECT id,role,deleted_at FROM idlewar_players WHERE id=$1 FOR UPDATE', [id]);
      if (!rows[0] || rows[0].role !== 'player') throw fail('Jogador não encontrado.', 404);
      if (action === 'archive') {
        await client.query('UPDATE idlewar_players SET deleted_at=COALESCE(deleted_at,now()) WHERE id=$1', [id]);
        await client.query("DELETE FROM idlewar_sessions WHERE player_id=$1 AND session_kind='player'", [id]);
      } else {
        await client.query('UPDATE idlewar_players SET deleted_at=NULL WHERE id=$1', [id]);
      }
      await client.query('INSERT INTO idlewar_admin_audit(admin_id,target_player_id,event,details,ip_hash) VALUES($1,$2,$3,$4::jsonb,$5)', [admin.id, id, 'player.' + action, '{}', ipKey(req)]);
      await client.query('COMMIT');
      send(res, 200, { ok: true, archived: action === 'archive' }, headers); return true;
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  }
  const revokeRoute = url.pathname.match(/^\/api\/admin\/players\/([^/]+)\/revoke-sessions$/);
  if (req.method === 'POST' && revokeRoute) {
    assertOrigin(req);
    const id = decodeURIComponent(revokeRoute[1]); const data = await readBody(req);
    if (Object.keys(data).length) throw fail('Ação ADM inválida.', 400);
    const { rows } = await pool.query("SELECT id FROM idlewar_players WHERE id=$1 AND role='player'", [id]);
    if (!rows.length) throw fail('Jogador não encontrado.', 404);
    const { rowCount } = await pool.query("DELETE FROM idlewar_sessions WHERE player_id=$1 AND session_kind='player'", [id]);
    await audit(pool, admin, req, 'player.sessions.revoke', id, { revoked: Number(rowCount) || 0 });
    send(res, 200, { ok: true, revoked: Number(rowCount) || 0 }, headers); return true;
  }
  return false;
}

export async function handleIdleWarAuthRoute(pool, req, res, headers, url) {
  if (url.pathname === '/api/admin/auth/google' && req.method === 'POST') { assertOrigin(req); await adminGoogleLogin(pool, req, res, headers); return true; }
  if (url.pathname === '/api/admin/logout' && req.method === 'POST') {
    assertOrigin(req); const token = readCookie(req, true);
    if (token) await pool.query("DELETE FROM idlewar_sessions WHERE token_hash=$1 AND session_kind='admin'", [hash(token)]);
    send(res, 200, { ok: true }, { ...headers, 'set-cookie': clearCookie(req, true) }); return true;
  }
  if (url.pathname.startsWith('/api/admin/')) return handleAdmin(pool, req, res, headers, url);
  if (url.pathname === '/api/config' && req.method === 'GET') { send(res, 200, { googleClientId, publicOrigin, walletChainId: 137 }, headers); return true; }
  if (url.pathname === '/api/auth/google' && req.method === 'POST') { assertOrigin(req); await googleLogin(pool, req, res, headers); return true; }
  if (url.pathname === '/api/auth/password/register' && req.method === 'POST') { assertOrigin(req); await registerWithPassword(pool, req, res, headers); return true; }
  if (url.pathname === '/api/auth/password/login' && req.method === 'POST') { assertOrigin(req); await loginWithPassword(pool, req, res, headers); return true; }
  if (url.pathname === '/api/auth/siwe/nonce' && req.method === 'POST') { assertOrigin(req); await siweNonce(pool, req, res, headers); return true; }
  if (url.pathname === '/api/auth/siwe/verify' && req.method === 'POST') { assertOrigin(req); await siweVerify(pool, req, res, headers); return true; }
  if (url.pathname === '/api/me' && req.method === 'GET') {
    const player = await getIdleWarSession(pool, req);
    send(res, 200, { user: playerUser(player), testMode: process.env.IDLEWAR_TEST_MODE === '1' }, headers); return true;
  }
  if (url.pathname === '/api/logout' && req.method === 'POST') {
    assertOrigin(req); const token = readCookie(req);
    if (token) await pool.query('DELETE FROM idlewar_sessions WHERE token_hash=$1', [hash(token)]);
    send(res, 200, { ok: true }, { ...headers, 'set-cookie': clearCookie(req) }); return true;
  }
  return false;
}
