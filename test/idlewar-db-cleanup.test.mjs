import test from 'node:test';
import assert from 'node:assert/strict';
import { prepararBancoIdleWar } from '../scripts/preparar-banco-idlewar.mjs';

function fakePool({ failOnDrop = false } = {}) {
  const state = { applied: false, appliedVersion: null, statements: [], drops: [] };
  return { state, async connect() { return { async query(sql, params = []) {
    state.statements.push(sql);
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.startsWith('SELECT pg_advisory_xact_lock') || sql.startsWith('CREATE TABLE')) return { rows: [] };
    if (sql.startsWith('SELECT 1 FROM public.idlewar_schema_migrations')) return { rows: state.appliedVersion === params[0] ? [{ one: 1 }] : [] };
    if (sql.startsWith('SELECT tablename FROM pg_tables')) {
      const names = ['game_pix_deposit_requests', 'player_accounts', 'idlewar_sessions', 'idlewar_schema_migrations'];
      return { rows: names.filter(name => sql.includes('left(tablename') ? !name.startsWith('idlewar_') : name !== 'idlewar_schema_migrations').map(tablename => ({ tablename })) };
    }
    if (sql.startsWith('SELECT viewname FROM pg_views')) {
      if (sql.includes('left(viewname')) assert.match(sql, /left\(viewname,8\) <> 'idlewar_'/);
      const names = ['legacy_reporting', 'idlewar_dashboard'];
      return { rows: names.filter(name => sql.includes('left(viewname') ? !name.startsWith('idlewar_') : true).map(viewname => ({ viewname })) };
    }
    if (sql.startsWith('SELECT matviewname FROM pg_matviews')) {
      if (sql.includes('left(matviewname')) assert.match(sql, /left\(matviewname,8\) <> 'idlewar_'/);
      const names = ['legacy_summary', 'idlewar_metrics'];
      return { rows: names.filter(name => sql.includes('left(matviewname') ? !name.startsWith('idlewar_') : true).map(matviewname => ({ matviewname })) };
    }
    if (sql.startsWith('DROP TABLE') || sql.startsWith('DROP VIEW') || sql.startsWith('DROP MATERIALIZED VIEW')) {
      if (failOnDrop) throw new Error('drop falhou');
      state.drops.push(sql); return { rows: [] };
    }
    if (sql.startsWith('INSERT INTO public.idlewar_schema_migrations')) { state.applied = true; state.appliedVersion = params[0]; return { rows: [] }; }
    throw new Error('SQL não previsto no teste: ' + sql);
  }, release() { state.released = true; } }; } };
}

test('limpeza única remove tabelas antigas e mantém marcadores da aplicação Idle War', async () => {
  const pool = fakePool();
  const first = await prepararBancoIdleWar(pool);
  assert.deepEqual(first, { skipped: false, removedTables: 2, removedViews: 2 });
  assert.equal(pool.state.drops.length, 4);
  assert.equal(pool.state.drops.filter(sql => sql.startsWith('DROP TABLE IF EXISTS public.')).length, 2);
  assert.ok(pool.state.drops.some(sql => sql.startsWith('DROP VIEW IF EXISTS public."legacy_reporting"')));
  assert.ok(pool.state.drops.some(sql => sql.startsWith('DROP MATERIALIZED VIEW IF EXISTS public."legacy_summary"')));
  assert.equal(pool.state.applied, true);
  assert.equal(pool.state.released, true);
  const before = pool.state.drops.length;
  const second = await prepararBancoIdleWar(pool);
  assert.deepEqual(second, { skipped: true, removedTables: 0, removedViews: 0 });
  assert.equal(pool.state.drops.length, before);
});

test('falha na limpeza reverte a transação e libera a conexão', async () => {
  const pool = fakePool({ failOnDrop: true });
  await assert.rejects(() => prepararBancoIdleWar(pool), /drop falhou/);
  assert.ok(pool.state.statements.includes('ROLLBACK'));
  assert.equal(pool.state.released, true);
  assert.equal(pool.state.applied, false);
});

test('banco legado remove todas as tabelas e vistas fictícias, preserva só o marcador e é idempotente', async () => {
  const pool = fakePool();
  const marker = 'idlewar-only-render-db-20261220';
  const first = await prepararBancoIdleWar(pool, marker, { preservarIdleWar: false });
  assert.deepEqual(first, { skipped: false, removedTables: 3, removedViews: 4 });
  assert.equal(pool.state.appliedVersion, marker);
  assert.ok(pool.state.drops.some(sql => sql.includes('"idlewar_sessions"')));
  assert.ok(pool.state.drops.some(sql => sql.includes('"idlewar_dashboard"')));
  assert.ok(pool.state.drops.some(sql => sql.includes('"idlewar_metrics"')));
  assert.ok(!pool.state.drops.some(sql => sql.includes('idlewar_schema_migrations')));
  const second = await prepararBancoIdleWar(pool, marker, { preservarIdleWar: false });
  assert.deepEqual(second, { skipped: true, removedTables: 0, removedViews: 0 });
  assert.equal(pool.state.drops.length, 7);
});
