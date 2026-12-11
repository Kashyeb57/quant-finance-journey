import React, {useState} from 'react';
import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import PageHeader from '@site/src/components/PageHeader';
import {TESTS, PAIRS, YEARLY, NOISE} from '@site/src/components/IndicatorLab/data';
import styles from './indicator-lab.module.css';

const REPO = 'https://github.com/Kashyeb57/indicator-lab';
const BUILD = 'var(--viz-s1)'; // build years 2019-2023
const TEST = 'var(--viz-s3)'; // test years 2024 on
const sign = (v, d = 3) => `${v > 0 ? '+' : ''}${v.toFixed(d)}`;
const usd = v => `${v < 0 ? '-' : '+'}$${Math.abs(v).toFixed(2)}`;
const LABEL = {pass: 'PASS', fail: 'FAIL', noedge: 'NO EDGE', mixed: 'MIXED', check: 'CHECK'};

// Tooltip for SVG marks: position in % of the figure, shown on hover and keyboard focus.
function useTip() {
  const [tip, setTip] = useState(null);
  const bind = (x, y, w, h, lines) => {
    const show = () => setTip({left: (x / w) * 100, top: (y / h) * 100, lines});
    return {tabIndex: 0, onMouseEnter: show, onFocus: show, onMouseLeave: () => setTip(null), onBlur: () => setTip(null),
      'aria-label': lines.join(', ')};
  };
  const el = tip && <div className={styles.tip} style={{left: `${tip.left}%`, top: `${tip.top}%`}} role="status">
    {tip.lines.map((l, i) => i ? <span key={i}>{l}</span> : <strong key={i}>{l}</strong>)}
  </div>;
  return [bind, el];
}

function Legend({items}) {
  return <div className={styles.legend}>{items.map(([label, color]) => <span key={label}><i style={{background: color}} />{label}</span>)}</div>;
}

function Timeline() {
  const x = y => 20 + (y - 2019) * 80; // 2019..2027 -> 20..660
  const nov26 = x(2026 + 10 / 12);
  return <figure className={styles.figure}>
    <svg viewBox="0 0 680 120" role="img" aria-label="Timeline: build years 2019 to 2023, test years January 2024 to November 2026, forward test from November 10, 2026 with a single read about February 2027.">
      <rect x={x(2019)} y="34" width={x(2024) - x(2019) - 2} height="26" rx="4" fill={BUILD} />
      <rect x={x(2024)} y="34" width={nov26 - x(2024) - 2} height="26" rx="4" fill={TEST} />
      <rect x={nov26} y="34" width={x(2027 + 2 / 12) - nov26} height="26" rx="4" fill="none" stroke="var(--tx-muted)" strokeDasharray="4 3" />
      <text x={x(2019) + 8} y="51" className={styles.barText}>Build years: design and tune</text>
      <text x={x(2024) + 8} y="51" className={styles.barText}>Test years: run once</text>
      <text x={nov26 + 4} y="26" className={styles.axis}>Forward</text>
      {[2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027].map(y => <text key={y} x={x(y)} y="80" className={styles.axis}>{y}</text>)}
      <text x={x(2019)} y="104" className={styles.axis}>Each test-year run: pass rule written in the log first, then run once</text>
    </svg>
  </figure>;
}

function Dumbbell() {
  const [metric, setMetric] = useState('r');
  const [bind, tip] = useTip();
  const W = 680, rowH = 34, top = 30, left = 300, right = 650, H = top + PAIRS.length * rowH + 30;
  const vals = PAIRS.flatMap(p => p[metric]);
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const sx = v => left + (v - lo) / (hi - lo) * (right - left);
  const fmt = metric === 'r' ? v => `${sign(v)} R` : usd;
  const ticks = metric === 'r' ? [0, 0.1, 0.2, 0.3, 0.4, 0.5] : [-40, -30, -20, -10, 0];
  return <figure className={styles.figure}>
    <div className={styles.toggle} role="group" aria-label="Measure">
      <button type="button" aria-pressed={metric === 'r'} onClick={() => setMetric('r')}>Price edge (R per trade)</button>
      <button type="button" aria-pressed={metric === 'opt'} onClick={() => setMetric('opt')}>Options ($ per contract per trade)</button>
    </div>
    <Legend items={[['Build years 2019 to 2023', BUILD], ['Test years 2024 to 2026', TEST]]} />
    <div className={styles.plot}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Each rule's ${metric === 'r' ? 'price edge' : 'option result'} in build years and test years. Hover a dot for details; every number is also in the table below.`}>
        {ticks.map(t => <g key={t}>
          <line x1={sx(t)} x2={sx(t)} y1={top - 8} y2={H - 26} stroke={t === 0 ? 'var(--tx-muted)' : 'var(--line-strong)'} />
          <text x={sx(t)} y={H - 8} textAnchor="middle" className={styles.axis}>{metric === 'r' ? t.toFixed(1) : `$${t}`}</text>
        </g>)}
        {PAIRS.map((p, i) => {
          const y = top + i * rowH + rowH / 2;
          const [a, b] = p[metric];
          return <g key={p.name}>
            <text x={left - 14} y={y + 4} textAnchor="end" className={styles.rowLabel}>{p.name}</text>
            <line x1={sx(a)} x2={sx(b)} y1={y} y2={y} stroke="var(--tx-faint)" strokeWidth="2" />
            <circle cx={sx(a)} cy={y} r="6" fill={BUILD} stroke="var(--surface)" strokeWidth="2"
              {...bind(sx(a), y, W, H, [p.name, `Build years: ${fmt(a)}`, `${p.n[0].toLocaleString()} trades`])} />
            <circle cx={sx(b)} cy={y} r="6" fill={TEST} stroke="var(--surface)" strokeWidth="2"
              {...bind(sx(b), y, W, H, [p.name, `Test years: ${fmt(b)}`, `${p.n[1].toLocaleString()} trades`])} />
          </g>;
        })}
      </svg>
      {tip}
    </div>
    <p className={styles.caption}>{metric === 'r'
      ? 'Every rule did worse in the test years than in the build years, and most kept only a sliver of price edge (1 R = one 3-minute ATR).'
      : 'Left of $0 is a loss. In the test years every rule lost money with options once spread and commission were charged.'}</p>
  </figure>;
}

function YearPanel({panel}) {
  const [bind, tip] = useTip();
  const W = 340, H = 170, base = 20, bottom = 140, bw = 26;
  const vals = panel.rows.map(r => r[2]);
  const lo = Math.min(0, ...vals), hi = Math.max(0, panel.top || 0, ...vals);
  const sy = v => bottom - (v - lo) / (hi - lo) * (bottom - base);
  return <figure className={styles.panel}>
    <figcaption>{panel.title}</figcaption>
    <div className={styles.plot}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${panel.title}: average R per trade by year. ${panel.rows.map(r => `${r[0]} ${sign(r[2])}`).join(', ')}.`}>
        <line x1="54" x2={W - 4} y1={sy(0)} y2={sy(0)} stroke="var(--tx-muted)" />
        {panel.rows.map(([year, n, r, win, opt], i) => {
          const x = 58 + i * 35, y0 = sy(0), y1 = sy(r), test = year >= 2024;
          return <g key={year}>
            <rect x={x} y={Math.min(y0, y1)} width={bw} height={Math.max(2, Math.abs(y1 - y0))} rx="3" fill={test ? TEST : BUILD}
              {...bind(x + bw / 2, Math.min(y0, y1), W, H, [`${year} (${test ? 'test' : 'build'} year)`, `${sign(r)} R per trade`, `${win.toFixed(1)}% winners`, `options ${usd(opt)}`, `${n} trades`])} />
            <text x={x + bw / 2} y={H - 10} textAnchor="middle" className={styles.axis}>{String(year).slice(2)}</text>
          </g>;
        })}
        <text x="0" y={sy(hi) + 4} className={styles.axis}>{sign(hi, 2)}</text>
        <text x="0" y={sy(0) + 4} className={styles.axis}>0 R</text>
        {sy(lo) - sy(0) > 14 && <text x="0" y={sy(lo) + 4} className={styles.axis}>{sign(lo, 2)}</text>}
      </svg>
      {tip}
    </div>
    <p className={styles.caption}>{panel.note}</p>
  </figure>;
}

function NoisePanel() {
  const [bind, tip] = useTip();
  const W = 340, H = 170, sy = v => 80 - v * 5;
  return <figure className={styles.panel}>
    <figcaption>Noise-area momentum, test years only</figcaption>
    <div className={styles.plot}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Noise-area momentum return per test year, shares: ${NOISE.map(s => `${s.sym} ${s.ret.join(', ')} percent`).join('; ')}.`}>
        <line x1="54" x2={W - 4} y1={sy(0)} y2={sy(0)} stroke="var(--tx-muted)" />
        {NOISE.map((s, g) => s.ret.map((v, i) => {
          const x = 62 + g * 92 + i * 26, y1 = sy(v);
          return <rect key={s.sym + i} x={x} y={Math.min(sy(0), y1)} width="22" height={Math.max(2, Math.abs(y1 - sy(0)))} rx="3" fill={TEST}
            {...bind(x + 11, Math.min(sy(0), y1), W, H, [`${s.sym} ${2024 + i}`, `${v > 0 ? '+' : ''}${v.toFixed(1)}% return`])} />;
        }))}
        {NOISE.map((s, g) => <text key={s.sym} x={62 + g * 92 + 37} y={H - 10} textAnchor="middle" className={styles.axis}>{s.sym}</text>)}
        <text x="0" y={sy(10) + 4} className={styles.axis}>+10%</text>
        <text x="0" y={sy(0) + 4} className={styles.axis}>0%</text>
        <text x="0" y={sy(-10) + 4} className={styles.axis}>-10%</text>
      </svg>
      {tip}
    </div>
    <p className={styles.caption}>Bars: 2024 (May to Dec), 2025, 2026 (to Oct), compounded. Only QQQ passed (Sharpe 1.26).</p>
  </figure>;
}

function TestLog() {
  const [filter, setFilter] = useState('all');
  const FILTERS = [['all', 'All'], ['holdout', 'Reached the test years'], ['pass', 'Passed'], ['noedge', 'Stopped in build years']];
  const rows = TESTS.filter(t => filter === 'all' || (filter === 'holdout' ? !!t.test : t.verdict === filter));
  return <>
    <div className={styles.toggle} role="group" aria-label="Filter tests">
      {FILTERS.map(([k, label]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>)}
      <span className={styles.count}>{rows.length} of {TESTS.length}</span>
    </div>
    <div className={styles.tableWrap}>
      <table>
        <thead><tr><th>Date</th><th>Test</th><th>Build years 2019 to 2023</th><th>Test years 2024 on</th><th>Verdict</th></tr></thead>
        <tbody>{rows.map(t => <tr key={t.name}>
          <td className={styles.mono}>{t.date}</td>
          <td><span className={styles.family}>{t.family}{t.pre ? ' · pre-registered' : ''}</span>{t.name}</td>
          <td>{t.dev || '—'}</td>
          <td>{t.test || <span className={styles.muted}>Not run</span>}</td>
          <td><span className={styles[t.verdict]}>{LABEL[t.verdict]}</span></td>
        </tr>)}</tbody>
      </table>
    </div>
  </>;
}

export default function IndicatorLab() {
  const holdouts = TESTS.filter(t => t.test && t.verdict !== 'check').length;
  const passes = TESTS.filter(t => t.verdict === 'pass').length;
  return <Layout title="Indicator Lab" description="Indicator Lab: 38 tests of 3-minute trading signals on SPY, QQQ, IWM, MU and AMD, built on 2019 to 2023 and tested once on 2024 to 2026, with option costs.">
    <PageHeader eyebrow="Research · Nov 2026 to now" title="Indicator Lab"
      subtitle="Do the 3-minute chart signals I was watching survive honest testing once option costs are charged? I built every rule on 2019 to 2023, wrote the pass rule down, then ran it once on 2024 to 2026.">
      <div className={styles.links}><a href={REPO} target="_blank" rel="noreferrer">Source on GitHub ↗</a><Link to="/projects#indicator-lab">Project summary →</Link></div>
    </PageHeader>
    <main className={`container ${styles.main}`}>
      <dl className={styles.stats}>
        <div><dt>Tests run</dt><dd>{TESTS.length}</dd></div>
        <div><dt>Signals in the ML study</dt><dd>134,381</dd></div>
        <div><dt>Hit rate vs break-even</dt><dd>34% <small>vs 40%</small></dd></div>
        <div><dt>Test-year runs that passed</dt><dd>{passes} <small>of {holdouts}</small></dd></div>
      </dl>
      <p className={styles.lead}>Short answer: no signal I tested makes money with options. Two rules passed their test-year check on price
        (noise-area momentum on QQQ shares, and the opening continuation), but none paid for option spreads and time decay.</p>

      <section className={styles.section}>
        <h2>The chart I was testing</h2>
        <figure className={styles.shot}>
          <img src={useBaseUrl('/img/indicator-lab/mu-3m-sats-supersmoother.jpg')} width="1600" height="1101" loading="lazy"
            alt="Micron 3-minute chart in the Indicator Lab app: candles with a red and green trend line, BUY and SELL triangles, grey dots for skipped signals, and a blue SuperSmoother oscillator with yellow slope-turn lines in the lower pane." />
        </figure>
        <ul className={styles.keys}>
          <li><b>Red and green line</b> SATS trend (Self-Aware Trend System by WillyAlgoTrader, ported to Python and matched to TradingView)</li>
          <li><b>BUY / SELL triangles</b> a SATS flip kept because the SuperSmoother turned the same way on that bar or the one before</li>
          <li><b>Grey dots</b> a SATS flip the filter skipped; if it was against the open position, the signal goes flat</li>
          <li><b>BUY day / SELL day</b> the day-start rule: yesterday's trend confirmed by the first candles of the session</li>
          <li><b>Lower pane</b> SuperSmoother 12/26 oscillator; thin yellow lines mark its slope turns</li>
        </ul>
        <p className={styles.muted}>MU, 3-minute candles, Dec 9 to 10, 2026, from my local app (FastAPI + lightweight-charts). Signals only; it places no orders.</p>
      </section>

      <section className={styles.section}>
        <h2>How every test worked</h2>
        <Timeline />
        <ul className={styles.rules}>
          <li><b>Hit</b> = price moves 1.5 ATR in my favour before 1 ATR against, within 30 minutes. Random entries hit 34%; options need about 40%.</li>
          <li><b>R</b> = result per trade in units of that 1 ATR stop. +0.035 R is a few cents a share.</li>
          <li><b>Options</b> = $ per contract per trade after spread and commission (0DTE for SPY, QQQ, IWM; weekly for MU, AMD); later checked against real option prices.</li>
          <li>No look-ahead: a signal on a bar's close fills at the next 1-minute open.</li>
        </ul>
      </section>

      <section className={styles.section}>
        <h2>Build years vs test years</h2>
        <p className={styles.muted}>The 8 rules with a number in both periods. Hover or tab to a dot for the trade count.</p>
        <Dumbbell />
      </section>

      <section className={styles.section}>
        <h2>Year by year</h2>
        <p className={styles.muted}>Average R per trade each year. Blue = build years, amber = test years. Hover a bar for winners, option result and trade count.</p>
        <div className={styles.panels}>
          {YEARLY.map(p => <YearPanel key={p.key} panel={p} />)}
          <NoisePanel />
        </div>
      </section>

      <section className={styles.section}>
        <h2>Every test, in order</h2>
        <p className={styles.muted}>All {TESTS.length}, including the dead ends. Full write-ups, pre-registrations and a data-exposure log are in <a href={`${REPO}/blob/main/PROGRESS.md`} target="_blank" rel="noreferrer">PROGRESS.md</a>. I used AI coding assistants for much of the code.</p>
        <TestLog />
      </section>

      <section className={styles.section}>
        <h2>What is still running</h2>
        <p>Three frozen rules (the chart scalp, the day start, the opening continuation) were pre-registered on Nov 9, 2026, to be judged only
          on sessions from Nov 10 on, with real option prices. The pass rule is read once, at the 60th session (about February 2027).</p>
      </section>
    </main>
  </Layout>;
}
