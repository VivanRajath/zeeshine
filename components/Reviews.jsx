'use client';
import { useState } from 'react';
import Image from 'next/image';
import { REVIEWS, SWATCH } from '@/lib/content';
import { Arrow } from './Icons';

const pad = n => String(n).padStart(2, '0');

/** One review at a time: a red brand card beside the quote, with arrows. */
export default function Reviews() {
  const [i, setI] = useState(0);
  const r = REVIEWS[i], n = REVIEWS.length;
  return (
    <div className="rv">
      <div className="rv-card" aria-hidden="true">
        <Image src="/images/zeeshine-logo-white.webp" width={1000} height={396} alt="" sizes="220px" />
        <span className="rv-mark">&ldquo;</span>
        <span className="rv-roof"><i style={{ background: SWATCH[r.roof] }} />{r.roof} roof</span>
      </div>
      <figure className="rv-quote" aria-live="polite">
        <div className="stars" aria-label={`${r.stars} out of 5`}>{'★'.repeat(r.stars) + '☆'.repeat(5 - r.stars)}</div>
        <blockquote>{r.q}</blockquote>
        <figcaption><b>{r.name}</b><span>{r.role}</span></figcaption>
        <div className="rv-nav">
          <button type="button" className="ps-arrow prev light" aria-label="Previous review" onClick={() => setI((i - 1 + n) % n)}><Arrow /></button>
          <button type="button" className="ps-arrow light" aria-label="Next review" onClick={() => setI((i + 1) % n)}><Arrow /></button>
          <span className="rv-count">{pad(i + 1)} / {pad(n)}</span>
        </div>
      </figure>
    </div>
  );
}
