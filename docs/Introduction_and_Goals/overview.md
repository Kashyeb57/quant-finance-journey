---
sidebar_position: 1
title: Overview
description: Why quantitative finance, what this site covers, and how to use the roadmap.
---

# Introduction & Goals

Why quantitative finance, what this site covers, and how to use the roadmap.

## Why quantitative finance

I'm a computer science student concentrating in data science, and at some point coding exercises stopped being enough — I wanted to work on problems where mathematics, probability, and real markets collide. Quantitative finance is exactly that intersection: you take an idea about how prices move, express it as a model, and then the market tells you whether you were right. That feedback loop — theory, simulation, evidence — is what pulled me in, and this site is where I document the climb.

## What this site is

- **A living study system** — notes, interactive labs, quizzes, and projects, built as I learn each topic.
- **Not a finished textbook** — pages marked *in progress* are actively being written. The status badges on the homepage tell you honestly what's ready.
- **Built around one principle** — if I can't simulate or test an idea, I don't trust that I've understood it. That's why the Python runs in your browser and the pricing models have sliders.

## What's covered

Seven subject areas, each with its own section of notes:

| Subject | What it covers |
|---|---|
| [Finance](/docs/Finance/derivatives) | Derivatives, fixed income, FX, CAPM, and risk — the instruments and the models that price them. |
| [Mathematics](/docs/Mathematics/stochastic-calculus) | Calculus through stochastic calculus — the machinery behind every pricing model. |
| [Statistics](/docs/Statistics/descriptive-statistics) | Inference, regression, time series, and Bayesian methods — drawing conclusions from data. |
| [Probability](/docs/Probability/distributions) | Distributions, conditional probability, and stochastic processes — the language of uncertainty. |
| [Economics](/docs/Economics/interest-rates) | Interest rates, macro, and policy — the forces that move the markets quants model. |
| [Programming](/docs/Programming/Python) | Python (fully runnable in the browser), data structures, and systems for quant work. |
| [Machine Learning](/docs/Machine_Learning/overview) | Regression to deep learning, aimed at financial applications. |

## New here? A first path

If you're starting from scratch, take these in order. Each one is a finished note, and each builds on the one before:

1. **Python basics** — [Syntax & Semantics](/docs/Programming/Python/python-basics/syntax-and-semantics), then [Variables](/docs/Programming/Python/python-basics/variables). Every code block runs in your browser.
2. **Summarising data** — [Measures of Central Tendency](/docs/Statistics/descriptive-statistics/summary-measures/central-tendency), then [Standard Deviation](/docs/Statistics/descriptive-statistics/summary-measures/standard-deviation).
3. **Probability** — [Probability Foundations](/docs/Probability/foundations), then [Conditional Probability](/docs/Probability/conditional-probability).
4. **Distributions** — [PMF, PDF & CDF](/docs/Probability/distributions/foundations/pmf-pdf-cdf), then [the Normal distribution](/docs/Probability/distributions/continuous/normal).
5. **Calculus** — [Limits & Derivatives](/docs/Mathematics/Calculus/single-variable-calculus/limits-and-derivatives).
6. **Markets** — [Interest Rates](/docs/Economics/interest-rates), then [Derivatives](/docs/Finance/derivatives), where the first pricing lab lives.

After that, the [Roadmap](/roadmap) picks up where this leaves off.

## How to use this site

Once you know your footing, there are three good ways in:

1. **Follow the structured path** — start at the [Roadmap](/roadmap), pick a level, and work topic by topic. Progress is trackable: tick off each node as you learn it.
2. **Explore by subject** — go to the [Tutorial hub](/tutorial), pick a field, pick a topic.
3. **Already comfortable with the maths? Play with ideas immediately** — jump straight to [Stochastic Calculus](/docs/Mathematics/stochastic-calculus), [Distributions](/docs/Probability/distributions), or [Derivatives](/docs/Finance/derivatives). All three have live interactive labs: simulate Brownian motion, bend the bell curve, price options with sliders.

## Master's options

This site is also my preparation for a master's in quantitative finance. The programs I'm aiming
for, in order:

### Option 1: WorldQuant University, MSc in Financial Engineering

[WorldQuant University's MScFE](https://www.wqu.edu/mscfe) is a two-year, fully online master's,
free of tuition and accredited by the Distance Education Accrediting Commission (DEAC). It runs as
nine seven-week courses taken one at a time, then a capstone project. Each course lines up with a
part of this site I'm already building:

| WQU course | Where I'm preparing for it here |
|---|---|
| 1. Financial Markets | [Forwards & Futures](/docs/Forwards-and-Futures), [Derivatives](/docs/Finance/derivatives), [Fixed Income](/docs/Finance/fixed-income) |
| 2. Financial Data | [Python](/docs/Programming/Python), [Descriptive Statistics](/docs/Statistics/descriptive-statistics), [Linear Algebra](/docs/Mathematics/linear-algebra) |
| 3. Financial Econometrics | [Regression Analysis](/docs/Statistics/regression-analysis), [Time Series](/docs/Statistics/time-series), [Bayesian Inference](/docs/Statistics/bayesian-inference) |
| 4. Derivative Pricing | [Stochastic Calculus](/docs/Mathematics/stochastic-calculus), [Black-Scholes in the bootcamp](/docs/Finance/Quant_Finance_Bootcamp/Quant_Modeling_Stochastic_Processes/black-scholes-theory) |
| 5. Stochastic Modeling | [Stochastic Processes](/docs/Probability/stochastic-processes), [Interest rate models](/docs/Finance/Quant_Finance_Bootcamp/Stochastic_Interest_Rate_Modeling) |
| 6. Machine Learning in Finance | [Machine Learning](/docs/Machine_Learning/overview), [ML for Finance](/docs/Machine_Learning/ml-for-finance) |
| 7. Deep Learning for Finance | [Deep Learning](/docs/Machine_Learning/deep-learning) |
| 8. Portfolio Management | [CAPM](/docs/Finance/capm), [Portfolio measurement in the bootcamp](/docs/Finance/Quant_Finance_Bootcamp/Quant_Investing_Portfolio_Management/returns-volatility-correlation) |
| 9. Risk Management | [Value at Risk](/docs/Finance/Quant_Finance_Bootcamp/Value_at_Risk), [Valuation & Risk](/docs/Finance/valuation-and-risk) |

The admission test asks for 75% on quantitative material, which the Mathematics, Probability and
Statistics sections here are built to cover. MIT's free course
[Topics in Mathematics with Applications in Finance](/docs/Finance/mit-quant-finance-course) covers
much of the same ground and is folded into those pages.

## My current focus

Right now I'm working through stochastic calculus and derivatives pricing, with Bayesian inference next in line — updating the notes and building the interactive labs as I go. If a page says *notes coming soon*, that's where I haven't caught up to my own roadmap yet.
