/*
 * Layout 3: Joyeb's TradingView indicators, computed in the browser from the chart's
 * closed bars with the settings he runs in TradingView (read 2026-12-11):
 *   Quant Velocity [Vol + RSI + Warnings + Quality]   (price pane)
 *   Parabolic SAR + 200 EMA + MACD (Trend Filtered)   (price pane)
 *   Adaptive MACD Final (Inflection-Filtered)         (own pane)
 * SATS-US: the server overlay (chartOverlay.mjs) draws SATS with the SuperSmoother filter;
 * ultimateOsc() swaps its lower pane for SATS-US's Ultimate Smoother line. Markers stay the server's.
 * Ported from his Pine v5 sources. An indicator, not advice.
 */
import { canvasLayer } from './chartOverlay.mjs';

const C = { red: '#FF5252', lime: '#00E676', blue: '#2196F3', orange: '#FF9800', yellow: '#FFEB3B', fuchsia: '#E040FB', gray: '#787B86', white: '#FFFFFF' };
const TICK = 0.01; // syminfo.mintick for US stocks over $1
const ok = Number.isFinite;

/* ---------- Pine built-ins on number arrays (NaN = na) ---------- */

export function sma(src, n) {
  const out = new Array(src.length).fill(NaN);
  let sum = 0, run = 0;
  for (let i = 0; i < src.length; i++) {
    if (!ok(src[i])) { sum = 0; run = 0; continue; }
    sum += src[i]; run += 1;
    if (run > n) { sum -= src[i - n]; run = n; }
    if (run === n) out[i] = sum / n;
  }
  return out;
}

/* Recursive average seeded with the simple mean of the first n valid inputs (Pine's ta.ema / ta.rma). */
function smooth(src, n, alpha) {
  const seed = sma(src, n);
  const out = new Array(src.length).fill(NaN);
  let prev = NaN;
  for (let i = 0; i < src.length; i++) {
    prev = ok(prev) ? alpha * src[i] + (1 - alpha) * prev : seed[i];
    out[i] = prev;
  }
  return out;
}
export const ema = (src, n) => smooth(src, n, 2 / (n + 1));
export const rma = (src, n) => smooth(src, n, 1 / n);

export function rsi(src, n) {
  const u = rma(src.map((x, i) => (i ? Math.max(x - src[i - 1], 0) : NaN)), n);
  const d = rma(src.map((x, i) => (i ? Math.max(src[i - 1] - x, 0) : NaN)), n);
  return u.map((a, i) => (d[i] === 0 ? 100 : a === 0 ? 0 : 100 - 100 / (1 + a / d[i])));
}

const trueRange = (bars, firstBar) => bars.map((b, i) => (i
  ? Math.max(b.high - b.low, Math.abs(b.high - bars[i - 1].close), Math.abs(b.low - bars[i - 1].close))
  : firstBar ? b.high - b.low : NaN));
export const atr = (bars, n) => rma(trueRange(bars, true), n);

/** Least-squares slope per bar over the last n values: ta.linreg(src, n, 0) - ta.linreg(src, n, 1). */
export function slope(src, n) {
  const out = new Array(src.length).fill(NaN);
  const sx = (n * (n - 1)) / 2, sxx = ((n - 1) * n * (2 * n - 1)) / 6;
  for (let i = n - 1; i < src.length; i++) {
    let sy = 0, sxy = 0;
    for (let k = 0; k < n; k++) { const y = src[i - n + 1 + k]; sy += y; sxy += k * y; }
    out[i] = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  }
  return out;
}

function macd(src, fast, slow, sig) {
  const s = ema(src, slow);
  const line = ema(src, fast).map((x, i) => x - s[i]);
  const signal = ema(line, sig);
  return [line, signal, line.map((x, i) => x - signal[i])];
}

/** ta.sar, following the reference implementation in TradingView's Pine docs. */
export function parabolicSar(bars, start, inc, max) {
  const out = new Array(bars.length).fill(NaN);
  let result = NaN, maxMin = NaN, acc = NaN, below = false;
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i], p = bars[i - 1];
    let first = false;
    if (i === 1) {
      below = b.close > p.close;
      maxMin = below ? b.high : b.low;
      result = below ? p.low : p.high;
      first = true;
      acc = start;
    }
    result += acc * (maxMin - result);
    if (below && result > b.low) { first = true; below = false; result = Math.max(b.high, maxMin); maxMin = b.low; acc = start; }
    else if (!below && result < b.high) { first = true; below = true; result = Math.min(b.low, maxMin); maxMin = b.high; acc = start; }
    if (!first) {
      if (below && b.high > maxMin) { maxMin = b.high; acc = Math.min(acc + inc, max); }
      if (!below && b.low < maxMin) { maxMin = b.low; acc = Math.min(acc + inc, max); }
    }
    if (below) { result = Math.min(result, p.low); if (i > 1) result = Math.min(result, bars[i - 2].low); }
    else { result = Math.max(result, p.high); if (i > 1) result = Math.max(result, bars[i - 2].high); }
    out[i] = result;
  }
  return out;
}

/** ADX from ta.dmi(n, n). */
export function adx(bars, n) {
  const up = bars.map((b, i) => (i ? b.high - bars[i - 1].high : NaN));
  const dn = bars.map((b, i) => (i ? bars[i - 1].low - b.low : NaN));
  const tr = rma(trueRange(bars, false), n);
  const di = (a, b) => rma(a.map((x, i) => (ok(x) ? (x > b[i] && x > 0 ? x : 0) : NaN)), n).map((x, i) => (100 * x) / tr[i]);
  const plus = di(up, dn), minus = di(dn, up);
  return rma(plus.map((p, i) => Math.abs(p - minus[i]) / (p + minus[i] || 1)), n).map((x) => 100 * x);
}

/* ---------- the three indicators ---------- */

/** Quant Velocity. His settings: 9/15/3, entry 18, exit 2.5, 200 EMA trend filter off, volume + RSI on, min 200 EMA slope 0.15, strong close on, MACD fade 0.07. */
export function quantVelocity(bars) {
  const close = bars.map((b) => b.close);
  const e9 = ema(close, 9), e15 = ema(close, 15), e200 = ema(close, 200);
  const vel = slope(e9, 3).map((v) => v / TICK);
  const volAvg = sma(bars.map((b) => (b.volume == null ? NaN : b.volume)), 20);
  const r = rsi(close, 14);
  const hist = macd(close, 12, 26, 9)[2];
  const out = { lines: [[], []], fill: [], bars: [], marks: [] };
  let inLong = false, inShort = false;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i], t = b.time;
    const expanding = Math.abs(e9[i] - e15[i]) > Math.abs(e9[i - 1] - e15[i - 1]);
    const base = expanding && b.volume > volAvg[i] && Math.abs(e200[i] - e200[i - 1]) / TICK > 0.15;
    const range = b.high - b.low;
    const buy = base && e9[i] > e15[i] && vel[i] > 18 && r[i] > 50 && b.close > b.low + range * 0.6;
    const sell = base && e9[i] < e15[i] && vel[i] < -18 && r[i] < 50 && b.close < b.high - range * 0.6;
    const wasLong = inLong, wasShort = inShort;
    if (!inLong && !inShort && buy) inLong = true;
    if (inLong && (vel[i] < 2.5 || b.close < e15[i])) inLong = false;
    if (!inShort && !inLong && sell) inShort = true;
    if (inShort && (vel[i] > -2.5 || b.close > e15[i])) inShort = false;

    if (ok(e9[i])) out.lines[0].push({ time: t, value: e9[i] });
    if (ok(e15[i])) {
      out.lines[1].push({ time: t, value: e15[i] });
      out.fill.push({ time: t, a: e9[i], b: e15[i], color: inLong ? 'rgba(76,175,80,0.2)' : inShort ? 'rgba(255,82,82,0.2)' : 'rgba(120,123,134,0.1)' });
    }
    out.bars.push({ ...b, color: inLong ? C.lime : inShort ? C.red : C.gray });
    if (inLong && !wasLong) out.marks.push({ time: t, price: b.low, side: 'below', shape: 'triUp', color: C.yellow, text: 'BUY' });
    if (inShort && !wasShort) out.marks.push({ time: t, price: b.high, side: 'above', shape: 'triDown', color: C.yellow, text: 'SELL' });
    if ((wasLong && !inLong) || (wasShort && !inShort)) out.marks.push({ time: t, price: b.high, side: 'above', shape: 'diamond', color: C.red, text: 'EXIT' });
    if (inLong && hist[i] > 0 && hist[i - 1] - hist[i] >= 0.07) out.marks.push({ time: t, price: b.high, side: 'above', shape: 'label', color: C.fuchsia, text: 'F' });
    if (inShort && hist[i] < 0 && hist[i] - hist[i - 1] >= 0.07) out.marks.push({ time: t, price: b.low, side: 'below', shape: 'label', color: C.fuchsia, text: 'F' });
  }
  return out;
}

/*
 * request.security(..., "1", ...) on a slower chart: each chart bar takes the last
 * 1m bar inside it. His 1m filter: EMA 7/21, angle = 1-bar EMA 7 change / ATR 14, min 0.3.
 */
export function oneMinuteTrend(bars, oneMin, gran) {
  const c = oneMin.map((b) => b.close);
  const f = ema(c, 7), s = ema(c, 21), a = atr(oneMin, 14);
  const bull = [], bear = [];
  let j = -1;
  for (const b of bars) {
    while (j + 1 < oneMin.length && oneMin[j + 1].time < b.time + gran) j += 1;
    const inside = j >= 0 && oneMin[j].time >= b.time;
    const ang = inside ? (f[j] - f[j - 1]) / a[j] : NaN;
    bull.push(inside && f[j] >= s[j] && ang >= 0.3);
    bear.push(inside && f[j] <= s[j] && ang <= -0.3);
  }
  return { bull, bear };
}

/** PSAR + 200 EMA + MACD. His settings: SAR .02/.02/.2, fast EMA 7, ADX 14 > 20, slope + one-per-leg on, exits only on the trend side, MACD window off, strict 1m filter. */
export function psarTrend(bars, mtf) {
  const close = bars.map((b) => b.close);
  const sar = parabolicSar(bars, 0.02, 0.02, 0.2);
  const slow = ema(close, 200), fast = ema(close, 7);
  const [line, sig] = macd(close, 12, 26, 9);
  const dx = adx(bars, 14);
  const out = { fill: [], marks: [] };
  let tookLong = false, tookShort = false, prevLong = false, prevShort = false;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i], t = b.time;
    const bull = close[i] > slow[i], bear = close[i] < slow[i];
    if (bull && !(close[i - 1] > slow[i - 1])) tookShort = false;
    if (bear && !(close[i - 1] < slow[i - 1])) tookLong = false;
    const sarBull = sar[i] < close[i], sarBear = sar[i] > close[i];
    const longRaw = sarBull && bull && line[i] > sig[i] && dx[i] > 20 && slow[i] > slow[i - 2] && fast[i] > slow[i];
    const shortRaw = sarBear && bear && line[i] < sig[i] && dx[i] > 20 && slow[i] < slow[i - 2] && fast[i] < slow[i];
    const longEntry = longRaw && !prevLong && !tookLong;
    const shortEntry = shortRaw && !prevShort && !tookShort;
    if (longEntry) tookLong = true;
    if (shortEntry) tookShort = true;
    prevLong = longRaw; prevShort = shortRaw;
    const flipUp = sarBull && sar[i - 1] >= close[i - 1];
    const flipDown = sarBear && sar[i - 1] <= close[i - 1];

    if (ok(fast[i]) && ok(slow[i])) out.fill.push({ time: t, a: fast[i], b: slow[i], color: bull ? 'rgba(76,175,80,0.25)' : 'rgba(255,82,82,0.25)' });
    // His labels: "ES" under long entries and short exits, "EL" over short entries and long exits.
    if (longEntry) out.marks.push({ time: t, price: b.low, side: 'below', shape: 'triUp', color: C.white, text: 'ES' });
    if (shortEntry) out.marks.push({ time: t, price: b.high, side: 'above', shape: 'triDown', color: C.white, text: 'EL' });
    if (flipDown && mtf.bear[i] && bull) out.marks.push({ time: t, price: b.high, side: 'above', shape: 'triDown', color: C.white, text: 'EL' });
    if (flipUp && mtf.bull[i] && bear) out.marks.push({ time: t, price: b.low, side: 'below', shape: 'triUp', color: C.white, text: 'ES' });
  }
  return out;
}

/** Adaptive MACD. His settings: 12/26/9 EMA, ATR 14, slope 0.5, strong curve 0.2, inflection 0.065, RSI 14 vs its 9 SMA, diff 6.5. */
export function adaptiveMacd(bars) {
  const close = bars.map((b) => b.close);
  const [m, sig, hist] = macd(close, 12, 26, 9);
  const sl = m.map((x, i) => x - m[i - 1]);
  const cv = sl.map((x, i) => x - sl[i - 1]);
  const a = atr(bars, 14);
  const r = rsi(close, 14), rMa = sma(r, 9);
  const out = { hist: [], macd: [], signal: [], marks: [], stems: [] };
  const labels = [];
  for (let i = 0; i < bars.length; i++) {
    const t = bars[i].time, v = m[i];
    if (!ok(v) || !ok(sig[i])) continue;
    const h = hist[i];
    out.hist.push({ time: t, value: h, color: h >= 0 ? (hist[i - 1] < h ? '#26a680' : '#B2DFDB') : (hist[i - 1] < h ? '#FFCDD2' : '#FF5252') });
    out.macd.push({ time: t, value: v });
    out.signal.push({ time: t, value: sig[i] });
    const diverging = Math.abs(r[i] - rMa[i]) > 6.5;
    const rise = cv[i] > a[i] * 0.2 && sl[i] > a[i] * 0.5;
    const fall = cv[i] < -a[i] * 0.2 && sl[i] < -a[i] * 0.5;
    // His "BUY/SELL (->0)" labels need a rising and a falling slope on the same bar, so they never fire.
    if ((rise || fall) && !diverging) labels.push({ time: t, price: v, side: 'at', dy: rise ? 10 : -10, shape: 'label', color: rise ? 'rgba(76,175,80,0.75)' : 'rgba(255,82,82,0.75)', text: rise ? '↑' : '↓' });
    if ((rise || fall) && diverging) out.marks.push({ time: t, price: v, side: 'at', shape: 'circle', size: 11, color: C.red });
    const up = cv[i] > 0 && cv[i - 1] <= 0, down = cv[i] < 0 && cv[i - 1] >= 0;
    const strong = (up || down) && Math.abs(cv[i]) > a[i] * 0.065;
    if (strong && !diverging) out.marks.push({ time: t, price: v, side: 'at', shape: 'square', size: 8, color: up ? C.lime : C.red });
    if (strong && diverging) out.marks.push({ time: t, price: v, side: 'at', shape: 'diamond', size: 11, color: C.red });
    const slopeZero = (sl[i] > 0 && sl[i - 1] <= 0) || (sl[i] < 0 && sl[i - 1] >= 0);
    if (strong && !slopeZero) out.marks.push({ time: t, price: v, side: 'at', shape: 'cross', size: 9, color: cv[i] > 0 ? C.lime : C.red });
    if (slopeZero) out.stems.push({ time: t, value: v });
  }
  out.marks.push(...labels.slice(-50)); // Pine keeps only the newest 50 labels
  return out;
}

export function computeStudies(bars, oneMin, gran) {
  const qv = quantVelocity(bars);
  const ps = psarTrend(bars, oneMinuteTrend(bars, oneMin, gran));
  return { lines: qv.lines, fills: [ps.fill, qv.fill], bars: qv.bars, marks: [...qv.marks, ...ps.marks], pane: adaptiveMacd(bars) };
}

/* ---------- SATS-US lower pane (Ultimate Smoother 12/26), replacing the server's SuperSmoother line ---------- */

/** Ehlers Ultimate Smoother (TASC Apr 2024), as f_ultimateSmoother in his SATS-US script. */
export function ultimateSmoother(src, n) {
  const f = 1.414 * Math.PI / n, a1 = Math.exp(-f);
  const c2 = 2 * a1 * Math.cos(f), c3 = -a1 * a1, c1 = (1 + c2 - c3) / 4;
  const out = src.slice();
  for (let i = 3; i < src.length; i++) out[i] = (1 - c1) * src[i] + (2 * c1 - c2) * src[i - 1] - (c1 + c3) * src[i - 2] + c2 * out[i - 1] + c3 * out[i - 2];
  return out;
}

const NY = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const nyMinute = (t) => { const [h, m] = NY.format(new Date(t * 1000)).split(':'); return +h * 60 + +m; };

/** Blue line and yellow turn stems in the server overlay's { lower, lowerMarks } shape. Regular session only, like his RTH chart. */
export function ultimateOsc(bars, gran) {
  const tf = gran / 60;
  const rth = tf < 1440 ? bars.filter((b) => { const m = nyMinute(b.time); return m + tf > 570 && m < 960; }) : bars;
  const close = rth.map((b) => b.close);
  const fast = ultimateSmoother(close, 12), slow = ultimateSmoother(close, 26);
  const osc = fast.map((v, i) => v - slow[i]);
  const gap = Math.max(3 * gran, 1800); // no line across the night
  const lower = [], lowerMarks = [];
  rth.forEach((b, i) => {
    const next = rth[i + 1];
    lower.push(next && next.time - b.time > gap ? { time: b.time, value: osc[i], color: 'transparent' } : { time: b.time, value: osc[i] });
    if (i < 2) return;
    const s = osc[i] - osc[i - 1], prev = osc[i - 1] - osc[i - 2];
    if ((s > 0 && prev <= 0) || (s < 0 && prev >= 0)) lowerMarks.push({ time: b.time, value: osc[i], color: C.yellow });
  });
  return { lower, lowerMarks };
}

/* ---------- drawing ---------- */

function drawMark(c, m, x, y) {
  const s = m.size || 10, h = s / 2;
  c.fillStyle = m.color;
  c.strokeStyle = m.color;
  c.beginPath();
  if (m.shape === 'triUp') { c.moveTo(x, y - h); c.lineTo(x + h, y + h); c.lineTo(x - h, y + h); }
  else if (m.shape === 'triDown') { c.moveTo(x, y + h); c.lineTo(x + h, y - h); c.lineTo(x - h, y - h); }
  else if (m.shape === 'diamond') { c.moveTo(x, y - h); c.lineTo(x + h, y); c.lineTo(x, y + h); c.lineTo(x - h, y); }
  else if (m.shape === 'square') c.rect(x - h, y - h, s, s);
  else if (m.shape === 'circle') c.arc(x, y, h, 0, Math.PI * 2);
  else if (m.shape === 'cross') {
    c.lineWidth = 2;
    c.moveTo(x - h, y); c.lineTo(x + h, y); c.moveTo(x, y - h); c.lineTo(x, y + h);
    c.stroke();
    return;
  } else if (m.shape === 'label') {
    const w = c.measureText(m.text).width + 8;
    c.rect(x - w / 2, y - 7, w, 14);
    c.fill();
    c.fillStyle = C.white;
    c.textBaseline = 'middle';
    c.fillText(m.text, x, y + 0.5);
    return;
  }
  c.closePath();
  c.fill();
  if (m.text) {
    c.textBaseline = m.side === 'below' ? 'top' : 'bottom';
    c.fillText(m.text, x, m.side === 'below' ? y + h + 2 : y - h - 2);
  }
}

function markLayer(getMarks) {
  return canvasLayer((c, series, ts) => {
    c.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    c.textAlign = 'center';
    const used = new Map(); // stack marks that share a bar and side
    for (const m of getMarks()) {
      const x = ts.timeToCoordinate(m.time);
      const py = series.priceToCoordinate(m.price);
      if (x == null || py == null) continue;
      const sz = m.shape === 'label' ? 14 : m.size || 10;
      let y = py + (m.dy || 0);
      if (m.side !== 'at') { // shape next to the bar, its text beyond it
        const key = `${m.time}${m.side}`;
        const u = used.get(key) || 0;
        used.set(key, u + sz + (m.text && m.shape !== 'label' ? 12 : 0) + 3);
        y = m.side === 'above' ? py - 6 - u - sz / 2 : py + 6 + u + sz / 2;
      }
      drawMark(c, m, x, y);
    }
  }, 'top');
}

/** Width of a candle body in media pixels, as lightweight-charts sizes it. */
function bodyWidth(spacing) {
  if (spacing >= 2.5 && spacing <= 4) return 3;
  return Math.max(1, spacing * (1 - (0.2 * Math.atan(Math.max(4, spacing) - 4)) / (Math.PI / 2)));
}

/** Indicators on the price chart, MACD in a pane under it. `set` takes computeStudies output. */
export function createStudies(LC, chart, candles) {
  let d = { lines: [[], []], fills: [], bars: [], marks: [], pane: { hist: [], macd: [], signal: [], marks: [], stems: [] } };
  const quiet = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
  const e9 = chart.addSeries(LC.LineSeries, { ...quiet, color: C.blue, lineWidth: 1 });
  const e15 = chart.addSeries(LC.LineSeries, { ...quiet, color: C.orange, lineWidth: 1 });

  const fills = canvasLayer((c, series, ts) => {
    for (const pts of d.fills) {
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1], q = pts[i];
        const x0 = ts.timeToCoordinate(p.time), x1 = ts.timeToCoordinate(q.time);
        if (x0 == null || x1 == null) continue;
        c.fillStyle = q.color;
        c.beginPath();
        c.moveTo(x0, series.priceToCoordinate(p.a));
        c.lineTo(x1, series.priceToCoordinate(q.a));
        c.lineTo(x1, series.priceToCoordinate(q.b));
        c.lineTo(x0, series.priceToCoordinate(p.b));
        c.closePath();
        c.fill();
      }
    }
  }, 'bottom');
  // His bar colors (lime long, red short, gray flat), painted over the closed candles.
  const barPaint = canvasLayer((c, series, ts) => {
    const spacing = Math.abs((ts.logicalToCoordinate(1) || 0) - (ts.logicalToCoordinate(0) || 0)) || 6;
    const w = Math.round(bodyWidth(spacing)) + 1;
    for (const b of d.bars) {
      const x = ts.timeToCoordinate(b.time);
      if (x == null) continue;
      const hi = series.priceToCoordinate(b.high), lo = series.priceToCoordinate(b.low);
      const top = series.priceToCoordinate(Math.max(b.open, b.close)), bot = series.priceToCoordinate(Math.min(b.open, b.close));
      if (hi == null || lo == null || top == null || bot == null) continue;
      const cx = Math.round(x);
      c.fillStyle = b.color;
      c.fillRect(cx - 1, hi, 2, lo - hi);
      c.fillRect(cx - Math.ceil(w / 2), top, w, Math.max(1, bot - top));
    }
  }, 'normal');
  const marks = markLayer(() => d.marks);
  for (const l of [fills, barPaint, marks]) candles.attachPrimitive(l);

  // Adaptive MACD pane, kept right under the price (the SATS pane, when on, goes below it).
  const at = chart.panes().length;
  const hist = chart.addSeries(LC.HistogramSeries, { ...quiet }, at);
  const mLine = chart.addSeries(LC.LineSeries, { ...quiet, color: '#2962FF', lineWidth: 2 }, at);
  const sLine = chart.addSeries(LC.LineSeries, { ...quiet, color: '#FF6D00', lineWidth: 2 }, at);
  mLine.createPriceLine({ price: 0, color: 'rgba(120,123,134,0.5)', lineWidth: 1, lineStyle: 0, axisLabelVisible: false });
  const stems = canvasLayer((c, series, ts) => {
    const y0 = series.priceToCoordinate(0);
    if (y0 == null) return;
    c.fillStyle = 'rgba(255,235,59,0.45)';
    for (const s of d.pane.stems) {
      const x = ts.timeToCoordinate(s.time), y = series.priceToCoordinate(s.value);
      if (x == null || y == null) continue;
      c.fillRect(Math.round(x) - 1.5, Math.min(y, y0), 3, Math.abs(y - y0));
    }
  }, 'bottom');
  const paneMarks = markLayer(() => d.pane.marks);
  mLine.attachPrimitive(stems);
  mLine.attachPrimitive(paneMarks);
  const pane = mLine.getPane();
  pane.moveTo(1);
  pane.setStretchFactor(0.22);
  chart.panes()[0].setStretchFactor(0.78);

  return {
    chart,
    set(next) {
      d = next;
      e9.setData(d.lines[0]);
      e15.setData(d.lines[1]);
      hist.setData(d.pane.hist);
      mLine.setData(d.pane.macd);
      sLine.setData(d.pane.signal);
      for (const l of [fills, barPaint, marks, stems, paneMarks]) l.refresh();
    },
    remove() {
      try {
        for (const l of [fills, barPaint, marks]) candles.detachPrimitive(l);
        mLine.detachPrimitive(stems);
        mLine.detachPrimitive(paneMarks);
        for (const s of [e9, e15, hist, mLine, sLine]) chart.removeSeries(s);
      } catch (_) { /* the chart was already disposed */ }
    },
  };
}
