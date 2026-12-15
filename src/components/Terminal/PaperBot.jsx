import React, { useEffect, useRef, useState } from 'react';
import { fmtPrice, fmtSignedMoney, fmtClockCT, fmtDateCT } from '../../lib/format';
import { getBot, getBotTrades, setBotControl } from '../../lib/bot';
import usePolling from '../../lib/usePolling';
import { gammaLevel } from './gamma.mjs';
import { contract } from './occ.mjs';
import { PortfolioSkeletonBody } from './Skeletons';
import styles from './styles.module.css';

/*
 * Paper bot panel. The bot (indicator-lab paperbot) runs on the owner's Azure VM, trades the chart rule
 * in a separate $100k Alpaca PAPER account and posts a report here every minute (/_m/bot). This panel
 * shows that report and holds the owner's on/off switch per sleeve. It never places orders itself.
 */

const POLL_MS = 15000;
const SLEEVES = [
  { id: 'stock', name: 'Stock', what: 'SPY + MU, 1 share a trade, 8:30 AM-2:55 PM CT' },
  { id: 'spy_opt', name: 'SPY options', what: '1 at-the-money same-day call / put a trade, take profit +$150, 8:35 AM-2:20 PM CT' },
  { id: 'mu_opt', name: 'MU options', what: '1 at-the-money nearest-expiry call / put a trade, take profit +$300, 8:35 AM-2:20 PM CT' },
];
const SLEEVE_NAME = Object.fromEntries(SLEEVES.map((s) => [s.id, s.name]));

const money = (v) => (v == null || Number.isNaN(v) ? '—' : `$${fmtPrice(v)}`);
const dir = (v) => (v == null ? '' : v >= 0 ? styles.up : styles.down);
const side = (s) => (s > 0 ? 'Long' : 'Short');
// The bot only ever buys options (a call on a long signal, a put on a short one); stock is long or short.
const sideOf = (t) => (contract(t.asset) ? 'Buy' : side(t.side));
const name = (asset) => contract(asset)?.label || asset;
const clock = (iso) => (iso ? fmtClockCT(iso, { withSeconds: false }) : '—');

function Gamma({ sym, musd, at }) {
  if (musd == null) return '—';
  const g = gammaLevel(sym, musd, Date.parse(at));
  return g ? `${g.level} · ${g.pct}/100` : `${musd}M`;
}

// Closed trades of one sleeve, newest first.
function Trades({ title, list }) {
  return (
    <div className={`${styles.pfTableWrap} ${styles.botAll}`}>
      <table className={styles.pfTable}>
        <thead>
          <tr><th>{title} ({list.length})</th><th>Closed</th><th>Sleeve</th><th>Asset</th><th>Side</th>
            <th className={styles.pfNum}>Qty</th><th className={styles.pfNum}>Entry</th><th className={styles.pfNum}>Exit</th>
            <th className={styles.pfNum}>P/L</th></tr>
        </thead>
        <tbody>
          {list.length === 0 && <tr><td colSpan={9}>None yet. Each trade is listed here once it closes.</td></tr>}
          {list.map((t) => (
            <tr key={`${t.asset}-${t.open}`}>
              <td>{fmtDateCT(t.open, { withTime: true })}</td>
              <td>{clock(t.close)}</td>
              <td>{SLEEVE_NAME[t.sleeve] || t.sleeve}</td>
              <td className={styles.pfSym}>{name(t.asset)}</td>
              <td>{sideOf(t)}</td>
              <td className={styles.pfNum}>{t.qty}</td>
              <td className={styles.pfNum}>{money(t.entry)}</td>
              <td className={styles.pfNum}>{money(t.exit)}</td>
              <td className={`${styles.pfNum} ${dir(t.pnl)}`}>{fmtSignedMoney(t.pnl)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Under the charts in full screen only: the bot's open OPTION trades (stock left out on purpose), with a show/hide
// button. It fetches only while its chart deck is the full-screen element and the list is shown.
export function FsOptions() {
  const ref = useRef(null);
  const [fs, setFs] = useState(false);
  const [show, setShow] = useState(true);
  const [r, setR] = useState(null);
  useEffect(() => {
    const on = () => setFs(!!(document.fullscreenElement && ref.current && document.fullscreenElement.contains(ref.current)));
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  usePolling(async ({ signal, cancelled }) => {
    const d = await getBot({ signal });
    if (!cancelled()) setR(d.report);
  }, POLL_MS, [], { enabled: fs && show });
  const pos = Object.fromEntries(((r && r.positions) || []).map((p) => [p.asset, p]));
  const open = ((r && r.open) || []).filter((t) => !t.key.startsWith('stock:'));
  return (
    <div ref={ref} className={styles.fsBot}>
      <button type="button" className={styles.botBtn} onClick={() => setShow((v) => !v)} aria-expanded={show}>
        {show ? 'Hide' : 'Show'} bot option positions{r && show ? ` (${open.length})` : ''}
      </button>
      {show && open.length === 0 && <span className={styles.pfSub}>{r ? 'No open option trades.' : 'Loading…'}</span>}
      {show && open.length > 0 && (
        <table className={styles.pfTable}>
          <thead>
            <tr><th>Option</th><th>Side</th><th className={styles.pfNum}>Qty</th><th className={styles.pfNum}>Entry</th>
              <th className={styles.pfNum}>Last</th><th className={styles.pfNum}>P/L</th><th className={styles.pfNum}>Stop</th><th>Exits by</th></tr>
          </thead>
          <tbody>
            {open.map((t) => {
              const p = pos[t.asset];
              return (
                <tr key={t.key}>
                  <td className={styles.pfSym}>{name(t.asset)}</td>
                  <td>Buy</td>
                  <td className={styles.pfNum}>{t.qty}</td>
                  <td className={styles.pfNum}>{p ? money(p.avg) : 'filling'}</td>
                  <td className={styles.pfNum}>{p ? money(p.price) : '—'}</td>
                  <td className={`${styles.pfNum} ${dir(p && p.upl)}`}>{p ? fmtSignedMoney(p.upl) : '—'}</td>
                  <td className={styles.pfNum}>{t.key.split(':')[1]} {fmtPrice(t.stop)}</td>
                  <td>{clock(t.due)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default function PaperBot() {
  const [state, setState] = useState({ status: 'loading' });
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [all, setAll] = useState(null);

  const load = async (signal) => {
    const d = await getBot({ signal });
    setState({ status: 'ok', data: d });
  };
  usePolling(async ({ signal, cancelled }) => {
    try {
      const d = await getBot({ signal });
      if (!cancelled()) setState({ status: 'ok', data: d });
    } catch (_) {
      if (!cancelled()) setState((s) => (s.status === 'ok' ? s : { status: 'idle' }));
    }
  }, POLL_MS);

  async function flip(id, on) {
    setBusy(true);
    setNotice('');
    try {
      await setBotControl({ [id]: on }, token);
      setNotice(on
        ? `${SLEEVE_NAME[id]} is ON. The bot takes the next chart signal (it checks every minute).`
        : `${SLEEVE_NAME[id]} is OFF. No new trades; an open trade still exits by its stop or time.`);
      await load();
    } catch (e) {
      setNotice(e && e.status === 401 ? 'Wrong owner passphrase.' : 'The switch did not save. Try again.');
    }
    setBusy(false);
  }

  const d = state.status === 'ok' ? state.data : null;
  const r = d && d.report;
  // The full trade list (/_m/bot/trades) reloads only when a new trade closes; the report alone has the newest 60.
  const newest = r && r.trades && r.trades[0] ? `${r.trades[0].asset}|${r.trades[0].close}` : '';
  useEffect(() => {
    if (!newest) return undefined;
    const ac = new AbortController();
    getBotTrades({ signal: ac.signal }).then((x) => setAll(x.trades)).catch(() => {});
    return () => ac.abort();
  }, [newest]);
  const closed = all || (r && r.trades) || [];
  const ageS = d && d.seen_at ? (Date.now() - Date.parse(d.seen_at)) / 1000 : Infinity;
  const online = ageS < 180;
  const badge = !r ? 'Not running yet' : !online ? `Offline · last seen ${fmtDateCT(d.seen_at, { withTime: true })}`
    : r.market_open ? 'Running · checks every minute' : 'Running · market closed';

  const header = (
    <div className={styles.pfHead}>
      <span className={styles.pfTitle}><span className={styles.pfPip} />Paper bot</span>
      <span className={styles.pfSub}>Alpaca paper · separate $100k account · chart rule</span>
      <span className={`${styles.marketBadge} ${styles[online && r ? 'mkt_open' : 'mkt_closed']}`}>
        <span className={styles.marketDot} />
        {badge}
      </span>
    </div>
  );

  if (state.status === 'loading') {
    return <div className={styles.portfolio}>{header}<PortfolioSkeletonBody /></div>;
  }
  if (!d) {
    return (
      <div className={styles.portfolio}>
        {header}
        <div className={styles.pfEmpty}><strong>The bot panel could not load.</strong><span>It retries every 15 seconds.</span></div>
      </div>
    );
  }

  const a = r && r.account;
  const pos = Object.fromEntries(((r && r.positions) || []).map((p) => [p.asset, p]));
  const control = d.control || {};
  const sleeves = (r && r.sleeves) || {};

  return (
    <div className={styles.portfolio}>
      {header}

      {a && (
        <div className={styles.pfSummary}>
          <div className={styles.pfStat}><div className={styles.pfStatLabel}>Equity</div><div className={styles.pfStatVal}>{money(a.equity)}</div></div>
          <div className={styles.pfStat}><div className={styles.pfStatLabel}>Since start</div>
            <div className={`${styles.pfStatVal} ${dir(a.equity - r.start_equity)}`}>{fmtSignedMoney(a.equity - r.start_equity)}</div></div>
          <div className={styles.pfStat}><div className={styles.pfStatLabel}>Today</div>
            <div className={`${styles.pfStatVal} ${dir(a.equity - a.last_equity)}`}>{fmtSignedMoney(a.equity - a.last_equity)}</div></div>
          <div className={styles.pfStat}><div className={styles.pfStatLabel}>Cash</div><div className={styles.pfStatVal}>{money(a.cash)}</div></div>
        </div>
      )}

      <div className={styles.pfTableWrap}>
        <table className={styles.pfTable}>
          <thead>
            <tr><th>Sleeve</th><th>Switch</th><th className={styles.pfNum}>Trades</th><th className={styles.pfNum}>Won</th>
              <th className={styles.pfNum}>Today</th><th className={styles.pfNum}>Total</th><th /></tr>
          </thead>
          <tbody>
            {SLEEVES.map((s) => {
              const st = sleeves[s.id] || { n: 0, wins: 0, today: 0, total: 0 };
              const on = control[s.id] === true;
              return (
                <tr key={s.id}>
                  <td><span className={styles.pfSym}>{s.name}</span> <span className={styles.botWhat}>{s.what}</span></td>
                  <td className={on ? styles.up : ''}>{on ? 'ON' : 'OFF'}</td>
                  <td className={styles.pfNum}>{st.n}</td>
                  <td className={styles.pfNum}>{st.n ? `${Math.round((100 * st.wins) / st.n)}%` : '—'}</td>
                  <td className={`${styles.pfNum} ${dir(st.today)}`}>{fmtSignedMoney(st.today)}</td>
                  <td className={`${styles.pfNum} ${dir(st.total)}`}>{fmtSignedMoney(st.total)}</td>
                  <td className={styles.pfNum}>
                    <button type="button" className={styles.botBtn} disabled={busy || !token} onClick={() => flip(s.id, !on)}>
                      {on ? 'Turn off' : 'Turn on'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className={styles.botOwner}>
        <label>
          Owner passphrase{' '}
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off"
            placeholder="kept in this tab only" />
        </label>
        {token && <button type="button" className={styles.botBtn} onClick={() => setToken('')}>Lock</button>}
        {notice && <span role="status">{notice}</span>}
      </div>

      {r && r.open && r.open.length > 0 && (
        <div className={styles.pfTableWrap}>
          <table className={styles.pfTable}>
            <thead>
              <tr><th>Open trade</th><th>Asset</th><th>Side</th><th className={styles.pfNum}>Qty</th><th className={styles.pfNum}>Entry</th>
                <th className={styles.pfNum}>Last</th><th className={styles.pfNum}>P/L</th><th className={styles.pfNum}>Stop</th>
                <th>Exits by</th><th>Gamma</th></tr>
            </thead>
            <tbody>
              {r.open.map((t) => {
                const p = pos[t.asset];
                const [sleeve, sym] = t.key.split(':');
                return (
                  <tr key={t.key}>
                    <td>{SLEEVE_NAME[sleeve]}</td>
                    <td className={styles.pfSym}>{name(t.asset)}</td>
                    <td>{sideOf(t)}</td>
                    <td className={styles.pfNum}>{t.qty}</td>
                    <td className={styles.pfNum}>{p ? money(p.avg) : 'filling'}</td>
                    <td className={styles.pfNum}>{p ? money(p.price) : '—'}</td>
                    <td className={`${styles.pfNum} ${dir(p && p.upl)}`}>{p ? fmtSignedMoney(p.upl) : '—'}</td>
                    <td className={styles.pfNum}>{sym} {fmtPrice(t.stop)}</td>
                    <td>{clock(t.due)}</td>
                    <td><Gamma sym={sym} musd={t.gamma_musd} at={t.entry_time} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {r && <Trades title="Stock trades" list={closed.filter((t) => t.sleeve === 'stock')} />}
      {r && <Trades title="SPY options trades" list={closed.filter((t) => t.sleeve === 'spy_opt')} />}
      {r && <Trades title="MU options trades" list={closed.filter((t) => t.sleeve === 'mu_opt')} />}

      {r && (
        <div className={styles.botLog}>
          <div className={styles.pfStatLabel}>
            Last chart signals:{' '}
            {['SPY', 'MU'].map((s) => {
              const g = r.signals && r.signals[s];
              return <span key={s}> {s} {g ? `${side(g.side)} ${clock(g.t)}` : 'none yet'} ·</span>;
            })}
          </div>
          <ul>
            {(r.events || []).slice(0, 12).map((e, i) => (
              <li key={`${e.t}-${i}`}><span>{fmtDateCT(e.t, { withTime: true })}</span> {e.m}</li>
            ))}
          </ul>
        </div>
      )}

      <div className={styles.pfFoot}>
        Paper money only. Rule: SATS flip on 3-minute bars kept by a SuperSmoother turn; exit when a 3-minute candle closes past the 1 ATR stop (a wick does not count), when SATS
        flips against the trade (grey FLAT or opposite triangle), when an option is up $150 a contract (SPY) or $300 (MU), after 30 minutes, or by 2:55 PM CT (options by 2:20 PM CT). The research found no proven edge for it, so this is a
        live test, not a money maker. Each sleeve starts off; switching one off stops new trades only.
        {d.seen_at && <> · report {clock(d.seen_at)}</>}
      </div>
    </div>
  );
}
