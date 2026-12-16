import test from 'node:test';
import assert from 'node:assert/strict';

import { findZones, fourHour, zonesFor } from '../src/components/Terminal/sdZones.mjs';

const T0 = 1_766_000_000;
const bar = (i, open, close, high, low, step = 3600) => ({ time: T0 + i * step, open, high, low, close, volume: 1 });

// 20 plain candles (range 1, body 0.6: not a base) so ATR(14) is 1, then a base and an impulse.
function setup(base, impulse) {
  const bars = Array.from({ length: 20 }, (_, i) => bar(i, 100.2, 100.8, 101, 100));
  base.forEach((b, j) => bars.push(bar(20 + j, ...b)));
  bars.push(bar(20 + base.length, ...impulse));
  return bars;
}

test('a base then an up impulse makes a demand zone: highest body top to lowest low of the base', () => {
  const bars = setup([[100.4, 100.6, 101, 100], [100.5, 100.3, 100.9, 99.9]], [100.6, 102.6, 102.7, 100.5]);
  const z = findZones(bars);
  assert.equal(z.length, 1);
  assert.deepEqual(z[0], { dir: 1, top: 100.6, bot: 99.9, t0: bars[20].time, t: bars[22].time });
});

test('a base then a down impulse makes a supply zone: lowest body bottom to highest high', () => {
  const bars = setup([[100.6, 100.4, 101, 100]], [100.4, 98.4, 100.5, 98.3]);
  assert.deepEqual(findZones(bars), [{ dir: -1, top: 101, bot: 100.4, t0: bars[20].time, t: bars[21].time }]);
});

test('no zone without a base, a big enough range, a strong body, or a close beyond the base', () => {
  assert.equal(findZones(setup([], [100.6, 102.6, 102.7, 100.5])).length, 0);                 // no base
  assert.equal(findZones(setup([[100.4, 100.6, 101, 100]], [100.6, 101.2, 101.3, 100.5])).length, 0); // small range
  assert.equal(findZones(setup([[100.4, 100.6, 101, 100]], [100.6, 101.4, 102.7, 100.5])).length, 0); // weak body
});

test('a close through the zone removes it; a wick through it does not', () => {
  const bars = setup([[100.4, 100.6, 101, 100]], [100.6, 102.6, 102.7, 100.5]);
  bars.push(bar(22, 101.5, 100.2, 101.6, 99.5));   // wick below 100, close above: stays
  assert.equal(findZones(bars).length, 1);
  bars.push(bar(23, 100.2, 99.95, 100.3, 99.9));   // close below the bottom (100): gone
  assert.equal(findZones(bars).length, 0);
});

test('only the newest 3 zones per side are kept', () => {
  let bars = [];
  for (let r = 0; r < 4; r++) {
    const shift = r * 3;
    const part = setup([[100.4, 100.6, 101, 100]], [100.6, 102.6, 102.7, 100.5])
      .map((b) => ({ ...b, open: b.open + shift, high: b.high + shift, low: b.low + shift, close: b.close + shift }));
    bars = bars.concat(part.map((b, i) => ({ ...b, time: T0 + (bars.length + i) * 3600 })));
  }
  const z = findZones(bars);
  assert.equal(z.length, 3);
  assert.deepEqual(z.map((x) => x.bot), [103, 106, 109]);
});

test('4-hour candles start at 8:00 and 12:00 New York and keep open / high / low / close / volume', () => {
  const nine = Date.UTC(2026, 11, 15, 14) / 1000;   // 9:00 New York (EST)
  const h = [0, 1, 2, 3, 4].map((i) => ({ time: nine + i * 3600, open: 10 + i, high: 11 + i, low: 9 + i, close: 10.5 + i, volume: 2 }));
  assert.deepEqual(fourHour(h), [
    { time: nine - 3600, open: 10, high: 13, low: 9, close: 12.5, volume: 6 },
    { time: nine + 3 * 3600, open: 13, high: 15, low: 12, close: 14.5, volume: 4 },
  ]);
});

test('zonesFor draws only frames above the chart and only from closed candles', () => {
  const bars = setup([[100.4, 100.6, 101, 100]], [100.6, 102.6, 102.7, 100.5]);
  const src = { '15Min': bars, '1Hour': bars, '1Day': bars };
  const last = bars[bars.length - 1].time;
  const names = (chartSec, now) => zonesFor(src, chartSec, now).map((z) => z.name);
  assert.ok(names(60, last + 86400).includes('15m'));
  assert.ok(!names(3600, last + 86400).includes('1H') && !names(3600, last + 86400).includes('15m'));
  assert.ok(!names(60, last + 1800).includes('1H'));   // the impulse hour has not closed yet
  assert.deepEqual(names(86400, last + 86400), []);
});
