import remarkMath from 'remark-math';

import rehypeKatex from 'rehype-katex';

import {themes as prismThemes} from 'prism-react-renderer';

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: 'Joyeb Kashyeb',
  tagline: 'Math, markets & machine learning — a quantitative finance journey.',
  favicon: 'img/favicon.svg',

  future: {
    v4: true,
  },

  markdown: {
    format: 'detect',
  },

  url: 'https://joyebkashyeb.com.np',
  baseUrl: '/',

  organizationName: 'Kashyeb57',
  projectName: 'quant-finance-journey',
  trailingSlash: false,

  onBrokenLinks: 'throw',

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  // Owner-only visitor beacon → Cloudflare Worker at /_a/collect.
  // No-ops until the Worker in ./analytics is deployed; never breaks the site.
  clientModules: ['./src/clientModules/analytics.js', './src/clientModules/pageTransition.js', './src/clientModules/webmcp.js', './src/clientModules/navEscape.js'],

  // SEO: structured data so search engines understand who/what this site is.
  headTags: [
    // Warm the font-CDN connection so the display face paints without FOUT.
    {
      tagName: 'link',
      attributes: {rel: 'preconnect', href: 'https://fonts.googleapis.com'},
    },
    {
      tagName: 'link',
      attributes: {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossorigin: 'anonymous',
      },
    },
    {
      tagName: 'script',
      attributes: {type: 'application/ld+json'},
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: 'Joyeb Kashyeb',
        url: 'https://joyebkashyeb.com.np',
        jobTitle: 'Computer Science student (data science concentration, minor in Mathematics)',
        affiliation: {'@type': 'CollegeOrUniversity', name: 'Jacksonville State University'},
        knowsAbout: [
          'Quantitative Finance', 'Derivatives Pricing', 'Monte Carlo Simulation',
          'Probability', 'Statistics', 'Python', 'SQL',
        ],
        sameAs: [
          'https://github.com/Kashyeb57',
          'https://www.linkedin.com/in/joyeb-kashyeb',
          'https://www.instagram.com/kashyeb57/',
        ],
      }),
    },
  ],

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          remarkPlugins: [remarkMath],
          rehypePlugins: [rehypeKatex],
          sidebarPath: './sidebars.js',
          // "Edit this page" opens the GitHub editor on this repo —
          // the one-click, no-code way to fix or extend any note.
          editUrl:
            'https://github.com/Kashyeb57/quant-finance-journey/edit/main/',
          showLastUpdateTime: true,
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      }),
    ],
  ],

  // Counts notes and interactive labs at build time for the homepage stat rail,
  // so those numbers can never drift from the content again.
  plugins: [
    './plugins/content-stats.js',
    // Public metadata catalog (/webmcp/index.json) for the read-only WebMCP tools.
    './plugins/webmcp-catalog.js',
    // lightweight-charts (Terminal chart) is ESM-only and draws on a canvas, so
    // it only ever loads in the browser. The server render never needs it; an
    // empty stand-in there keeps the CommonJS server bundle from tripping on it.
    () => ({
      name: 'browser-only-charts',
      configureWebpack: (_config, isServer) =>
        isServer ? {resolve: {alias: {'lightweight-charts': false}}} : {},
    }),
  ],

  // Offline search across every note. Builds a Lucene index at compile time
  // and ships it with the static site — no Algolia account, no external service,
  // nothing to pay for, and it keeps working if a third party goes away.
  themes: [
    [
      '@easyops-cn/docusaurus-search-local',
      {
        hashed: true,              // cache-bust the index between deploys
        indexDocs: true,           // the docs/ notes
        indexPages: true,          // the standalone pages too (portfolio, books, events…)
        docsRouteBasePath: '/docs',
        highlightSearchTermsOnTargetPage: true,
        explicitSearchResultPath: true,
        searchBarShortcutHint: false,
      },
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      image: 'img/social-card.png',
      metadata: [
        {
          name: 'description',
          content:
            'Quantitative finance notes by Joyeb Kashyeb — interactive lessons on mathematics, probability, statistics, finance, economics, machine learning and Python, with runnable code and hands-on pricing labs.',
        },
        {
          name: 'keywords',
          content:
            'quantitative finance, quant, derivatives, black-scholes, probability, statistics, python, machine learning, Joyeb Kashyeb',
        },
        {name: 'twitter:card', content: 'summary_large_image'},
        {name: 'author', content: 'Joyeb Kashyeb'},
      ],
      colorMode: {
        defaultMode: 'dark',
        disableSwitch: true,
        respectPrefersColorScheme: false,
      },
      docs: {
        sidebar: {
          hideable: true,
          autoCollapseCategories: false,
        },
      },
      navbar: {
        title: 'Joyeb Kashyeb',
        hideOnScroll: false,
        logo: {
          alt: 'Joyeb Kashyeb — Quant Finance',
          src: 'img/logo.svg',
        },
        // Recruiter path first: Projects, then the notes, then the side tools.
        // Every old page still exists; it just lives inside a group now.
        items: [
          {to: '/projects', label: 'Projects', position: 'left'},
          {
            type: 'dropdown',
            label: 'Learn',
            position: 'left',
            items: [
              {to: '/tutorial', label: 'Tutorial hub'},
              {to: '/docs/Introduction_and_Goals/overview', label: 'Start here'},
              {to: '/roadmap', label: 'Roadmap'},
              {to: '/notebook', label: 'Python notebook'},
            ],
          },
          {
            label: 'Reading',
            position: 'left',
            items: [
              {to: '/books', label: 'Books'},
              {to: '/research', label: 'Research papers'},
              {to: '/resources', label: 'Resources'},
              {to: '/scope', label: 'Quant firms'},
            ],
          },
          {
            label: 'Markets',
            position: 'left',
            items: [
              {to: '/terminal', label: 'Market terminal'},
              {to: '/events', label: 'Big events'},
              {to: '/portfolio', label: 'Paper portfolio'},
              {to: '/brain', label: 'Brain (research model)'},
            ],
          },
          {to: '/about', label: 'About', position: 'right'},
          {
            to: '/about#where-to-find-me',
            label: 'Contact',
            position: 'right',
            className: 'navbar-contact',
            activeBaseRegex: '^$',
          },
        ],
      },
      footer: {
        style: 'dark',
        links: [
          {
            title: 'Learn',
            items: [
              {label: 'Start here', to: '/docs/Introduction_and_Goals/overview'},
              {label: 'Tutorial hub', to: '/tutorial'},
              {label: 'Roadmap', to: '/roadmap'},
              {label: 'Derivatives lab', to: '/docs/Finance/derivatives'},
            ],
          },
          {
            title: 'Explore',
            items: [
              {label: 'Market terminal', to: '/terminal'},
              {label: 'Big Events', to: '/events'},
              {label: 'Projects', to: '/projects'},
              {label: 'Books', to: '/books'},
              {label: 'Research Papers', to: '/research'},
              {label: 'Resources', to: '/resources'},
            ],
          },
          {
            title: 'Site',
            items: [
              {label: 'About', to: '/about'},
              {
                label: 'Site source',
                href: 'https://github.com/Kashyeb57/quant-finance-journey',
              },
            ],
          },
          {
            title: 'Connect',
            items: [
              {label: 'LinkedIn', href: 'https://www.linkedin.com/in/joyeb-kashyeb'},
              {label: 'GitHub profile', href: 'https://github.com/Kashyeb57'},
              {label: 'Instagram', href: 'https://www.instagram.com/kashyeb57/'},
              {label: 'Email', href: 'mailto:kashyeb005@gmail.com'},
            ],
          },
        ],
        copyright: `© ${new Date().getFullYear()} Joyeb Kashyeb · Quantitative finance · Educational content, not financial advice`,
      },
      prism: {
        theme: prismThemes.oneLight,
        darkTheme: prismThemes.oneDark,
        additionalLanguages: ['python', 'bash', 'json'],
      },
    }),

  stylesheets: [
    {
      href: 'https://cdn.jsdelivr.net/npm/katex@0.16.28/dist/katex.min.css',
      type: 'text/css',
      crossorigin: 'anonymous',
    },
    {
      href: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&family=Caveat:wght@400;600;700&family=Kalam:wght@300;400;700&display=swap',
      type: 'text/css',
    },
  ],
};

export default config;
