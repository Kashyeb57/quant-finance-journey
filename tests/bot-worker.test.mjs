import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBot } from '../market/src/bot.mjs';
import { contract } from '../src/components/Terminal/occ.mjs';

let DatabaseSync;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch (_) { /* Node 20 CI skips these cases. */ }
const t = (name, fn) => test(name, { skip: !DatabaseSync }, fn);

const SITE = 'https://joyebkashyeb.com.np';
let db;
function statement(sql, args = []) {
  return {
    bind: (...values) => statement(sql, values),
    first: async () => db.prepare(sql).get(...args) || null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => db.prepare(sql).run(...args),
  };
}
const env = () => ({ BOT_REPORT_TOKEN: 'fixture-bot-token',
  NOTES_DB: { prepare: (sql) => statement(sql), batch: async (list) => { for (const s of list) await s.run(); } } });
const helpers = {
  json: (request, value, status = 200) => new Response(JSON.stringify(value), { status }),
  ownerOk: (req) => req.headers.get('X-Trade-Token') === 'fixture-owner',
  safeEq: (a, b) => a === b,
};
async function call(e, path, { method = 'GET', headers = {}, body } = {}) {
  const request = new Request(SITE + path, { method, headers, body });
  const res = await handleBot(request, e, new URL(request.url), helpers);
  return { status: res.status, data: await res.json() };
}

t('every sleeve starts off; only the owner can switch one on', async () => {
  db = new DatabaseSync(':memory:');
  const e = env();
  assert.deepEqual((await call(e, '/_m/bot/control')).data.control, { stock: false, spy_opt: false, mu_opt: false });
  const body = JSON.stringify({ stock: true, mu_opt: 'yes' });
  assert.equal((await call(e, '/_m/bot/control', { method: 'POST', body })).status, 401);
  const ok = await call(e, '/_m/bot/control', { method: 'POST', body, headers: { 'X-Trade-Token': 'fixture-owner' } });
  assert.deepEqual(ok.data.control, { stock: true, spy_opt: false, mu_opt: false }, 'only real booleans count');
  assert.deepEqual((await call(e, '/_m/bot/control')).data.control, ok.data.control);
});

t('the report needs the bot token, must be a JSON object and stays under 64 KB', async () => {
  db = new DatabaseSync(':memory:');
  const e = env();
  const post = (body, token = 'fixture-bot-token') => call(e, '/_m/bot/report',
    { method: 'POST', body, headers: { Authorization: `Bearer ${token}` } });
  assert.equal((await post('{"v":1}', 'wrong')).status, 401);
  assert.equal((await post('[1]')).status, 400);
  assert.equal((await post(JSON.stringify({ pad: 'x'.repeat(70000) }))).status, 413);
  assert.equal((await post('{"v":1,"at":"2026-12-14T15:30:10+00:00"}')).status, 200);
  const got = (await call(e, '/_m/bot')).data;
  assert.deepEqual(got.report, { v: 1, at: '2026-12-14T15:30:10+00:00' });
  assert.ok(got.seen_at);
  assert.equal((await call({ ...e, BOT_REPORT_TOKEN: '' }, '/_m/bot/report', { method: 'POST', body: '{}',
    headers: { Authorization: 'Bearer ' } })).status, 401, 'no token configured = nobody can publish');
});

t('every closed trade the bot reports is kept, once, newest first', async () => {
  db = new DatabaseSync(':memory:');
  const e = env();
  const post = (trades) => call(e, '/_m/bot/report', { method: 'POST', body: JSON.stringify({ v: 1, trades }),
    headers: { Authorization: 'Bearer fixture-bot-token' } });
  const a = { asset: 'SPY', open: '2026-12-14T14:40:00Z', close: '2026-12-14T15:05:00Z', pnl: 12 };
  const b = { asset: 'MU261214P00755000', open: '2026-12-14T15:10:00Z', close: '2026-12-14T15:30:00Z', pnl: -40 };
  await post([a]);
  await post([b, a, { asset: 'bad' }]);                                  // a again (the report repeats the newest 60)
  assert.deepEqual((await call(e, '/_m/bot/trades')).data.trades, [b, a]);
  const changes = () => db.prepare('SELECT total_changes() AS n').get().n;
  let before = changes();
  await post([b, a]);
  assert.equal(changes() - before, 1, 'an unchanged repost writes only the report row');
  before = changes();
  await post([b, { ...a, pnl: 13 }]);
  assert.equal(changes() - before, 2, 'a changed trade is rewritten');
  assert.deepEqual((await call(e, '/_m/bot/trades')).data.trades, [b, { ...a, pnl: 13 }]);
});

test('option symbols read as words; stock symbols are not options', () => {
  assert.deepEqual(contract('SPY261214P00706000'), { sym: 'SPY', call: false, strike: 706, label: 'SPY 706 Put · Dec 14' });
  assert.equal(contract('MU261218C00752500').label, 'MU 752.5 Call · Dec 18');
  assert.equal(contract('SPY'), null);
});
