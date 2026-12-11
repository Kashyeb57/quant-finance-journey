import React, { useRef, useState } from 'react';
import Link from '@docusaurus/Link';
import useGlobalData from '@docusaurus/useGlobalData';
import styles from './styles.module.css';

// Readiness from plugins/content-stats.js: which docs are still placeholders,
// and how many notes each section holds. Absent (e.g. an old build) -> no chips.
export function useReadiness() {
  const data = useGlobalData()['content-stats'];
  const d = data && data.default;
  return {
    drafts: new Set((d && d.drafts) || []),
    sections: (d && d.sections) || {},
  };
}

function TopicStatus({ to, drafts, sections }) {
  if (drafts.has(to)) {
    return <span className={styles.statusDraft}>In progress</span>;
  }
  const s = sections[to];
  if (s) {
    const [notes, pending] = s;
    return (
      <span className={styles.statusCount}>
        {notes} note{notes === 1 ? '' : 's'}{pending ? ` · ${pending} in progress` : ''}
      </span>
    );
  }
  return null;
}

/*
 * Tutorial Hub — subjects on the left; the active subject's topics ride a 3D ")" arc on the right.
 * Each topic links to its own deep-dive page.
 */

export const FIELDS = [
  {
    name: 'Finance',
    blurb: 'Markets, instruments & risk — from derivatives to valuation.',
    topics: [
      { label: 'Quant Finance Bootcamp', to: '/docs/Finance/Quant_Finance_Bootcamp/introduction' },
      { label: 'Derivatives (Forwards, Futures, Options, Swaps)', to: '/docs/Finance/derivatives' },
      { label: 'Fixed Income (Yield, Duration, Convexity)', to: '/docs/Finance/fixed-income' },
      { label: 'Foreign Exchange (FX)', to: '/docs/Finance/foreign-exchange' },
      { label: 'CAPM & Asset Pricing', to: '/docs/Finance/capm' },
      { label: 'Efficient Market Hypothesis', to: '/docs/Finance/efficient-market-hypothesis' },
      { label: 'Valuation & Risk Management', to: '/docs/Finance/valuation-and-risk' },
    ],
  },
  {
    name: 'Mathematics',
    blurb: 'The mathematical backbone — algebra through stochastic calculus.',
    topics: [
      { label: 'Calculus', to: '/docs/Calculus-Notes' },
      { label: 'Linear Algebra', to: '/docs/Mathematics/linear-algebra' },
      { label: 'Differential Equations', to: '/docs/Mathematics/differential-equations' },
      { label: 'Optimization', to: '/docs/Mathematics/optimization' },
      { label: 'Stochastic Calculus', to: '/docs/Mathematics/stochastic-calculus' },
      { label: 'Numerical Methods', to: '/docs/Mathematics/numerical-methods' },
      { label: 'Discrete Mathematics', to: '/docs/Mathematics/discrete-mathematics' },
      { label: 'Matrix Factorization (PCA / SVD)', to: '/docs/Mathematics/matrix-factorization' },
    ],
  },
  {
    name: 'Statistics',
    blurb: 'Drawing conclusions from data — inference through time series.',
    topics: [
      { label: 'Descriptive Statistics', to: '/docs/Statistics/descriptive-statistics' },
      { label: 'Inferential Statistics & Hypothesis Testing', to: '/docs/Statistics/inferential-statistics' },
      { label: 'Regression Analysis', to: '/docs/Statistics/regression-analysis' },
      { label: 'Time Series (AR, MA, ARIMA, GARCH)', to: '/docs/Statistics/time-series' },
      { label: 'Bayesian Inference', to: '/docs/Statistics/bayesian-inference' },
      { label: 'Robust & Nonparametric Statistics', to: '/docs/Statistics/robust-statistics' },
      { label: 'Causal Inference & DAGs', to: '/docs/Statistics/causal-inference' },
    ],
  },
  {
    name: 'Probability',
    blurb: 'Modeling uncertainty — from foundations to stochastic processes.',
    topics: [
      { label: 'Probability Foundations', to: '/docs/Probability/foundations' },
      { label: 'Combinatorics', to: '/docs/Probability/combinatorics' },
      { label: 'Random Variables & Distributions', to: '/docs/Probability/distributions' },
      { label: 'Conditional Probability & Bayes Theorem', to: '/docs/Probability/conditional-probability' },
      { label: 'Stochastic Processes & Brownian Motion', to: '/docs/Probability/stochastic-processes' },
    ],
  },
  {
    name: 'Economics',
    blurb: 'The forces behind markets — micro, macro & policy.',
    topics: [
      { label: 'Microeconomics', to: '/docs/Economics/microeconomics' },
      { label: 'Macroeconomics', to: '/docs/Economics/macroeconomics' },
      { label: 'Monetary vs. Fiscal Policy', to: '/docs/Economics/monetary-vs-fiscal' },
      { label: 'Interest Rates', to: '/docs/Economics/interest-rates' },
    ],
  },
  {
    name: 'Programming',
    blurb: 'Building it — Python, algorithms & systems.',
    topics: [
      { label: 'Python', to: '/docs/Programming/Python' },
      { label: 'Data Structures & Algorithms', to: '/docs/Programming/data-structures-and-algorithms' },
      { label: 'Time & Space Complexity', to: '/docs/Programming/complexity' },
      { label: 'APIs & Systems', to: '/docs/Programming/apis-and-systems' },
      { label: 'Tooling & MLOps (Git, Docker, MLflow)', to: '/docs/Programming/tooling-and-mlops' },
      { label: 'Concurrency & Low-Latency', to: '/docs/Programming/concurrency-and-low-latency' },
    ],
  },
  {
    name: 'Machine Learning',
    blurb: 'Learning from data — models, deep learning & alpha.',
    topics: [
      { label: 'ML Foundations', to: '/docs/Machine_Learning/foundations' },
      { label: 'Regression & Classification', to: '/docs/Machine_Learning/regression-and-classification' },
      { label: 'Bias-Variance & Model Evaluation', to: '/docs/Machine_Learning/model-evaluation' },
      { label: 'Trees, Ensembles & SVM', to: '/docs/Machine_Learning/ensembles-and-svm' },
      { label: 'Unsupervised Learning', to: '/docs/Machine_Learning/unsupervised-learning' },
      { label: 'Natural Language Processing', to: '/docs/Machine_Learning/nlp' },
      { label: 'Neural Networks & Deep Learning', to: '/docs/Machine_Learning/deep-learning' },
      { label: 'Reinforcement Learning', to: '/docs/Machine_Learning/reinforcement-learning' },
      { label: 'ML for Finance', to: '/docs/Machine_Learning/ml-for-finance' },
    ],
  },
];

const pad = (n) => String(n).padStart(2, '0');

// The ")" console: an arc of radius R centred at (CX, H/2) inside the 3D scene.
const R = 300;
const CX = 30;
const H = 600;
const rad = (deg) => (deg * Math.PI) / 180;
const onArc = (r, deg) => [CX + r * Math.cos(rad(deg)), H / 2 + r * Math.sin(rad(deg))];
function arc(r, from, to) {
  const [x1, y1] = onArc(r, from);
  const [x2, y2] = onArc(r, to);
  return `M${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2}`;
}

export default function TutorialHub() {
  const { drafts, sections } = useReadiness();
  const [active, setActive] = useState(0);
  const tabs = useRef([]);
  const stage = useRef(null);
  const f = FIELDS[active];

  // Vertical tablist: arrows/Home/End change subject and keep focus on it.
  function onKeyDown(e) {
    const last = FIELDS.length - 1;
    const next = { ArrowDown: active + 1, ArrowRight: active + 1, ArrowUp: active - 1,
      ArrowLeft: active - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const i = Math.max(0, Math.min(last, next));
    setActive(i);
    tabs.current[i]?.focus();
  }

  // The console leans toward the pointer. CSS variables, so moving the mouse never re-renders React.
  function onPointerMove(e) {
    const el = stage.current;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--px', (x - 0.5).toFixed(3));
    el.style.setProperty('--py', (y - 0.5).toFixed(3));
    el.style.setProperty('--lx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--ly', `${(y * 100).toFixed(1)}%`);
  }
  function onPointerLeave() {
    stage.current.style.setProperty('--px', '0');
    stage.current.style.setProperty('--py', '0');
  }

  return (
    <div className={styles.wrap}>
      <p className={styles.intro}>
        Pick a subject on the left; its topics line up on the arc. Every topic has its own page — a
        growing library of everything on the quant path.
      </p>
      <p className={styles.legend}>
        <span className={styles.statusDraft}>In progress</span> topics are outlines with what&rsquo;s
        planned and where to learn it meanwhile; every other topic is written. Section topics show
        how many notes they hold.
      </p>

      <div
        ref={stage}
        className={styles.stage}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
      >
        <div className={styles.scene}>
          <div className={styles.sway}>
            <div className={styles.rig}>
              <svg className={styles.arcSvg} viewBox={`0 0 ${CX + R + 20} ${H}`} preserveAspectRatio="none" aria-hidden="true">
                <path className={styles.arcLine} d={arc(R, -72, 72)} />
              </svg>

              {/* subjects sit inside the curve, on the arc's left */}
              <div
                role="tablist"
                aria-label="Subjects"
                aria-orientation="vertical"
                className={styles.subjects}
                onKeyDown={onKeyDown}
              >
                {FIELDS.map((s, i) => (
                  <button
                    key={s.name}
                    ref={(el) => { tabs.current[i] = el; }}
                    type="button"
                    role="tab"
                    id={`subj-${i}`}
                    aria-selected={i === active}
                    aria-controls="subj-panel"
                    tabIndex={i === active ? 0 : -1}
                    className={styles.subject}
                    onClick={() => setActive(i)}
                  >
                    <span className={styles.subjectNum}>{pad(i + 1)}</span>
                    <span className={styles.subjectName}>{s.name}</span>
                    <span className={styles.subjectCount}>{s.topics.length}</span>
                  </button>
                ))}
              </div>

              {/* topics ride the arc's right side */}
              <section
                id="subj-panel"
                role="tabpanel"
                aria-labelledby={`subj-${active}`}
                className={styles.panel}
              >
                <ul key={f.name} className={styles.topics}>
                  {f.topics.map((t, k) => (
                    <li key={t.to}>
                      <Link
                        className={styles.topic}
                        to={t.to}
                        style={{ '--i': k - (f.topics.length - 1) / 2, '--k': k }}
                      >
                        <span className={styles.topicDot} />
                        <span className={styles.card}>
                          <span className={styles.topicLabel}>{t.label}</span>
                          <TopicStatus to={t.to} drafts={drafts} sections={sections} />
                          <span className={styles.go}>{'→'}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
