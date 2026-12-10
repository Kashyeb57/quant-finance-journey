import React, { useState } from 'react';
import LECTURES from './lectures';
import styles from './styles.module.css';

// One player plus a pick-list for a chapter's lectures. `from` and `to` are playlist
// positions (1-based, inclusive); non-course videos in that range are skipped.
// Captions: the videos only carry Hindi auto-captions, so we ask the player for English
// (cc_lang_pref), which YouTube serves as an auto-translation where it can.
export default function LecturePlayer({ from, to }) {
  const items = [];
  for (let n = from; n <= to; n++) if (LECTURES[n - 1]) items.push([n, ...LECTURES[n - 1]]);
  const [current, setCurrent] = useState(0);
  const [n, id, title] = items[current];
  const src = `https://www.youtube-nocookie.com/embed/${id}?rel=0&cc_load_policy=1&cc_lang_pref=en&hl=en`;

  return (
    <section className={styles.wrap} aria-label="Lectures for this chapter">
      <div className={styles.frame}>
        <iframe
          key={id}
          src={src}
          title={`Lecture ${n}: ${title}`}
          loading="lazy"
          allow="encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
      {items.length > 1 && (
        <ol className={styles.list}>
          {items.map(([num, , t], i) => (
            <li key={num}>
              <button
                type="button"
                className={i === current ? styles.active : styles.item}
                aria-current={i === current ? 'true' : undefined}
                onClick={() => setCurrent(i)}
              >
                <span className={styles.num}>{num}</span>
                {t}
              </button>
            </li>
          ))}
        </ol>
      )}
      <p className={styles.credit}>
        Lectures: <b>DSA Series</b> by Shradha Khapra,{' '}
        <a href="https://www.youtube.com/@ApnaCollegeOfficial" target="_blank" rel="noopener noreferrer">
          Apna College
        </a>
        . Taught in Hindi. For English subtitles, open the player&rsquo;s settings (gear) &rarr;
        Subtitles/CC &rarr; Auto-translate &rarr; English. The written notes below are my own.
      </p>
    </section>
  );
}
