// The market Worker's safety rails, run against the real market/src/worker.js
// with a mocked network. Test tokens only: never the owner's real TRADE_TOKEN.
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { root } from './extract.mjs';

// Copied to .mjs so Node 20 (no ESM detection for .js) can import it.
const dir = mkdtempSync(path.join(os.tmpdir(), 'market-worker-'));
const file = path.join(dir, 'worker.mjs');
copyFileSync(path.join(root, 'market/src/brain.mjs'), path.join(dir, 'brain.mjs'));
copyFileSync(path.join(root, 'market/src/bot.mjs'), path.join(dir, 'bot.mjs'));
copyFileSync(path.join(root, 'market/src/worker.js'), file);

const cache = new Map();
globalThis.caches = { default: {
  match: async (req) => (cache.has(req.url) ? new Response(cache.get(req.url)) : undefined),
  put: async (req, res) => { cache.set(req.url, await res.text()); },
} };
let upstream = null;
let calls = [];
globalThis.fetch = async (href, init) => {
  calls.push(String(href));
  if (!upstream) throw new Error(`unexpected upstream call: ${href}`);
  const u = upstream(String(href), init);
  const res = new Response(u.body, { status: u.status || 200, headers: u.headers || {} });
  Object.defineProperty(res, 'url', { value: u.url || String(href) });
  return res;
};
const worker = (await import(pathToFileURL(file).href)).default;

const SITE = 'https://joyebkashyeb.com.np';
const TOKEN = 'test-token-not-the-real-one';
const ENV = { ALPACA_KEY_ID: 'PKTESTKEYID000000000', ALPACA_SECRET_KEY: 'test-secret-value-1234567890', TRADE_TOKEN: TOKEN };

function call(pathname, { method = 'GET', body, token, headers = {}, env = ENV } = {}) {
  const h = { Origin: SITE, ...headers };
  if (token) h['X-Trade-Token'] = token;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const req = new Request(`${SITE}${pathname}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  return worker.fetch(req, env, { waitUntil: () => {} });
}

test.beforeEach(() => { upstream = null; calls = []; cache.clear(); });

// ── Owner-only writes ────────────────────────────────────────────────────────
for (const [route, body] of [['/_m/order', { symbol: 'AAPL', side: 'buy', qty: 1 }], ['/_m/cancel', { id: 'x' }], ['/_m/notes', { symbol: 'AAPL', thesis: 'x' }]]) {
  test(`POST ${route} without the passphrase is refused before any upstream call`, async () => {
    for (const token of [undefined, 'wrong', `${TOKEN}x`]) {
      const res = await call(route, { method: 'POST', body, token });
      assert.equal(res.status, 401, `token=${token}`);
    }
    assert.deepEqual(calls, []);
  });
  test(`POST ${route} is refused when no TRADE_TOKEN secret is configured`, async () => {
    const res = await call(route, { method: 'POST', body, token: TOKEN, env: { ...ENV, TRADE_TOKEN: undefined } });
    assert.equal(res.status, 401);
    assert.deepEqual(calls, []);
  });
}

// ── Credentials never leave the Worker ───────────────────────────────────────
test('an upstream error that echoes the credentials is redacted', async () => {
  upstream = () => ({ status: 403, body: `forbidden for key ${ENV.ALPACA_KEY_ID} / ${ENV.ALPACA_SECRET_KEY}` });
  const res = await call('/_m/bars?symbol=AAPL&tf=1Day');
  const text = await res.text();
  assert.equal(res.status, 403);
  assert.ok(!text.includes(ENV.ALPACA_KEY_ID) && !text.includes(ENV.ALPACA_SECRET_KEY), text);
  assert.ok(text.includes('[redacted]'), text);
});

// Alpaca split MU 1Hour into 210 + 64 bars even with limit=1000; reading only
// page one left the 1H chart stuck on Dec 9.
test('bars follow next_page_token so the chart reaches the latest candle', async () => {
  const bar = (t) => ({ t, o: 1, h: 1, l: 1, c: 1, v: 1 });
  upstream = (href) => (new URL(href).searchParams.get('page_token') === 'p2'
    ? { body: JSON.stringify({ bars: [bar('2026-12-18T21:00:00Z')], next_page_token: null }) }
    : { body: JSON.stringify({ bars: [bar('2026-12-09T19:00:00Z')], next_page_token: 'p2' }) });
  const res = await call('/_m/bars?symbol=MU&tf=1Hour');
  const { bars } = await res.json();
  assert.equal(calls.length, 2);
  assert.deepEqual(bars.map((b) => new Date(b.time * 1000).toISOString()), ['2026-12-09T19:00:00.000Z', '2026-12-18T21:00:00.000Z']);
});

test('the WebSocket stream refuses a foreign Origin', async () => {
  const res = await call('/_m/stream?symbol=AAPL', { headers: { Upgrade: 'websocket', Origin: 'https://evil.example.com' } });
  assert.equal(res.status, 403);
  assert.deepEqual(calls, []);
});

test('CORS never echoes a foreign Origin', async () => {
  const res = await call('/_m/health', { headers: { Origin: 'https://evil.example.com' } });
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), SITE);
});

// ── News feed fetcher is not an open proxy ───────────────────────────────────
const RSS = '<?xml version="1.0"?><rss version="2.0"><channel><item><title>x</title></item></channel></rss>';
const rss = (feed) => call(`/_m/rss?url=${encodeURIComponent(feed)}`);

test('an allowed feed is fetched, cache-buster stripped, and cached', async () => {
  upstream = () => ({ body: RSS });
  const first = await rss('https://feeds.bbci.co.uk/news/business/rss.xml?_=123');
  assert.equal(first.status, 200);
  assert.match(await first.text(), /<rss/);
  assert.deepEqual(calls, ['https://feeds.bbci.co.uk/news/business/rss.xml']);
});

test('feeds outside the allowlist are refused without a request', async () => {
  upstream = () => ({ body: RSS });
  for (const feed of [
    'https://evil.example.com/rss', 'http://feeds.bbci.co.uk/news/business/rss.xml',
    'https://feeds.bbci.co.uk.evil.com/rss', 'https://user:pw@feeds.bbci.co.uk/rss',
    'https://feeds.bbci.co.uk:8443/rss', 'https://169.254.169.254/latest', 'not a url',
  ]) {
    assert.equal((await rss(feed)).status, 400, feed);
  }
  assert.deepEqual(calls, []);
});

test('a redirect off the allowlist, a non-feed page, or an oversized body is refused', async () => {
  upstream = () => ({ body: RSS, url: 'https://evil.example.com/rss' });
  assert.equal((await rss('https://www.wired.com/feed/rss')).status, 502);
  upstream = () => ({ body: '<!doctype html><html><body>sign in</body></html>' });
  assert.equal((await rss('https://www.ft.com/markets?format=rss')).status, 502);
  upstream = () => ({ body: RSS, headers: { 'Content-Length': String(10 * 1024 * 1024) } });
  assert.equal((await rss('https://www.benzinga.com/feed')).status, 502);
});

test('every Terminal news feed host is on the Worker allowlist', async () => {
  const { readFileSync } = await import('node:fs');
  const news = readFileSync(path.join(root, 'src/components/Terminal/News.jsx'), 'utf8');
  const urls = [...news.matchAll(/url: '(https:\/\/[^']+)'/g)].map((m) => m[1]);
  assert.ok(urls.length > 10, 'feed list not found in News.jsx');
  upstream = () => ({ body: RSS });
  for (const u of urls) {
    const res = await rss(u);
    assert.equal(res.status, 200, `${new URL(u).hostname} is missing from RSS_HOSTS in market/src/worker.js`);
  }
});

// ── All feeds in one request (/_m/news) ─────────────────────────────────────
const { extract } = await import('./extract.mjs');
const { splitNews } = extract('src/lib/market.js', 'export function splitNews', '/* ----', ['splitNews']);
const news = (feeds) => call(`/_m/news?${feeds.map((u) => `u=${encodeURIComponent(u)}`).join('&')}`);
const BBC = 'https://feeds.bbci.co.uk/news/business/rss.xml';
const WIRED = 'https://www.wired.com/feed/rss';
const FT = 'https://www.ft.com/markets?format=rss';

test('/_m/news answers every feed in order in one request, then serves it from one cache entry', async () => {
  upstream = (href) => (href.includes('ft.com') ? { status: 503, body: 'down' } : { body: RSS.replace('<title>x', `<title>${new URL(href).hostname} café`) });
  const res = await news([BBC, FT, WIRED]);
  assert.equal(res.status, 200);
  const xmls = splitNews(await res.arrayBuffer());
  assert.equal(xmls.length, 3);
  assert.match(xmls[0], /feeds\.bbci\.co\.uk café/);
  assert.equal(xmls[1], null, 'a failed feed is null, and the others still arrive');
  assert.match(xmls[2], /www\.wired\.com café/);
  assert.equal(calls.length, 3);
  assert.equal(cache.size, 1, 'one cache entry for the whole answer');
  calls = [];
  assert.deepEqual(splitNews(await (await news([BBC, FT, WIRED])).arrayBuffer()), xmls);
  assert.deepEqual(calls, [], 'a cached answer makes no upstream request');
});

test('/_m/news: a feed whose body breaks mid-download loses only that feed', async () => {
  upstream = (href) => (href.includes('wired') ? { body: new ReadableStream({ pull(c) { c.error(new Error('Network connection lost.')); } }) } : { body: RSS });
  const res = await news([BBC, WIRED]);
  assert.equal(res.status, 200);
  const xmls = splitNews(await res.arrayBuffer());
  assert.match(xmls[0], /<rss/);
  assert.equal(xmls[1], null);
});

test('/_m/news refuses foreign feeds and oversized asks before any request, and does not cache a total failure', async () => {
  upstream = () => ({ body: RSS });
  assert.equal((await news([BBC, 'https://evil.example.com/rss'])).status, 400);
  assert.equal((await news(Array.from({ length: 31 }, (_, i) => `${BBC}?n=${i}`))).status, 400);
  assert.equal((await call('/_m/news')).status, 400);
  assert.deepEqual(calls, []);
  upstream = () => ({ status: 500, body: 'down' });
  assert.deepEqual(splitNews(await (await news([BBC, WIRED])).arrayBuffer()), [null, null]);
  assert.equal(cache.size, 0);
});

// ── Position notes (needs node:sqlite, Node 22.5+) ───────────────────────────
let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* older Node */ }

test('position notes: owner saves, public reads, blank deletes', { skip: !DatabaseSync && 'node:sqlite unavailable on this Node' }, async () => {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args),
  });
  const env = { ...ENV, NOTES_DB: { prepare: (sql) => stmt(sql) } };
  const post = (body, token = TOKEN) => call('/_m/notes', { method: 'POST', body, token, env });

  assert.equal((await post({ symbol: 'AVGO', thesis: 'x' }, 'wrong')).status, 401);
  let res = await post({ symbol: 'avgo', thesis: '  Networking demand.  ', horizon: '6-12 months', risk: '', review: '' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).note.thesis, 'Networking demand.');
  assert.equal((await post({ symbol: 'not a symbol!', thesis: 'x' })).status, 400);
  assert.equal((await post({ symbol: 'SOXL', thesis: 'y'.repeat(2001) })).status, 400);

  res = await call('/_m/notes', { env });
  const { notes } = await res.json();
  assert.deepEqual(notes.map((n) => n.symbol), ['AVGO']);

  res = await post({ symbol: 'AVGO', thesis: '', horizon: ' ', risk: '', review: '' });
  assert.equal((await res.json()).deleted, true);
  assert.deepEqual((await (await call('/_m/notes', { env })).json()).notes, []);
});

// ── Brain routes through the real Worker entry point ─────────────────────────
function d1(DB) {
  const db = new DB(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) || null,
  });
  return { prepare: (sql) => stmt(sql), batch: async (list) => Promise.all(list.map((s) => s.run())) };
}

test('Brain write and control routes refuse a missing or wrong passphrase before any upstream call', { skip: !DatabaseSync && 'node:sqlite unavailable on this Node' }, async () => {
  const env = { ...ENV, NOTES_DB: d1(DatabaseSync) };
  const routes = [['/_m/brain/control', 'GET'], ['/_m/brain/control', 'POST', { enabled: true }], ['/_m/brain/report', 'POST', { mode: 'paper' }],
    ['/_m/brain/order', 'POST', { symbol: 'MU', target_position: 1 }], ['/_m/brain/resolve', 'POST', { client_id: 'joyeb-fly-MU-1' }]];
  for (const [route, method, body] of routes) {
    for (const token of [undefined, 'wrong']) {
      const res = await call(route, { method, body, token, env });
      assert.equal(res.status, 401, `${method} ${route} token=${token}`);
      assert.equal(res.headers.get('Access-Control-Allow-Origin'), SITE);
    }
  }
  assert.deepEqual(calls, []);
});

test('Brain status is public, paused by default, and carries CORS for the site only', { skip: !DatabaseSync && 'node:sqlite unavailable on this Node' }, async () => {
  const env = { ...ENV, NOTES_DB: d1(DatabaseSync) };
  const res = await call('/_m/brain/status', { env, headers: { Origin: 'https://evil.example.com' } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), SITE);
  const body = await res.json();
  assert.equal(body.enabled, false);
  assert.equal(body.report, null);
  assert.ok(!JSON.stringify(body).includes(ENV.ALPACA_SECRET_KEY) && !JSON.stringify(body).includes(TOKEN));
  assert.deepEqual(calls, []);
});

test('Brain preflight answers with the owner header allowed', async () => {
  const res = await worker.fetch(new Request(`${SITE}/_m/brain/order`, { method: 'OPTIONS', headers: { Origin: SITE, 'Access-Control-Request-Method': 'POST' } }), ENV, {});
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), SITE);
  assert.match(res.headers.get('Access-Control-Allow-Headers'), /X-Trade-Token/);
});

// ── Option chain for the Quant Desk ──────────────────────────────────────────
// A fake CBOE chain: spot 100, two expiries (7 and 35 days out), strikes 50-150.
function cboeChain() {
  const day = 86400000;
  const nyToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const start = Date.parse(nyToday + 'T00:00:00Z');
  const occDate = (ms) => new Date(ms).toISOString().slice(2, 10).replace(/-/g, '');
  const options = [];
  for (const days of [7, 35]) {
    const d = occDate(start + days * day);
    for (const k of [50, 90, 95, 100, 105, 110, 150]) {
      const strike = String(k * 1000).padStart(8, '0');
      // ATM straddle at 100: call 2.5 + put 2.5 (7d), 4 + 4 (35d).
      const atm = days === 7 ? 2.5 : 4;
      const callMid = k === 100 ? atm : Math.max(0.05, 100 - k + 1);
      const putMid = k === 100 ? atm : Math.max(0.05, k - 100 + 1);
      options.push({ option: `AMD${d}C${strike}`, bid: callMid - 0.05, ask: callMid + 0.05, last_trade_price: callMid, iv: 0.5, delta: 0.5, gamma: 0.02, theta: -0.1, vega: 0.08, volume: 10, open_interest: 100 });
      options.push({ option: `AMD${d}P${strike}`, bid: putMid - 0.05, ask: putMid + 0.05, last_trade_price: putMid, iv: 0.52, delta: -0.5, gamma: 0.02, theta: -0.1, vega: 0.08, volume: 5, open_interest: 50 });
    }
  }
  return JSON.stringify({ timestamp: '2026-10-22 15:00:00', data: { current_price: 100, iv30: 51.2, iv30_change: -1.3, options } });
}

test('the option chain returns one expiry, a ±25% strike band and every expiry\'s expected move', async () => {
  upstream = () => ({ body: cboeChain() });
  const res = await call('/_m/chain?symbol=AMD');
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.equal(j.spot, 100);
  assert.equal(j.iv30, 51.2);
  assert.equal(j.asOf, '2026-10-22T15:00:00Z', 'CBOE\'s zone-less stamp is UTC');
  assert.equal(j.expiries.length, 2);
  assert.equal(j.exp, j.expiries[0].date, 'defaults to the front expiry');
  assert.deepEqual(j.rows.map((r) => r.k), [90, 95, 100, 105, 110], 'strikes 50 and 150 fall outside ±25%');
  const atm = j.rows.find((r) => r.k === 100);
  assert.equal(atm.call.mid, 2.5);
  assert.equal(atm.put.delta, -0.5);
  assert.deepEqual([j.expiries[0].days, j.expiries[0].move, j.expiries[0].movePct], [7, 5, 5]);
  assert.deepEqual([j.expiries[1].days, j.expiries[1].move], [35, 8]);
});

test('the option chain serves a requested expiry and refuses bad input without an upstream call', async () => {
  upstream = () => ({ body: cboeChain() });
  const first = await (await call('/_m/chain?symbol=AMD')).json();
  const later = first.expiries[1].date;
  const res = await call(`/_m/chain?symbol=AMD&exp=${later}`);
  assert.equal((await res.json()).exp, later);
  calls = [];
  for (const bad of ['/_m/chain?symbol=AMD&exp=next-week', '/_m/chain?symbol=amd%3Cscript%3E']) {
    assert.equal((await call(bad)).status, 400, bad);
  }
  assert.deepEqual(calls, []);
});

test('the option chain is cached and keeps CORS for the site only', async () => {
  upstream = () => ({ body: cboeChain() });
  await call('/_m/chain?symbol=AMD');
  calls = [];
  const res = await call('/_m/chain?symbol=AMD', { headers: { Origin: 'https://evil.example.com' } });
  assert.equal(res.status, 200);
  assert.deepEqual(calls, [], 'served from cache');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), SITE);
});

// ── GEX from Alpaca (free) when Cboe refuses ────────────────────────────────
// Alpaca: OI from the paper contracts list, IV + gamma from the indicative
// snapshots, spot from the IEX stock snapshot. A contract with no greeks (for
// example one expiring today) takes its expiry's median IV, so it still counts.
function occ(sym, ymd, side, strike) {
  return `${sym}${ymd}${side}${String(Math.round(strike * 1000)).padStart(8, '0')}`;
}
test('GEX uses Alpaca when Cboe refuses, and fills missing vols from the same expiry', async () => {
  const exp = new Date(Date.now() + 3 * 86400000);
  const ymd = exp.toISOString().slice(2, 10).replace(/-/g, '');
  const ymdIso = exp.toISOString().slice(0, 10);
  const c100 = occ('MU', ymd, 'C', 100), p95 = occ('MU', ymd, 'P', 95), c105 = occ('MU', ymd, 'C', 105);
  const JSONH = { 'Content-Type': 'application/json' };
  const routes = (href) => {
    const u = new URL(href);
    if (u.hostname === 'cdn.cboe.com') return { status: 403, body: 'blocked' };
    if (u.pathname === '/v2/stocks/snapshots') return { body: JSON.stringify({ MU: { latestTrade: { p: 100 } } }) };
    if (u.pathname === '/v2/options/contracts') {
      assert.equal(u.hostname, 'paper-api.alpaca.markets', 'contracts come from the paper base');
      assert.equal(u.searchParams.get('underlying_symbols'), 'MU');
      return { body: JSON.stringify({ option_contracts: [
        { symbol: c100, expiration_date: ymdIso, open_interest: '1000' },
        { symbol: p95, expiration_date: ymdIso, open_interest: '800' },
        { symbol: c105, expiration_date: ymdIso, open_interest: '500' },
        { symbol: occ('MU', ymd, 'C', 110), expiration_date: ymdIso, open_interest: '0' },
      ] }) };
    }
    if (u.pathname === '/v1beta1/options/snapshots/MU') {
      assert.equal(u.searchParams.get('feed'), 'indicative');
      return { body: JSON.stringify({ snapshots: {
        [c100]: { impliedVolatility: 0.5, greeks: { gamma: 0.04 } },
        [p95]: { impliedVolatility: 0.6, greeks: { gamma: 0.03 } },
        // c105 has no greeks at all
      } }) };
    }
    throw new Error(`unexpected ${href}`);
  };
  upstream = (href) => ({ headers: JSONH, ...routes(href) });
  const res = await call('/_m/gex?symbol=MU&exp=week');
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.equal(body.source, 'alpaca');
  assert.equal(body.spot, 100);
  const byK = Object.fromEntries(body.rows.map((r) => [r.k, r]));
  assert.deepEqual(Object.keys(byK).map(Number).sort((a, b) => a - b), [95, 100, 105], 'zero-OI contract dropped');
  assert.equal(byK[105].civ, 0.55, 'missing IV filled with the expiry median');
  assert.equal(byK[100].coi, 1000);
  assert.equal(byK[95].poi, 800);
  assert.ok(calls.every((h) => !h.includes('/v2/orders')), 'no trading route touched');
});

test('GEX for an index explains that index options are not in the free feed', async () => {
  upstream = () => ({ status: 403, body: 'blocked' });
  const res = await call('/_m/gex?symbol=SPX&exp=day');
  const body = await res.json();
  assert.equal(res.status, 404);
  assert.match(body.error, /index options are not in the free feed/);
  assert.ok(calls.every((h) => !h.includes('alpaca')), 'no Alpaca call for an index');
});

// ── Desk option chain from Alpaca (free) ────────────────────────────────────
function nyDayPlus(days) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  return new Date(Date.parse(today + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
}
function alpacaChainRoutes({ d1, d2, snaps, seen }) {
  const y = (d) => d.slice(2).replace(/-/g, '');
  return (href) => {
    const u = new URL(href);
    seen.push(u);
    if (u.hostname === 'cdn.cboe.com') return { status: 403, body: 'blocked' };
    if (u.pathname === '/v2/stocks/snapshots') return { body: JSON.stringify({ AMD: { latestTrade: { p: 100 } } }) };
    if (u.pathname === '/v2/options/contracts') {
      return { body: JSON.stringify({ option_contracts: [100, 105, 120].flatMap((k) => [d1, d2].flatMap((d) => ['C', 'P'].map((s) => ({
        symbol: occ('AMD', y(d), s, k), open_interest: String(k * 10),
      })))) }) };
    }
    if (u.pathname === '/v1beta1/options/snapshots/AMD') return { body: JSON.stringify({ snapshots: snaps(u, y) }) };
    throw new Error(`unexpected ${href}`);
  };
}
test('the option chain comes from Alpaca with quotes, greeks, OI, expected moves and a 30-day IV', async () => {
  const d1 = nyDayPlus(10), d2 = nyDayPlus(45), seen = [];
  const quote = (bp, ap, iv) => ({ latestQuote: { bp, ap, t: '2026-11-23T15:00:00Z' }, latestTrade: { p: (bp + ap) / 2 },
    impliedVolatility: iv, greeks: { delta: 0.5, gamma: 0.02, theta: -0.1, vega: 0.2 }, dailyBar: { v: 42 } });
  const snaps = (u, y) => {
    const out = {};
    const exps = u.searchParams.get('expiration_date') ? [u.searchParams.get('expiration_date')] : [d1, d2];
    for (const d of exps) {
      const iv = d === d1 ? 0.4 : 0.5;
      out[occ('AMD', y(d), 'C', 100)] = quote(4, 4.2, iv);
      out[occ('AMD', y(d), 'P', 100)] = quote(3.8, 4, iv);
      if (u.searchParams.get('expiration_date')) out[occ('AMD', y(d), 'C', 120)] = quote(0.5, 0.6, iv + 0.1);
    }
    return out;
  };
  const JSONH = { 'Content-Type': 'application/json' };
  const routes = alpacaChainRoutes({ d1, d2, snaps, seen });
  upstream = (href) => ({ headers: JSONH, ...routes(href) });
  const res = await call('/_m/chain?symbol=AMD');
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.equal(body.source, 'alpaca');
  assert.equal(body.exp, d1, 'front expiry by default');
  assert.deepEqual(body.expiries.map((e) => e.date), [d1, d2]);
  const atm = body.rows.find((r) => r.k === 100);
  assert.deepEqual(atm.call, { bid: 4, ask: 4.2, last: 4.1, mid: 4.1, iv: 0.4, delta: 0.5, gamma: 0.02, theta: -0.1, vega: 0.2, volume: 42, oi: 1000 });
  assert.equal(body.rows.find((r) => r.k === 120).call.oi, 1200);
  assert.equal(body.expiries[0].move, 8, 'ATM straddle 4.1 + 3.9');
  assert.equal(body.expiries[0].movePct, 8);
  // 30-day IV: variance interpolation between 10d @ 40% and 45d @ 50%.
  const v = (0.16 * 10 + (0.25 * 45 - 0.16 * 10) * (20 / 35)) / 30;
  assert.equal(body.iv30, Math.round(Math.sqrt(v) * 1000) / 10);
  assert.equal(body.iv30Change, null);
  assert.equal(body.asOf, '2026-11-23T15:00:00.000Z');
  assert.ok(seen.every((u) => !u.pathname.includes('/orders')), 'no trading route touched');
  assert.ok(seen.filter((u) => u.hostname === 'paper-api.alpaca.markets').every((u) => u.pathname === '/v2/options/contracts'));
});

test('the option chain falls back to Cboe when Alpaca has nothing', async () => {
  upstream = (href) => {
    const u = new URL(href);
    if (u.hostname.endsWith('alpaca.markets')) return { status: 403, headers: { 'Content-Type': 'application/json' }, body: '{}' };
    return { status: 403, body: 'blocked' };
  };
  const res = await call('/_m/chain?symbol=AMD');
  assert.equal(res.status, 404);
});

test('the option chain skips a same-day expiry by default, serves a chosen one, and pages through results', async () => {
  const d0 = nyDayPlus(0), d1 = nyDayPlus(7), seen = [];
  const y = (d) => d.slice(2).replace(/-/g, '');
  const q = (iv) => ({ latestQuote: { bp: 2, ap: 2.2, t: '2026-11-24T15:00:00Z' }, impliedVolatility: iv, greeks: { delta: 0.5 } });
  const JSONH = { 'Content-Type': 'application/json' };
  upstream = (href) => {
    const u = new URL(href);
    seen.push(u);
    if (u.pathname === '/v2/stocks/snapshots') return { headers: JSONH, body: JSON.stringify({ AMD: { latestTrade: { p: 100 } } }) };
    if (u.pathname === '/v2/options/contracts') {
      // Two pages: page 1 has today's expiry, page 2 next week's.
      const page2 = u.searchParams.get('page_token') === 'p2';
      const d = page2 ? d1 : d0;
      return { headers: JSONH, body: JSON.stringify({ option_contracts: ['C', 'P'].map((s) => ({ symbol: occ('AMD', y(d), s, 100), open_interest: '10' })), next_page_token: page2 ? null : 'p2' }) };
    }
    if (u.pathname === '/v1beta1/options/snapshots/AMD') {
      const e = u.searchParams.get('expiration_date');
      const ds = e ? [e] : [d0, d1];
      const snaps = {};
      for (const d of ds) for (const s of ['C', 'P']) snaps[occ('AMD', y(d), s, 100)] = d === d0 ? { latestQuote: { bp: 1, ap: 1.1 } } : q(0.45);
      return { headers: JSONH, body: JSON.stringify({ snapshots: snaps }) };
    }
    throw new Error(`unexpected ${href}`);
  };
  let res = await call('/_m/chain?symbol=AMD');
  let body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.deepEqual(body.expiries.map((e) => e.date), [d0, d1], 'both pages read');
  assert.equal(body.exp, d1, 'same-day expiry (no greeks on Alpaca) is not the default');
  cache.clear();
  res = await call(`/_m/chain?symbol=AMD&exp=${d0}`);
  body = await res.json();
  assert.equal(body.exp, d0, 'an explicitly chosen expiry is served');
  assert.equal(body.rows[0].call.iv, null, 'no invented IV for a same-day contract');
});

test('a rate-limited Alpaca page makes the chain partial and keeps it out of the cache', async () => {
  const d1 = nyDayPlus(7), d2 = nyDayPlus(30);
  const y = (d) => d.slice(2).replace(/-/g, '');
  const JSONH = { 'Content-Type': 'application/json' };
  upstream = (href) => {
    const u = new URL(href);
    if (u.pathname === '/v2/stocks/snapshots') return { headers: JSONH, body: JSON.stringify({ AMD: { latestTrade: { p: 100 } } }) };
    if (u.pathname === '/v2/options/contracts') {
      return { headers: JSONH, body: JSON.stringify({ option_contracts: [d1, d2].flatMap((d) => ['C', 'P'].map((s) => ({ symbol: occ('AMD', y(d), s, 100), open_interest: '10' }))) }) };
    }
    if (u.pathname === '/v1beta1/options/snapshots/AMD') {
      if (!u.searchParams.get('expiration_date')) return { status: 429, headers: JSONH, body: '{"message":"too many requests"}' };
      const snaps = {};
      for (const s of ['C', 'P']) snaps[occ('AMD', y(d1), s, 100)] = { latestQuote: { bp: 2, ap: 2.2 }, impliedVolatility: 0.4, greeks: {} };
      return { headers: JSONH, body: JSON.stringify({ snapshots: snaps }) };
    }
    throw new Error(`unexpected ${href}`);
  };
  const res = await call('/_m/chain?symbol=AMD');
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.partial, true);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.equal(cache.size, 0, 'partial chain not cached');
});

test('the option chain refuses an expiry in the past or years ahead without an upstream call', async () => {
  for (const exp of ['2020-01-17', '2099-12-31']) {
    const res = await call(`/_m/chain?symbol=AMD&exp=${exp}`);
    assert.equal(res.status, 400, exp);
  }
  assert.deepEqual(calls, []);
});
