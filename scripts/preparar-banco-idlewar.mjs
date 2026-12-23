// Limpeza única dos bancos Render do Idle War antes de iniciar a API.
// Preserva os Postgres pagos e qualquer tabela idlewar_*; remove tabelas/vistas legadas do mesmo projeto.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const STAGING_MIGRATION = 'idlewar-only-staging-20261219';
const LEGACY_RENDER_MIGRATION = 'idlewar-only-render-db-20261220';
const quoteIdentifier = value => '"' + String(value).replaceAll('"', '""') + '"';

export async function prepararBancoIdleWar(pool, migration = STAGING_MIGRATION, { preservarIdleWar = true } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(764321, 20261219)');
    await client.query(`CREATE TABLE IF NOT EXISTS public.idlewar_schema_migrations (
      version text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows: applied } = await client.query('SELECT 1 FROM public.idlewar_schema_migrations WHERE version=$1', [migration]);
    if (applied.length) { await client.query('COMMIT'); return { skipped: true, removedTables: 0, removedViews: 0 }; }

    const filtroTabelas = preservarIdleWar
      ? "left(tablename,8) <> 'idlewar_' AND tablename <> 'idlewar_schema_migrations'"
      : "tablename <> 'idlewar_schema_migrations'";
    const filtroViews = preservarIdleWar ? "left(viewname,8) <> 'idlewar_'" : 'true';
    const filtroMatviews = preservarIdleWar ? "left(matviewname,8) <> 'idlewar_'" : 'true';
    const { rows: tables } = await client.query(`SELECT tablename FROM pg_tables
      WHERE schemaname='public' AND ${filtroTabelas} ORDER BY tablename`);
    for (const { tablename } of tables) {
      await client.query(`DROP TABLE IF EXISTS public.${quoteIdentifier(tablename)} CASCADE`);
    }
    const { rows: views } = await client.query(`SELECT viewname FROM pg_views
      WHERE schemaname='public' AND ${filtroViews} ORDER BY viewname`);
    for (const { viewname } of views) {
      await client.query(`DROP VIEW IF EXISTS public.${quoteIdentifier(viewname)} CASCADE`);
    }
    const { rows: materializedViews } = await client.query(`SELECT matviewname FROM pg_matviews
      WHERE schemaname='public' AND ${filtroMatviews} ORDER BY matviewname`);
    for (const { matviewname } of materializedViews) {
      await client.query(`DROP MATERIALIZED VIEW IF EXISTS public.${quoteIdentifier(matviewname)} CASCADE`);
    }
    await client.query('INSERT INTO public.idlewar_schema_migrations(version) VALUES($1)', [migration]);
    await client.query('COMMIT');
    return { skipped: false, removedTables: tables.length, removedViews: views.length + materializedViews.length };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.env.IDLEWAR_STAGING_CLEANUP !== '1') {
    process.stdout.write('Limpeza única de banco não solicitada neste deploy.\n');
    process.exit(0);
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL é obrigatório.');
  const databaseName = url => decodeURIComponent(new URL(url).pathname.replace(/^\/+/, ''));
  if (databaseName(process.env.DATABASE_URL) !== 'antattackgmg_pixel_staging') {
    throw new Error('A limpeza principal aceita somente o Postgres de staging do Idle War.');
  }
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1, connectionTimeoutMillis: 20_000,
    ssl: process.env.DATABASE_URL.includes('.render.com') ? { rejectUnauthorized: false } : undefined });
  try {
    const result = await prepararBancoIdleWar(pool);
    process.stdout.write(result.skipped
      ? 'Banco de staging já foi limpo para o Idle War.\n'
      : `Banco de staging preparado para o Idle War: ${result.removedTables} tabela(s) e ${result.removedViews} vista(s) legada(s) removida(s).\n`);
  } finally { await pool.end(); }

  if (process.env.IDLEWAR_LEGACY_CLEANUP === '1') {
    const legacyUrl = process.env.IDLEWAR_LEGACY_DATABASE_URL;
    if (!legacyUrl) throw new Error('IDLEWAR_LEGACY_DATABASE_URL é obrigatório para a limpeza legada.');
    if (databaseName(legacyUrl) !== 'antattackgmg_pixel' || legacyUrl === process.env.DATABASE_URL) {
      throw new Error('A limpeza legada aceita somente o Postgres antattackgmg_pixel do mesmo projeto.');
    }
    const legacyPool = new pg.Pool({ connectionString: legacyUrl, max: 1, connectionTimeoutMillis: 20_000,
      ssl: legacyUrl.includes('.render.com') ? { rejectUnauthorized: false } : undefined });
    try {
      const result = await prepararBancoIdleWar(legacyPool, LEGACY_RENDER_MIGRATION, { preservarIdleWar: false });
      process.stdout.write(result.skipped
        ? 'O Postgres legado do Idle War já foi limpo.\n'
        : `Postgres legado do Idle War preparado: ${result.removedTables} tabela(s) e ${result.removedViews} vista(s) legada(s) removida(s).\n`);
    } finally { await legacyPool.end(); }
  }
}
