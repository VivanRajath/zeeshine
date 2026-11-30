'use client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { NAV, LOGO, PHONE, PHONE_LABEL } from '@/lib/content';
import { Arrow, Phone } from './Icons';

export default function Header() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.body.classList.toggle('lock', open);
    open ? window.__lenis?.stop() : window.__lenis?.start();
    const onKey = e => e.key === 'Escape' && setOpen(false);
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [open]);

  // close the drawer if the viewport grows to desktop
  useEffect(() => {
    const mq = matchMedia('(min-width: 960px)');
    const fn = () => mq.matches && setOpen(false);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);

  return (
    <>
      <header className="site">
        <div className="wrap">
          <a className="brand" href="#top" aria-label="Zeeshine home" onClick={() => setOpen(false)}>
            <Image src={LOGO} alt="Zeeshine colour coated roofing sheets" width={900} height={356} priority sizes="130px" />
            <span className="by">by<b>Zeemium Industries</b></span>
          </a>
          <nav className="main" aria-label="Main">
            {NAV.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
          </nav>
          <a className="btn btn-red hdr-cta" href="#bulk">Bulk order <Arrow /></a>
          <a className="hdr-call" href={`tel:${PHONE}`} aria-label={`Call ${PHONE_LABEL}`}><Phone size={18} /></a>
          <button className="menu-btn" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="drawer" onClick={() => setOpen(o => !o)}>
            <svg width="18" height="18" viewBox="0 0 18 18" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 5h14" /><path d="M2 13h14" /></svg>
          </button>
        </div>
      </header>

      <div id="drawer" className={`drawer${open ? ' open' : ''}`} aria-hidden={!open} inert={!open}>
        <nav aria-label="Mobile">
          {NAV.map(([href, label], i) => (
            <a key={href} className="dl" href={href} onClick={() => setOpen(false)}>
              {label}<span>{String(i + 1).padStart(2, '0')}</span>
            </a>
          ))}
        </nav>
        <div className="dctas">
          <a className="btn btn-red" href="#bulk" onClick={() => setOpen(false)}>Request a bulk quote <Arrow /></a>
          <a className="btn btn-ghost" href={`tel:${PHONE}`}><Phone size={16} /> Call {PHONE_LABEL}</a>
        </div>
      </div>
    </>
  );
}
