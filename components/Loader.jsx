'use client';
import { useEffect, useRef } from 'react';

const WHITE = '/images/zeeshine-logo-white.webp';
const COLOR = '/images/zeeshine-logo-color.webp';
const RED = '#F2053C';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Wavy-surface clip path (CSS path(), px units): everything BELOW the wave line.
 * level = y of the mean surface, amp = wave height, phase = horizontal motion.
 */
function wavePath(w, h, level, amp, phase, waves = 1.6) {
  const n = 28, k = (Math.PI * 2 * waves) / w;
  let d = `M0 ${h + 2} L0 ${level + amp * Math.sin(phase)}`;
  for (let i = 1; i <= n; i++) {
    const x = (w * i) / n;
    const y = level + amp * Math.sin(k * x + phase) + amp * 0.35 * Math.sin(k * 2.3 * x - phase * 1.7);
    d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return `path('${d} L${w} ${h + 2} Z')`;
}

/**
 * Brand loader (in the style of wondercement.com):
 *  1. red screen, the white Zeeshine logo fills up with a wavy white "liquid" as the site loads
 *  2. a white wave floods the screen and reveals the full-colour logo on white
 *  3. the loader fades away into the site.
 * Listens for `zs:ready` (3D scene loaded); dispatches `zs:loader-out` as it leaves.
 */
export default function Loader() {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    const fill = el.querySelector('.ld-fill');
    const flood = el.querySelector('.ld-flood');
    const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const repeat = sessionStorage.getItem('zs:loaded') === '1';
    // first visit plays the full intro; later loads in the same tab are quicker
    const MIN_FILL = RM ? 200 : repeat ? 700 : 1900;   // ms the logo fill takes at least
    const FLOOD = RM ? 0 : repeat ? 750 : 1150;         // ms the white wave takes to cover the screen
    const HOLD = RM ? 250 : repeat ? 250 : 650;         // ms the colour logo stays on white

    const html = document.documentElement;
    // development only: ?zsp=… (pinned story position for checking the 3D scene) skips the loader
    if (process.env.NODE_ENV !== 'production' && new URLSearchParams(location.search).has('zsp')) {
      el.classList.add('out', 'done'); window.__zsLoaderOut = true; dispatchEvent(new Event('zs:loader-out'));
      return;
    }
    html.classList.add('is-loading');
    if (repeat) el.classList.add('quick');

    // tint the mobile browser toolbar to match
    const meta = document.querySelector('meta[name="theme-color"]');
    const prevTheme = meta?.getAttribute('content');
    const setTheme = c => meta?.setAttribute('content', c);
    setTheme(RED);

    let ready = !!window.__zsReady, p = 0, raf = 0, phase = 'fill', floodT0 = 0, last = performance.now();
    const t0 = last;
    const onReady = () => { ready = true; };
    addEventListener('zs:ready', onReady);

    let lw = 0, lh = 0, vw = 0, vh = 0;
    const measure = () => {
      lw = fill.offsetWidth; lh = fill.offsetHeight;
      vw = flood.offsetWidth; vh = flood.offsetHeight;
    };
    measure();
    addEventListener('resize', measure);

    const finish = () => {
      phase = 'out';
      el.classList.add('out');
      html.classList.remove('is-loading');
      if (prevTheme) setTheme(prevTheme);
      sessionStorage.setItem('zs:loaded', '1');
      window.__zsLoaderOut = true;
      dispatchEvent(new Event('zs:loader-out'));
      setTimeout(() => el.classList.add('done'), RM ? 350 : 900);
    };

    const tick = now => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const time = now / 1000;

      if (phase === 'fill') {
        // creep towards 88% while assets load; never run ahead of the minimum show time
        const cap = Math.min(ready ? 1 : 0.88, (now - t0) / MIN_FILL);
        p += (cap - p) * (1 - Math.exp(-dt * (ready ? 7 : 2.4)));
        if (ready && cap >= 1 && p > 0.996) p = 1;
        // liquid inside the logo: surface rises from the bottom, wave calms near the top
        const amp = lh * 0.06 * (1 - p * 0.6);
        const level = (1 - p) * (lh + amp * 2) - amp;
        fill.style.clipPath = wavePath(lw, lh, level, amp, time * 4.2, 1.3);
        if (p === 1) {
          phase = 'flood'; floodT0 = now + (RM ? 0 : 220);
          setTheme('#ffffff');
        }
      }

      if (phase === 'flood') {
        const t = FLOOD ? clamp((now - floodT0) / FLOOD) : 1;
        const e = easeInOut(t);
        // big white wave rolls up from below the screen; tallest mid-way, flat at the end
        const amp = vh * 0.055 * Math.sin(Math.PI * Math.min(1, t * 1.1)) + 1;
        const level = vh + amp * 2 - e * (vh + amp * 4);
        flood.style.clipPath = wavePath(vw, vh, level, amp, time * 3.4 + t * 5, 1.15);
        if (t >= 1) {
          flood.style.clipPath = 'none';
          phase = 'hold';
          setTimeout(finish, HOLD);
        }
      }

      if (phase !== 'out' && phase !== 'hold') raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('zs:ready', onReady);
      removeEventListener('resize', measure);
      html.classList.remove('is-loading');
      if (prevTheme) setTheme(prevTheme);
    };
  }, []);

  return (
    <div className="loader" ref={ref} aria-hidden="true">
      {/* eslint-disable @next/next/no-img-element */}
      {/* stage 1: red */}
      <img className="mk mk-z" src="/images/mark-z.webp" alt="" />
      <img className="mk mk-roof" src="/images/mark-roof.webp" alt="" />
      <div className="ld-logo">
        <img className="ld-base" src={WHITE} alt="" width="1000" height="396" fetchPriority="high" />
        <img className="ld-fill" src={WHITE} alt="" width="1000" height="396" />
      </div>
      {/* stage 2: the white wave, carrying the colour logo in exactly the same spot */}
      <div className="ld-flood">
        <div className="ld-logo">
          <img src={COLOR} alt="" width="1000" height="396" fetchPriority="high" />
        </div>
      </div>
      {/* eslint-enable @next/next/no-img-element */}
    </div>
  );
}
