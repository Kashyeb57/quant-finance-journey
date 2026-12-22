import { useEffect, useState } from 'react';
import { fetchBars, pacer } from './marketData';
import { partitionMarks } from './chartOverlay.mjs';
import { signalCheck, noteLines } from './signalCheck.mjs';

/*
 * Two short lines beside each MU triangle on the 5-minute chart: is MU ahead of or behind SPY since the open, and
 * did the next 1-minute candle go the signal's way (rules in signalCheck.mjs). MU 5m only: that is what was tested.
 * Candles are read when a new triangle appears, then every 15 s only while one of its checks is still waiting.
 */
const RETRY_MS = 15000;
const NONE = new Map();

export default function SignalNotes({ overlayRef, marks, on }) {
  const [notes, setNotes] = useState(NONE);
  const triangles = on ? partitionMarks(marks).triangles.map((m) => [m.time, m.position === 'belowBar']) : [];
  const key = JSON.stringify(triangles);

  useEffect(() => {
    setNotes(NONE);
    if (!triangles.length) return undefined;
    let alive = true, id = null;
    const get = () => Promise.all([fetchBars('MU', '5Min'), fetchBars('SPY', '5Min'), fetchBars('MU', '1Min')])
      .then(([mu, spy, mu1]) => {
        if (!alive) return;
        const checks = triangles.map(([time, buy]) => [time, signalCheck(time, buy, { mu: mu.bars, spy: spy.bars, mu1: mu1.bars }, Date.now() / 1000)]);
        setNotes(new Map(checks.map(([time, c]) => [time, noteLines(c)])));
        if (!checks.some(([, c]) => c.spy === 'wait' || c.candle === 'wait')) clearInterval(id);
      })
      .catch(() => { /* the next try, or the next triangle */ });
    const due = pacer(RETRY_MS);
    due(true); // get() runs now
    id = setInterval(() => { if (due()) get(); }, RETRY_MS);
    get();
    return () => { alive = false; clearInterval(id); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Every render: the overlay is rebuilt with the chart, and a rebuilt one has no notes.
  useEffect(() => { if (overlayRef.current) overlayRef.current.note(notes); });

  return null;
}
