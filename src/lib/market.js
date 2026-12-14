/**
 * The market Worker's API contract, in one place.
 *
 * Every `/_m/*` endpoint the site uses is declared here as a named function, so
 * a component never hand-builds a URL or a query string. If the Worker's routes
 * change (see `market/src/worker.js`), this file is the only thing that changes
 * with it.
 *
 * These all throw `ApiError` on failure — callers decide whether that is fatal
 * (the portfolio page) or merely means "hide this panel" (the chart overlays).
 */

import { apiUrl, getJson, postJson } from './api';

/* ------------------------------------------------------------ market data */

/** OHLC candles. `tf` is a timeframe key from `marketData.js` (e.g. '5Min'). */
export function getBars(symbol, tf, opts) {
  return getJson(`/_m/bars?symbol=${encodeURIComponent(symbol)}&tf=${encodeURIComponent(tf)}`, opts);
}

/** Latest trade + day change for one symbol. */
export function getSnapshot(symbol, opts) {
  return getJson(`/_m/snapshot?symbol=${encodeURIComponent(symbol)}`, opts);
}

/**
 * Quotes for a mixed board — US equities, a foreign index, gold, an FX pair.
 * Takes Yahoo-style symbols (e.g. `['AMD', '^KS11', 'GC=F']`) and resolves to a
 * `{ symbol -> quote }` map so callers can look up by symbol instead of
 * scanning an array.
 *
 * The Worker routes each symbol to whichever upstream carries it, so quotes on
 * one board can have different provenance. Every quote therefore carries:
 *
 *   - `source`  — 'alpaca-iex' | 'yahoo' | null (no data)
 *   - `delayed` — false for Alpaca (real time), true for Yahoo (~15 min)
 *   - `at`      — the upstream's own timestamp, ISO, when it gives one
 *
 * A board that shows prices from both MUST label them per row. Alpaca's free
 * tier is the IEX feed: genuinely real time, but IEX volume only — not the
 * consolidated SIP tape.
 */
export async function getQuotes(symbols, opts) {
  const list = (symbols || []).filter(Boolean);
  if (!list.length) return {};
  const d = await getJson(`/_m/quote?symbols=${encodeURIComponent(list.join(','))}`, opts);
  const map = {};
  for (const q of (d && d.quotes) || []) {
    if (q && q.symbol) map[q.symbol] = q;
  }
  return map;
}

/**
 * Dealer gamma exposure for a symbol. `exp` buckets the expiries:
 * 'day' (0DTE) | 'week' | '15d' | '30d'.
 */
export function getGex(symbol, exp = 'day', opts) {
  return getJson(`/_m/gex?symbol=${encodeURIComponent(symbol)}&exp=${encodeURIComponent(exp)}`, opts);
}

/**
 * Option chain for one expiry (`exp` as 'YYYY-MM-DD'; omitted = the front
 * expiry): bid/ask, IV, greeks, volume and OI per strike, plus every
 * expiry's expected move and the stock's 30-day IV. CBOE, ~15 min delayed.
 */
export function getChain(symbol, exp, opts) {
  const q = exp ? `&exp=${encodeURIComponent(exp)}` : '';
  return getJson(`/_m/chain?symbol=${encodeURIComponent(symbol)}${q}`, opts);
}

/**
 * URL that returns several news feeds' raw RSS/Atom XML through the Worker in one
 * request (handleNews). Only the hosts the Terminal's news panel uses are allowed
 * (RSS_HOSTS in the Worker). A URL rather than a fetch because the panel owns its
 * own timeout and abort.
 */
export function newsUrl(feedUrls) {
  return apiUrl(`/_m/news?${feedUrls.map((u) => `u=${encodeURIComponent(u)}`).join('&')}`);
}

/** Splits a /_m/news answer into one XML string (or null) per feed asked for, in order. */
export function splitNews(buf) {
  const bytes = new Uint8Array(buf);
  const nl = bytes.indexOf(10);
  const { feeds } = JSON.parse(new TextDecoder().decode(bytes.subarray(0, nl)));
  let at = nl + 1;
  return feeds.map((f) => {
    if (!f.n) return null;
    const xml = new TextDecoder().decode(bytes.subarray(at, at + f.n));
    at += f.n;
    return xml;
  });
}

/* ------------------------------------------------- paper trading account */

/** Account equity + open positions. Read-only; safe for any visitor. */
export function getPortfolio(opts) {
  return getJson('/_m/portfolio', opts);
}

// The Portfolio tile (every 15 s) and each chart (every 20 s) read the same account: calls within 14 s share one
// request. No abort signal, because a shared request outlives the caller that started it.
let portfolioShare = null;
export function getPortfolioShared() {
  if (portfolioShare && Date.now() - portfolioShare.at < 14000) return portfolioShare.promise;
  const promise = getPortfolio();
  portfolioShare = { at: Date.now(), promise };
  promise.catch(() => { if (portfolioShare && portfolioShare.promise === promise) portfolioShare = null; }); // a failure is not shared
  return promise;
}

/** Closed-trade ledger + equity curve. Read-only. */
export function getLedger(opts) {
  return getJson('/_m/ledger', opts);
}

/**
 * Place a whole-share market order on the PAPER account. Owner-only: the
 * Worker rejects anything without a matching trade token.
 */
export function placeOrder({ symbol, side, qty }, token, opts) {
  return postJson('/_m/order', { symbol, side, qty }, { token, ...opts });
}

/** Cancel a still-open order by id. Owner-only. */
export function cancelOrder(id, token, opts) {
  return postJson('/_m/cancel', { id }, { token, ...opts });
}

/* ------------------------------------------------------- position notes */

/** Research notes per position. Public read: `{ notes: [...], unavailable? }`. */
export function getNotes(opts) {
  return getJson('/_m/notes', opts);
}

/**
 * Save the note for one symbol (`{ symbol, thesis, horizon, risk, review }`).
 * Owner-only. All-blank fields delete it: the response is `{ deleted: true }`,
 * otherwise `{ note }`.
 */
export function saveNote(note, token, opts) {
  return postJson('/_m/notes', note, { token, ...opts });
}
