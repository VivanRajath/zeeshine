'use client';
import { useEffect, useRef } from 'react';
import { LOGO } from '@/lib/content';

/**
 * Footer brand strip: when it scrolls into view, a long Zeeshine truck drives slowly in from the
 * left and parks in the middle, showing the logo on its side. With reduced motion it is simply
 * parked there. Without WebGL (or if the truck can't load) the plain logo shows instead.
 */
export default function FooterTruck() {
  const stripRef = useRef(null), canvasRef = useRef(null);

  useEffect(() => {
    const strip = stripRef.current;
    if (document.documentElement.classList.contains('no-gl')) return;
    const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.classList.add('gl'); // 3D truck takes over from the plain logo
    let cancelled = false, ctl = null, visible = false, started = false, giveUp = 0;
    const fallback = () => { if (!started) { started = true; strip.classList.remove('gl'); ctl?.dispose(); ctl = null; } };

    const run = () => {
      if (visible && !started && !giveUp) giveUp = setTimeout(fallback, 5000);
      if (!ctl || !visible || started) return;
      started = true; clearTimeout(giveUp);
      if (RM) ctl.park(); else ctl.driveIn();
    };
    // start loading well before the footer arrives; drive in once it is properly on screen
    const near = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      near.disconnect();
      import('@/lib/footerTruck')
        .then(({ initFooterTruck }) => (cancelled ? null : initFooterTruck({ canvas: canvasRef.current, strip })))
        .then(c => { if (!c) return; if (cancelled || started) return c.dispose(); ctl = c; run(); })
        .catch(err => { console.warn('[zeeshine] footer truck', err); fallback(); });
    }, { rootMargin: '900px 0px' });
    const onScreen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }, { threshold: 0.6 });
    near.observe(strip); onScreen.observe(strip);
    return () => { cancelled = true; clearTimeout(giveUp); near.disconnect(); onScreen.disconnect(); ctl?.dispose(); };
  }, []);

  return (
    <div className="ftruck" ref={stripRef}>
      <div className="wrap ftruck-in">
        <img className="ftruck-logo" src={LOGO} alt="Zeeshine" width={900} height={356} loading="lazy" decoding="async" />
      </div>
      <canvas ref={canvasRef} className="ftruck-cv" role="img" aria-label="Zeeshine delivery truck" />
    </div>
  );
}
