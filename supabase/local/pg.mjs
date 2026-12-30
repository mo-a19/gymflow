// Starts a throw-away PostgreSQL in the temp folder and applies the test stub + all migrations.
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const supa = path.join(here, '..');
const read = (p) => readFileSync(p, 'utf8').replace(/^\\.*$/gm, ''); // drop psql-only lines such as \set

export async function startPg(port) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gymflow-pg-'));
  const server = new EmbeddedPostgres({
    databaseDir: path.join(dir, 'data'), port, user: 'postgres', password: 'local', persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'fsync=off', '-c', 'listen_addresses=127.0.0.1'], onLog() {}, onError() {},
  });
  await server.initialise();
  await server.start();
  const url = `postgres://postgres:local@127.0.0.1:${port}/postgres`;
  return {
    url,
    async stop() {
      await server.stop();
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}
export async function connect(url) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  return c;
}
export async function migrate(c, { twice = false } = {}) {
  await c.query(read(path.join(supa, 'tests', 'supabase_stub.sql')));
  const files = readdirSync(path.join(supa, 'migrations')).filter((f) => f.endsWith('.sql')).sort();
  for (let i = 0; i < (twice ? 2 : 1); i++) for (const f of files) {
    try { await c.query(read(path.join(supa, 'migrations', f))); }
    catch (e) {
      const sql = read(path.join(supa, 'migrations', f));
      const line = e.position ? sql.slice(0, Number(e.position)).split('\n').length : '?';
      throw new Error(`${f}:${line} ${e.message}`);
    }
  }
}
export const testFile = (name) => read(path.join(supa, 'tests', name));
