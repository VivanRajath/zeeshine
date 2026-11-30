'use client';
import { useMemo, useState } from 'react';
import { COLOURS, SWATCH } from '@/lib/content';
import { Arrow } from './Icons';

const COVER_FT = 1000 / 304.8; // ~1000 mm effective cover width
const LENGTHS = [8, 10, 12, 14, 16, 20];
const MIN = 200, MAX = 20000;
const fmt = n => n.toLocaleString('en-IN');

export default function Estimator() {
  const [area, setArea] = useState(2400);
  const [len, setLen] = useState(12);
  const [col, setCol] = useState('Ruby Scarlet');
  const nS = useMemo(() => Math.ceil((area * 1.1) / (len * COVER_FT)), [area, len]);

  const prefill = () => {
    window.dispatchEvent(new CustomEvent('zs:prefill', {
      detail: { colour: col, req: `Bulk enquiry: approx. ${nS} sheets × ${len} ft (${fmt(area)} sq ft roof), colour ${col}.` },
    }));
  };

  return (
    <div className="est reveal" id="est">
      <div><span className="eyebrow" style={{ color: '#fff' }}>Quick estimate</span><h3>How many sheets do you need?</h3></div>
      <div>
        <label className="lbl" htmlFor="area">Roof area <output htmlFor="area">{fmt(area)} sq ft</output></label>
        <input type="range" id="area" min={MIN} max={MAX} step={100} value={area} onChange={e => setArea(+e.target.value)}
          style={{ '--fill': `${((area - MIN) / (MAX - MIN)) * 100}%` }} />
      </div>
      <div>
        <div className="lbl" id="lenLbl">Sheet length</div>
        <div className="opts" role="group" aria-labelledby="lenLbl">
          {LENGTHS.map(v => <button key={v} type="button" aria-pressed={v === len} onClick={() => setLen(v)}>{v} ft</button>)}
        </div>
      </div>
      <div>
        <div className="lbl" id="colLbl">Colour <output>{col}</output></div>
        <div className="swatches" role="group" aria-labelledby="colLbl">
          {COLOURS.map(c => (
            <button key={c.name} type="button" aria-pressed={c.name === col} aria-label={c.name} style={{ background: SWATCH[c.name] }} onClick={() => setCol(c.name)} />
          ))}
        </div>
      </div>
      <div className="result" aria-live="polite">
        <div><b>{fmt(nS)}</b><span>sheets, approx.</span></div>
        <div><b>{fmt(nS * len)} ft</b><span>running length</span></div>
      </div>
      <a className="btn btn-red" href="#quote" onClick={prefill}>Get bulk price for this order <Arrow /></a>
      <p className="note">Estimate includes about 10% for overlaps and cutting. Our team confirms the exact count with your drawings.</p>
    </div>
  );
}
