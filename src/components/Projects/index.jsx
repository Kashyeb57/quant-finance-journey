import React from 'react';
import Link from '@docusaurus/Link';
import useBrokenLinks from '@docusaurus/useBrokenLinks';
import styles from './styles.module.css';

/*
 * Projects, ranked by what they prove. Every figure is checked against the repos
 * (shared truth file: hub memory/notes/project-worth.md). Fields:
 *   id        anchor (/projects#id), linked from the homepage Selected work list
 *   title, when, status
 *   result    the one line a reader should leave with
 *   overview  intro paragraphs (string or string[])
 *   sections  [{ heading, items: [] }]
 *   tags, links [{ label, url }], video { youtubeId, title }
 * Keep PROJECTS plain data: plugins/webmcp-catalog.js reads it at build time.
 */

const PROJECTS = [
  {
    id: 'quantproof',
    title: 'QuantProof: structured-note risk analysis from SEC filings',
    when: 'Oct to Nov 2026 · solo',
    status: 'Completed',
    result: 'The bank’s own estimated value fell inside my independently computed range on 11 of 11 template-priced notes.',
    overview: [
      'Banks sell autocallables, barrier notes and buffered notes to ordinary investors, each with a long SEC pricing supplement (a 424B2 filing) that few buyers can read. QuantProof reads that filing and shows, under stated assumptions, an independently computed estimated-value range next to the bank’s own estimated value and the issue price, plus how and when the note can lose money.',
      'Meta models extract the note’s terms with a filing quote for every field, and a second extraction cross-checks them. My own engine does all the maths: no payoff is priced until its code passes a proof battery of closed-form, limiting-case and monotonicity checks, and every number in a report comes from an engine output or a cited filing value, never from a model.',
      'Built solo during the Meta Global AI Developer Hackathon (Oct 27 to Nov 3, 2026). It did not place, but it was worth building. Risk analysis under stated assumptions, not investment advice.',
    ],
    sections: [
      {
        heading: 'How it works',
        items: [
          'Ingest an EDGAR 424B2 filing; Muse Spark extracts a term sheet where every field carries the exact filing quote it came from',
          'Code (not a model) verifies each quote appears verbatim in the filing; an independent second extraction is diffed field by field',
          'The user confirms the terms, which compile into a payoff (worst-of autocallable or buffered/barrier template) that must pass the proof battery before any price is shown',
          'Risk-neutral Monte Carlo gives a fair-value range over an assumption grid; a separate, labelled real-world simulation gives loss odds and a stress heatmap',
          'Offline only: AI-written payoff code for unsupported features runs in a sandbox (subprocess, timeout, no network, import allow-list) and must match the filing’s payout examples to the cent',
        ],
      },
      {
        heading: 'Results on a real JPMorgan note (JPM 38582, worst-of autocallable)',
        items: [
          'Issue price $1,000.00; bank’s estimated value $954.00; QuantProof range $774.88 to $974.06 (100,000 paths), with the bank’s value inside the range',
          'Base estimated value $904.66 ± $1.46; volatility is the assumption that moves it most ($951.33 to $859.93 across its stated range)',
          'Real-world loss odds (separate measure): P(loss) 10.17%, P(called early) 81.72%; issuer default is not simulated',
          'The live app uses fewer paths (20,000) to stay fast: range $776.19 to $972.92, the figures in the demo video',
        ],
      },
      {
        heading: 'Market audit and synthesis benchmark',
        items: [
          '44 notes read across 11 issuers; 42 extracted; quote verification 95.2%',
          '11 notes priced with templates: the bank’s estimated value fell inside the range on all 11; 2 more were held by the plausibility gate (bank value above the whole range). Median cost to the investor: 1.9% of issue price',
          'AI-written payoffs: 24 of 31 attempts passed (19 first try, 5 after repair), lifting priced coverage from 11 to 26 of 42 extracted notes',
          'Proof battery on four JPMorgan filings: all maths checks pass (13/13, 14/14, 12/12, 6/6)',
          '1,668 automated tests passing in CI on Python 3.11 and 3.13',
        ],
      },
    ],
    video: { youtubeId: '2x6z8SFrNXs', title: 'QuantProof demo (2:41)' },
    tags: ['Python', 'NumPy', 'Monte Carlo', 'Derivatives pricing', 'pytest', 'SEC EDGAR', 'Streamlit', 'Structured notes'],
    links: [
      { label: 'Source on GitHub', url: 'https://github.com/Kashyeb57/quantproof' },
      { label: 'Demo video (2:41)', url: 'https://youtu.be/2x6z8SFrNXs' },
      { label: 'Live app (may take a minute to wake)', url: 'https://kashyeb57-quantproof-app-snew9v.streamlit.app/' },
      { label: 'Hackathon submission', url: 'https://github.com/Kashyeb57/quantproof/tree/hackathon-submission' },
    ],
  },
  {
    id: 'indicator-lab',
    title: 'Indicator Lab: do chart signals survive honest testing?',
    when: 'Nov 2026 to now · solo',
    status: 'Research · forward test pre-registered',
    result: 'No signal I tested beat option costs. Of 10 rules run once on held-out 2024 to 2026 data, 2 passed on price (QQQ noise-area momentum and the opening continuation); none paid for options.',
    overview: [
      'A follow-up to Brain. I took the 3-minute chart signals I was watching and tested them properly: a Python port of a popular free TradingView indicator (Self-Aware Trend System by WillyAlgoTrader), checked against TradingView bar for bar, then every filter I could think of, on 1-minute Alpaca data for SPY, QQQ, IWM, MU and AMD.',
      'The rules: build on 2019 to 2023 only, write the pass rule into the log before touching 2024 onward, run each holdout once, and charge option spreads and commissions.',
    ],
    sections: [
      {
        heading: 'Method',
        items: [
          '134,381 indicator signals from 2019 to 2026, each with 38 features known at the signal; walk-forward gradient boosting and logistic regression, trained only on earlier years',
          'A hit means 1.5 ATR in profit before a 1 ATR stop within 30 minutes; options break even at about 40% hits',
          'Filters tried: Ehlers SuperSmoother, Ultimate Smoother, Voss and Reflex, Adaptive MACD, volume, trend alignment, opening gaps, 5-minute bars',
          'Live local chart (FastAPI) and a Pine Script version whose signals match the Python version bar for bar',
        ],
      },
      {
        heading: 'Result',
        items: [
          'Signals hit 33 to 36% whatever the filter; random entries hit 34%',
          'The machine-learning filter reached an out-of-sample AUC of 0.52: real, but far too weak to pay for option spreads',
          'Real option prints confirmed the loss was not a model artefact: the day-start rule lost $3.62 per contract before spread and $14.18 after (1,568 trades)',
          'A replication of the Zarattini, Aziz and Barbon (2024) noise-area momentum strategy passed its holdout on QQQ shares (Sharpe 1.26) and failed on SPY and AMD',
          'Three frozen rules were pre-registered on Nov 9, 2026, to be judged only on later sessions with real option prices; the pass rule is read once, at the 60th session (about Feb 2027)',
        ],
      },
    ],
    tags: ['Python', 'pandas', 'scikit-learn', 'FastAPI', 'Pine Script', 'Signal processing', 'Walk-forward testing', 'Options costs'],
    links: [{ label: 'All 38 tests, with charts', url: '/indicator-lab' }, { label: 'Source on GitHub', url: 'https://github.com/Kashyeb57/indicator-lab' }],
  },
  {
    id: 'brain',
    title: 'Brain: does a fruit-fly circuit predict Micron?',
    when: 'Sep to Oct 2026 · solo',
    status: 'Completed',
    result: 'Pass rules were fixed before testing. The model failed all four, and I published the result unchanged.',
    overview: [
      'A research test of one question: does a fixed circuit of 512 measured FlyWire fruit-fly neurons, simulated with Brian2, add anything to a ridge-regression readout on Micron (MU) 15-minute bars? The wiring stays fixed; only the readout is trained.',
      'The point was the process, not the answer: a chronological split, no look-ahead, costs charged, a plain baseline to beat, and pass rules written down before the test set was touched.',
    ],
    sections: [
      {
        heading: 'Method',
        items: [
          'Six causal market features (1- and 4-bar returns, 8-bar volatility, bar range, bar body, volume ratio) drive 12 input channels; 32 pooled spike-count features feed a ridge readout written in NumPy',
          'Chronological 60/20/20 split with 2 rows purged at each boundary; scaling fitted on training data only; decision threshold chosen on validation only',
          '5 bps cost per order side; compared against a plain market-only model and always-long',
        ],
      },
      {
        heading: 'Result',
        items: [
          'Pass rules fixed in advance: at least 100 test bars, a positive net return after costs, a better return than the plain model, at least 10 order sides',
          'The first experiment failed every check. It was published as is, and no paper trading was turned on',
          'Passing would only have been a screening result, not evidence of future profit',
        ],
      },
    ],
    tags: ['Python', 'Brian2', 'NumPy', 'Ridge regression', 'Backtesting with costs', 'Out-of-sample testing'],
    links: [
      { label: 'Source on GitHub', url: 'https://github.com/Kashyeb57/sats-brain' },
      { label: 'Live research page', url: 'https://joyebkashyeb.com.np/brain' },
    ],
  },
  {
    id: 'papa-georgios',
    title: 'Papa Georgio’s Restaurant Database',
    when: 'Nov 2026 · CS 488 Database Systems · solo',
    status: 'Completed',
    result: '61 of 61 accept/reject business-rule tests pass on MySQL 8.4.',
    overview: [
      'A MySQL schema built from a 248-row business fact sheet, mapped to entities and attributes with a MySQL Workbench ERD. The goal was a database that refuses bad data on its own, so the business rules live in constraints and triggers rather than in application code.',
    ],
    sections: [
      {
        heading: 'Schema',
        items: [
          '36 tables, 39 foreign keys, 35 CHECK constraints, 32 triggers, 2 functions and 1 stored procedure',
          'Covers staff, roles, schedules and pay, menu and prices, customers, orders and payments, promotions, loyalty, suppliers and stock',
          'No cascading deletes, so order and payment history is kept; price, pay-rate and job history tables',
        ],
      },
      {
        heading: 'Rules the database enforces',
        items: [
          'A dish that needs a certification can only be made by a chef whose certificates are current that day',
          'Price periods for an item and size cannot overlap; each order line copies the price at order time',
          'Low stock opens a reorder alert that resolves after restocking; promotions apply only inside their dates',
          'Loyalty points are awarded by one transactional procedure with row locks: everything saves or nothing does',
        ],
      },
    ],
    tags: ['MySQL 8.4', 'SQL', 'Schema design', 'Triggers', 'Stored procedures', 'Transactions', 'ERD'],
    links: [
      { label: 'Source on GitHub', url: 'https://github.com/Kashyeb57/papa-georgios-restaurant-db' },
    ],
  },
  {
    id: 'time-and-attendance',
    title: 'Time and Attendance System',
    when: 'Feb to Apr 2026 · CS 310 Software Engineering · team of five',
    status: 'Completed',
    result: 'I wrote 14 of the 22 source classes and 50 of the 90 commits; 89 JUnit tests across 19 test classes.',
    overview: [
      'A Java application that models a manufacturing plant’s time-and-attendance workflow end to end, from raw badge punches to payroll hours and management reports, over MySQL through a DAO layer. One misapplied rule changes someone’s pay, so every adjustment is traceable.',
    ],
    sections: [
      {
        heading: 'My part',
        items: [
          'The punch-adjustment rules engine: shift start/stop snapping, grace periods, dock penalties, lunch deduction and interval rounding (seven adjustment types), each adjusted punch tagged with the rule that changed it',
          'Schedule overrides (recurring and temporary, global and per employee) resolved in a fixed order of precedence',
          'Commits on all 11 DAO classes (sole author of DepartmentDAO and EmployeeDAO), with parameterized SQL over a normalized schema',
          'The report layer: badge, employee and hours summaries (regular and overtime per pay period) and a who’s-in / who’s-out snapshot, returned as JSON',
        ],
      },
      {
        heading: 'Engineering',
        items: [
          'Layered architecture: model, DAO, business logic, JSON output',
          '89 JUnit tests across 19 test classes; generated Javadoc; two graded milestones',
        ],
      },
    ],
    tags: ['Java', 'MySQL', 'JDBC / DAO pattern', 'JUnit', 'Javadoc', 'Git'],
    links: [
      { label: 'Source on GitHub', url: 'https://github.com/Kashyeb57/Time-and-Attendance-System-CS-310' },
    ],
  },
  {
    id: 'quant-finance-journey',
    title: 'Quant Finance Journey (this site)',
    when: 'Since Feb 2026 · solo',
    status: 'In Progress',
    result: 'Live since Feb 2026: Python runs in the page, and two Cloudflare Workers keep every API key out of the browser.',
    overview: [
      'An interactive learning platform for quantitative finance, built on Docusaurus/React and deployed on Cloudflare in front of GitHub Pages. Python runs directly in the browser (Pyodide), and the pricing and probability models have draggable inputs.',
    ],
    sections: [
      {
        heading: 'Built into the site',
        items: [
          'In-browser Python with a Run button on every Python snippet, plus a Jupyter-style notebook (numpy, pandas, matplotlib)',
          'Labs: a Black-Scholes pricer with four Greeks (delta, gamma, vega, theta), a GBM simulator, a Bayesian updater',
          'Market terminal: live charts and news, dealer gamma exposure by strike from CBOE options data, a paper-trading desk with an options chain and an implied-volatility surface; the market Worker (1,114 lines) keeps API keys off the browser',
          'A custom PDF.js reader that streams large textbooks page by page; KaTeX math',
        ],
      },
      {
        heading: 'Visitor analytics (Cloudflare Worker + D1)',
        items: [
          'Owner-only analytics with no third-party trackers and no cookies: a 660-line Worker writes page views to a D1/SQLite table (20 columns, 5 indexes)',
          'Location comes from Cloudflare’s connection data; path, referrer and time on page from a small beacon; a no-JavaScript 1x1 GIF fallback route',
          'Token-protected dashboard with traffic sources, top visitors, time on page and a 14-day chart; redeploys through GitHub Actions',
        ],
      },
    ],
    tags: ['React', 'Docusaurus', 'Pyodide', 'Cloudflare Workers', 'D1 / SQLite', 'PDF.js', 'KaTeX', 'GitHub Actions'],
    links: [
      { label: 'Source on GitHub', url: 'https://github.com/Kashyeb57/quant-finance-journey' },
      { label: 'Analytics Worker source', url: 'https://github.com/Kashyeb57/quant-finance-journey/tree/main/analytics' },
    ],
  },
  {
    id: 'stock-ledger',
    title: 'Stock Ledger: FIFO capital gains',
    when: 'Nov 2025 · data structures coursework',
    status: 'Completed',
    result: 'A queue-based FIFO cost-basis calculator you can edit and run in the browser.',
    overview: [
      'Computes the capital gain on a stock sale under FIFO accounting. Purchases enqueue at the back of a collections.deque; sales consume batches from the front, splitting a batch when only part of it is sold.',
    ],
    sections: [],
    tags: ['Python', 'collections.deque', 'Data Structures'],
    links: [
      { label: 'Interactive write-up: run it in your browser', url: '/docs/Programming/Python/projects/stock-ledger-fifo' },
    ],
  },
];

function toParagraphs(overview) {
  return Array.isArray(overview) ? overview : [overview];
}

export default function Projects() {
  // Register the #id anchors so the build can check links like /projects#brain.
  const brokenLinks = useBrokenLinks();
  PROJECTS.forEach((p) => brokenLinks.collectAnchor(p.id));
  return (
    <div className={styles.wrap}>
      <p className={styles.intro}>
        Ranked by what they prove. Each one states the result first, then how it was built and checked.
      </p>
      <div className={styles.list}>
        {PROJECTS.map((p) => (
          <article key={p.id} id={p.id} className={styles.card}>
            <div className={styles.head}>
              <h2 className={styles.title}>{p.title}</h2>
              {p.status && <span className={styles.status}>{p.status}</span>}
            </div>
            {p.when && <p className={styles.when}>{p.when}</p>}
            {p.result && <p className={styles.result}>{p.result}</p>}

            {toParagraphs(p.overview).map((para, pi) => (
              <p key={pi} className={styles.desc}>{para}</p>
            ))}

            {p.video && (
              <div className={styles.video}>
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${p.video.youtubeId}`}
                  title={p.video.title}
                  loading="lazy"
                  allow="encrypted-media; picture-in-picture; fullscreen"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              </div>
            )}

            {p.sections.map((sec) => (
              <div key={sec.heading} className={styles.section}>
                <h3 className={styles.sectionHeading}>{sec.heading}</h3>
                <ul className={styles.featureList}>
                  {sec.items.map((it, ii) => (
                    <li key={ii}>{it}</li>
                  ))}
                </ul>
              </div>
            ))}

            {p.tags.length > 0 && (
              <div className={styles.tags}>
                {p.tags.map((t) => (
                  <span key={t} className={styles.tag}>{t}</span>
                ))}
              </div>
            )}
            <div className={styles.links}>
              {p.links.map((l) => (
                l.url.startsWith('/')
                  ? <Link key={l.url} to={l.url}>{l.label} →</Link>
                  : <a key={l.url} href={l.url} target="_blank" rel="noreferrer">{l.label} ↗</a>
              ))}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
