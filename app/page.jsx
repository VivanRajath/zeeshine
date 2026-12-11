import Image from 'next/image';
import Header from '@/components/Header';
import Story from '@/components/Story';
import Colours from '@/components/Colours';
import Estimator from '@/components/Estimator';
import QuoteForm from '@/components/QuoteForm';
import Motion from '@/components/Motion';
import MobileBar from '@/components/MobileBar';
import FooterTruck from '@/components/FooterTruck';
import { Arrow, FeatureIcon, Mail, Phone, Pin } from '@/components/Icons';
import { ADDRESS, APPS, BULK_SPECS, COMPANY, EMAIL, FEATURES, HIGHLIGHTS, LOGO, PERKS, PHONE, PHONE_LABEL, PRODUCTS, REVIEWS, SHEET_SPECS, SPECS, STEPS, SWATCH, TOLL_FREE, TOLL_FREE_LABEL } from '@/lib/content';

const pad2 = i => String(i + 1).padStart(2, '0');

export default function Page() {
  return (
    <>
      <Header />
      <main id="top">
        <Story />

        <div className="marquee" aria-hidden="true">
          <div className="t">{[...HIGHLIGHTS, ...HIGHLIGHTS].map((w, i) => <span key={i}>{w}</span>)}</div>
        </div>

        {/* ================= ABOUT THE COMPANY ================= */}
        <section className="pad company" id="about">
          <div className="wrap company-grid">
            <figure className="company-fig reveal">
              <Image src="/images/products/house.webp" width={1400} height={731} sizes="(min-width: 960px) 50vw, 100vw" alt="A house with a blue Zeeshine roof" />
              <figcaption><b>Made in India</b>at our plant on Ramnagar Road, Kaladhungi</figcaption>
            </figure>
            <div className="company-copy">
              <span className="eyebrow reveal">About {COMPANY.name}</span>
              <h2 className="reveal">From a trading house to a <em>modern</em> manufacturer.</h2>
              {COMPANY.body.map(t => <p className="reveal" key={t.slice(0, 20)}>{t}</p>)}
              <blockquote className="reveal">{COMPANY.quote}</blockquote>
              <dl className="company-facts reveal">
                {COMPANY.facts.map(([b, t]) => <div key={b}><dt>{b}</dt><dd>{t}</dd></div>)}
              </dl>
            </div>
          </div>
        </section>

        {/* ================= PRODUCTS ================= */}
        <section className="pad products" id="products">
          <div className="wrap">
            <div className="sec-head reveal">
              <div><span className="eyebrow">Our products</span><h2>Six product lines, one plant.</h2></div>
              <p>Colour coated roofing sheets and everything that finishes the roof, plus chainlink, barbed wire and welded mesh to secure the ground around it.</p>
            </div>
            <div className="prod-stack">
              {PRODUCTS.map((p, i) => (
                <article className="prod" id={'p-' + p.id} key={p.id} style={{ '--i': i }}>
                  <figure><Image src={p.img} width={p.w} height={p.h} sizes="(min-width: 960px) 50vw, 100vw" alt={p.name} /></figure>
                  <div className="prod-body">
                    <span className="prod-meta"><b>{pad2(i)}</b> / {pad2(PRODUCTS.length - 1)} · {p.group}</span>
                    <h3>{p.name}</h3>
                    <p className="tag">{p.tag}</p>
                    <p>{p.text}</p>
                    <ul>{p.points.map(t => <li key={t}>{t}</li>)}</ul>
                    {p.specs && (
                      <dl className="prod-specs">
                        {SHEET_SPECS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                      </dl>
                    )}
                    <a className="btn btn-red" href="#quote">Ask for a quote <Arrow /></a>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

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
                    <Pin /><div><small>Plant</small>{ADDRESS}</div>
                  </a>
                  <a href={`tel:${PHONE}`}><Phone /><div><small>Phone</small>{PHONE_LABEL}</div></a>
                  <a href={`tel:${TOLL_FREE}`}><Phone /><div><small>Toll free</small>{TOLL_FREE_LABEL}</div></a>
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
              <p>Zeeshine colour coated sheets by Zeemium Industries, made for customer satisfaction through high quality products.</p>
              <address>{ADDRESS}<br />Toll free <a href={`tel:${TOLL_FREE}`}>{TOLL_FREE_LABEL}</a> · <a href={`mailto:${EMAIL}`}>{EMAIL}</a></address>
            </div>
            <div><h4>Explore</h4><ul><li><a href="#about">About</a></li><li><a href="#products">Products</a></li><li><a href="#colours">Colours</a></li><li><a href="#features">Why Zeeshine</a></li><li><a href="#applications">Applications</a></li></ul></div>
            <div><h4>Products</h4><ul>{PRODUCTS.map(p => <li key={p.id}><a href={'#p-' + p.id}>{p.name}</a></li>)}</ul></div>
            <div><h4>Company</h4><ul><li><a href="#bulk">Bulk orders</a></li><li><a href="#quote">Installation</a></li><li><a href="#quote">Become a Partner</a></li><li><a href="#quote">Contact</a></li></ul></div>
          </div>
        </div>
        <FooterTruck />
        <div className="wrap">
          <div className="legal"><span>© Zeemium Industries 2026. All rights reserved.</span><span>Terms of use · Privacy policy</span></div>
        </div>
      </footer>

      <MobileBar />
      <Motion />
    </>
  );
}
