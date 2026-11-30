'use client';
import { useEffect, useRef, useState } from 'react';
import { COLOURS } from '@/lib/content';
import { Arrow } from './Icons';

function Photo({ src, alt }) {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <div className="photo"><img loading="lazy" decoding="async" src={src} alt={alt} onError={() => setOk(false)} /></div>;
}

export default function Colours() {
  const sectionRef = useRef(null), trackRef = useRef(null);
  const [active, setActive] = useState(0);

  // Desktop: pinned horizontal scroll driven by GSAP. Phones/tablets: native swipe with scroll-snap.
  useEffect(() => {
    let mm, cancelled = false;
    (async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')]);
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);
      mm = gsap.matchMedia();
      mm.add('(min-width: 960px)', () => {
        const track = trackRef.current;
        const dist = () => track.scrollWidth - innerWidth;
        const tl = gsap.timeline({
          scrollTrigger: { trigger: sectionRef.current, start: 'top top', end: () => '+=' + dist(), scrub: 1, pin: true, invalidateOnRefresh: true },
        });
        tl.to(track, { x: () => -dist(), ease: 'none' }, 0).to('#barFill', { scaleX: 1, ease: 'none' }, 0);
        track.querySelectorAll('.panel').forEach((p, i) => {
          if (i === 0) return;
          gsap.from(p.querySelectorAll('.sheet'), { xPercent: 60, opacity: 0, stagger: 0.1, ease: 'power2.out',
            scrollTrigger: { trigger: p, containerAnimation: tl, start: 'left 85%', end: 'left 30%', scrub: true } });
          gsap.from(p.querySelector('h3'), { x: 120, ease: 'power2.out',
            scrollTrigger: { trigger: p, containerAnimation: tl, start: 'left 90%', end: 'left 40%', scrub: true } });
        });
      });
    })();
    return () => { cancelled = true; mm?.revert(); };
  }, []);

  // track which panel is in view on the swipe carousel
  useEffect(() => {
    const track = trackRef.current;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setActive(Math.round(track.scrollLeft / track.clientWidth)));
    };
    track.addEventListener('scroll', onScroll, { passive: true });
    return () => { track.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, []);

  const go = i => {
    const track = trackRef.current;
    const n = Math.max(0, Math.min(COLOURS.length - 1, i));
    track.scrollTo({ left: n * track.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  return (
    <section id="colours" ref={sectionRef} aria-roledescription="carousel" aria-label="Colour range">
      <div className="head"><span className="eyebrow">The colour range</span><h2>Choose the colour of your roof.</h2></div>
      <div className="track" id="track" ref={trackRef}>
        {COLOURS.map((c, i) => (
          <div key={c.name} className="panel" role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${COLOURS.length}: ${c.name}`}
            style={{ '--c': c.c, '--d': c.d, '--l': c.l, '--bg-c': c.bg, ...(c.sheet && { '--sc': c.sheet, '--sw': c.sheet }) }}>
            <div>
              <div className="idx">{String(i + 1).padStart(2, '0')} / {String(COLOURS.length).padStart(2, '0')}</div>
              <h3>{c.name}</h3>
              <div className="alt">{c.alt}</div>
              <p>{c.text}</p>
              <div className="sw"><b />{c.tags}</div>
            </div>
            <div className="sheets">
              <div className="sheet" /><div className="sheet" /><div className="sheet" />
              <Photo src={c.img} alt={`${c.name} roof`} />
            </div>
          </div>
        ))}
      </div>

      <div className="cnav">
        <div className="dots" role="tablist" aria-label="Choose colour">
          {COLOURS.map((c, i) => (
            <button key={c.name} type="button" role="tab" aria-selected={i === active} aria-current={i === active} aria-label={c.name} style={{ '--c': c.c }} onClick={() => go(i)}><i /></button>
          ))}
        </div>
        <div className="arrows">
          <button type="button" aria-label="Previous colour" disabled={active === 0} onClick={() => go(active - 1)}><Arrow style={{ transform: 'scaleX(-1)' }} /></button>
          <button type="button" aria-label="Next colour" disabled={active === COLOURS.length - 1} onClick={() => go(active + 1)}><Arrow /></button>
        </div>
      </div>
      <div className="bar"><i id="barFill" /></div>
    </section>
  );
}
