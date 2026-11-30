'use client';
import { useEffect } from 'react';

/** Smooth scrolling (desktop wheel; touch stays native), anchor links and scroll reveals. */
export default function Motion() {
  useEffect(() => {
    const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let lenis, ctx, cancelled = false, tick;
    const reveals = [...document.querySelectorAll('.reveal')];

    const onClick = e => {
      const a = e.target.closest('a[href^="#"]');
      if (!a) return;
      const id = a.getAttribute('href');
      const t = id === '#top' ? document.body : document.querySelector(id);
      if (!t) return;
      e.preventDefault();
      // wait a frame so a closing drawer can release the scroll lock first
      requestAnimationFrame(() => {
        if (lenis) lenis.scrollTo(t, { offset: 0, force: true });
        else t.scrollIntoView({ behavior: RM ? 'auto' : 'smooth' });
        history.replaceState(null, '', id === '#top' ? location.pathname : id);
      });
    };
    document.addEventListener('click', onClick);

    (async () => {
      const [{ gsap }, { ScrollTrigger }, { default: Lenis }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger'), import('lenis')]);
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);
      ScrollTrigger.config({ ignoreMobileResize: true });

      if (RM) { reveals.forEach(r => { r.style.opacity = 1; r.style.transform = 'none'; }); return; }

      lenis = new Lenis({ lerp: 0.1 }); // touch devices keep native momentum scrolling (syncTouch is off)
      window.__lenis = lenis;
      lenis.on('scroll', ScrollTrigger.update);
      tick = t => lenis.raf(t * 1000);
      gsap.ticker.add(tick); gsap.ticker.lagSmoothing(0);

      ctx = gsap.context(() => {
        reveals.forEach(r => gsap.to(r, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', scrollTrigger: { trigger: r, start: 'top 90%', once: true } }));
      });
      document.fonts?.ready.then(() => !cancelled && ScrollTrigger.refresh());
    })();

    return () => {
      cancelled = true;
      document.removeEventListener('click', onClick);
      ctx?.revert();
      if (tick) import('gsap').then(({ gsap }) => gsap.ticker.remove(tick));
      lenis?.destroy(); window.__lenis = undefined;
    };
  }, []);
  return null;
}
