import {useEffect, useRef, useState} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import Layout from '@theme/Layout';
import Heading from '@theme/Heading';
import useGlobalData from '@docusaurus/useGlobalData';
import {FIELDS, useReadiness} from '@site/src/components/TutorialHub';
import styles from './index.module.css';

// ── QuantProof on the monitor: real figures from the project write-up ──
// (src/components/Projects/index.jsx). JPM 38582, worst-of autocallable.
// TODO(Joyeb): set RESUME_URL to the PDF (e.g. '/resume.pdf' in static/) once it exists;
// until then the hero shows GitHub and LinkedIn instead of a Resume button.
const RESUME_URL = null;
const GITHUB_URL = 'https://github.com/Kashyeb57';
const LINKEDIN_URL = 'https://www.linkedin.com/in/joyeb-kashyeb';
const QP = {lo: 774.88, hi: 974.06, bank: 954, issue: 1000, min: 740, max: 1030};
const qx = (v) => 20 + ((v - QP.min) / (QP.max - QP.min)) * 400;
const QP_METRICS = [
  {k: '1,668', v: 'automated tests passing in CI (Python 3.11, 3.13)'},
  {k: '11 / 11', v: 'template-priced notes with the bank estimate inside my range; 2 more held by the plausibility gate'},
  {k: '95.2%', v: 'filing-quote verification: 44 notes read, 42 extracted, 11 issuers'},
  {k: '24 / 31', v: 'AI-written payoffs that passed the proof battery'},
];

// Selected work, ranked. Every figure is from the repos (checked in the
// shared truth file, hub memory/notes/project-worth.md). One row per project.
const WORK = [
  {
    id: 'quantproof', name: 'QuantProof', when: 'Nov 2026',
    what: "Reads a bank's SEC filing for a structured note and prices it with my own Monte Carlo engine, next to the bank's estimate.",
    proof: 'Bank estimate inside my range on 11 of 11 template-priced notes; 2 more held by the plausibility gate',
    stack: 'Python · NumPy · pytest · Streamlit',
    links: [['Code', 'https://github.com/Kashyeb57/quantproof'], ['Demo 2:41', 'https://youtu.be/2x6z8SFrNXs']],
  },
  {
    id: 'indicator-lab', name: 'Indicator Lab', when: 'Nov 2026 to now',
    what: 'Do the 3-minute chart signals I was watching survive honest testing? 134,381 signals on SPY, QQQ, IWM, MU and AMD, 2019 to 2026.',
    proof: 'Signals hit 33 to 36% vs a 40% break-even; random hits 34%. Holdouts pre-registered and run once.',
    stack: 'Python · scikit-learn · FastAPI · Pine Script',
    links: [['Results', '/indicator-lab'], ['Code', 'https://github.com/Kashyeb57/indicator-lab']],
  },
  {
    id: 'brain', name: 'Brain', when: 'Sep to Oct 2026',
    what: 'Does a fixed 512-neuron fruit-fly circuit add anything to a ridge-regression readout on Micron 15-minute bars?',
    proof: 'Four pass rules fixed before testing. It failed all four; I published it unchanged.',
    stack: 'Python · Brian2 · NumPy',
    links: [['Live page', '/brain'], ['Code', 'https://github.com/Kashyeb57/sats-brain']],
  },
  {
    id: 'papa-georgios', name: "Papa Georgio's Restaurant Database", when: 'Nov 2026',
    what: "A MySQL schema that enforces a restaurant's business rules inside the database: 36 tables, 32 triggers, no cascading deletes.",
    proof: '61 of 61 accept/reject business-rule tests pass',
    stack: 'MySQL 8.4 · SQL · ERD',
    links: [['Code', 'https://github.com/Kashyeb57/papa-georgios-restaurant-db']],
  },
  {
    id: 'time-and-attendance', name: 'Time and Attendance System', when: 'Feb to Apr 2026',
    what: 'Five-person Java project that turns badge punches into payroll hours through a punch-rules engine.',
    proof: 'I wrote 14 of the 22 source classes · 89 JUnit tests',
    stack: 'Java · MySQL · JDBC · JUnit',
    links: [['Code', 'https://github.com/Kashyeb57/Time-and-Attendance-System-CS-310']],
  },
  {
    id: 'quant-finance-journey', name: 'Quant Finance Journey (this site)', when: 'Since Feb 2026',
    what: 'Python runs in the page. Two Cloudflare Workers serve live market data and private analytics so no API key reaches the browser.',
    proof: 'Live since Feb 2026, 400+ commits',
    stack: 'React · Pyodide · Cloudflare Workers · D1',
    links: [['Code', 'https://github.com/Kashyeb57/quant-finance-journey']],
  },
];

function RangeChart() {
  const y = 46;
  return (
    <svg viewBox="0 0 480 96" className={styles.range} role="img"
      aria-label="JPM 38582: QuantProof estimated value range $774.88 to $974.06; bank estimated value $954; issue price $1,000">
      <line x1="20" x2="420" y1={y} y2={y} stroke="var(--line-strong)" strokeWidth="2" />
      {[750, 800, 850, 900, 950, 1000].map((t) => (
        <g key={t}>
          <line x1={qx(t)} x2={qx(t)} y1={y + 6} y2={y + 10} stroke="var(--tx-muted)" />
          <text x={qx(t)} y={y + 24} textAnchor="middle" className={styles.rangeTick}>${t}</text>
        </g>
      ))}
      <rect className={styles.rangeBand} x={qx(QP.lo)} y={y - 7} width={qx(QP.hi) - qx(QP.lo)} height="14" rx="3" />
      <line x1={qx(QP.bank)} x2={qx(QP.bank)} y1={y - 16} y2={y + 12} stroke="var(--tx-primary)" strokeWidth="2" />
      <text x={qx(QP.bank)} y={y - 22} textAnchor="end" className={styles.rangeLbl}>bank $954</text>
      <line x1={qx(QP.issue)} x2={qx(QP.issue)} y1={y - 16} y2={y + 12} stroke="var(--amber-500)" strokeWidth="2" />
      <text x={qx(QP.issue) + 4} y={y - 22} className={styles.rangeLblAmber}>issue $1,000</text>
      <text x={qx(QP.lo)} y={y - 22} className={styles.rangeLblGreen}>my range $774.88 to $974.06</text>
    </svg>
  );
}

function LiveClock() {
  const [t, setT] = useState('--:--:--');
  useEffect(() => {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago', hour12: false,
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    const tick = () => setT(fmt.format(new Date()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return <span className={styles.tbClock}><span className="p-pip" />{t} CT</span>;
}

export default function Home() {
  // Reveal-on-scroll — one tiny IntersectionObserver.
  useEffect(() => {
    const els = document.querySelectorAll('[data-reveal]');
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('is-in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
      });
    }, {threshold: 0.15, rootMargin: '0px 0px -8% 0px'});
    els.forEach((el, i) => { el.style.setProperty('--i', i % 8); io.observe(el); });
    return () => io.disconnect();
  }, []);

  // Notes / labs counts from plugins/content-stats.js; absent -> those blocks hide.
  const stats = useGlobalData()['content-stats']?.default;
  // Curriculum readout, counted from the Tutorial's own subject list.
  const {drafts} = useReadiness();
  const topics = FIELDS.flatMap((f) => f.topics);
  const drafted = topics.filter((t) => drafts.has(t.to)).length;
  // The monitor leans toward the pointer. CSS variables, so moving never re-renders React.
  // Mouse only (touch and pen skip it), at most once per animation frame.
  const monitor = useRef(null);
  const frame = useRef(0);
  function tilt(e) {
    if (e.pointerType !== 'mouse' || frame.current) return;
    const {clientX, clientY, currentTarget} = e;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const r = currentTarget.getBoundingClientRect();
      const x = (clientX - r.left) / r.width, y = (clientY - r.top) / r.height;
      const s = monitor.current.style;
      s.setProperty('--px', (x - 0.5).toFixed(3));
      s.setProperty('--py', (y - 0.5).toFixed(3));
      s.setProperty('--lx', `${(x * 100).toFixed(1)}%`);
      s.setProperty('--ly', `${(y * 100).toFixed(1)}%`);
    });
  }
  function untilt() {
    monitor.current.style.setProperty('--px', '0');
    monitor.current.style.setProperty('--py', '0');
  }

  return (
    <Layout
      title="Joyeb Kashyeb · Quant finance & software"
      description="Joyeb Kashyeb: B.S. Computer Science (data science concentration), minor in Mathematics, at Jacksonville State University, graduating Fall 2027. Seeking Summer 2027 internships in quant finance, quant research, data science and software engineering. Builder of QuantProof.">
      {/* One <main> from the hero down, so "Skip to main content" lands on the name. */}
      <main>
      <header className={styles.heroWrap} onPointerMove={tilt} onPointerLeave={untilt}>
        <div className={clsx('container', styles.heroContainer)}>
          <div ref={monitor} className={styles.monitor}>
          {/* casing sides: give the screen real thickness when it leans */}
          <span className={styles.sideL} aria-hidden="true" />
          <span className={styles.sideR} aria-hidden="true" />
          <span className={styles.sideT} aria-hidden="true" />
          <span className={styles.sideB} aria-hidden="true" />
          <span className={styles.glare} aria-hidden="true" />
          <div className={styles.terminal}>
            <div className={styles.titlebar}>
              <span className={styles.tbDots}><i /><i /><i /></span>
              <span className={styles.tbLabel}>PHOSPHOR&nbsp;//&nbsp;QUANT-DESK v1.0</span>
              <LiveClock />
            </div>
            <div className={styles.termBody}>
              <div className={styles.heroText}>
                <p className={styles.eyebrow}>▮ Quant finance &amp; software · Jacksonville State</p>
                <Heading as="h1" className={styles.heroTitle}>Joyeb Kashyeb</Heading>
                <p className={styles.heroClaim}>
                  Learning to think in <span className={styles.accent}>probabilities</span>.
                </p>
                <p className={styles.heroSub}>
                  B.S. Computer Science (data science concentration), minor in Mathematics, graduating Fall 2027.
                  I learn by building: if I can't simulate or test an idea, I don't trust that I've
                  understood it.
                </p>
                <p className={styles.seeking}>
                  <span className="p-pip" />
                  Seeking Summer 2027 internships in quant finance, quant research, data science and
                  software engineering.
                </p>
                <div className={styles.heroButtons}>
                  <Link className="button button--primary" to="/projects">
                    See my projects →
                  </Link>
                  {RESUME_URL && (
                    <a className="button button--secondary button--outline" href={RESUME_URL}>Resume</a>
                  )}
                  <a className="button button--secondary button--outline" href={GITHUB_URL}
                    target="_blank" rel="noreferrer">GitHub ↗</a>
                  <a className="button button--secondary button--outline" href={LINKEDIN_URL}
                    target="_blank" rel="noreferrer">LinkedIn ↗</a>
                </div>
                {/* Counted from the content at build time (plugins/content-stats.js). */}
                <div className={styles.statRail}>
                  {stats && (
                    <>
                      <div className={styles.statBlock}><span className={styles.statNum}>{stats.notes}</span><span className={styles.statLabel}>Notes</span></div>
                      <span className={styles.statDivider} />
                      <div className={styles.statBlock}><span className={styles.statNum}>{stats.labs}</span><span className={styles.statLabel}>Labs</span></div>
                      <span className={styles.statDivider} />
                    </>
                  )}
                  <div className={styles.statBlock}><span className={styles.statNum}>{FIELDS.length}</span><span className={styles.statLabel}>Subjects</span></div>
                </div>
              </div>
              <div className={styles.heroVisual}>
                <div className={styles.visualHead}>
                  <span className={styles.visualTicker}><span className="p-pip" />QUANTPROOF&nbsp;·&nbsp;JPM 38582</span>
                  <span className={styles.qpStatus}>Completed</span>
                </div>
                <p className={styles.qpLede}>
                  Reads a bank's SEC filing for a structured note and prices it with my own
                  Monte Carlo engine. No payoff is priced until it passes a proof battery.
                </p>
                <RangeChart />
                <p className={styles.rangeKey}>
                  <span className={styles.kGreen}>my range $774.88 to $974.06</span>
                  <span>bank estimate $954</span>
                  <span className={styles.kAmber}>issue price $1,000</span>
                </p>
                <ul className={styles.qpMetrics}>
                  {QP_METRICS.map((m) => (
                    <li key={m.k}><b>{m.k}</b><span>{m.v}</span></li>
                  ))}
                </ul>
                <p className={styles.qpLinks}>
                  <a href="https://kashyeb57-quantproof-app-snew9v.streamlit.app/" target="_blank" rel="noreferrer">Live app ↗</a>
                  <a href="https://github.com/Kashyeb57/quantproof" target="_blank" rel="noreferrer" aria-label="QuantProof source on GitHub">Source ↗</a>
                  <a href="https://youtu.be/2x6z8SFrNXs" target="_blank" rel="noreferrer" aria-label="QuantProof demo video, 2 minutes 41 seconds">Demo 2:41 ↗</a>
                  <Link to="/projects#quantproof" aria-label="QuantProof details">Details →</Link>
                </p>
                <p className={styles.watchFoot}>
                  Results from the project write-up · risk analysis under stated assumptions, not investment advice
                </p>
              </div>
            </div>
          </div>
          </div>
        </div>
      </header>

        {/* Ranked evidence list: one row per project, links straight to the code. */}
        <section className={styles.section} aria-labelledby="work">
          <div className="container">
            <div className={styles.sectionHead}>
              <p className={styles.sectionEyebrow}>01 · Selected work</p>
              <Heading as="h2" id="work" className={styles.sectionTitle}>What I've built, and how I checked it.</Heading>
            </div>
            <ol className={styles.work}>
              {WORK.map((w) => (
                <li key={w.id} className={styles.workRow}>
                  <div className={styles.workHead}>
                    <h3 className={styles.workTitle}>
                      <Link to={`/projects#${w.id}`} className={styles.workName}>{w.name}</Link>
                    </h3>
                    <span className={styles.workWhen}>{w.when}</span>
                  </div>
                  <div>
                    <p className={styles.workWhat}>{w.what}</p>
                    <p className={styles.workProof}>{w.proof}</p>
                  </div>
                  <div className={styles.workSide}>
                    <span className={styles.workStack}>{w.stack}</span>
                    <span className={styles.workLinks}>
                      {w.links.map(([label, url]) => url.startsWith('/')
                        ? <Link key={label} to={url} aria-label={`${w.name}: ${label}`}>{label} →</Link>
                        : <a key={label} href={url} target="_blank" rel="noreferrer" aria-label={`${w.name}: ${label}`}>{label} ↗</a>)}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* The curriculum lives on /tutorial; the homepage only points there. */}
        <section className={styles.curriculum} aria-label="Curriculum">
          <div className={clsx('container', styles.curriculumInner)}>
            <h2 className={styles.sectionEyebrow}>02 · The curriculum</h2>
            <p className={styles.curriculumRead}>
              <span><b>{FIELDS.length}</b> subjects</span>
              <span><b>{topics.length}</b> topics</span>
              <span><b>{topics.length - drafted}</b> written</span>
              <span className={styles.curriculumWip}><b>{drafted}</b> in progress</span>
            </p>
            <Link className={styles.curriculumGo} to="/tutorial">Open the Tutorial →</Link>
          </div>
        </section>

        <section className={styles.ctaBand}>
          <span className={styles.ctaGlow} aria-hidden="true" />
          <div className={clsx('container', styles.ctaInner)} data-reveal>
            <p className={styles.sectionEyebrow}>03 · Theory in one tab, markets in the other</p>
            <Heading as="h2" className={styles.ctaTitle}>The desk is already streaming.</Heading>
            <p className={styles.ctaSub}>The built-in terminal streams live charts and news while you study — in Central Time, like the exchanges.</p>
            <Link className="button button--primary button--lg" to="/terminal">
              Open the terminal →
            </Link>
          </div>
        </section>
      </main>
    </Layout>
  );
}
