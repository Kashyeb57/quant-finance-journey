import test from 'node:test';
import assert from 'node:assert/strict';

import { netGamma, gammaReading } from '../src/components/Terminal/gamma.mjs';

const K = [95, 98, 100, 102, 105], C = [100, 300, 800, 500, 200], P = [400, 600, 700, 200, 50];
const NOON = Date.UTC(2026, 11, 11, 17, 0);       // Fri Dec 11 2026, 12:00 New York
const CLOSE = Date.UTC(2026, 11, 11, 21, 0);      // 16:00 New York, how the Worker dates an expiry
const rows = (e) => K.map((k, i) => ({ k, e, coi: C[i], poi: P[i] }));

test('netGamma matches the research formula (indicator-lab mu_gamma.py, computed in Python)', () => {
  const g = netGamma(rows(CLOSE), 100.7, 150, 0.45);
  assert.ok(Math.abs(g / 552398.9088229799 - 1) < 1e-9, String(g));
});

test('gammaReading ranks today\'s gamma for SPY and MU, and only in the regular session', () => {
  const r = gammaReading('MU', rows(CLOSE), 100.7, NOON);
  assert.ok(['LOW', 'MID', 'HIGH'].includes(r.level) && r.pct >= 0 && r.pct <= 100, JSON.stringify(r));
  assert.equal(gammaReading('MU', rows(CLOSE), 100.7, Date.UTC(2026, 11, 11, 13, 0)), null); // 08:00, before the open
  assert.equal(gammaReading('AMD', rows(CLOSE), 100.7, NOON), null);                         // no reference for AMD
});

test('MU without a same-day expiry says so; SPY shows nothing', () => {
  const nextWeek = CLOSE + 7 * 86400000;
  assert.deepEqual(gammaReading('MU', rows(nextWeek), 100.7, NOON), { note: 'No MU expiry today' });
  assert.equal(gammaReading('SPY', rows(nextWeek), 100.7, NOON), null);
});
