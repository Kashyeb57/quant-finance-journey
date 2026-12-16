import { useEffect, useRef, useState } from 'react';
import { fetchBars, pacer } from './marketData';
import { SD_FRAMES, zonesFor } from './sdZones.mjs';

/*
 * Higher-timeframe supply and demand zones (15m, 1H, 4H, D, each only on a lower chart) drawn as shaded boxes
 * behind the candles, from where the base started to the right edge. Same rule as the TradingView indicator
 * "HTF S/D" (indicator-lab pine/htf_supply_demand.pine). The Worker's candles include extended hours, so the
 * zones can differ a little from a regular-hours TradingView chart. Drawing only.
 */
const COLOR = { 1: [37, 194, 160], [-1]: [239, 83, 80] };   // demand green, supply red
const REFRESH_MS = 5 * 60 * 1000;

function zonesLayer() {
  let zones = [];
  let ctx = null;
  const renderer = {
    draw(target) {
      if (!ctx || !zones.length) return;
      target.useMediaCoordinateSpace(({ context: c, mediaSize }) => {
        const s = ctx.series, ts = ctx.chart.timeScale(), data = s.data();
        if (!data.length) return;
        c.save();
        c.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        c.textBaseline = 'top';
        for (const z of zones) {
          const y1 = s.priceToCoordinate(z.top), y2 = s.priceToCoordinate(z.bot);
          if (y1 == null || y2 == null) continue;
          let lo = 0, hi = data.length;                     // first chart candle at or after the base start
          while (lo < hi) { const m = (lo + hi) >> 1; if (data[m].time < z.t0) lo = m + 1; else hi = m; }
          if (lo === data.length) continue;
          const x = lo === 0 && data[0].time > z.t0 ? 0 : ts.logicalToCoordinate(lo);
          if (x == null || x >= mediaSize.width) continue;
          const top = Math.min(y1, y2), h = Math.max(Math.abs(y2 - y1), 1), [r, g, b] = COLOR[z.dir];
          c.fillStyle = `rgba(${r},${g},${b},0.12)`;
          c.fillRect(x, top, mediaSize.width - x, h);
          c.strokeStyle = `rgba(${r},${g},${b},0.6)`;
          c.lineWidth = 1;
          c.strokeRect(Math.round(x) + 0.5, Math.round(top) + 0.5, mediaSize.width - x, Math.round(h));
          c.fillStyle = `rgb(${r},${g},${b})`;
          c.fillText(`${z.name} ${z.dir === 1 ? 'demand' : 'supply'}`, Math.max(x, 0) + 4, top + 2);
        }
        c.restore();
      });
    },
  };
  const view = { zOrder: () => 'bottom', renderer: () => renderer };
  const layer = { attached(p) { ctx = p; }, detached() { ctx = null; }, updateAllViews() {}, paneViews: () => [view] };
  return { layer, set(list) { zones = list; if (ctx) ctx.requestUpdate(); } };
}

export default function SupplyDemand({ seriesRef, ticker, tfSec, on }) {
  const ref = useRef({ series: null, layer: null });
  const [zones, setZones] = useState([]);

  // Candles of the frames above the chart: on open, on a ticker / timeframe change, then every 5 minutes
  // on the market-hours pacer (zones change once a higher-timeframe candle closes).
  useEffect(() => {
    setZones([]);
    const srcs = [...new Set(SD_FRAMES.filter((f) => f.sec > tfSec).map((f) => f.src))];
    if (!on || !srcs.length) return undefined;
    let alive = true;
    const get = () => Promise.all(srcs.map((s) => fetchBars(ticker, s).then((r) => [s, r.bars], () => [s, []])))
      .then((list) => { if (alive) setZones(zonesFor(Object.fromEntries(list), tfSec, Date.now() / 1000)); });
    get();
    const due = pacer(REFRESH_MS);
    due(true); // get() just ran
    const id = setInterval(() => { if (due()) get(); }, REFRESH_MS);
    return () => { alive = false; clearInterval(id); };
  }, [on, ticker, tfSec]);

  useEffect(() => {
    const series = seriesRef.current;
    if (ref.current.series !== series) {
      const old = ref.current;
      if (old.series && old.layer) { try { old.series.detachPrimitive(old.layer.layer); } catch (_) {} }
      ref.current = { series, layer: null };
      if (series) {
        const l = zonesLayer();
        try { series.attachPrimitive(l.layer); ref.current.layer = l; } catch (_) {}
      }
    }
    if (ref.current.layer) ref.current.layer.set(on ? zones : []);
  });

  useEffect(() => () => {
    const { series, layer } = ref.current;
    // As in TradeLevels: skip once the chart is removed, or the detach redraws a dead chart and throws.
    if (series && layer && seriesRef.current === series) { try { series.detachPrimitive(layer.layer); } catch (_) {} }
  }, [seriesRef]);

  return null;
}
