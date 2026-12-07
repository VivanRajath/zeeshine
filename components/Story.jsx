'use client';
import { useEffect, useRef } from 'react';
import Image from 'next/image';
import { LOGO } from '@/lib/content';
import { Arrow } from './Icons';
import Loader from './Loader';

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

export default function Story() {
  const canvasRef = useRef(null), stageRef = useRef(null), storyRef = useRef(null);

  useEffect(() => {
    const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let dispose = () => {}, cancelled = false, heroDone = false, gsapCtx;

    // scene ready -> tell the loader to finish its fill and lift away
    const fireReady = () => { if (cancelled) return; window.__zsReady = true; dispatchEvent(new Event('zs:ready')); };
    // the hero copy animates in as the loader lifts
    const fireHero = async () => {
      if (heroDone || cancelled) return; heroDone = true;
      if (!RM) {
        const { gsap } = await import('gsap');
        if (cancelled) return;
        gsapCtx = gsap.context(() => gsap.from('.hero-copy > *', { y: 34, opacity: 0, stagger: 0.09, duration: 0.9, ease: 'power3.out' }), stageRef.current);
      }
      setTimeout(() => document.getElementById('hl')?.classList.add('on'), 700);
    };
    addEventListener('zs:loader-out', fireHero);
    const fallback = setTimeout(fireReady, 6000);

    if (!hasWebGL()) {
      document.documentElement.classList.add('no-gl');
      fireReady();
    } else {
      // three.js is loaded on demand so the page shell paints first
      import('@/lib/storyScene').then(({ initStory }) => {
        if (cancelled) return;
        try {
          dispose = initStory({
            canvas: canvasRef.current, stage: stageRef.current, story: storyRef.current,
            logoUrl: LOGO, fontFamily: getComputedStyle(document.body).fontFamily.split(',')[0],
            reducedMotion: RM, onReady: fireReady,
          });
        } catch (e) {
          console.error(e);
          document.documentElement.classList.add('no-gl');
          fireReady();
        }
      });
    }
    return () => { cancelled = true; clearTimeout(fallback); removeEventListener('zs:loader-out', fireHero); gsapCtx?.revert(); dispose(); };
  }, []);

  return (
    <>
      <Loader />

      <section id="story" ref={storyRef} aria-label="From our plant to your roof">
        <div className="stage" ref={stageRef}>
          <canvas id="gl" ref={canvasRef} aria-hidden="true" />
          <div className="stage-ui">
            <div className="ov hero-ov" data-hero>
              <div className="hero-copy">
                <span className="eyebrow">Colour coated roofing sheets</span>
                <h1>Roofs that <span className="hl" id="hl">shine</span> through every season.</h1>
                <p>Zeeshine sheets are made to last: they stand up to heavy rain, intense sun and strong winds, resist rust, and keep their colour for years.</p>
                <div className="hero-ctas">
                  <a className="btn btn-red" href="#bulk"><span className="d-only">Request a bulk quote</span><span className="m-only">Bulk quote</span> <Arrow /></a>
                  <a className="btn btn-ghost" href="#colours">Explore colours</a>
                </div>
                <div className="chips" aria-label="Available colours">
                  {['--ruby', '--jade', '--celes', '--pearl'].map(v => <span key={v} style={{ background: `var(${v})` }} />)}
                  <small>4 signature colours</small>
                </div>
              </div>
              <div className="scroll-cue"><b />Scroll to follow a delivery</div>
            </div>

            <div className="ov cap" data-in=".115" data-out=".285">
              <div className="n">01 — On the road</div>
              <h2>Straight from our plant to your site.</h2>
              <p>Every load leaves Zeemium Industries in Kaladhungi, Uttarakhand, packed and ready for bulk orders.</p>
            </div>
            <div className="ov cap right" data-in=".315" data-out=".52">
              <div className="n">02 — Unloaded</div>
              <h2>Doors open. Sheets down.</h2>
              <p>The container opens at the back, the bundle comes off on site, and the truck heads out for the next delivery.</p>
            </div>
            <div className="ov cap" data-in=".585" data-out=".755">
              <div className="n">03 — Installed</div>
              <h2>Sheet by sheet, roof by roof.</h2>
              <p>Trapezoidal profiles lock together and are screwed down along the ribs, so the roof stays tight in every season.</p>
            </div>
            <div className="ov cap right" data-in=".775" data-out=".835">
              <div className="n">04 — The neighbourhood</div>
              <h2>One roof becomes a town.</h2>
              <p>Homes, warehouses and farm sheds across the hills, each in the colour its owner chose.</p>
            </div>
            <div className="ov cap" data-in=".845" data-out=".915">
              <div className="n">05 — The monsoon</div>
              <h2>Then the rain comes.</h2>
              <p>Heavy rainfall, strong winds and extreme temperatures. Zeeshine roofs keep their strength and their colour.</p>
            </div>
            <div className="ov sky-copy" data-in=".955" data-out="9">
              <Image src={LOGO} alt="Zeeshine" width={900} height={356} sizes="(min-width: 760px) 300px, 58vw" />
              <span className="eyebrow">About Zeeshine</span>
              <h2>Colour that <em>keeps</em><br />its promise.</h2>
              <p>Zeeshine is the colour coated roofing brand of Zeemium Industries, Uttarakhand. We make high-quality metal sheets that are durable, good looking and practical, so every roof we supply serves its owner for the long run.</p>
              <div className="stats">
                <div><b>4</b><span>signature colours</span></div>
                <div><b>100%</b><span>recyclable steel</span></div>
                <div><b>All-weather</b><span>anti-corrosion coating</span></div>
              </div>
            </div>

            <div className="rail" aria-hidden="true">
              <em id="railN">00</em><span id="railT">The plant</span><span className="rbar"><i id="railBar" /></span>
            </div>
          </div>
        </div>
        <span className="anchor" id="about" />
      </section>
    </>
  );
}
