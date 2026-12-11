'use client';
import { useEffect, useState } from 'react';
import { PHONE } from '@/lib/content';
import { Arrow, Phone } from './Icons';

/** Sticky call / quote bar for phones (and a quote tab on desktop). Appears after the 3D story, hides at the quote form. */
export default function MobileBar() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const story = document.getElementById('story');
    const targets = ['quote', 'est'].map(id => document.getElementById(id)).filter(Boolean);
    if (!story) return;
    let pastStory = false;
    const near = new Set();
    const sync = () => setShow(pastStory && near.size === 0);
    const io1 = new IntersectionObserver(([e]) => { pastStory = !e.isIntersecting && e.boundingClientRect.top < 0; sync(); });
    // hide while the estimator or quote form is on screen: the bar would only duplicate them
    const io2 = new IntersectionObserver(entries => {
      entries.forEach(e => (e.isIntersecting ? near.add(e.target) : near.delete(e.target)));
      sync();
    }, { threshold: 0.15 });
    io1.observe(story); targets.forEach(t => io2.observe(t));
    return () => { io1.disconnect(); io2.disconnect(); };
  }, []);

  return (
    <>
      <div className={`mbar${show ? ' show' : ''}`} aria-hidden={!show} inert={!show}>
        <a className="btn call" href={`tel:${PHONE}`}><Phone size={18} /> Call</a>
        <a className="btn btn-red" href="#bulk">Get a bulk quote <Arrow /></a>
      </div>
      {/* desktop: a tab on the right edge, like the phone bar it shows after the story */}
      <a className={`sidetab${show ? ' show' : ''}`} href="#quote" aria-hidden={!show} tabIndex={show ? 0 : -1}>Get a quote</a>
    </>
  );
}
