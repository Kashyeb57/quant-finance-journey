/*
 * The noise area of Zarattini, Aziz & Barbon, "Beat the Market" (SSRN 4824172): the blue dashed band of
 * indicator-lab research/bot_5m_papers.py (#6). For each regular-hours time of day t on a session:
 *   sigma(t) = mean over the 14 sessions before it of |close(t) / that session's open - 1|  (at least 10 of them)
 *   upper    = max(today's open, prior close) x (1 + sigma(t))
 *   lower    = min(today's open, prior close) x (1 - sigma(t))
 * Built from 15-minute candles (the Worker's 20-day feed), one point at each candle's close. Every value of a
 * session is fixed once its first regular-hours candle opens: it never repaints.
 */
const NY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function nyClock(sec) {
  const p = Object.fromEntries(NY.formatToParts(new Date(sec * 1000)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}

/** [{ time (candle close, unix s), day, upper, lower }] from 15-minute candles sorted by time. */
export function noiseBands(bars, { days = 14, minDays = 10, sec = 900 } = {}) {
  const sessions = [];
  for (const b of bars) {
    const { day, min } = nyClock(b.time);
    if (min < 570 || min >= 960) continue;                       // 9:30-16:00 New York only
    let s = sessions[sessions.length - 1];
    if (!s || s.day !== day) sessions.push(s = { day, open: b.open, close: new Map(), last: null });
    s.close.set(min, { c: b.close, t: b.time + sec });
    s.last = b.close;
  }
  const out = [];
  for (let i = 1; i < sessions.length; i++) {
    const s = sessions[i], prev = sessions.slice(Math.max(0, i - days), i);
    const hi = Math.max(s.open, sessions[i - 1].last), lo = Math.min(s.open, sessions[i - 1].last);
    for (const [min, { t }] of s.close) {
      let sum = 0, n = 0;
      for (const p of prev) {
        const x = p.close.get(min);
        if (x) { sum += Math.abs(x.c / p.open - 1); n++; }
      }
      if (n >= minDays) out.push({ time: t, day: s.day, upper: hi * (1 + sum / n), lower: lo * (1 - sum / n) });
    }
  }
  return out;
}
