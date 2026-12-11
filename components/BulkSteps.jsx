'use client';
import { useState } from 'react';
import Image from 'next/image';
import { BULK_SPECS, PERKS, PHONE, PHONE_LABEL, STEPS, TOLL_FREE, TOLL_FREE_LABEL } from '@/lib/content';
import Estimator from './Estimator';
import { Phone } from './Icons';

/** How a bulk order works: four steps as tabs, with the estimator alongside. */
export default function BulkSteps() {
  const [s, setS] = useState(0);
  return (
    <div className="bs">
      <div className="bs-tabs" role="tablist" aria-label="How a bulk order works">
        {STEPS.map(([t], i) => (
          <button key={t} type="button" role="tab" id={'bs-t' + i} aria-selected={i === s} aria-controls={'bs-p' + i} onClick={() => setS(i)}>
            <small>Step {i + 1}</small>{t}
          </button>
        ))}
      </div>

      <div className="bs-body">
        <div className="bs-panels">
          <div role="tabpanel" id="bs-p0" aria-labelledby="bs-t0" hidden={s !== 0} className="bs-panel">
            <h3>{STEPS[0][0]}</h3>
            <p>{STEPS[0][1]} The estimator gives you a quick sheet count to send with it.</p>
            <ul className="bs-list"><li>Roof area or drawings</li><li>Sheet length and profile</li><li>Colour</li><li>Site location</li></ul>
          </div>
          <div role="tabpanel" id="bs-p1" aria-labelledby="bs-t1" hidden={s !== 1} className="bs-panel">
            <h3>{STEPS[1][0]}</h3>
            <p>{STEPS[1][1]}</p>
            <dl className="bs-specs">
              {BULK_SPECS.map(([k, v, d]) => <div key={k}><dt>{k}</dt><dd><b>{v}</b>{d}</dd></div>)}
            </dl>
            <ul className="bs-list">{PERKS.map(p => <li key={p}>{p}</li>)}</ul>
          </div>
          <div role="tabpanel" id="bs-p2" aria-labelledby="bs-t2" hidden={s !== 2} className="bs-panel">
            <h3>{STEPS[2][0]}</h3>
            <p>{STEPS[2][1]} The printed film keeps the paint clean on the way to your site. Peel it off once the roof is fixed.</p>
            <figure className="bs-fig">
              <Image src="/images/sheet-closeup.jpg" width={1600} height={904} sizes="(min-width: 960px) 45vw, 100vw"
                alt="Zeeshine red roofing sheet from the front, at an angle, from below, as a printed close-up, in cross-section and at the overlap joint" />
            </figure>
          </div>
          <div role="tabpanel" id="bs-p3" aria-labelledby="bs-t3" hidden={s !== 3} className="bs-panel">
            <h3>{STEPS[3][0]}</h3>
            <p>{STEPS[3][1]} We deliver across Uttarakhand from our plant in Kaladhungi.</p>
            <div className="bs-call">
              <a className="btn btn-red" href={`tel:${TOLL_FREE}`}><Phone size={18} /> Toll free {TOLL_FREE_LABEL}</a>
              <a className="btn btn-line dark" href={`tel:${PHONE}`}><Phone size={18} /> {PHONE_LABEL}</a>
            </div>
          </div>
        </div>
        <Estimator />
      </div>
    </div>
  );
}
