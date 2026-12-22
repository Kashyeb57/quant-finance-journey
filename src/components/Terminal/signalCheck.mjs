/*
 * The two checks written beside each MU triangle on the 5-minute chart (tested on the paper bot's MU signals,
 * Feb 2024 - Dec 2026: signals passing both lost less, but no version was reliably profitable):
 *   SPY     MU's move since the 9:30 New York open against SPY's, both at the close of the triangle's candle.
 *           Agrees with a buy when MU is ahead, with a sell when MU is behind.
 *   candle  the first 1-minute candle after the triangle's candle closes. Agrees when it closes the signal's way.
 * Each is true (agrees), false, 'wait' (its candle is not in yet) or null (no data: the 1-minute feed is ~2 days).
 */
import { nyClock } from './noiseBands.mjs';

const TF = 300, MIN = 60;
const GIVE_UP = 300; // stop waiting for a candle the feed never sent
const COLORS = { true: '#26A69A', false: '#FFA726', wait: '#9E9E9E' };

/** Move from the session's 9:30 open to the close of the 5-minute candle starting at `sec`, or null. */
export function sinceOpen(bars, sec) {
  const { min } = nyClock(sec);
  if (min < 570 || min >= 960) return null;
  const at = bars.find((b) => b.time === sec);
  const first = bars.find((b) => b.time === sec - (min - 570) * MIN);
  return at && first ? at.close / first.open - 1 : null;
}

export function signalCheck(time, buy, { mu, spy, mu1 }, now) {
  const start = time + TF;                        // the confirming minute
  const none = now < start + MIN + GIVE_UP ? 'wait' : null;
  const a = sinceOpen(mu, time), b = sinceOpen(spy, time);
  const known = a != null && b != null;
  const c = mu1.find((x) => x.time === start && x.time + MIN <= now);
  const after = nyClock(start).min >= 960;        // the last candle has no regular-hours minute after it
  return {
    ahead: known ? a > b : null,
    spy: known ? (buy ? a > b : a < b) : none,
    candle: after ? null : c ? (buy ? c.close > c.open : c.close < c.open) : none,
  };
}

/** The lines to draw for a check: [text, color][] */
export function noteLines({ ahead, spy, candle }) {
  const mark = (v) => (v === 'wait' ? '…' : v ? '✓' : '✗');
  const out = [];
  if (spy != null) out.push([`${mark(spy)} ${spy === 'wait' ? 'vs' : ahead ? 'ahead of' : 'behind'} SPY`, COLORS[spy]]);
  if (candle != null) out.push([`${mark(candle)} 1m candle`, COLORS[candle]]);
  return out;
}
