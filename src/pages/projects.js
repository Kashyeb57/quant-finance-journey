import React from 'react';
import Layout from '@theme/Layout';
import PageHeader from '@site/src/components/PageHeader';
import Heading from '@theme/Heading';
import Projects from '@site/src/components/Projects';

export default function ProjectsPage() {
  return (
    <Layout title="Projects" description="Joyeb Kashyeb's projects, ranked: QuantProof (structured-note pricing from SEC filings), Indicator Lab (trading signals tested on held-out data), Brain (a pre-registered market test), a MySQL business-rules database, a Java team project and this site.">
      <PageHeader
        eyebrow="Selected work"
        title="Projects"
        subtitle="What I’ve built, and how I checked it."
      />
      <main>
        <Projects />
      </main>
    </Layout>
  );
}
