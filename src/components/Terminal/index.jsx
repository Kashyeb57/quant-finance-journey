import React, { useCallback, useEffect, useRef, useState } from 'react';
import BrowserOnly from '@docusaurus/BrowserOnly';
import { SECTIONS } from './tickers';
import { ChartSkeleton, NewsSkeleton, PortfolioSkeletonBody, PriceSkeleton } from './Skeletons';
import Board from './Board';
import useBoardLayout from './useBoardLayout';
import { neededData } from './boardTiles';
import useDeskData from '../Desk/useDeskData';
import useOptionChain from '../Desk/useOptionChain';
import useLiveOptions from '../Desk/useLiveOptions';
import LiveChainStrip from '../Desk/LiveChainStrip';
import styles from './styles.module.css';

/*
 * Market Terminal.
 * One "deck" panel holds two sections side by side — the live price chart and
 * the live RSS news feed — joined by a divider. Each section can be collapsed
 * to a slim rail (the chart stays mounted, so collapsing doesn't reload it) and
 * the other section expands to fill; at least one stays open.
 *
 * The deck is the first row of one connected board (./Board): option chain,
 * expected move, IV surface, OI depth, P&L, SATS, regime and account tiles sit
 * side by side below it, then the paper portfolio and the paper bot. Every tile collapses and
 * moves; the layout is remembered in this browser.
 *
 * Tickers are grouped into sectors (mirrors the Robinhood watchlists +
 * the space / neocloud themes). Pick a sector tab → its symbols appear;
 * pick a symbol → every section follows it. Every symbol supports every
 * timeframe offered by the chart (1m · 3m · 5m · 15m · 1H · 1D).
 *
 * Layouts: 1 = one chart (5m by default); 2 = two charts of the same symbol
 * side by side (5m and 3m by default, each with its own timeframe buttons);
 * 3 = three charts in a row: 5m, 3m, and a 3m chart with Joyeb's TradingView
 * indicators (tvStudies.mjs) plus SATS.
 */

const tickerLabel = (t) => (t === 'BTC-USD' ? '₿ BTC' : t);
const sectionOf = (t) => (SECTIONS.find((s) => s.tickers.includes(t)) || SECTIONS[0]).name;

export default function Terminal() {
  const [ticker, setTickerState] = useState('MU');
  const [exp, setExp] = useState(''); // option expiry, '' = the front one
  const setTicker = (t) => {
    setTickerState(t);
    setExp(''); // another stock's expiry dates may not exist
  };
  const [section, setSection] = useState(() => sectionOf('MU'));
  const [timeframe, setTimeframe] = useState('5Min');
  const [timeframe2, setTimeframe2] = useState('3Min'); // the second chart in layouts 2 and 3
  const [timeframe3, setTimeframe3] = useState('3Min'); // the indicator chart in layout 3
  const [charts, setCharts] = useState(1); // layout: 1, 2 or 3 charts in a row (the third has his TradingView indicators)
  const [source, setSource] = useState(null);
  const onChartStatus = useCallback((s) => setSource(s.source), []); // stable, so the memoized chart is not re-rendered
  const [chartOpen, setChartOpen] = useState(true);
  const [newsOpen, setNewsOpen] = useState(true);
  // Several charts need the width, so layouts 2 and 3 fold the news away (one click reopens it).
  const pickLayout = (n) => {
    setCharts(n);
    setChartOpen(true);
    setNewsOpen(n === 1);
  };
  const deckRef = useRef(null); // fullscreen target — the whole deck (chart + news)
  const [split, setSplit] = useState(0.62); // chart's share of the width (0–1)
  const draggingRef = useRef(false);

  // Board layout (rows of tiles, collapsed ones) and the data behind the
  // tiles; each feed only polls while a tile that shows it is open.
  const live = useLiveOptions(); // null unless the owner's PC bridge is running
  const layout = useBoardLayout(!!live);
  const need = neededData(layout.isOpen);
  const d = useDeskData(ticker, { risk: !!need.risk, vol: !!need.vol, market: !!need.market });
  const oc = useOptionChain(ticker, exp, !!need.options);

  // Keep at least one section open — you can't collapse the last one.
  const toggleChart = () => { if (chartOpen && !newsOpen) return; setChartOpen(!chartOpen); };
  const toggleNews = () => { if (newsOpen && !chartOpen) return; setNewsOpen(!newsOpen); };

  // Drag the divider to resize chart vs news. Works in fullscreen too, since the
  // deck is the same element. Listeners live on window so the drag keeps
  // tracking even when the cursor moves over the chart or news.
  const startResize = (e) => {
    draggingRef.current = true;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    if (e.cancelable) e.preventDefault();
  };
  useEffect(() => {
    const onMove = (e) => {
      if (!draggingRef.current || !deckRef.current) return;
      if (e.cancelable) e.preventDefault();
      const rect = deckRef.current.getBoundingClientRect();
      const cx = e.touches && e.touches.length ? e.touches[0].clientX : e.clientX;
      setSplit(Math.max(0.2, Math.min(0.82, (cx - rect.left) / rect.width)));
    };
    const onUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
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

  const active = SECTIONS.find((s) => s.name === section) || SECTIONS[0];

  return (
    <div className={styles.wrap}>
      <div className={styles.sectionBar}>
        {SECTIONS.map((s) => (
          <button
            key={s.name}
            className={`${styles.sectionBtn} ${s.name === section ? styles.sectionBtnActive : ''}`}
            onClick={() => setSection(s.name)}
          >
            {s.name}
            <span className={styles.sectionCount}>{s.tickers.length}</span>
          </button>
        ))}
      </div>

      <div className={styles.tickerBar}>
        <span className={styles.tickerLabel}>{active.name}:</span>
        {active.tickers.map((t) => (
          <button
            key={t}
            className={`${styles.tickerBtn} ${t === ticker ? styles.tickerBtnActive : ''}`}
            onClick={() => setTicker(t)}
          >
            {tickerLabel(t)}
          </button>
        ))}
        <span className={styles.layoutPick} role="group" aria-label="Chart layout">
          {[[1, 'One chart (5m)'], [2, 'Two charts side by side (5m and 3m)'], [3, 'Three charts (5m, 3m, and 3m with TradingView indicators)']].map(([n, label]) => (
            <button
              key={n}
              type="button"
              className={`${styles.tickerBtn} ${styles.layoutBtn} ${charts === n ? styles.tickerBtnActive : ''}`}
              onClick={() => pickLayout(n)}
              aria-pressed={charts === n}
              aria-label={label}
              title={label}
            >
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
                <rect x="2.5" y="2.5" width="15" height="15" rx="2.5" />
                {n === 2 && <line x1="10" y1="2.5" x2="10" y2="17.5" />}
                {n === 3 && <><line x1="7.5" y1="2.5" x2="7.5" y2="17.5" /><line x1="12.5" y1="2.5" x2="12.5" y2="17.5" /></>}
              </svg>
            </button>
          ))}
        </span>
      </div>

      <Board
        layout={layout}
        ctx={{ d, oc, ticker, exp, setExp, live }}
        full={{
          chart: {
            title: 'Chart & news',
            render: () => (
              <div className={styles.deck} ref={deckRef} style={chartOpen && newsOpen ? {'--chart-flex': split, '--news-flex': 1 - split} : undefined}>
                <section className={`${styles.deckSection} ${styles.chartSection} ${chartOpen ? '' : styles.collapsed}`}>
                  <button type="button" className={styles.deckHead} onClick={toggleChart} aria-expanded={chartOpen} title={chartOpen ? 'Collapse chart' : 'Expand chart'}>
                    <span className={styles.deckTitle}>Chart</span>
                    <span className={styles.collapseIcon} aria-hidden="true">{chartOpen ? '−' : '+'}</span>
                  </button>
                  <div className={styles.deckBody}>
                    <BrowserOnly fallback={<PriceSkeleton />}>
                      {() => {
                        const PriceHeader = require('./PriceHeader').default;
                        return <PriceHeader ticker={ticker} />;
                      }}
                    </BrowserOnly>
                    <BrowserOnly fallback={<div className={styles.chartArea}><ChartSkeleton /></div>}>
                      {() => {
                        const Chart = require('./Chart').default;
                        // Same wrapper in every layout, so switching never remounts the charts already shown.
                        return (
                          <div className={styles.chartPair}>
                            <Chart ticker={ticker} timeframe={timeframe} setTimeframe={setTimeframe} onStatus={onChartStatus} fsTargetRef={deckRef} gamma />
                            {charts >= 2 && <Chart ticker={ticker} timeframe={timeframe2} setTimeframe={setTimeframe2} fsTargetRef={deckRef} />}
                            {charts === 3 && <Chart ticker={ticker} timeframe={timeframe3} setTimeframe={setTimeframe3} fsTargetRef={deckRef} studies />}
                          </div>
                        );
                      }}
                    </BrowserOnly>
                    {live && <div className={styles.fsChain}><LiveChainStrip snap={live} /></div>}
                    <div className={styles.fsChain}>
                      <BrowserOnly>{() => { const { FsOptions } = require('./PaperBot'); return <FsOptions />; }}</BrowserOnly>
                    </div>
                  </div>
                  <button type="button" className={styles.rail} onClick={toggleChart} aria-label="Expand chart">
                    <span className={styles.railChevron} aria-hidden="true">›</span>
                    <span className={styles.railTitle}>Chart</span>
                  </button>
                </section>

                {chartOpen && newsOpen && (
                  <div
                    className={styles.resizer}
                    onMouseDown={startResize}
                    onTouchStart={startResize}
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Drag to resize chart and news"
                  />
                )}

                <section className={`${styles.deckSection} ${styles.newsSection} ${newsOpen ? '' : styles.collapsed}`}>
                  <button type="button" className={styles.deckHead} onClick={toggleNews} aria-expanded={newsOpen} title={newsOpen ? 'Collapse news' : 'Expand news'}>
                    <span className={styles.deckTitle}>Market News <span className={styles.liveTag}>LIVE</span></span>
                    <span className={styles.collapseIcon} aria-hidden="true">{newsOpen ? '−' : '+'}</span>
                  </button>
                  <div className={styles.deckBody}>
                    <BrowserOnly fallback={<NewsSkeleton />}>
                      {() => {
                        const News = require('./News').default;
                        return <News ticker={ticker} />;
                      }}
                    </BrowserOnly>
                  </div>
                  <button type="button" className={styles.rail} onClick={toggleNews} aria-label="Expand news">
                    <span className={styles.railChevron} aria-hidden="true">‹</span>
                    <span className={styles.railTitle}>News</span>
                  </button>
                </section>
              </div>
            ),
          },
          portfolio: {
            title: 'Paper portfolio',
            render: () => (
              <BrowserOnly fallback={<div className={styles.portfolio}><PortfolioSkeletonBody /></div>}>
                {() => {
                  const Portfolio = require('./Portfolio').default;
                  return <Portfolio />;
                }}
              </BrowserOnly>
            ),
          },
          bot: {
            title: 'Paper bot',
            render: () => (
              <BrowserOnly fallback={<div className={styles.portfolio}><PortfolioSkeletonBody /></div>}>
                {() => {
                  const PaperBot = require('./PaperBot').default;
                  return <PaperBot />;
                }}
              </BrowserOnly>
            ),
          },
        }}
      />

      <p className={styles.note}>
        Symbols are grouped by sector — pick a sector, then a symbol; every
        symbol supports all timeframes. Live candles refresh automatically while
        this tab is open; the news feed merges fresh headlines from ~22 RSS
        sources. Chart times are shown in Central Time (CT). Options data is
        Alpaca&apos;s free indicative feed (delayed, not official exchange quotes). Collapse any section or move
        it with the arrows; this browser remembers your layout
        (<button type="button" className={styles.resetLayout} onClick={layout.reset}>reset layout</button>).
        {source === 'fallback' && ' Prices are currently coming from the public fallback source.'}
      </p>
    </div>
  );
}
