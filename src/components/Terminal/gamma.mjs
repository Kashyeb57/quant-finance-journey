/*
 * Dealer-gamma badge for the main chart: SPY every day, MU on days its options expire. Information only.
 * Same formula as the indicator-lab research (spy_gamma.py / mu_gamma.py, fixed-IV variant): open interest of the
 * contracts expiring today, Black-Scholes gamma at the price now with a fixed vol (SPY 15%, MU 45%) over the
 * trading minutes left to 16:00, calls +, puts -, x 100 x S^2 x 1%. Ranked against past readings of the same half hour.
 * Research: high gamma -> the next 30 minutes moved about half as much as low gamma. It says nothing about direction.
 */
import REF from './gammaRef.mjs';

export const GAMMA_SYMBOLS = Object.keys(REF);

const NY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
function nyClock(ms) {
  const p = {};
  for (const x of NY.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { day: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
const pdf = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);

/** Net dealer gamma in $ for rows [{ k, coi, poi }] at spot S with `mins` trading minutes left and annual vol `iv`. */
export function netGamma(rows, S, mins, iv) {
  const v = iv * Math.sqrt(mins / (390 * 252));
  let g = 0;
  for (const r of rows) g += (r.coi - r.poi) * pdf((Math.log(S / r.k) + 0.5 * v * v) / v) / (S * v) * 100 * S * S * 0.01;
  return g;
}

/**
 * rows: /_m/gex?exp=day rows ({ k, e, coi, poi }, e = expiry at 16:00 New York in ms).
 * Returns null (no badge), { note } (MU with no expiry today) or { level, pct, musd }.
 */
export function gammaReading(sym, rows, spot, nowMs) {
  const ref = REF[sym];
  if (!ref || !(spot > 0) || !Array.isArray(rows)) return null;
  const now = nyClock(nowMs);
  if (now.min < 570 || now.min >= 960) return null; // regular session only
  const today = rows.filter((r) => nyClock(r.e).day === now.day);
  // the research needed at least 10 contracts with open interest
  if (today.reduce((n, r) => n + (r.coi > 0) + (r.poi > 0), 0) < 10) return sym === 'MU' ? { note: 'No MU expiry today' } : null;
  return gammaLevel(sym, netGamma(today, spot, Math.max(960 - now.min, 5), ref.iv) / 1e6, nowMs);
}

/** { level, pct, musd } of a reading musd ($M) taken at nowMs, against the same half hour in the research. */
export function gammaLevel(sym, musd, nowMs) {
  const ref = REF[sym];
  if (!ref || !Number.isFinite(musd)) return null;
  const hh = Math.min(Math.max(nyClock(nowMs).min, 600), 900); // reference slots are 10:00..15:00
  const slot = ref.slots[`${String(Math.floor(hh / 60)).padStart(2, '0')}:${hh % 60 < 30 ? '00' : '30'}`];
  const pct = Math.round((100 * slot.q.filter((x) => x < musd).length) / slot.q.length);
  return { level: musd <= slot.lo ? 'LOW' : musd > slot.hi ? 'HIGH' : 'MID', pct, musd };
}
