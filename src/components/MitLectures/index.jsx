import React, { useState } from 'react';
import Link from '@docusaurus/Link';
import MIT from './mit';
import base from '../LecturePlayer/styles.module.css';
import styles from './styles.module.css';

// MIT 18.S096 / 18.642 lectures for one topic page. `lectures` are keys in mit.js with a video;
// `more` are keys for problem sets, case studies and extra slides on the same topic.
function fileLink([label, path], title) {
  if (path.endsWith('.pdf')) {
    const to = `/read?file=${encodeURIComponent(path)}&title=${encodeURIComponent(`${title}: ${label}`)}`;
    return <Link key={path} to={to}>{label}</Link>;
  }
  return <a key={path} href={path} target="_blank" rel="noopener noreferrer">{label}</a>;
}

function Files({ entry }) {
  return (
    <span className={styles.files}>
      {entry.files.map((f) => fileLink(f, entry.title))}
    </span>
  );
}

export default function MitLectures({ lectures = [], more = [] }) {
  const videos = lectures.map((k) => [k, MIT[k]]).filter(([, e]) => e && e.yt);
  const extras = more.map((k) => [k, MIT[k]]).filter(([, e]) => e);
  const [current, setCurrent] = useState(0);
  const [, entry] = videos[current] || [];

  return (
    <section className={base.wrap} aria-label="MIT lectures for this topic">
      {entry && (
        <>
          <div className={base.frame}>
            <iframe
              key={entry.yt}
              src={`https://www.youtube-nocookie.com/embed/${entry.yt}?rel=0&cc_load_policy=1&hl=en`}
              title={`MIT ${entry.course}, ${entry.title}`}
              loading="lazy"
              allow="encrypted-media; picture-in-picture; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
          {entry.files.length > 0 && (
            <p className={styles.now}>
              <b>{entry.title}</b> <span className={styles.course}>{entry.course}</span>
              <Files entry={entry} />
            </p>
          )}
        </>
      )}
      {videos.length > 1 && (
        <ol className={base.list}>
          {videos.map(([k, e], i) => (
            <li key={k}>
              <button
                type="button"
                className={i === current ? base.active : base.item}
                aria-current={i === current ? 'true' : undefined}
                onClick={() => setCurrent(i)}
              >
                <span className={styles.tag}>{e.course.match(/\d{4}/)[0]}</span>
                {e.title}
              </button>
            </li>
          ))}
        </ol>
      )}
      {extras.length > 0 && (
        <div className={styles.more}>
          <h4>Problem sets, case studies and extra slides</h4>
          <ul>
            {extras.map(([k, e]) => (
              <li key={k}>
                <span>{e.title}</span> <span className={styles.course}>{e.course}</span>
                <Files entry={e} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className={base.credit}>
        From MIT OpenCourseWare:{' '}
        <a href="https://ocw.mit.edu/courses/18-s096-topics-in-mathematics-with-applications-in-finance-fall-2013/" target="_blank" rel="noopener noreferrer">
          18.S096 (Fall 2013)
        </a>{' '}
        and{' '}
        <a href="https://ocw.mit.edu/courses/18-642-topics-in-mathematics-with-applications-in-finance-fall-2024/" target="_blank" rel="noopener noreferrer">
          18.642 (Fall 2024)
        </a>
        , <i>Topics in Mathematics with Applications in Finance</i>, by Peter Kempthorne, Choongbum Lee,
        Vasily Strela and Jake Xia. Licensed{' '}
        <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0</a>.
        Videos have English captions; slides and problem sets open in the reader. The full course in
        order: <Link to="/docs/Finance/mit-quant-finance-course">MIT course guide</Link>.
      </p>
    </section>
  );
}
