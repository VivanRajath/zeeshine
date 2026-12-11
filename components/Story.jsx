'use client';
import { useEffect, useRef } from 'react';
import Image from 'next/image';
import { COLOURS, FEATURES, LOGO, MAPS_URL, PRODUCTS } from '@/lib/content';
import { Arrow, FeatureIcon } from './Icons';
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
      import('@/lib/storyScene2').then(({ initStory }) => {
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
          {/* giant faint words that slide behind the truck (under the transparent 3D canvas) */}
          <div className="uc-back" aria-hidden="true"><div className="uc-giant" data-giant>Our colours</div></div>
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

            <div className="uc-kmh" data-kmh aria-hidden="true"><b>0</b> km/h</div>

            {/* the dark panel the truck drives along in the side view; its cards slide past */}
            <div className="uc-panel" data-panel>
              <div className="uc-track" data-track>
                <div className="uc-intro">
                  <span className="eyebrow">Four signature colours</span>
                  <h2>Four colours, <em>every</em> season.</h2>
                  <p>Every Zeeshine sheet carries a coating made to hold its colour through sun, rain and years of weather.</p>
                </div>
                {COLOURS.map((c, i) => (
                  <article className="uc-card" key={c.name}>
                    <i style={{ background: `repeating-linear-gradient(90deg, ${c.d} 0 6px, ${c.l} 6px 9px, ${c.sheet || c.c} 9px 26px)` }} />
                    <span className="no">0{i + 1}</span>
                    <h3>{c.name}</h3>
                    <small>{c.tags}</small>
                    <p>{c.text}</p>
                  </article>
                ))}
                <div className="uc-end"><a className="btn btn-red" href="#colours">See every colour <Arrow /></a></div>
              </div>
            </div>

            {/* content that sits beside the road in the top view, pinned to points along the road */}
            <div className="uc-anchors">
              <div className="uc-side uc-head" data-anchor="head">
                <span className="eyebrow">Why Zeeshine</span>
                <h2>Six reasons builders choose Zeeshine.</h2>
              </div>
              {FEATURES.map(([t, d, ic], i) => (
                <div className={'uc-side uc-feat ' + (i % 2 ? 'r' : 'l')} data-anchor={i} key={t}>
                  <div className="ic"><FeatureIcon name={ic} /></div>
                  <span className="no">0{i + 1}</span>
                  <h3>{t}</h3><p>{d}</p>
                </div>
              ))}
              {/* then the products, further down the same road */}
              <div className="uc-side uc-head" data-anchor="phead">
                <span className="eyebrow">What we make</span>
                <h2>Roofing and fencing, <em>one</em> maker.</h2>
              </div>
              {PRODUCTS.map((p, i) => (
                <a className={'uc-side uc-prod ' + (i % 2 ? 'r' : 'l')} data-anchor={'p' + i} key={p.id} href={'#p-' + p.id}>
                  <Image src={p.img} alt={p.name} width={p.w} height={p.h} sizes="(min-width: 760px) 360px, 52vw" />
                  <span className="grp">{p.group} · 0{i + 1}</span>
                  <h3>{p.name}</h3>
                  <p>{p.tag}</p>
                </a>
              ))}
            </div>

            <div className="uc-stats" data-stats>
              <div><b>4</b><span>signature colours</span></div>
              <div><b>100%</b><span>recyclable steel</span></div>
              <div><b>All-weather</b><span>anti-corrosion coating</span></div>
              <a className="btn btn-red" href="#bulk">Request a bulk quote <Arrow /></a>
            </div>

            {/* the plant's real location on the map the camera zooms out to */}
            <div className="uc-pin" data-pin>
              <i className="dot" aria-hidden="true" />
              <div className="card">
                <Image src={LOGO} alt="Zeeshine" width={900} height={356} sizes="120px" />
                <b>Zeeshine plant, Zeemium Industries</b>
                <span>Kaladhungi, Nainital district, Uttarakhand</span>
                <a href={MAPS_URL} target="_blank" rel="noopener noreferrer">Open in Google Maps <Arrow /></a>
              </div>
            </div>
            <small className="uc-credit" data-credit>Map data &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors</small>

            <div className="ov sky-copy" data-in=".85" data-out="9">
              <Image src={LOGO} alt="Zeeshine" width={900} height={356} sizes="(min-width: 760px) 300px, 58vw" />
              <span className="eyebrow">About Zeeshine</span>
              <h2>Colour that <em>keeps</em><br />its promise.</h2>
              <p>Zeeshine is the colour coated roofing brand of Zeemium Industries, Uttarakhand. We make high-quality metal sheets that are durable, good looking and practical, so every roof we supply serves its owner for the long run.</p>
            </div>

          </div>
        </div>
      </section>
    </>
  );
}
