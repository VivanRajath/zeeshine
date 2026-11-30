import Image from 'next/image';
import Header from '@/components/Header';
import Story from '@/components/Story';
import Colours from '@/components/Colours';
import Estimator from '@/components/Estimator';
import QuoteForm from '@/components/QuoteForm';
import Motion from '@/components/Motion';
import MobileBar from '@/components/MobileBar';
import { Arrow, FeatureIcon, Mail, Phone, Pin } from '@/components/Icons';
import { APPS, BULK_SPECS, EMAIL, FEATURES, LOGO, PERKS, PHONE, PHONE_LABEL, REVIEWS, SPECS, STEPS, SWATCH } from '@/lib/content';

const pad2 = i => String(i + 1).padStart(2, '0');
const MARQUEE = ['LONG TERM DURABILITY', 'HIGH SECURITY', 'BETTER PROTECTION', 'QUALITY'];

export default function Page() {
  return (
    <>
      <Header />
      <main id="top">
        <Story />

        <div className="marquee" aria-hidden="true">
          <div className="t">{[...MARQUEE, ...MARQUEE].map((w, i) => <span key={i}>{w}</span>)}</div>
        </div>

        {/* ================= FEATURES ================= */}
        <section className="pad" id="features">
          <div className="wrap">
            <div className="sec-head reveal">
              <div><span className="eyebrow">Standout features</span><h2>Six reasons builders choose Zeeshine.</h2></div>
              <p>Low maintenance, recyclable materials and coatings that hold up in harsh weather. A dependable, sustainable roof for homes, factories and farms.</p>
            </div>
            <div className="feat-grid">
              {FEATURES.map(([t, d, ic], i) => (
                <div className="feat reveal" key={t}>
                  <span className="no">{pad2(i)}</span>
                  <div className="ic"><FeatureIcon name={ic} /></div>
                  <h3>{t}</h3><p>{d}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ================= CLOSE-UP ================= */}
        <section className="pad" id="closer">
          <div className="wrap">
            <div className="sec-head reveal">
              <div><span className="eyebrow">Look closer</span><h2>Every detail, built in.</h2></div>
              <p>From the printed protective film to the overlap joint, each Zeeshine sheet is made to go up fast and stay put.</p>
            </div>
            <div className="closer">
              <figure className="reveal">
                <Image src="/images/sheet-closeup.jpg" width={1600} height={904} sizes="(min-width: 960px) 60vw, 100vw"
                  alt="Zeeshine red roofing sheet shown from the front, at an angle, from below, as a printed close-up, in cross-section and at the overlap joint" />
              </figure>
              <div className="specs">
                {SPECS.map(([k, t, d]) => <div className="spec reveal" key={k}><b>{k}</b><h3>{t}</h3><p>{d}</p></div>)}
              </div>
            </div>
          </div>
        </section>

        {/* ================= COLOURS ================= */}
        <Colours />

        {/* ================= BULK ORDERS ================= */}
        <section className="pad" id="bulk">
          <div className="wrap">
            <div className="sec-head reveal">
              <div><span className="eyebrow">Bulk orders</span><h2>Built for big orders.</h2></div>
              <p>Contractors, dealers and project owners order Zeeshine by the truckload. Here is what goes into every bundle, and a quick way to size your order.</p>
            </div>
            <div className="bulk">
              <div>
                <div className="specgrid">
                  {BULK_SPECS.map(([k, v, s]) => (
                    <div className="sbox reveal" key={k}><small><i />{k}</small><div><b>{v}</b><span>{s}</span></div></div>
                  ))}
                </div>
                <div className="perkline reveal">{PERKS.map(p => <span key={p}>{p}</span>)}</div>
              </div>
              <Estimator />
            </div>
            <div className="steps">
              {STEPS.map(([t, d], i) => <div className="step reveal" key={t}><span className="k">{pad2(i)}</span><h4>{t}</h4><p>{d}</p></div>)}
            </div>
          </div>
        </section>

        {/* ================= APPLICATIONS ================= */}
        <section className="pad" id="applications" style={{ paddingTop: 0 }}>
          <div className="wrap">
            <div className="sec-head reveal">
              <div><span className="eyebrow">Versatile applications</span><h2>One sheet. Every kind of roof.</h2></div>
              <p>All-weather sheets that perform in any climate, from family homes to shipping containers.</p>
            </div>
            <div className="apps">
              {APPS.map(([t, d], i) => (
                <a className="app reveal" href="#quote" key={t}>
                  <span className="n">{pad2(i)}</span><h3>{t}</h3><p>{d}</p><span className="arr"><Arrow /></span>
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* ================= TESTIMONIALS ================= */}
        <section className="pad" id="reviews">
          <div className="wrap">
            <div className="sec-head reveal">
              <div><span className="eyebrow">Testimonials</span><h2>Roofs our customers talk about.</h2></div>
              <p>Homeowners, farmers, factory owners and contractors across Uttarakhand on what changed after a Zeeshine roof went up.</p>
            </div>
            <div className="tgrid">
              {REVIEWS.map(r => (
                <figure className={`tcard reveal${r.big ? ' big' : ''}`} key={r.name}>
                  <div className="stars" aria-label={`${r.stars} out of 5`}>{'★'.repeat(r.stars) + '☆'.repeat(5 - r.stars)}</div>
                  <blockquote>“{r.q}”</blockquote>
                  <figcaption className="who">
                    <span className="av" style={{ background: r.av, color: r.avInk ? 'var(--ink)' : undefined }}>{r.i}</span>
                    <div><b>{r.name}</b><small>{r.role}</small></div>
                    <span className="roofchip"><i style={{ background: SWATCH[r.roof] }} />{r.roof}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
            <div className="swipe-hint" aria-hidden="true">Swipe for more <Arrow /></div>
          </div>
        </section>

        {/* ================= QUOTE ================= */}
        <section className="pad" id="quote">
          <div className="wrap">
            <div className="quote reveal">
              <div>
                <span className="eyebrow">Bulk orders</span>
                <h2>Get a quote for your next roof.</h2>
                <p>Tell us what you are building. Our team will get back with pricing and availability.</p>
                <div className="contact-list">
                  <a href="https://maps.google.com/?q=Industrial+Area+Nayagaon,+Ramnagar+Road,+Kaladhungi,+Uttarakhand+263140" target="_blank" rel="noopener noreferrer">
                    <Pin /><div><small>Plant</small>Industrial Area Nayagaon, Ramnagar Road, Kaladhungi, Uttarakhand 263140</div>
                  </a>
                  <a href={`tel:${PHONE}`}><Phone /><div><small>Phone</small>{PHONE_LABEL}</div></a>
                  <a href={`mailto:${EMAIL}`}><Mail /><div><small>Email</small>{EMAIL}</div></a>
                </div>
              </div>
              <QuoteForm />
            </div>
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap">
          <div className="foot">
            <div>
              <Image src={LOGO} alt="Zeeshine" width={900} height={356} sizes="170px" />
              <p>Zeeshine colour coated sheets by Zeemium Industries, made for customer satisfaction through high quality products.</p>
            </div>
            <div><h4>Explore</h4><ul><li><a href="#about">About</a></li><li><a href="#colours">Colours</a></li><li><a href="#features">Why Zeeshine</a></li><li><a href="#applications">Applications</a></li></ul></div>
            <div><h4>Products</h4><ul><li><a href="#colours">Colour Coated Roofing Sheets</a></li><li><a href="#quote">Chainlink Fencing</a></li><li><a href="#quote">Barbed Wire</a></li><li><a href="#quote">Concertina Wire</a></li></ul></div>
            <div><h4>Company</h4><ul><li><a href="#bulk">Bulk orders</a></li><li><a href="#quote">Installation</a></li><li><a href="#quote">Become a Partner</a></li><li><a href="#quote">Contact</a></li></ul></div>
          </div>
          <div className="big-word" aria-hidden="true">ZEESHINE</div>
          <div className="legal"><span>© Zeemium Industries 2026. All rights reserved.</span><span>Terms of use · Privacy policy</span></div>
        </div>
      </footer>

      <MobileBar />
      <Motion />
    </>
  );
}
