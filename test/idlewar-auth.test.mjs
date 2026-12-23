// Testa a integração real do servidor oficial (api-server.mjs + auth-idlewar.mjs + idlewar-service.mjs +
// idlewar-deposito.mjs) contra um Postgres de verdade: sobe o processo, confere que o esquema é criado
// sem erro e que as rotas respondem como esperado sem sessão. Não repete a lógica interna de
// Google/MetaMask (já provada em produção, sem mudança nesta tarefa) — o risco novo aqui é a integração.
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';

const DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@127.0.0.1:5432/idlewar_oficial_teste';
const PORT = 4299;

async function esperarApi(url, tentativas = 40) {
  for (let i = 0; i < tentativas; i++) {
    try { const r = await fetch(url); if (r.ok || r.status === 404) return; } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('API não respondeu a tempo.');
}

test('api-server.mjs sobe, cria o esquema de autenticação/depósito e responde às rotas básicas', async () => {
  const proc = spawn(process.execPath, ['api-server.mjs'], {
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, DATABASE_URL, PORT: String(PORT), WEB_ORIGINS: 'http://localhost:4299', NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let saida = '';
  proc.stdout.on('data', d => { saida += d; });
  proc.stderr.on('data', d => { saida += d; });
  try {
    await esperarApi(`http://127.0.0.1:${PORT}/api/health`);

    const health = await (await fetch(`http://127.0.0.1:${PORT}/api/health`)).json();
    assert.deepEqual(health, { ok: true, game: 'idlewar', storage: 'postgres' });

    // /api/config é público: expõe só o que o navegador precisa pra iniciar o login (nunca segredo).
    const config = await (await fetch(`http://127.0.0.1:${PORT}/api/config`)).json();
    assert.equal(config.walletChainId, 137);
    assert.ok('googleClientId' in config);
    assert.ok('publicOrigin' in config);

    // Sem sessão, rotas de jogador devem recusar com 401, nunca vazar dado.
    const semSessao = await fetch(`http://127.0.0.1:${PORT}/api/me`);
    assert.equal(semSessao.status, 401);

    const semSessaoEstado = await fetch(`http://127.0.0.1:${PORT}/api/idlewar/state`);
    assert.equal(semSessaoEstado.status, 401);

    // SIWE: emitir um nonce não exige sessão (é o primeiro passo do login da carteira).
    const nonceResp = await fetch(`http://127.0.0.1:${PORT}/api/auth/siwe/nonce`, {
      method: 'POST', headers: { origin: 'http://localhost:4299', 'content-type': 'application/json' }, body: '{}',
    });
    assert.equal(nonceResp.status, 200);
    const nonceBody = await nonceResp.json();
    assert.match(nonceBody.nonce, /^[0-9a-f]{32}$/);
    assert.equal(nonceBody.chainId, 137);

    // Login Google sem GOOGLE_CLIENT_ID configurado (como neste teste) deve recusar com 503, nunca travar.
    const googleResp = await fetch(`http://127.0.0.1:${PORT}/api/auth/google`, {
      method: 'POST', headers: { origin: 'http://localhost:4299', 'content-type': 'application/json' },
      body: JSON.stringify({ credential: 'x' }),
    });
    assert.equal(googleResp.status, 503);

    // Painel admin sem sessão: 401, nunca lista jogador nenhum.
    const adminResp = await fetch(`http://127.0.0.1:${PORT}/api/admin/players`);
    assert.equal(adminResp.status, 401);

    // E-mail/senha é a segunda opção de entrada (pedido do dono, 23/12/2026), sem precisar de Google nem MetaMask.
    const jar = {};
    const guardarCookie = resp => { const c = resp.headers.get('set-cookie'); if (c) jar.cookie = c.split(';')[0]; };
    const email = 'jogador.teste@example.com';
    const registro = await fetch(`http://127.0.0.1:${PORT}/api/auth/password/register`, {
      method: 'POST', headers: { origin: 'http://localhost:4299', 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'senha-bem-forte-123' }),
    });
    assert.equal(registro.status, 200);
    guardarCookie(registro);

    // Conta recém-criada ainda não foi aprovada pelo ADM: /api/me funciona, mas o jogo (403) não.
    const meRecemCriado = await fetch(`http://127.0.0.1:${PORT}/api/me`, { headers: { cookie: jar.cookie } });
    assert.equal(meRecemCriado.status, 200);
    const corpoMe = await meRecemCriado.json();
    assert.equal(corpoMe.user.passwordLinked, true);
    assert.equal(corpoMe.user.approved, false);
    const estadoAntesAprovar = await fetch(`http://127.0.0.1:${PORT}/api/idlewar/state`, { headers: { cookie: jar.cookie } });
    assert.equal(estadoAntesAprovar.status, 403);

    // E-mail repetido não cadastra de novo.
    const registroDuplicado = await fetch(`http://127.0.0.1:${PORT}/api/auth/password/register`, {
      method: 'POST', headers: { origin: 'http://localhost:4299', 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'outra-senha-123456' }),
    });
    assert.equal(registroDuplicado.status, 409);

    // Senha errada não entra, e nunca revela se o e-mail existe ou não.
    const senhaErrada = await fetch(`http://127.0.0.1:${PORT}/api/auth/password/login`, {
      method: 'POST', headers: { origin: 'http://localhost:4299', 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'senha-totalmente-errada' }),
    });
    assert.equal(senhaErrada.status, 401);
    const emailInexistente = await fetch(`http://127.0.0.1:${PORT}/api/auth/password/login`, {
      method: 'POST', headers: { origin: 'http://localhost:4299', 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'ninguem@example.com', password: 'qualquer-coisa-123' }),
    });
    assert.equal(emailInexistente.status, 401);
    assert.deepEqual(await senhaErrada.json(), await emailInexistente.json(), 'a mensagem de erro deve ser idêntica nos dois casos');

    // Senha certa entra normalmente.
    const loginCerto = await fetch(`http://127.0.0.1:${PORT}/api/auth/password/login`, {
      method: 'POST', headers: { origin: 'http://localhost:4299', 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'senha-bem-forte-123' }),
    });
    assert.equal(loginCerto.status, 200);
  } finally {
    proc.kill('SIGTERM');
    await Promise.race([once(proc, 'exit'), new Promise(r => setTimeout(r, 2000))]);
    if (!proc.killed) proc.kill('SIGKILL');
  }
  // O 503 do login Google sem GOOGLE_CLIENT_ID é esperado e por isso loga idlewar_api_error (>=500);
  // o que não pode acontecer é um erro de conexão com o banco ou uma exceção não tratada.
  assert.doesNotMatch(saida, /ECONNREFUSED|idlewar_pool_error|UnhandledPromiseRejection|TypeError|ReferenceError/, 'saída inesperada: ' + saida.slice(0, 2000));
});
