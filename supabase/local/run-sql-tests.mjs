// npm run test:sql   -> runs every supabase/tests/*_test.sql in a fresh database
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, migrate, startPg, testFile } from './pg.mjs';

const tests = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tests');
const srv = await startPg(Number(process.env.TEST_PG_PORT ?? 54391));
let pass = 0, failed = 0;
try {
  const admin = await connect(srv.url);
  for (const f of readdirSync(tests).filter((x) => x.endsWith('_test.sql')).sort()) {
    const db = f.replace(/\W/g, '_').toLowerCase();
    await admin.query(`create database ${db}`);
    const c = await connect(srv.url.replace(/postgres$/, db));
    console.log(`\n${f}`);
    c.on('notice', (n) => { if (n.message?.startsWith('PASS')) { pass++; console.log('  ' + n.message); } });
    try {
      await migrate(c, { twice: true }); // twice: a migration that runs again must not break anything
      await c.query(testFile(f));
    } catch (e) {
      failed++;
      console.log('  FAILED: ' + e.message + (e.where ? '\n    ' + e.where.split('\n').slice(-2).join('\n    ') : ''));
    }
    await c.end();
  }

  // Two people at the same moment: needs two real connections, so it lives here and not in a .sql file.
  await admin.query('create database races');
  const url = srv.url.replace(/postgres$/, 'races');
  const c = await connect(url);
  await migrate(c);
  const owner = '11111111-1111-1111-1111-111111111111';
  await c.query(`insert into auth.users values ('${owner}','o@gym.test'); insert into gym_settings (owner_id) values ('${owner}');`);
  await c.query(`insert into classes (id,owner_id,name,class_date,start_time,end_time,capacity) values ('cccccccc-0000-0000-0000-000000000001','${owner}','Last place',current_date+2,'07:00','08:00',1)`);
  const N = 8;
  const users = [];
  for (let i = 0; i < N; i++) {
    const u = `99999999-0000-0000-0000-00000000000${i}`;
    await c.query(`insert into auth.users values ('${u}','m${i}@x.test')`);
    await c.query(`insert into members (owner_id,user_id,full_name,email,join_date,expiry_date) values ('${owner}','${u}','Member ${i}','m${i}@x.test',current_date-5,current_date+30)`);
    const s = await connect(url);
    await s.query(`set role authenticated; set request.jwt.claim.sub = '${u}'`);
    users.push(s);
  }
  const count = (r) => r.filter((x) => x.status === 'fulfilled').length;
  const check = (name, got, want) => { if (got === want) { pass++; console.log('  PASS ' + name); } else { failed++; console.log(`  FAILED ${name}: got ${got}, expected ${want}`); } };
  console.log('\nsame-moment tests (separate connections)');
  check(`${N} members press Book on the last place: 1 gets it`, count(await Promise.allSettled(users.map((s) => s.query(`select book_class('cccccccc-0000-0000-0000-000000000001')`)))), 1);
  const code = (await users[0].query('select issue_checkin_code() as c')).rows[0].c.code;
  const desks = [];
  for (let i = 0; i < 4; i++) { const s = await connect(url); await s.query(`set role authenticated; set request.jwt.claim.sub = '${owner}'`); desks.push(s); }
  check('4 desks scan the same QR code: 1 check-in', count(await Promise.allSettled(desks.map((s) => s.query('select checkin_with_code($1)', [code])))), 1);
  const ev = JSON.stringify({ id: 'evt_same', kind: 'payment_succeeded', gym: owner, member: (await c.query(`select id from members where email='m1@x.test'`)).rows[0].id, amount: 30, months: 1, ref: 'cs_1', created: Math.floor(Date.now() / 1000) });
  const srvs = [];
  for (let i = 0; i < 4; i++) { const s = await connect(url); await s.query('set role service_role'); srvs.push(s); }
  await Promise.allSettled(srvs.map((s) => s.query('select apply_stripe_event($1)', [ev])));
  check('Stripe sends the same event 4 times at once: 1 payment', (await c.query('select count(*)::int n from payments')).rows[0].n, 1);
  check('... and the membership grows by 1 month only', (await c.query(`select (expiry_date = ((current_date+30) + interval '1 month')::date)::text t from members where email='m1@x.test'`)).rows[0].t, 'true');
  for (const s of [...users, ...desks, ...srvs, c, admin]) await s.end();
} finally {
  await srv.stop();
}
console.log(`\n${pass} checks passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
