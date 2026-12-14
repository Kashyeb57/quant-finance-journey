/*
 * Market data client for the Terminal.
 *
 * Primary source is our own Cloudflare Worker at /_m/* (see market/README.md),
 * which holds the Alpaca credentials server-side. If that Worker is not
 * deployed yet — or is briefly unavailable — we fall back to a keyless public
 * source so the Terminal keeps working instead of showing an empty panel.
 *
 * Worker calls go through `src/lib/market.js` so this file no longer hardcodes
 * the API origin; the keyless fallbacks below are third-party URLs and are
 * fetched directly.
 */

import { getBars as workerBars, getSnapshot as workerSnapshot } from '../../lib/market';

// Re-exported so existing `import { fmtPrice } from './marketData'` call sites
// keep working while the shared implementations live in src/lib/format.js.
export { fmtPrice, fmtVolume } from '../../lib/format';

const PROXIES = [
  (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
  (u) => `https://api.allorigins.win/get?url=${encodeURIComponent(u)}`,
];

// Our timeframe keys -> Yahoo's (interval, range) for the fallback path.
export const TIMEFRAMES = [
  { key: '1Min',  label: '1m',  yahoo: { interval: '1m',  range: '1d'  }, pollMs: 2500 },
  { key: '3Min',  label: '3m',  yahoo: { interval: '1m',  range: '1d'  }, pollMs: 3000, aggSec: 180 },
  { key: '5Min',  label: '5m',  yahoo: { interval: '5m',  range: '5d'  }, pollMs: 5000 },
  { key: '15Min', label: '15m', yahoo: { interval: '15m', range: '5d'  }, pollMs: 8000 },
  { key: '1Hour', label: '1H',  yahoo: { interval: '60m', range: '1mo' }, pollMs: 20000 },
  { key: '1Day',  label: '1D',  yahoo: { interval: '1d',  range: '1y'  }, pollMs: 60000 },
];

export function tfConfig(key) {
  return TIMEFRAMES.find((t) => t.key === key) || TIMEFRAMES[0];
}

/* ---------------------------------------------------------------- helpers */

async function getJson(url, opts) {
  const res = await fetch(url, { cache: 'no-store', ...opts });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function viaProxy(target) {
  for (const p of PROXIES) {
    try {
      const res = await fetch(p(target), { cache: 'no-store' });
      if (!res.ok) continue;
      const text = await res.text();
      let j = JSON.parse(text);
      if (j && typeof j.contents === 'string') j = JSON.parse(j.contents);
      return j;
    } catch (e) {
      /* try next proxy */
    }
  }
  throw new Error('All proxies failed');
}

function parseYahooChart(j) {
  const r = j && j.chart && j.chart.result && j.chart.result[0];
  if (!r || !r.timestamp || !r.indicators || !r.indicators.quote) {
    return { bars: [], meta: null };
  }
  const ts = r.timestamp;
  const q = r.indicators.quote[0];
  const bars = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
    if (o == null || h == null || l == null || c == null) continue;
    bars.push({ time: ts[i], open: o, high: h, low: l, close: c, volume: q.volume ? q.volume[i] : null });
  }
  return { bars, meta: r.meta || null };
}

/* ------------------------------------------------------ crypto (Coinbase) */

// Crypto tickers use the "BTC-USD" form. Coinbase's public API is CORS-enabled,
// keyless, US-available, and 24/7 — so crypto works straight from the browser
// (no Worker, no proxy) and keeps ticking on weekends.
export function isCrypto(symbol) {
  return /-USD$/.test(symbol);
}

const COINBASE = 'https://api.exchange.coinbase.com';
// Coinbase's native candle granularities (seconds) — note: no native 3-minute.
const CB_GRAN = { '1Min': 60, '5Min': 300, '15Min': 900, '1Hour': 3600, '1Day': 86400 };
// Candle length in seconds per timeframe (used by the live stream + countdown).
const TF_SEC = { '1Min': 60, '3Min': 180, '5Min': 300, '15Min': 900, '1Hour': 3600, '1Day': 86400 };

export function cryptoGran(tfKey) {
  return TF_SEC[tfKey] || 60;
}

// Aggregate finer bars into `granSec` buckets aligned to clean boundaries.
function bucketBars(bars, granSec) {
  const out = [];
  let cur = null;
  for (const b of bars) {
    const t = Math.floor(b.time / granSec) * granSec;
    if (!cur || cur.time !== t) {
      if (cur) out.push(cur);
      cur = { time: t, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume || 0 };
    } else {
      if (b.high > cur.high) cur.high = b.high;
      if (b.low < cur.low) cur.low = b.low;
      cur.close = b.close;
      cur.volume += b.volume || 0;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function toCbBars(arr) {
  // Each Coinbase candle: [ time(sec), low, high, open, close, volume ], newest first.
  return (Array.isArray(arr) ? arr : [])
    .map((k) => ({ time: k[0], open: +k[3], high: +k[2], low: +k[1], close: +k[4], volume: +k[5] }))
    .sort((a, b) => a.time - b.time);
}

async function cryptoBars(symbol, tfKey) {
  // Coinbase has no native 3-minute candle — build it by bucketing 1-minute data.
  if (tfKey === '3Min') {
    const arr = await getJson(`${COINBASE}/products/${symbol}/candles?granularity=60`);
    return bucketBars(toCbBars(arr), 180);
  }
  const gran = CB_GRAN[tfKey] || 60;
  const arr = await getJson(`${COINBASE}/products/${symbol}/candles?granularity=${gran}`);
  return toCbBars(arr);
}

async function cryptoSnapshot(symbol) {
  const s = await getJson(`${COINBASE}/products/${symbol}/stats`);
  const last = +s.last;
  const open = +s.open; // 24h-ago open, used as the reference close
  const change = last - open;
  return {
    symbol,
    last,
    prevClose: open,
    change,
    changePct: open ? (change / open) * 100 : null,
    dayHigh: +s.high,
    dayLow: +s.low,
    volume: +s.volume,
    source: 'crypto',
  };
}

/* ------------------------------------------------------------------ bars */

export async function fetchBars(symbol, tfKey) {
  if (isCrypto(symbol)) {
    try {
      return { bars: await cryptoBars(symbol, tfKey), source: 'crypto' };
    } catch (e) {
      return { bars: [], source: 'none' };
    }
  }

  // 1. our Worker (real feed, credentials stay server-side)
  try {
    const j = await workerBars(symbol, tfKey);
    if (j && Array.isArray(j.bars) && j.bars.length) {
      return { bars: j.bars, source: 'worker' };
    }
  } catch (e) {
    /* fall through */
  }

  // 2. keyless fallback
  const { yahoo, aggSec } = tfConfig(tfKey);
  const bucket = Math.floor(Date.now() / 30000); // cache-bust every 30s
  const target =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
    `?range=${yahoo.range}&interval=${yahoo.interval}&includePrePost=true&_=${bucket}`;
  try {
    let { bars } = parseYahooChart(await viaProxy(target));
    if (aggSec) bars = bucketBars(bars, aggSec); // e.g. 1m -> 3m
    return { bars, source: 'fallback' };
  } catch (e) {
    return { bars: [], source: 'none' };
  }
}

/* -------------------------------------------------------------- snapshot */

export async function fetchSnapshot(symbol) {
  if (isCrypto(symbol)) {
    try {
      return await cryptoSnapshot(symbol);
    } catch (e) {
      return null;
    }
  }

  // 1. our Worker
  try {
    const j = await workerSnapshot(symbol);
    if (j && j.last != null) return { ...j, source: 'worker' };
  } catch (e) {
    /* fall through */
  }

  // 2. keyless fallback — derive the same numbers from Yahoo's chart meta
  const bucket = Math.floor(Date.now() / 30000);
  const target =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
    `?range=1d&interval=1m&includePrePost=true&_=${bucket}`;
  try {
    const j = await viaProxy(target);
    const { bars, meta } = parseYahooChart(j);
    // Prefer the freshest trade — the last bar reflects pre/post-market too, so
    // the price still updates outside regular hours — then the regular price.
    const last = (bars.length ? bars[bars.length - 1].close : null) || (meta && meta.regularMarketPrice) || null;
    const prevClose = (meta && (meta.chartPreviousClose || meta.previousClose)) || null;
    const change = last != null && prevClose != null ? last - prevClose : null;
    return {
      symbol,
      last,
      prevClose,
      change,
      changePct: change != null && prevClose ? (change / prevClose) * 100 : null,
      dayHigh: meta && meta.regularMarketDayHigh != null ? meta.regularMarketDayHigh : null,
      dayLow: meta && meta.regularMarketDayLow != null ? meta.regularMarketDayLow : null,
      volume: meta && meta.regularMarketVolume != null ? meta.regularMarketVolume : null,
      source: 'fallback',
    };
  } catch (e) {
    return null;
  }
}

/**
 * fetchSnapshot, shared between the Terminal's price header and chart. Both
 * poll the same symbol every couple of seconds; a call made while another is
 * in flight, or within SHARE_MS of it, gets that same answer, so the page asks
 * the Worker (and Alpaca, whose free plan caps requests per minute) once.
 */
const SHARE_MS = 2000;
const sharedSnaps = new Map(); // symbol -> { at, promise }
export function sharedSnapshot(symbol) {
  const hit = sharedSnaps.get(symbol);
  if (hit && Date.now() - hit.at < SHARE_MS) return hit.promise;
  const promise = fetchSnapshot(symbol);
  sharedSnaps.set(symbol, { at: Date.now(), promise });
  return promise;
}

/* --------------------------------------------------------- market status */

/**
 * NYSE full closures and 1:00 p.m. early closes, copied from nyse.com/trade/hours-calendars
 * (checked 2026-09-14). NYSE publishes about two years ahead: add each new year
 * when it appears. Dates outside this table fall back to the plain weekday rule.
 */
const NYSE_HOLIDAYS = {
  '2026-01-01': "New Year's Day", '2026-01-19': 'Martin Luther King Jr. Day',
  '2026-02-16': "Washington's Birthday", '2026-04-03': 'Good Friday',
  '2026-05-25': 'Memorial Day', '2026-06-19': 'Juneteenth',
  '2026-07-03': 'Independence Day (observed)', '2026-09-07': 'Labor Day',
  '2026-11-26': 'Thanksgiving', '2026-12-25': 'Christmas',
  '2027-01-01': "New Year's Day", '2027-01-18': 'Martin Luther King Jr. Day',
  '2027-02-15': "Washington's Birthday", '2027-03-26': 'Good Friday',
  '2027-05-31': 'Memorial Day', '2027-06-18': 'Juneteenth (observed)',
  '2027-07-05': 'Independence Day (observed)', '2027-09-06': 'Labor Day',
  '2027-11-25': 'Thanksgiving', '2027-12-24': 'Christmas (observed)',
};
// Early-close days: the regular session ends at 1:00 p.m. ET and the late
// session at 5:00 p.m. ET.
const NYSE_EARLY_CLOSES = new Set(['2026-11-27', '2026-12-24', '2027-11-26']);

/**
 * US equities session in America/New_York: pre-market 04:00, regular
 * 09:30-16:00 (13:00 on early-close days), after hours to 20:00 (17:00 on
 * early-close days), closed at weekends and on NYSE holidays.
 */
export function marketStatus(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(now);
  const get = (t) => (parts.find((p) => p.type === t) || {}).value;

  const day = get('weekday');
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = parseInt(get('hour'), 10) % 24; // some engines report midnight as 24
  const minute = parseInt(get('minute'), 10);
  const mins = hour * 60 + minute;

  if (day === 'Sat' || day === 'Sun') return { state: 'closed', label: 'Market closed — weekend' };
  if (NYSE_HOLIDAYS[date]) return { state: 'closed', label: `Market closed — ${NYSE_HOLIDAYS[date]}` };

  const early = NYSE_EARLY_CLOSES.has(date);
  const closeMins = early ? 780 : 960;
  const afterEnd = early ? 1020 : 1200;
  if (mins >= 570 && mins < closeMins) {
    return { state: 'open', label: early ? 'Market open — closes 1:00 pm ET' : 'Market open' };
  }
  if (mins >= 240 && mins < 570) return { state: 'pre', label: 'Pre-market' };
  if (mins >= closeMins && mins < afterEnd) {
    return { state: 'after', label: early ? 'After hours — early close day' : 'After hours' };
  }
  return { state: 'closed', label: 'Market closed' };
}

/**
 * How fast the site polls the market Worker (Joyeb, 2026-12-14). The account's free plan allows 100,000 Worker
 * requests a day, and an open Terminal used them all. On trading days, New York time (CT + 1 h):
 *   'live'  09:20 ET (8:20 AM CT, ten minutes before the open) to the close: every poll at its normal speed,
 *           and a hidden tab keeps polling
 *   'edge'  08:00-09:20 ET and close-18:00 ET (7-8:20 AM and 3-5 PM CT): news at normal speed, the rest once a minute
 *   'quiet' any other time, weekends and NYSE holidays: everything every 5 minutes
 * Outside 'live' a hidden tab does not poll.
 */
export function pace(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(now);
  const get = (t) => (parts.find((p) => p.type === t) || {}).value;
  const day = get('weekday');
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const mins = (parseInt(get('hour'), 10) % 24) * 60 + parseInt(get('minute'), 10);
  if (day === 'Sat' || day === 'Sun' || NYSE_HOLIDAYS[date]) return 'quiet';
  const close = NYSE_EARLY_CLOSES.has(date) ? 780 : 960;
  if (mins >= 560 && mins < close) return 'live';
  if ((mins >= 480 && mins < 560) || (mins >= close && mins < 1080)) return 'edge';
  return 'quiet';
}

/** The wait between two fetches of a poll written for `baseMs`, at time `now`. News keeps its speed in 'edge'. */
export function paceMs(baseMs, news = false, now = new Date()) {
  const p = pace(now);
  if (p === 'live' || (p === 'edge' && news)) return baseMs;
  return Math.max(baseMs, p === 'edge' ? 60000 : 300000);
}

/**
 * A gate for one poll timer that keeps ticking at its normal `baseMs`: `due()` says whether this tick should fetch;
 * `due(true)` always does (first load, the tab came back into view). `hidden: false` polls hidden tabs at any hour.
 */
export function pacer(baseMs, { news = false, hidden = true } = {}) {
  let last = 0;
  return (force = false) => {
    const now = new Date();
    if (hidden && typeof document !== 'undefined' && document.visibilityState === 'hidden' && pace(now) !== 'live') return false;
    const wait = paceMs(baseMs, news, now);
    // Timers drift, so a poll is due once at least half a tick short of its wait has passed; this also
    // stops a tab switch from fetching again right after a fetch.
    if (!force && now.getTime() - last < wait - baseMs / 2) return false;
    last = now.getTime();
    return true;
  };
}

/* fmtPrice / fmtVolume now live in src/lib/format.js and are re-exported at the
 * top of this file, so every page formats prices and volume identically. */
