'use client';
import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { PRODUCTS, SHEET_SPECS } from '@/lib/content';
import { Arrow } from './Icons';

const pad = n => String(n).padStart(2, '0');

/** Dark full-bleed product showcase: one product per slide, swipe on phones, tabs + arrows everywhere. */
export default function ProductShowcase() {
  const trackRef = useRef(null);
  const [cur, setCur] = useState(0);

  const go = (i, smooth = true) => {
    const t = trackRef.current;
    if (!t) return;
    i = Math.max(0, Math.min(PRODUCTS.length - 1, i));
    const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    t.scrollTo({ left: i * t.clientWidth, behavior: smooth && !rm ? 'smooth' : 'auto' });
  };

  useEffect(() => {
    const t = trackRef.current;
    const onScroll = () => setCur(Math.round(t.scrollLeft / Math.max(1, t.clientWidth)));
    t.addEventListener('scroll', onScroll, { passive: true });
    // links to one product (#p-id), e.g. from the cards beside the road in the story, open its slide
    const onClick = e => {
      const a = e.target.closest('a[href^="#p-"]');
      if (!a) return;
      const i = PRODUCTS.findIndex(p => '#p-' + p.id === a.getAttribute('href'));
      if (i >= 0) setTimeout(() => go(i, false), 30);
    };
    document.addEventListener('click', onClick);
    return () => { t.removeEventListener('scroll', onScroll); document.removeEventListener('click', onClick); };
  }, []);

  return (
    <div className="ps" aria-roledescription="carousel" aria-label="Zeeshine products">
      <div className="ps-tabs" role="tablist" aria-label="Choose a product">
        {PRODUCTS.map((p, i) => (
          <button key={p.id} type="button" role="tab" aria-selected={i === cur} onClick={() => go(i)}>
            <span className="ps-tab-g">{p.group}</span>{p.short}
          </button>
        ))}
      </div>

      <div className="ps-track" ref={trackRef}>
        {PRODUCTS.map((p, i) => (
          <article className="ps-slide" id={'p-' + p.id} key={p.id} aria-roledescription="slide" aria-label={`${i + 1} of ${PRODUCTS.length}: ${p.name}`}>
            <figure className={'ps-fig' + (p.fit === 'contain' ? ' contain' : '')}>
              <Image src={p.img} width={p.w} height={p.h} alt={p.name} sizes="(min-width: 960px) 40vw, 100vw" />
            </figure>
            <div className="ps-copy">
              <p className="ps-group">{p.group}</p>
              <h3>{p.name}</h3>
              <p className="ps-tag">{p.tag}</p>
              <p className="ps-text">{p.text}</p>
              <ul className="ps-points">{p.points.map(t => <li key={t}>{t}</li>)}</ul>
              {p.specs && (
                <dl className="ps-specs">
                  {SHEET_SPECS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                </dl>
              )}
              <div className="ps-ctas">
                <a className="btn btn-red" href="#quote">Ask for a quote <Arrow /></a>
                {p.group === 'Roofing' && <a className="btn btn-line" href="#colours">See the colours</a>}
              </div>
            </div>
          </article>
        ))}
      </div>

      <div className="ps-nav">
        <button type="button" className="ps-arrow prev" aria-label="Previous product" disabled={cur === 0} onClick={() => go(cur - 1)}><Arrow /></button>
        <button type="button" className="ps-arrow" aria-label="Next product" disabled={cur === PRODUCTS.length - 1} onClick={() => go(cur + 1)}><Arrow /></button>
        <div className="ps-bar" aria-hidden="true"><i style={{ width: `${((cur + 1) / PRODUCTS.length) * 100}%` }} /></div>
        <span className="ps-count" aria-live="polite">{pad(cur + 1)} / {pad(PRODUCTS.length)}</span>
      </div>
    </div>
  );
}
