import test from 'node:test';
import assert from 'node:assert/strict';

import { noiseBands, nyClock } from '../src/components/Terminal/noiseBands.mjs';

// December: New York is UTC-5, so 9:30 New York = 14:30 UTC.
const OPEN = Date.UTC(2026, 11, 1, 14, 30) / 1000;
const DAY = 86400;

// One session of 26 fifteen-minute candles: opens at `open`, every candle closes at open x (1 + move), the last at `last`.
function session(d, open, move = 0.01, last) {
  return Array.from({ length: 26 }, (_, k) => ({
    time: OPEN + d * DAY + k * 900, open, high: open * 1.02, low: open * 0.98,
    close: k === 25 && last != null ? last : open * (1 + move), volume: 1,
  }));
}

test('the New York clock reads 9:30 at 14:30 UTC in December', () => {
  assert.deepEqual(nyClock(OPEN), { day: '2026-12-01', min: 570 });
});

test('band = max / min of open and prior close, widened by the mean 14-session move at that time', () => {
  const bars = [];
  for (let d = 0; d < 14; d++) bars.push(...session(d, 100, 0.01, d === 13 ? 101 : undefined));
  bars.push(...session(14, 102));                                 // gap up: open 102 over the prior close 101
  const today = noiseBands(bars).filter((p) => p.day === nyClock(OPEN + 14 * DAY).day);
  assert.equal(today.length, 26);
  assert.equal(today[0].time, OPEN + 14 * DAY + 900);             // a point at each candle's close
  assert.ok(Math.abs(today[0].upper - 102 * 1.01) < 1e-9);
  assert.ok(Math.abs(today[0].lower - 101 * 0.99) < 1e-9);
});

test('a gap down anchors the upper line on the prior close', () => {
  const bars = [];
  for (let d = 0; d < 14; d++) bars.push(...session(d, 100, 0.02, d === 13 ? 101 : undefined));
  bars.push(...session(14, 99));
  const p = noiseBands(bars).filter((x) => x.day === nyClock(OPEN + 14 * DAY).day)[3];
  assert.ok(Math.abs(p.upper - 101 * 1.02) < 1e-9);
  assert.ok(Math.abs(p.lower - 99 * 0.98) < 1e-9);
});

test('no band with fewer than 10 earlier sessions, and pre / after-market candles are ignored', () => {
  const bars = [];
  for (let d = 0; d < 10; d++) bars.push(...session(d, 100));
  bars.push({ time: OPEN + 10 * DAY - 3 * 3600, open: 500, high: 500, low: 500, close: 500, volume: 1 }); // 6:30 pre-market
  bars.push(...session(10, 100));
  const days = [...new Set(noiseBands(bars).map((p) => p.day))];
  assert.deepEqual(days, [nyClock(OPEN + 10 * DAY).day]);         // only the 11th session has 10 before it
  assert.ok(noiseBands(bars).every((p) => Math.abs(p.upper - 101 * 1.01) < 1e-9)); // prior close 101 > open 100
});
