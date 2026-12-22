import { test } from 'node:test';
import assert from 'node:assert/strict';

import { sinceOpen, signalCheck, noteLines } from '../src/components/Terminal/signalCheck.mjs';

const OPEN = Date.UTC(2026, 11, 21, 14, 30) / 1000; // 9:30 New York, Dec 21 2026
const bar = (time, open, close) => ({ time, open, close });
const T = OPEN + 600; // a triangle on the 9:40 candle, closed at 9:45
const mu = [bar(OPEN - 300, 50, 50), bar(OPEN, 100, 101), bar(T, 101, 102)];      // +2.0% since the open
const spy = [bar(OPEN, 500, 501), bar(T, 501, 505)];                              // +1.0%
const now = T + 3600;

test('the move is measured from the 9:30 open, not from premarket', () => {
  assert.ok(Math.abs(sinceOpen(mu, T) - 0.02) < 1e-12);
  assert.equal(sinceOpen(mu, OPEN - 300), null, 'premarket');
  assert.equal(sinceOpen(mu.slice(2), T), null, 'no opening candle');
});

test('MU ahead of SPY and a green minute agree with a buy and disagree with a sell', () => {
  const mu1 = [bar(T + 240, 102, 101), bar(T + 300, 102, 103), bar(T + 360, 103, 101)];
  assert.deepEqual(signalCheck(T, true, { mu, spy, mu1 }, now), { ahead: true, spy: true, candle: true });
  assert.deepEqual(signalCheck(T, false, { mu, spy, mu1 }, now), { ahead: true, spy: false, candle: false });
  const flat = [bar(T + 300, 102, 102)];
  assert.equal(signalCheck(T, true, { mu, spy, mu1: flat }, now).candle, false, 'an unchanged minute confirms nothing');
});

test('nothing is judged before its candle has closed, and a candle that never came is not judged at all', () => {
  const mu1 = [bar(T + 300, 102, 103)];
  assert.equal(signalCheck(T, true, { mu, spy, mu1 }, T + 330).candle, 'wait', 'minute still forming');
  assert.equal(signalCheck(T, true, { mu, spy, mu1 }, T + 360).candle, true);
  assert.equal(signalCheck(T, true, { mu, spy: spy.slice(0, 1), mu1 }, T + 330).spy, 'wait');
  assert.deepEqual(signalCheck(T, true, { mu, spy: [], mu1: [] }, now), { ahead: null, spy: null, candle: null });
  const last = OPEN + 385 * 60; // the 15:55 candle: its next minute is after the close
  assert.equal(signalCheck(last, true, { mu, spy, mu1: [bar(last + 300, 1, 2)] }, last + 7200).candle, null);
});

test('the lines say it in words, with a tick when it agrees with the signal', () => {
  const text = (c) => noteLines(c).map((l) => l[0]);
  assert.deepEqual(text({ ahead: false, spy: false, candle: 'wait' }), ['✗ behind SPY', '… 1m candle']);
  assert.deepEqual(text({ ahead: false, spy: true, candle: true }), ['✓ behind SPY', '✓ 1m candle']);
  assert.deepEqual(text({ ahead: null, spy: null, candle: null }), []);
});
