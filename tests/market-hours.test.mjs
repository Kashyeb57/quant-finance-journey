// NYSE session status: holidays, early closes, pre/after hours, weekends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extract } from './extract.mjs';

const { marketStatus, pace, paceMs, pacer } = extract(
  'src/components/Terminal/marketData.js',
  'const NYSE_HOLIDAYS',
  '/* fmtPrice / fmtVolume',
  ['marketStatus', 'pace', 'paceMs', 'pacer'],
);

// An instant from a New York wall-clock time, whichever of EST/EDT applies.
function ny(date, hhmm) {
  for (const off of ['-04:00', '-05:00']) {
    const guess = new Date(`${date}T${hhmm}:00${off}`);
    const back = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false }).format(guess);
    if (back.replace(/^24/, '00') === hhmm) return guess;
  }
  throw new Error(`bad time ${date} ${hhmm}`);
}

const cases = [
  ['2026-11-26', '11:00', 'closed', 'Thanksgiving'],
  ['2026-11-27', '10:00', 'open', 'closes 1:00 pm'],
  ['2026-11-27', '13:30', 'after', 'early close'],
  ['2026-11-27', '17:30', 'closed', ''],
  ['2026-12-24', '12:59', 'open', 'closes 1:00 pm'],
  ['2026-12-25', '10:00', 'closed', 'Christmas'],
  ['2026-07-03', '10:00', 'closed', 'Independence Day'],
  ['2026-07-02', '15:59', 'open', ''],
  ['2026-09-14', '09:29', 'pre', ''],
  ['2026-09-14', '09:30', 'open', ''],
  ['2026-09-14', '16:00', 'after', ''],
  ['2026-09-14', '19:59', 'after', ''],
  ['2026-09-14', '20:00', 'closed', ''],
  ['2026-09-14', '00:30', 'closed', ''],
  ['2026-09-13', '11:00', 'closed', 'weekend'],
  ['2027-06-18', '11:00', 'closed', 'Juneteenth'],
  ['2027-12-24', '11:00', 'closed', 'Christmas'],
  ['2028-01-03', '11:00', 'open', ''],
];

for (const [date, time, state, label] of cases) {
  test(`${date} ${time} ET is ${state}${label ? ` (${label})` : ''}`, () => {
    const s = marketStatus(ny(date, time));
    assert.equal(s.state, state, s.label);
    if (label) assert.ok(s.label.includes(label), `label "${s.label}" should mention "${label}"`);
  });
}

// Polling pace (Joyeb, 2026-12-14): fast from 8:20 AM CT to the close, news fast 7 AM-5 PM CT, 5 minutes otherwise.
const paceCases = [
  ['2026-12-15', '07:59', 'quiet'], // 6:59 AM CT
  ['2026-12-15', '08:00', 'edge'],  // 7:00 AM CT
  ['2026-12-15', '09:19', 'edge'],  // 8:19 AM CT
  ['2026-12-15', '09:20', 'live'],  // 8:20 AM CT
  ['2026-12-15', '15:59', 'live'],  // 2:59 PM CT
  ['2026-12-15', '16:00', 'edge'],  // 3:00 PM CT
  ['2026-12-15', '17:59', 'edge'],  // 4:59 PM CT
  ['2026-12-15', '18:00', 'quiet'], // 5:00 PM CT
  ['2026-12-12', '11:00', 'quiet'], // Saturday
  ['2026-12-25', '11:00', 'quiet'], // Christmas
  ['2026-11-27', '12:59', 'live'],  // early close day
  ['2026-11-27', '13:00', 'edge'],
];
for (const [date, time, want] of paceCases) {
  test(`${date} ${time} ET polls at the ${want} pace`, () => assert.equal(pace(ny(date, time)), want));
}

test('paceMs: normal speed while live, news keeps 30 s at the edges, 5 minutes when quiet', () => {
  const live = ny('2026-12-15', '10:00'), edge = ny('2026-12-15', '16:30'), quiet = ny('2026-12-15', '21:00');
  assert.equal(paceMs(2500, false, live), 2500);
  assert.equal(paceMs(2500, false, edge), 60000);
  assert.equal(paceMs(30000, true, edge), 30000);
  assert.equal(paceMs(2500, false, quiet), 300000);
  assert.equal(paceMs(30000, true, quiet), 300000);
  assert.equal(paceMs(600000, false, quiet), 600000, 'a slower poll is never sped up');
});

// Runs fn with the clock stopped at `instant` and the tab hidden or visible.
function at(instant, visibility, fn) {
  const RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(...a) { super(...(a.length ? a : [instant.getTime()])); }
    static now() { return instant.getTime(); }
  };
  globalThis.document = { visibilityState: visibility };
  try { return fn(); } finally { globalThis.Date = RealDate; delete globalThis.document; }
}

test('pacer: a hidden tab polls only while the market is live', () => {
  assert.equal(at(ny('2026-12-15', '10:00'), 'hidden', () => pacer(2500)()), true);
  assert.equal(at(ny('2026-12-15', '21:00'), 'hidden', () => pacer(2500)()), false);
  assert.equal(at(ny('2026-12-15', '21:00'), 'hidden', () => pacer(2500, { hidden: false })()), true, 'opt-out kept');
});

test('pacer: a quiet 2.5 s poll fetches once per 5 minutes, and force always fetches', () => {
  const t0 = ny('2026-12-15', '21:00');
  const due = at(t0, 'visible', () => { const d = pacer(2500); assert.equal(d(), true); return d; });
  const after = (ms) => at(new Date(t0.getTime() + ms), 'visible', () => due());
  assert.equal(after(2500), false);
  assert.equal(after(290000), false);
  assert.equal(at(new Date(t0.getTime() + 291000), 'visible', () => due(true)), true, 'force');
  assert.equal(after(291000 + 298750), true, 'half a tick short of 5 minutes counts as due');
});

test('pacer: a 5-minute poll is not fetched again right after a fetch (tab switch), but is on its next tick', () => {
  const t0 = ny('2026-12-15', '21:00');
  const due = at(t0, 'visible', () => { const d = pacer(300000); assert.equal(d(), true); return d; });
  const after = (ms) => at(new Date(t0.getTime() + ms), 'visible', () => due());
  assert.equal(after(60000), false);
  assert.equal(after(300000), true);
  const live = ny('2026-12-15', '10:00');
  const fast = at(live, 'visible', () => { const d = pacer(2500); d(); return d; });
  assert.equal(at(new Date(live.getTime() + 2400), 'visible', () => fast()), true, 'a live 2.5 s poll keeps its pace');
});
