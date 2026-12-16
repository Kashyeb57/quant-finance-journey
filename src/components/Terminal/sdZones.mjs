import { atr } from './tvStudies.mjs';

/*
 * Higher-timeframe supply and demand zones, the same rule as indicator-lab pine/htf_supply_demand.pine:
 *   base    = 1-3 candles in a row with a body at most half the candle's range
 *   impulse = the next candle: range >= 1.5 x ATR(14), body >= half its range, closing beyond the base
 *   demand: top = highest body top of the base, bottom = lowest low; supply: bottom = lowest body bottom, top = highest high
 * A zone is dropped once a candle of its own timeframe closes through it (a wick does not count). Closed candles only.
 */
export const SD_RULE = { k: 1.5, bodyMax: 0.5, maxBase: 3, keep: 3 };

// The higher timeframes, each drawn only on a lower chart. 4H is built from the Worker's 1H candles.
export const SD_FRAMES = [
  { name: '15m', sec: 900, src: '15Min' },
  { name: '1H', sec: 3600, src: '1Hour' },
  { name: '4H', sec: 14400, src: '1Hour', four: true },
  { name: 'D', sec: 86400, src: '1Day' },
];

export function findZones(bars, rule = SD_RULE) {
  const { k, bodyMax, maxBase, keep } = rule;
  const a = atr(bars, 14);
  let zones = [];
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    zones = zones.filter((z) => !(z.dir === 1 ? b.close < z.bot : b.close > z.top));
    const rng = b.high - b.low;
    if (!(rng >= k * a[i]) || Math.abs(b.close - b.open) < 0.5 * rng) continue;
    let n = 0, hi = -Infinity, lo = Infinity, bodyHi = -Infinity, bodyLo = Infinity;
    for (let j = 1; j <= maxBase && i - j >= 0; j++) {
      const c = bars[i - j], r = c.high - c.low;
      if (!(r > 0) || Math.abs(c.close - c.open) > bodyMax * r) break;
      n = j;
      hi = Math.max(hi, c.high); lo = Math.min(lo, c.low);
      bodyHi = Math.max(bodyHi, c.open, c.close); bodyLo = Math.min(bodyLo, c.open, c.close);
    }
    if (!n) continue;
    let z = null;
    if (b.close > b.open && b.close > hi) z = { dir: 1, top: bodyHi, bot: lo };
    else if (b.close < b.open && b.close < lo) z = { dir: -1, top: hi, bot: bodyLo };
    if (!z) continue;
    zones.push({ ...z, t0: bars[i - n].time, t: b.time });
    const same = zones.filter((x) => x.dir === z.dir);
    if (same.length > keep) zones.splice(zones.indexOf(same[0]), 1);
  }
  return zones;
}

// 4-hour candles from 1-hour ones, starting 4:00, 8:00, 12:00 and 16:00 New York (the extended session's start).
const NY_HOUR = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' });
export function fourHour(bars) {
  const out = [];
  for (const b of bars) {
    const start = b.time - (b.time % 3600) - (Number(NY_HOUR.format(new Date(b.time * 1000))) % 4) * 3600;
    const cur = out[out.length - 1];
    if (cur && cur.time === start) {
      cur.high = Math.max(cur.high, b.high); cur.low = Math.min(cur.low, b.low);
      cur.close = b.close; cur.volume = (cur.volume || 0) + (b.volume || 0);
    } else out.push({ time: start, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume });
  }
  return out;
}

// Zones of every frame above the chart's timeframe; barsBySrc maps a Worker timeframe to its candles.
export function zonesFor(barsBySrc, chartSec, nowSec, rule = SD_RULE) {
  const out = [];
  for (const f of SD_FRAMES) {
    const raw = f.sec > chartSec && barsBySrc[f.src];
    if (!raw || !raw.length) continue;
    const bars = (f.four ? fourHour(raw) : raw).filter((b) => b.time + f.sec <= nowSec); // closed only
    for (const z of findZones(bars, rule)) out.push({ ...z, name: f.name });
  }
  return out;
}
