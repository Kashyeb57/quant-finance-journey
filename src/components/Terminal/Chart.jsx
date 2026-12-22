import React, { useEffect, useRef, useState } from 'react';
import { useColorMode } from '@docusaurus/theme-common';
import { fetchBars, sharedSnapshot, tfConfig, isCrypto, cryptoGran, TIMEFRAMES, fmtPrice, pacer } from './marketData';
import { subscribeCryptoTicker } from './cryptoStream';
import { subscribeStockTrades } from './stockStream';
import { getGex, getPortfolioShared } from '../../lib/market';
import { apiBase } from '../../lib/api';
import usePolling from '../../lib/usePolling';
import styles from './styles.module.css';
import GexProfile from './GexProfile';
import TradeLevels from './TradeLevels';
import SupplyDemand from './SupplyDemand';
import NoiseArea from './NoiseArea';
import SignalNotes from './SignalNotes';
import { ChartSkeleton } from './Skeletons';
import { OVERLAY_LABEL, lastClosedTime, requestOverlay, createOverlay, ema } from './chartOverlay.mjs';
import { computeStudies, createStudies, ultimateOsc } from './tvStudies.mjs';
import { GAMMA_SYMBOLS, gammaReading } from './gamma.mjs';

/*
 * Live price chart.
 *
 * Rendered in-page with TradingView's open-source lightweight-charts library
 * (drawn into our own canvas). Candles refresh on a timer: the newest bar is
 * updated in place as it ticks, and completed bars are appended — so the
 * chart moves with the market instead of sitting still.
 *
 * The library ships with the site (npm: lightweight-charts) as its own chunk,
 * fetched the first time a chart mounts — no public CDN that could leave the
 * chart blank if it was slow or down. Its default attribution logo stays on:
 * that is how the Apache-2.0 licence asks to be credited.
 */

const SNAP_MS = 2500; // live-candle refresh when the trade stream is unavailable
const FIRST_VIEW_BARS = 150; // candles shown on the first load (like TradingView, not the whole history)
const RIGHT_PAD_BARS = 3;    // empty space right of the live candle

let libPromise = null;
function loadLib() {
  if (!libPromise) {
    libPromise = import('lightweight-charts').catch((e) => {
      libPromise = null; // let the next mount try again
      throw e;
    });
  }
  return libPromise;
}

// Seconds -> "m:ss" (or "h:mm:ss" for long intervals like 1D).
function fmtCountdown(s) {
  if (s < 0) s = 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(sec)}` : `${m}:${p(sec)}`;
}

// Render chart times in US Central Time (America/Chicago), regardless of the
// viewer's locale. lightweight-charts is UTC by default and has no tz setting,
// so we format the axis ticks and the crosshair tooltip ourselves.
function ctToDate(t) {
  if (typeof t === 'number') return new Date(t * 1000);
  if (t && typeof t === 'object' && t.year) return new Date(Date.UTC(t.year, (t.month || 1) - 1, t.day || 1));
  return new Date();
}
function ctTickFormatter(time, tickMarkType) {
  const base = { timeZone: 'America/Chicago' };
  let opts;
  if (tickMarkType === 0) opts = { ...base, year: 'numeric' };
  else if (tickMarkType === 1) opts = { ...base, month: 'short' };
  else if (tickMarkType === 2) opts = { ...base, month: 'short', day: 'numeric' };
  else opts = { ...base, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  return new Intl.DateTimeFormat('en-US', opts).format(ctToDate(time));
}
function ctTimeFormatter(time) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(ctToDate(time));
}

// Black–Scholes gamma (client copy) — lets us re-price the dealer gamma flip
// and walls at the LIVE spot on every tick (open interest is fixed intraday,
// but gamma moves with spot and with the collapsing time-to-expiry).
function bsmGammaC(S, K, T, sig) {
  if (!(T > 0) || !(sig > 0) || !(S > 0)) return 0;
  const d1 = (Math.log(S / K) + (0.045 + 0.5 * sig * sig) * T) / (sig * Math.sqrt(T));
  return Math.exp(-0.5 * d1 * d1) / Math.sqrt(2 * Math.PI) / (S * sig * Math.sqrt(T));
}
const YEAR_MS = 365 * 86400000;
const GEX_REFRESH_MS = 5 * 60 * 1000; // the Worker caches each chain for 5 minutes

// CBOE sends iv 0 for a contract it has no implied vol for. Gamma needs a vol,
// so a chain where no strike has one cannot give a profile, flip or walls.
function hasImpliedVols(rows) {
  return Array.isArray(rows) && rows.some((r) => r.civ > 0 || r.piv > 0);
}

function gexLevels(rows, S) {
  if (!rows || !rows.length || !(S > 0)) return null;
  const now = Date.now();
  const SCALE = 100 * S * S * 0.01;
  const Tof = (e) => Math.max((e - now) / YEAR_MS, 1 / (365 * 24)); // floor ≈ 1 hour
  let netGex = 0, cw = 0, pw = 0, callWall = null, putWall = null;
  const byK = new Map();
  for (const r of rows) {
    const T = Tof(r.e);
    const cg = bsmGammaC(S, r.k, T, r.civ) * r.coi;
    const pg = bsmGammaC(S, r.k, T, r.piv) * r.poi;
    const net = (cg - pg) * SCALE;
    netGex += net;
    byK.set(r.k, (byK.get(r.k) || 0) + net);
    if (cg > cw) { cw = cg; callWall = r.k; }
    if (pg > pw) { pw = pg; putWall = r.k; }
  }
  const profile = [...byK.entries()].map(([strike, net]) => ({ strike, net })).sort((a, b) => a.strike - b.strike);
  const gexAt = (x) => {
    let s = 0;
    for (const r of rows) { const T = Tof(r.e); s += bsmGammaC(x, r.k, T, r.civ) * r.coi - bsmGammaC(x, r.k, T, r.piv) * r.poi; }
    return s;
  };
  let flip = null, pS = S * 0.9, pV = gexAt(pS);
  for (let i = 1; i <= 30; i++) {
    const x = S * 0.9 + S * 0.2 * (i / 30), v = gexAt(x);
    if ((pV < 0 && v >= 0) || (pV > 0 && v <= 0)) { flip = v === pV ? pS : pS + (x - pS) * (-pV) / (v - pV); break; }
    pS = x; pV = v;
  }
  return {
    netGex: Math.round(netGex),
    gammaFlip: flip ? Math.round(flip * 100) / 100 : null,
    regime: flip == null ? null : (S >= flip ? 'positive' : 'negative'),
    callWall, putWall, profile,
  };
}

function Chart({ ticker, timeframe, setTimeframe, onStatus, fsTargetRef, studies = false, gamma = false }) {
  const wrapRef = useRef(null);
  const chartRef = useRef(null);
  const seriesRef = useRef(null);
  const lastBarRef = useRef(null);
  const pollRef = useRef(null);
  const areaRef = useRef(null);
  const viewBarsRef = useRef(FIRST_VIEW_BARS); // how many candles the viewer has zoomed to; kept across switches
  const viewSetAtRef = useRef(0); // when the chart (not the viewer) last moved the view
  const { colorMode } = useColorMode();
  const [status, setStatus] = useState('loading');
  // The countdown badge is written straight to the page (not React state), so the
  // once-a-second tick and every live trade don't re-render the whole chart.
  const cdRef = useRef(null);
  const cdTextRef = useRef(null);
  const cdTopRef = useRef(8);
  const placeCountdown = () => {
    const s = seriesRef.current;
    const lp = lastBarRef.current ? lastBarRef.current.close : null;
    if (s && lp != null) {
      const y = s.priceToCoordinate(lp);
      if (y != null && !Number.isNaN(y)) cdTopRef.current = y + 11;
    }
    if (cdRef.current) cdRef.current.style.top = `${cdTopRef.current}px`;
  };
  const [isFs, setIsFs] = useState(false);
  const [pos, setPos] = useState(null);   // open position in this ticker (or null)
  const [pl, setPl] = useState(null);      // live { value, pct } for that position
  const [plY, setPlY] = useState(null);    // y-pixel of the entry line (for the pill)
  const entryLineRef = useRef(null);
  const [gex, setGex] = useState(null);          // dealer gamma levels (recomputed live)
  const [gexChain, setGexChain] = useState(null); // per-strike chain from the worker
  const [gexExp, setGexExp] = useState('day');    // expiry bucket: day | week | 15d | 30d
  const [showGex, setShowGex] = useState(false);
  const [showLevels, setShowLevels] = useState(true); // the newest SATS trade's ENTRY / SL / TP1-3 lines
  const [showSd, setShowSd] = useState(false);         // higher-timeframe supply / demand zones, remembered per browser
  const [trade, setTrade] = useState(null);           // those levels, from the overlay server
  const [marks, setMarks] = useState({});             // { of: 'MU|5Min', list }: the overlay's signals, for SignalNotes
  const [gexSym, setGexSym] = useState('SPY');    // GEX instrument: '' = follow chart, else an index ETF
  const [gexErr, setGexErr] = useState(false);    // fetch failed / no options — distinct from "loading"
  const gexLinesRef = useRef({});
  const [gexW, setGexW] = useState(210); // GEX panel width (px) — drag to resize
  const gexDragRef = useRef(false);
  // Chart overlay drawn from the server: on by default, the choice is remembered per browser.
  const [overlayWanted, setOverlayWanted] = useState(true);
  const [overlayStatus, setOverlayStatus] = useState(null); // { text, tone } while drawn
  const [barsKey, setBarsKey] = useState('');      // changes when the newest closed bar changes
  const barsRef = useRef(null);
  const libRef = useRef(null);
  const emaRef = useRef(null); // 200 EMA line
  const overlayRef = useRef(null);
  const studiesRef = useRef(null); // layout 3: his TradingView indicators
  const [gammaRows, setGammaRows] = useState(null); // { sym, rows }: today's option open interest for the gamma badge
  const [gammaNow, setGammaNow] = useState(null);   // gammaReading() for the main chart
  const noteBars = (bars) => {
    barsRef.current = bars;
    if (emaRef.current) emaRef.current.setData(ema(bars, 200));
    const gran = cryptoGran(timeframe), now = Date.now() / 1000;
    let i = bars.length - 1;
    while (i >= 0 && bars[i].time + gran > now) i -= 1;
    const b = bars[i];
    setBarsKey(`${ticker}|${timeframe}|${b ? `${b.time}|${b.close}|${b.volume}` : ''}`);
  };

  // GEX instrument options. Index options (cash-settled, European) are the
  // canonical dealer-gamma view — SPX and its 1/10-size cousin XSP, plus NDX/
  // RUT/DJX. '' means "follow the charted stock" (equities/ETFs only).
  // Index ETFs, not index options: the free Alpaca feed covers US equity and ETF
  // options only (no SPX/NDX/RUT/DJX).
  const GEX_INSTRUMENTS = [['', 'Chart'], ['SPY', 'SPY'], ['QQQ', 'QQQ'], ['IWM', 'IWM'], ['DIA', 'DIA']];
  const gexTarget = gexSym || (ticker || '').toUpperCase();
  const gexFollows = gexSym === '';   // GEX tracks the charted symbol (draws on-chart lines)

  const toggleFs = () => {
    // Fullscreen the whole deck (chart + news) when the parent hands us its ref,
    // so the news panel is visible in fullscreen too — fall back to the chart.
    const el = (fsTargetRef && fsTargetRef.current) || areaRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen && document.exitFullscreen();
    else el.requestFullscreen && el.requestFullscreen();
  };

  // Track fullscreen state + resize the chart to fill (or leave) the screen.
  useEffect(() => {
    const onFs = () => {
      setIsFs(!!document.fullscreenElement);
      setTimeout(() => {
        if (chartRef.current && wrapRef.current && wrapRef.current.clientWidth) {
          chartRef.current.applyOptions({
            width: wrapRef.current.clientWidth,
            height: wrapRef.current.clientHeight || 460,
          });
        }
      }, 60);
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Drag the divider between the GEX panel and the chart to resize the GEX
  // sidebar. GexProfile and the chart both watch their own size, so they re-fit.
  const startGexResize = (e) => {
    gexDragRef.current = true;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    if (e.cancelable) e.preventDefault();
  };
  useEffect(() => {
    const onMove = (e) => {
      if (!gexDragRef.current || !areaRef.current) return;
      if (e.cancelable) e.preventDefault();
      const rect = areaRef.current.getBoundingClientRect();
      const cx = e.touches && e.touches.length ? e.touches[0].clientX : e.clientX;
      setGexW(Math.max(120, Math.min(rect.width * 0.6, cx - rect.left)));
    };
    const onUp = () => {
      if (!gexDragRef.current) return;
      gexDragRef.current = false;
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };
  }, []);

  /* ---- create the chart once (and re-create on theme change) ---- */
  useEffect(() => {
    let disposed = false;
    let resizeObs = null;

    loadLib()
      .then((LC) => {
        if (disposed || !wrapRef.current) return;
        const dark = colorMode === 'dark';
        const el = wrapRef.current;
        el.innerHTML = '';

        const chart = LC.createChart(el, {
          width: el.clientWidth || 600,
          height: el.clientHeight || 460,
          layout: {
            background: { type: 'solid', color: 'transparent' },
            textColor: dark ? '#cbd5e1' : '#334155',
          },
          grid: {
            vertLines: { color: dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' },
            horzLines: { color: dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' },
          },
          rightPriceScale: { borderColor: 'rgba(127,127,127,0.2)' },
          localization: { timeFormatter: ctTimeFormatter },
          timeScale: {
            borderColor: 'rgba(127,127,127,0.2)',
            timeVisible: true,
            secondsVisible: false,
            tickMarkFormatter: ctTickFormatter,
          },
          crosshair: { mode: 0 },
        });

        const series = chart.addSeries(LC.CandlestickSeries, {
          upColor: '#22c55e', downColor: '#ef4444',
          borderUpColor: '#22c55e', borderDownColor: '#ef4444',
          wickUpColor: '#22c55e', wickDownColor: '#ef4444',
        });

        emaRef.current = chart.addSeries(LC.LineSeries, {
          color: '#f59e0b', lineWidth: 2, priceLineVisible: false, lastValueVisible: true,
          crosshairMarkerVisible: false, title: 'EMA 200',
        });

        chartRef.current = chart;
        seriesRef.current = series;
        libRef.current = LC;

        // Remember the zoom (number of candles across the chart) so a new symbol
        // or timeframe opens at the same zoom instead of jumping to the whole history.
        chart.timeScale().subscribeVisibleLogicalRangeChange((r) => {
          if (r && seriesRef.current === series && series.data().length > 1 && Date.now() > viewSetAtRef.current + 400) {
            viewBarsRef.current = Math.max(20, Math.round(r.to - r.from - RIGHT_PAD_BARS));
          }
        });

        resizeObs = new ResizeObserver(() => {
          if (chartRef.current && el.clientWidth) {
            chartRef.current.applyOptions({
              width: el.clientWidth,
              height: el.clientHeight || 460,
            });
          }
        });
        resizeObs.observe(el);
      })
      .catch(() => setStatus('error'));

    return () => {
      disposed = true;
      if (resizeObs) resizeObs.disconnect();
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
        seriesRef.current = null;
        emaRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorMode]);

  /* ---- load data + keep it live ---- */
  useEffect(() => {
    let cancelled = false;
    let unsub = null;
    let snapTimer = null;
    let synced = 0;        // newest polled bar already drawn (official from here back)
    let lastTradeMs = 0;   // when a trade last moved the live candle
    let lastStreamMs = 0;  // when the trade stream last delivered one
    let dueBars = () => true; // set to the market-hours pacer once the poll starts
    lastBarRef.current = null;

    async function fullLoad() {
      setStatus('loading');
      const { bars, source } = await fetchBars(ticker, timeframe);
      if (cancelled || !seriesRef.current) return;
      if (!bars.length) {
        setStatus('error');
        if (onStatus) onStatus({ source: 'none' });
        return;
      }
      const show = viewBarsRef.current; // read before setData, which can move the range
      viewSetAtRef.current = Date.now();
      seriesRef.current.setData(bars);
      // Anchor the view to the right edge by bar spacing, not by logical index: other series can
      // still hold the previous timeframe's times here, and an index-based view jumps to the start
      // of the history once they are replaced.
      const ts = chartRef.current.timeScale();
      ts.applyOptions({ rightOffset: RIGHT_PAD_BARS, barSpacing: (ts.width() || 600) / (Math.min(show, bars.length) + RIGHT_PAD_BARS) });
      ts.scrollToRealTime();
      noteBars(bars);
      lastBarRef.current = bars[bars.length - 1];
      synced = lastBarRef.current.time;
      setStatus('ok');
      if (onStatus) onStatus({ source });
    }

    // Fold a poll into the chart, touching only the newest bars. Alpaca
    // publishes a bar once its minute has closed, so a poll is usually a
    // candle behind the live price: it must never roll back the candle live
    // trades are forming. Finished candles that were drawn from trades are
    // swapped for the official bar (v5's historical update).
    async function tick(force = false) {
      if (!dueBars(force)) return;
      const { bars, source } = await fetchBars(ticker, timeframe);
      const s = seriesRef.current;
      if (cancelled || !s || !bars.length) return;
      noteBars(bars);
      if (!lastBarRef.current) {
        s.setData(bars);
        lastBarRef.current = bars[bars.length - 1];
      } else {
        const tradesFresh = Date.now() - lastTradeMs < 15000;
        let rebuild = false;
        for (const b of bars) {
          if (b.time < synced) continue;
          const live = lastBarRef.current;
          if (b.time < live.time) {
            try {
              s.update(b, true);
            } catch (_) {
              rebuild = true; // a minute with no candle drawn yet
            }
          } else if (b.time === live.time) {
            const bar = tradesFresh
              ? { ...b, high: Math.max(b.high, live.high), low: Math.min(b.low, live.low), close: live.close }
              : b;
            s.update(bar);
            lastBarRef.current = bar;
          } else {
            s.update(b);
            lastBarRef.current = b;
          }
        }
        if (rebuild) {
          const newest = bars[bars.length - 1].time;
          s.setData([...bars, ...s.data().filter((x) => x.time > newest)]);
        }
      }
      synced = bars[bars.length - 1].time;
      setStatus('ok');
      if (onStatus) onStatus({ source });
    }

    // Wait for the chart instance, then load and start polling.
    const startTimer = setInterval(() => {
      if (seriesRef.current) {
        clearInterval(startTimer);
        fullLoad().then(() => {
          if (cancelled) return;
          const gran = cryptoGran(timeframe);
          // Rebuild the forming candle from one live trade (shared by crypto & stocks).
          const applyTrade = (t) => {
            if (cancelled || !seriesRef.current) return;
            const bucket = Math.floor(t.timeSec / gran) * gran;
            const prev = lastBarRef.current;
            let bar;
            if (prev && bucket === prev.time) {
              bar = { time: bucket, open: prev.open, high: Math.max(prev.high, t.price), low: Math.min(prev.low, t.price), close: t.price };
            } else if (!prev || bucket > prev.time) {
              bar = { time: bucket, open: t.price, high: t.price, low: t.price, close: t.price };
            } else {
              return; // out-of-order tick older than the current bar
            }
            seriesRef.current.update(bar);
            lastBarRef.current = bar;
            lastTradeMs = Date.now();
            setStatus('ok');
            placeCountdown();
          };

          if (isCrypto(ticker)) {
            unsub = subscribeCryptoTicker(ticker, applyTrade);
          } else {
            // Stocks: polling is the always-on baseline (works when closed, or if
            // the stream Worker isn't deployed); the WS adds tick-by-tick when open.
            const { pollMs } = tfConfig(timeframe);
            dueBars = pacer(pollMs);
            dueBars(true); // the bars were just loaded
            pollRef.current = setInterval(() => tick(), pollMs);
            unsub = subscribeStockTrades(ticker, (t) => {
              lastStreamMs = Date.now();
              applyTrade(t);
            });
            // No ticks from the stream (it allows one connection, so another tab
            // or visitor may hold it): move the live candle from the latest
            // trade instead. The price header polls the same snapshot, and the
            // two share each request.
            const dueSnap = pacer(SNAP_MS);
            dueSnap(true); // the price header fetched the snapshot as the page opened
            snapTimer = setInterval(async () => {
              if (Date.now() - lastStreamMs < 5000 || !dueSnap()) return;
              const s = await sharedSnapshot(ticker);
              if (cancelled || !s || s.last == null || !s.at) return;
              applyTrade({ price: +s.last, timeSec: Math.floor(Date.parse(s.at) / 1000) });
            }, SNAP_MS);
          }
        });
      }
    }, 120);

    const onVisible = () => {
      if (document.visibilityState === 'visible') tick(); // only if the wait has passed
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      clearInterval(startTimer);
      if (pollRef.current) clearInterval(pollRef.current);
      if (snapTimer) clearInterval(snapTimer);
      if (unsub) unsub();
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticker, timeframe, colorMode]);

  /* ---- chart overlay: redrawn when a bar closes ---- */
  useEffect(() => {
    try { setOverlayWanted(window.localStorage.getItem('terminal.overlay') !== '0'); } catch (_) { /* stays on */ }
  }, []);
  const toggleOverlay = () => setOverlayWanted((v) => {
    try { window.localStorage.setItem('terminal.overlay', v ? '0' : '1'); } catch (_) { /* not remembered */ }
    return !v;
  });
  const overlayOn = overlayWanted && !isCrypto(ticker);
  useEffect(() => {
    try { setShowSd(window.localStorage.getItem('terminal.sd') === '1'); } catch (_) { /* stays off */ }
  }, []);
  const toggleSd = () => setShowSd((v) => {
    try { window.localStorage.setItem('terminal.sd', v ? '0' : '1'); } catch (_) { /* not remembered */ }
    return !v;
  });
  useEffect(() => {
    const chart = chartRef.current;
    const mine = barsKey.startsWith(`${ticker}|${timeframe}|`); // not the previous symbol's bars
    if (!overlayOn || !chart || !libRef.current || !seriesRef.current || !barsRef.current || !mine) {
      if (overlayRef.current && (!overlayOn || overlayRef.current.chart !== chart)) {
        overlayRef.current.remove();
        overlayRef.current = null;
      }
      if (!overlayOn) { setOverlayStatus(null); setTrade(null); }
      return undefined;
    }
    let alive = true, timer = null;
    const want = lastClosedTime(barsRef.current, cryptoGran(timeframe), Date.now() / 1000);
    const load = (tries) => requestOverlay(apiBase(), ticker, timeframe, want)
      .then((r) => {
        if (!alive || chartRef.current !== chart || !seriesRef.current) return;
        if (overlayRef.current && overlayRef.current.chart !== chart) overlayRef.current = null;
        if (!overlayRef.current) overlayRef.current = createOverlay(libRef.current, chart, seriesRef.current);
        // Layout 3 mirrors his SATS-US chart, whose blue line is the Ultimate Smoother, not the server's SuperSmoother.
        const gran = cryptoGran(timeframe);
        overlayRef.current.set(studies ? { ...r, ...ultimateOsc(barsRef.current.filter((b) => b.time + gran <= Date.now() / 1000), gran) } : r);
        setOverlayStatus(r.status);
        setTrade(r.trade || null);
        setMarks({ of: `${ticker}|${timeframe}`, list: r.markers });
        // The server's copy of the candles can be a few seconds behind the chart's.
        if (r.last < want && tries > 0) timer = setTimeout(() => load(tries - 1), 4000);
      })
      .catch(() => { /* the next closed bar tries again */ });
    load(5);
    return () => { alive = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayOn, barsKey, colorMode, studies]);

  /* ---- layout 3: Quant Velocity, PSAR trend and Adaptive MACD, recomputed when a bar closes ---- */
  useEffect(() => {
    const chart = chartRef.current;
    if (emaRef.current) emaRef.current.applyOptions({ color: studies ? '#FF5252' : '#f59e0b' }); // his 200 EMA is red
    const mine = barsKey.startsWith(`${ticker}|${timeframe}|`);
    if (!studies || !chart || !libRef.current || !seriesRef.current || !barsRef.current || !mine) {
      if (studiesRef.current && (!studies || studiesRef.current.chart !== chart)) {
        studiesRef.current.remove();
        studiesRef.current = null;
      }
      return undefined;
    }
    let alive = true;
    const gran = cryptoGran(timeframe);
    const closed = barsRef.current.filter((b) => b.time + gran <= Date.now() / 1000);
    // The PSAR exits use a 1-minute trend filter, so slower charts also need 1m bars.
    (timeframe === '1Min' ? Promise.resolve({ bars: closed }) : fetchBars(ticker, '1Min'))
      .then(({ bars: oneMin }) => {
        if (!alive || chartRef.current !== chart || !seriesRef.current) return;
        if (studiesRef.current && studiesRef.current.chart !== chart) studiesRef.current = null;
        if (!studiesRef.current) studiesRef.current = createStudies(libRef.current, chart, seriesRef.current);
        studiesRef.current.set(computeStudies(closed, oneMin, gran));
      })
      .catch(() => { /* the next closed bar tries again */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studies, barsKey, colorMode]);

  /* ---- countdown to the current candle's close (updates every second) ---- */
  useEffect(() => {
    const gran = cryptoGran(timeframe);
    const update = () => {
      const now = Math.floor(Date.now() / 1000);
      if (cdTextRef.current) cdTextRef.current.textContent = fmtCountdown(gran - (now % gran));
      placeCountdown(); // pinned just under the live price label on the right axis
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
    // status: the badge only exists once the chart has data, so fill it in right away
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeframe, status]);

  /* ---- open-position overlay: is there a position in THIS ticker? ---- */
  // Clear the previous symbol's overlay the moment the chart changes symbol.
  useEffect(() => {
    setPos(null); setPl(null); setPlY(null);
  }, [ticker]);

  usePolling(async ({ cancelled }) => {
    const sym = (ticker || '').toUpperCase();
    try {
      const d = await getPortfolioShared();
      if (cancelled() || !d || !Array.isArray(d.positions)) return;
      setPos(d.positions.find((x) => (x.symbol || '').toUpperCase() === sym) || null);
    } catch (_) { /* overlay is optional — never break the chart */ }
  }, 20000, [ticker]);

  /* ---- draw the entry line + keep the live P/L in sync (TradingView-style) ---- */
  useEffect(() => {
    const removeLine = () => {
      if (entryLineRef.current && seriesRef.current) {
        try { seriesRef.current.removePriceLine(entryLineRef.current); } catch (_) {}
      }
      entryLineRef.current = null;
    };
    removeLine();
    if (!pos || pos.avgEntry == null) { setPl(null); setPlY(null); return undefined; }

    const signedQty = pos.side === 'short' ? -Math.abs(pos.qty) : Math.abs(pos.qty);
    const cost = Math.abs(pos.avgEntry * pos.qty);

    const update = () => {
      const s = seriesRef.current;
      if (!s) return;
      if (!entryLineRef.current) {
        try {
          entryLineRef.current = s.createPriceLine({
            price: pos.avgEntry,
            color: '#3b82f6',
            lineWidth: 1,
            lineStyle: 2, // dashed
            axisLabelVisible: true,
            title: `${pos.side === 'short' ? 'SHORT' : 'LONG'} ${pos.qty}`,
          });
        } catch (_) {}
      }
      const last = lastBarRef.current ? lastBarRef.current.close : null;
      if (last != null) {
        const value = (last - pos.avgEntry) * signedQty;
        const pct = cost ? (value / cost) * 100 : null;
        // Same cents and same 0.01% as on screen: keep the old object, so no re-render.
        setPl((p) => (p && Math.round(p.value * 100) === Math.round(value * 100)
          && Math.round((p.pct ?? 0) * 100) === Math.round((pct ?? 0) * 100) ? p : { value, pct }));
      }
      const y = s.priceToCoordinate(pos.avgEntry);
      setPlY(y != null && !Number.isNaN(y) && y >= 0 ? y : null);
    };
    update();
    const id = setInterval(update, 1000);
    return () => { clearInterval(id); removeLine(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos]);

  /* ---- gamma exposure: fetch the per-strike chain for this ticker + expiry ---- */
  useEffect(() => {
    let cancelled = false;
    setGexChain(null); setGex(null); setGexErr(false);
    if (!showGex) return undefined;                          // don't fetch until the panel is open
    // Options exist for equities/ETFs and index products — but not crypto, so
    // only bail when we're following a crypto chart (an index pick still works).
    if (gexFollows && isCrypto(ticker)) return undefined;
    const sym = gexTarget;
    const load = async (first) => {
      try {
        const d = await getGex(sym, gexExp);
        if (cancelled) return;
        if (!d || !d.spot) {
          if (first) { setGexChain(null); setGex(null); setGexErr(true); }
          return; // a failed refresh keeps the chain already on screen
        }
        // Tag the chain with its instrument so the live re-compute below never
        // prices a stale chain against a just-switched target (garbage flash).
        setGexChain({ ...d, sym });
        setGexErr(false);
        // paint the server's (delayed-spot) levels immediately; the live
        // re-compute below refines them at the terminal's real-time price.
        if (first && hasImpliedVols(d.rows)) {
          setGex({ gammaFlip: d.gammaFlip, callWall: d.callWall, putWall: d.putWall, regime: d.regime, netGex: d.netGex });
        }
      } catch (_) { if (!cancelled && first) { setGexChain(null); setGex(null); setGexErr(true); } }
    };
    load(true);
    // Refresh while the panel is open. Implied vols move all day, and just
    // after the open CBOE's delayed feed can still carry no IVs at all, so a
    // chain fetched then must not stay empty until the page is reloaded.
    const dueGex = pacer(GEX_REFRESH_MS);
    const id = setInterval(() => { if (dueGex()) load(false); }, GEX_REFRESH_MS);
    return () => { cancelled = true; clearInterval(id); };
  }, [gexTarget, gexFollows, ticker, gexExp, showGex]);

  /* ---- main chart: dealer-gamma badge (indicator-lab research), SPY daily and MU on expiry days ---- */
  useEffect(() => {
    setGammaRows(null); setGammaNow(null);
    if (!gamma || !GAMMA_SYMBOLS.includes(ticker)) return undefined;
    let alive = true;
    const load = () => getGex(ticker, 'day')
      .then((d) => { if (alive && d && Array.isArray(d.rows)) setGammaRows({ sym: ticker, rows: d.rows, spot: d.spot }); })
      .catch(() => { /* the next refresh tries again */ });
    load();
    const dueGamma = pacer(GEX_REFRESH_MS);
    const id = setInterval(() => { if (dueGamma()) load(); }, GEX_REFRESH_MS); // open interest is fixed intraday; this only catches a failed first load
    return () => { alive = false; clearInterval(id); };
  }, [gamma, ticker]);
  useEffect(() => {
    if (!gammaRows || gammaRows.sym !== ticker) return undefined;
    const tick = () => {
      // The live candle, unless it still belongs to the previous symbol (then the chain's own, delayed price).
      const live = lastBarRef.current && lastBarRef.current.close;
      const S = live && Math.abs(live / gammaRows.spot - 1) < 0.05 ? live : gammaRows.spot;
      setGammaNow(gammaReading(ticker, gammaRows.rows, S, Date.now()));
    };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [gammaRows, ticker]);

  /* ---- re-price the gamma flip + walls at the LIVE spot (every ~2s) ---- */
  useEffect(() => {
    // Guard against pricing a stale chain (still the previous instrument) after
    // an instrument switch — its strikes belong to a different symbol/scale.
    if (!showGex || !gexChain || !gexChain.rows || gexChain.sym !== gexTarget) return undefined;
    const recompute = () => {
      // Without implied vols every strike's gamma is 0: say so rather than
      // draw an empty profile with no flip (the refresh above fills it in).
      if (!hasImpliedVols(gexChain.rows)) { setGex(null); return; }
      // When following the chart, re-price at the live candle; for an index the
      // chart's price is a different instrument, so use the chain's own spot.
      const S = (gexFollows && lastBarRef.current) ? lastBarRef.current.close : gexChain.spot;
      const lv = gexLevels(gexChain.rows, S);
      // Unchanged levels: keep the old object so the chart and GEX panel don't redraw.
      if (lv) setGex((g) => (g && JSON.stringify(g) === JSON.stringify(lv) ? g : lv));
    };
    recompute();
    const id = setInterval(recompute, 2000);
    return () => clearInterval(id);
  }, [gexChain, showGex, gexFollows, gexTarget]);

  /* ---- draw/update the gamma-flip + call/put walls as labeled price lines ---- */
  useEffect(() => {
    const s = seriesRef.current;
    const L = gexLinesRef.current;
    const drop = (key) => { if (s && L[key]) { try { s.removePriceLine(L[key]); } catch (_) {} } L[key] = null; };
    // Only overlay lines on the chart when GEX is tracking the charted symbol;
    // an index's price levels are on a different scale and don't belong here.
    if (!showGex || !gex || !s || !gexFollows) { for (const k of ['flip', 'call', 'put']) drop(k); return undefined; }
    // update lines in place (no flicker) as the live re-compute nudges them
    const set = (key, price, color, title) => {
      if (price == null) { drop(key); return; }
      if (L[key]) { try { L[key].applyOptions({ price, title }); } catch (_) {} }
      else { try { L[key] = s.createPriceLine({ price, color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title }); } catch (_) {} }
    };
    set('flip', gex.gammaFlip, '#a855f7', `Γ flip ${gex.gammaFlip}`);
    set('call', gex.callWall, '#f97316', `Call wall ${gex.callWall}`);
    set('put', gex.putWall, '#14b8a6', `Put wall ${gex.putWall}`);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gex, showGex, gexFollows]);

  return (
    <div className={styles.chartRow} ref={areaRef} style={showGex ? {'--gex-w': gexW + 'px'} : undefined}>
      {showGex && gex && gex.profile && (
        <>
          <GexProfile
            profile={gex.profile}
            // Same rule as the level maths above: the chart's price only when GEX
            // follows the chart. With an index selected (the default, SPX) the
            // chart is a different instrument, and centring on its price left
            // the panel empty once the chart's bars loaded.
            spot={(gexFollows && lastBarRef.current && lastBarRef.current.close) || (gexChain && gexChain.spot)}
            callWall={gex.callWall}
            putWall={gex.putWall}
            gammaFlip={gex.gammaFlip}
            resetKey={`${gexTarget}|${gexExp}`}
          />
          <div className={styles.gexResizer} onMouseDown={startGexResize} onTouchStart={startGexResize} role="separator" aria-orientation="vertical" aria-label="Resize GEX panel" />
        </>
      )}
      <div className={styles.chartArea}>
      <div className={styles.chartToolbar}>
        {TIMEFRAMES.map((tf) => (
          <button
            key={tf.key}
            className={`${styles.tfBtn} ${tf.key === timeframe ? styles.tfBtnActive : ''}`}
            onClick={() => setTimeframe && setTimeframe(tf.key)}
            aria-pressed={tf.key === timeframe}
          >
            {tf.label}
          </button>
        ))}
        <button
          className={`${styles.tfBtn} ${styles.gexBtn} ${showGex ? styles.tfBtnActive : ''}`}
          onClick={() => setShowGex((v) => !v)}
          aria-pressed={showGex}
          disabled={!showGex && isCrypto(ticker) && gexFollows}
          title="Gamma exposure — dealer gamma-flip level and call/put walls"
          aria-label="Toggle gamma exposure (GEX)"
        >
          Γ GEX
        </button>
        <button
          className={`${styles.tfBtn} ${styles.gexBtn} ${showLevels ? styles.tfBtnActive : ''}`}
          onClick={() => setShowLevels((v) => !v)}
          aria-pressed={showLevels}
          title="SATS trade levels for the newest signal: entry, stop loss, TP1-TP3 (drawn only, never places orders)"
        >
          SL / TP
        </button>
        <button
          className={`${styles.tfBtn} ${styles.gexBtn} ${showSd ? styles.tfBtnActive : ''}`}
          onClick={toggleSd}
          aria-pressed={showSd}
          title="Supply and demand zones from the 15m, 1H, 4H and daily candles (only those above this chart's timeframe). Drawing only."
        >
          S/D
        </button>
        {!isCrypto(ticker) && (
          <button
            className={`${styles.tfBtn} ${styles.gexBtn} ${overlayOn ? styles.tfBtnActive : ''}`}
            onClick={toggleOverlay}
            aria-pressed={overlayOn}
            title="Trend overlay: closed bars only. An indicator, not advice."
          >
            {OVERLAY_LABEL}
          </button>
        )}
        {showGex && (
          <select
            className={`${styles.tfBtn} ${styles.gexSymSel}`}
            value={gexSym}
            onChange={(e) => setGexSym(e.target.value)}
            title="GEX instrument — index ETFs (SPY/QQQ/IWM/DIA) or follow the chart"
            aria-label="GEX instrument"
          >
            {GEX_INSTRUMENTS.map(([v, l]) => (
              <option key={v || 'chart'} value={v}>{l}</option>
            ))}
          </select>
        )}
        {showGex && [['day', 'Day'], ['week', '1W'], ['15d', '15D'], ['30d', '30D']].map(([v, l]) => (
          <button
            key={v}
            className={`${styles.tfBtn} ${styles.gexExpBtn} ${gexExp === v ? styles.tfBtnActive : ''}`}
            onClick={() => setGexExp(v)}
            aria-pressed={gexExp === v}
            title={`Gamma expiry window: ${l}`}
          >
            {l}
          </button>
        ))}
      </div>
      <button
        className={styles.fsBtn}
        onClick={toggleFs}
        title={isFs ? 'Exit full screen (Esc)' : 'Full-screen chart'}
        aria-label={isFs ? 'Exit full screen' : 'Full-screen chart'}
      >
        {isFs ? (
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />
          </svg>
        )}
      </button>
      {status === 'loading' && <ChartSkeleton />}
      {status === 'error' && (
        <div className={styles.chartMsg}>Could not load price data — retrying on the next tick.</div>
      )}
      {status === 'ok' && (
        <div
          ref={cdRef}
          className={styles.candleCountdown}
          style={{ top: cdTopRef.current }}
          title="Time until the current candle closes"
        >
          <span className={styles.cdDot} />
          <span ref={cdTextRef} />
        </div>
      )}
      {status === 'ok' && pos && pl && plY != null && (
        <div
          className={styles.posPill}
          style={{ top: plY }}
          title={`${pos.side === 'short' ? 'Short' : 'Long'} ${pos.qty} ${pos.symbol} @ ${fmtPrice(pos.avgEntry)}`}
        >
          <span className={styles.posMeta}>{pos.side === 'short' ? 'SHORT' : 'LONG'} {pos.qty}</span>
          <span className={pl.value >= 0 ? styles.up : styles.down}>
            {pl.value >= 0 ? '+' : '−'}${fmtPrice(Math.abs(pl.value))}
            {pl.pct != null && ` (${pl.value >= 0 ? '+' : '−'}${Math.abs(pl.pct).toFixed(2)}%)`}
          </span>
        </div>
      )}
      {status === 'ok' && overlayOn && overlayStatus && (
        <div className={`${styles.gexBadge} ${styles.overlayBadge} ${showGex ? styles.overlayBadgeLow : ''}`}>
          <span className={styles.gexBadgeSym}>{OVERLAY_LABEL}</span>
          {' '}
          <span className={overlayStatus.tone === 'up' ? styles.up : overlayStatus.tone === 'down' ? styles.down : ''}>{overlayStatus.text}</span>
        </div>
      )}
      {status === 'ok' && gammaNow && (
        <div
          className={`${styles.gexBadge} ${styles.gammaBadge}`}
          style={{ top: 40 + 26 * ((overlayOn && overlayStatus ? 1 : 0) + (showGex ? 1 : 0)) }}
          title={gammaNow.note
            ? 'MU has a gamma reading only on days some of its options expire.'
            : `Dealer gamma on ${ticker} options expiring today, ranked against past readings of this half hour (${gammaNow.pct} of 100). `
              + 'In the indicator-lab tests (SPY 2024-26, MU expiry days), high gamma meant the next 30 minutes moved about half as much as low gamma. '
              + 'It does not say up or down. Information only, not advice.'}
        >
          {gammaNow.note || (
            <>
              <span className={styles.gexBadgeSym}>GAMMA {gammaNow.level}</span>
              {` · ${gammaNow.pct} of 100 · ${gammaNow.level === 'HIGH' ? 'calmer' : gammaNow.level === 'LOW' ? 'bigger moves' : 'normal'} next 30 min`}
            </>
          )}
        </div>
      )}
      {status === 'ok' && showGex && (
        <div className={styles.gexBadge}>
          {gex ? (
            <>
              <span className={styles.gexBadgeSym}>{gexTarget}</span>
              {' '}
              <span className={gex.regime === 'positive' ? styles.up : styles.down}>
                γ {gex.regime || '—'}
              </span>
              {' · '}{gexExp === 'day' ? '0DTE' : gexExp}
              {gex.gammaFlip != null && <> · flip {gex.gammaFlip}</>}
              {(gex.putWall != null || gex.callWall != null) && <> · walls {gex.putWall ?? '—'}/{gex.callWall ?? '—'}</>}
            </>
          ) : (gexFollows && isCrypto(ticker) ? 'γ: n/a for crypto'
            : gexErr ? `γ: no options data for ${gexTarget}`
              : gexChain && gexChain.sym === gexTarget && !hasImpliedVols(gexChain.rows)
                ? `γ: ${gexTarget} implied vols not in the delayed options feed yet (common just after the open), retrying every 5 min`
                : 'γ: loading…')}
        </div>
      )}
      <TradeLevels seriesRef={seriesRef} lastBarRef={lastBarRef} trade={overlayOn && showLevels ? trade : null} ticker={ticker} tfSec={cryptoGran(timeframe)} />
      <SupplyDemand seriesRef={seriesRef} ticker={ticker} tfSec={cryptoGran(timeframe)} on={showSd} />
      <NoiseArea seriesRef={seriesRef} ticker={ticker} tfSec={cryptoGran(timeframe)} on={!isCrypto(ticker)} />
      <SignalNotes overlayRef={overlayRef} marks={marks.list} on={overlayOn && ticker === 'MU' && timeframe === '5Min' && marks.of === 'MU|5Min'} />
      <div ref={wrapRef} className={styles.chartWrap} />
      </div>
    </div>
  );
}

// Re-render only when the chart's own inputs change, not whenever the Terminal page updates.
export default React.memo(Chart);
