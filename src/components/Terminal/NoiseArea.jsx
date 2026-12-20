import { useEffect, useRef, useState } from 'react';
import { fetchBars, marketStatus, pacer } from './marketData';
import { noiseBands, nyClock } from './noiseBands.mjs';

/*
 * The blue dashed noise-area band (rule in noiseBands.mjs), always on for stock charts of 15 minutes or less,
 * broken between sessions (Joyeb 2026-12-19). Each point sits on the chart candle that closes at the point's time.
 * It counts in the price scale so both lines stay in view. Drawing only: the paper bot does not use it.
 */
const COLOR = '#42A5F5';
const REFRESH_MS = 5 * 60 * 1000;

function bandLayer() {
  let pts = [], tf = 60, ctx = null;
  const renderer = {
    draw(target) {
      if (!ctx || !pts.length) return;
      target.useMediaCoordinateSpace(({ context: c }) => {
        const s = ctx.series, ts = ctx.chart.timeScale();
        c.save();
        c.strokeStyle = COLOR;
        c.lineWidth = 1;
        c.setLineDash([4, 3]);
        for (const key of ['upper', 'lower']) {
          c.beginPath();
          let day = null;
          for (const p of pts) {
            const x = ts.timeToCoordinate(p.time - tf), y = s.priceToCoordinate(p[key]);
            if (x == null || y == null) continue;
            if (p.day !== day) { c.moveTo(x, y); day = p.day; } else c.lineTo(x, y);
          }
          c.stroke();
        }
        c.restore();
      });
    },
  };
  const view = { zOrder: () => 'normal', renderer: () => renderer };
  const layer = {
    attached(p) { ctx = p; },
    detached() { ctx = null; },
    updateAllViews() {},
    paneViews: () => [view],
    autoscaleInfo(from, to) {
      if (!ctx || !pts.length) return null;
      const ts = ctx.chart.timeScale();
      let lo = Infinity, hi = -Infinity;
      for (const p of pts) {
        const i = ts.timeToIndex(p.time - tf, false);
        if (i == null || i < from || i > to) continue;
        lo = Math.min(lo, p.lower); hi = Math.max(hi, p.upper);
      }
      return hi > lo ? { priceRange: { minValue: lo, maxValue: hi } } : null;
    },
  };
  return { layer, set(list, tfSec) { pts = list; tf = tfSec; if (ctx) ctx.requestUpdate(); } };
}

export default function NoiseArea({ seriesRef, ticker, tfSec, on }) {
  const ref = useRef({ series: null, layer: null });
  const [pts, setPts] = useState([]);
  const show = on && tfSec <= 900;

  // The Worker's 20 days of 15-minute candles: on open and on a ticker change. A session's band is fixed once it
  // opens, so it fetches again (every 5 minutes, market-hours pacer) only while today's band is still missing.
  useEffect(() => {
    setPts([]);
    if (!show) return undefined;
    let alive = true, today = false;
    const get = () => fetchBars(ticker, '15Min').then((r) => {
      if (!alive) return;
      const list = noiseBands(r.bars);
      today = list.some((p) => p.day === nyClock(Date.now() / 1000).day);
      setPts(list);
    }, () => {});
    get();
    const due = pacer(REFRESH_MS);
    due(true); // get() just ran
    const id = setInterval(() => { if (!today && marketStatus().state === 'open' && due()) get(); }, REFRESH_MS);
    return () => { alive = false; clearInterval(id); };
  }, [show, ticker]);

  useEffect(() => {
    const series = seriesRef.current;
    if (ref.current.series !== series) {
      const old = ref.current;
      if (old.series && old.layer) { try { old.series.detachPrimitive(old.layer.layer); } catch (_) {} }
      ref.current = { series, layer: null };
      if (series) {
        const l = bandLayer();
        try { series.attachPrimitive(l.layer); ref.current.layer = l; } catch (_) {}
      }
    }
    if (ref.current.layer) ref.current.layer.set(show ? pts : [], tfSec);
  });

  useEffect(() => () => {
    const { series, layer } = ref.current;
    // As in SupplyDemand: skip once the chart is removed, or the detach redraws a dead chart and throws.
    if (series && layer && seriesRef.current === series) { try { series.detachPrimitive(layer.layer); } catch (_) {} }
  }, [seriesRef]);

  return null;
}
