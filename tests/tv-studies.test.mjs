import test from 'node:test';
import assert from 'node:assert/strict';

import { ema, rsi, slope, parabolicSar, adx, quantVelocity, oneMinuteTrend, computeStudies, ultimateSmoother, ultimateOsc } from '../src/components/Terminal/tvStudies.mjs';

/* Deterministic bars: a drift plus noise, one per `step` seconds. */
function makeBars(n, { drift = 0, step = 180, seed = 7, start = 100 } = {}) {
  let s = seed, price = start;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  const bars = [];
  for (let i = 0; i < n; i++) {
    const open = price;
    price = Math.max(1, price + drift + rnd() * 0.6);
    const high = Math.max(open, price) + Math.abs(rnd()) * 0.2;
    const low = Math.min(open, price) - Math.abs(rnd()) * 0.2;
    bars.push({ time: 1_000_000 + i * step, open, high, low, close: price, volume: 1000 + Math.round(Math.abs(rnd()) * 2000) });
  }
  return bars;
}

test('ema is seeded with the simple mean, as Pine does', () => {
  const out = ema([1, 2, 3, 4, 5], 3);
  assert.ok(Number.isNaN(out[0]) && Number.isNaN(out[1]));
  assert.deepEqual(out.slice(2), [2, 3, 4]);
});

test('rsi of a series that only rises is 100', () => {
  const out = rsi([1, 2, 3, 4, 5, 6, 7, 8], 3);
  assert.equal(out[7], 100);
});

test('slope of a straight line is its step per bar', () => {
  const out = slope([3, 5, 7, 9, 11], 3);
  assert.ok(Math.abs(out[4] - 2) < 1e-12);
});

test('parabolic SAR stays under the lows in a steady uptrend', () => {
  const bars = Array.from({ length: 30 }, (_, i) => ({ time: i, open: 100 + i, high: 100.5 + i, low: 99.5 + i, close: 100.4 + i }));
  const sar = parabolicSar(bars, 0.02, 0.02, 0.2);
  for (let i = 2; i < bars.length; i++) assert.ok(sar[i] < bars[i].low, `bar ${i}`);
});

test('adx is high in a clean trend', () => {
  const bars = Array.from({ length: 80 }, (_, i) => ({ time: i, open: 100 + i, high: 100.6 + i, low: 99.8 + i, close: 100.5 + i }));
  const out = adx(bars, 14);
  assert.ok(out[79] > 50);
});

test('quant velocity buys a strong rise and marks the exit', () => {
  const bars = makeBars(260, { drift: 0.02 });
  // a burst of strong closes on rising volume after the 200 EMA has warmed up
  for (let i = 230; i < 236; i++) {
    const p = bars[i - 1].close;
    bars[i] = { time: bars[i].time, open: p, high: p + 0.62, low: p - 0.02, close: p + 0.6, volume: 9000 };
  }
  const { marks } = quantVelocity(bars);
  const buy = marks.find((m) => m.text === 'BUY');
  assert.ok(buy && buy.time >= bars[230].time, 'a BUY in the burst');
  assert.ok(marks.some((m) => m.text === 'EXIT' && m.time > buy.time), 'an EXIT after it');
});

test('each chart bar takes the last 1m bar inside it', () => {
  // 1m closes that rise fast: bullish on every bar once warmed up
  const oneMin = Array.from({ length: 120 }, (_, i) => ({ time: i * 60, open: 100 + i, high: 100.3 + i, low: 99.9 + i, close: 100.2 + i }));
  const chart = Array.from({ length: 40 }, (_, i) => ({ time: i * 180 }));
  const { bull, bear } = oneMinuteTrend(chart, oneMin, 180);
  assert.equal(bull[39], true);
  assert.equal(bear[39], false);
  assert.equal(oneMinuteTrend([{ time: 99999 }], oneMin, 180).bull[0], false, 'no 1m bar inside: no signal');
});

test('computeStudies draws only finite values on real bar times', () => {
  const bars = makeBars(600, { drift: 0.003, seed: 11 });
  const oneMin = makeBars(1800, { drift: 0.001, step: 60, seed: 5 });
  const d = computeStudies(bars, oneMin, 180);
  const times = new Set(bars.map((b) => b.time));
  for (const line of d.lines) for (const p of line) assert.ok(Number.isFinite(p.value) && times.has(p.time));
  for (const fill of d.fills) for (const p of fill) assert.ok(Number.isFinite(p.a) && Number.isFinite(p.b));
  for (const m of [...d.marks, ...d.pane.marks]) assert.ok(times.has(m.time) && Number.isFinite(m.price), JSON.stringify(m));
  for (const k of ['hist', 'macd', 'signal']) for (const p of d.pane[k]) assert.ok(Number.isFinite(p.value));
  assert.equal(d.bars.length, bars.length);
  assert.ok(d.pane.macd.length > 500);
});

test('ultimate smoother passes a flat price through unchanged', () => {
  const out = ultimateSmoother(new Array(50).fill(42), 26);
  for (const v of out) assert.ok(Math.abs(v - 42) < 1e-9);
});

test('ultimateOsc uses regular-session bars only and marks every slope turn', () => {
  const t0 = Date.UTC(2026, 11, 10, 13, 0) / 1000; // 08:00 New York, 3-minute bars to 16:57
  const bars = Array.from({ length: 180 }, (_, i) => {
    const close = 100 + Math.sin(i / 8);
    return { time: t0 + i * 180, open: close, high: close, low: close, close, volume: 1 };
  });
  const { lower, lowerMarks } = ultimateOsc(bars, 180);
  assert.equal(lower.length, 130); // 09:30 through 15:57
  assert.equal(lower[0].time, t0 + 30 * 180);
  assert.ok(lowerMarks.length >= 3);
  const at = new Map(lower.map((p) => [p.time, p.value]));
  for (const m of lowerMarks) assert.equal(m.value, at.get(m.time));
});
