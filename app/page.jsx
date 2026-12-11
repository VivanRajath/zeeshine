import Image from 'next/image';
import Header from '@/components/Header';
import Story from '@/components/Story';
import Colours from '@/components/Colours';
import ProductShowcase from '@/components/ProductShowcase';
import Uses from '@/components/Uses';
import BulkSteps from '@/components/BulkSteps';
import Reviews from '@/components/Reviews';
import QuoteForm from '@/components/QuoteForm';
import Motion from '@/components/Motion';
import MobileBar from '@/components/MobileBar';
import FooterTruck from '@/components/FooterTruck';
import { Arrow, Mail, Phone, Pin } from '@/components/Icons';
import { ADDRESS, COMPANY, EMAIL, FAQS, HIGHLIGHTS, MAPS_URL, PHONE, PHONE_LABEL, PRODUCTS, SPECS, STATS, TOLL_FREE, TOLL_FREE_LABEL, USES, USES_MORE } from '@/lib/content';

// where each "up close" pin sits on the red sheet photo (% of the photo box)
const PINS = [[33, 31], [51, 41], [21, 72], [83, 57]];
const LIT = 'Zeemium Industries began as a trading business and moved into manufacturing to keep pace with a growing market. From our plant on Ramnagar Road, Kaladhungi, we make Zeeshine colour coated roofing sheets, and the chainlink, barbed wire and welded mesh that secure the ground around them. Every sheet is built for the Kumaon weather: heavy rain, strong sun and years of wind.';

export default function Page() {
  return (
    <>
      <Header />
      <main id="top">
        <Story />

        {/* ================= INTRO ================= */}
        <section className="intro" id="about">
          <div className="wrap intro-grid">
            <div className="intro-copy">
              <h2 className="brandline">High quality,<br />higher life.</h2>
              <p className="lit" data-lit>{LIT}</p>
              <dl className="stats">
                {STATS.map(([n, u, t]) => (
                  <div key={t}><dt><span data-count={n}>{n}</span>{u && <small>{u.trim()}</small>}</dt><dd>{t}</dd></div>
                ))}
              </dl>
            </div>
            <div className="intro-collage">
              <figure className="ic-main"><Image src="/images/products/profile.webp" width={762} height={837} sizes="(min-width: 960px) 34vw, 80vw" alt="A hill home with a green Zeeshine hi-rib roof" /></figure>
              <figure className="ic-float"><Image src="/images/products/curved.webp" width={900} height={724} sizes="(min-width: 960px) 20vw, 50vw" alt="A warehouse with a curved Zeeshine roof" /></figure>
              <p className="ic-note">{COMPANY.name}<br />Kaladhungi, Uttarakhand. Made in India.</p>
            </div>
          </div>
        </section>

        {/* ================= PRODUCTS ================= */}
        <section className="dark ribbed" id="products">
          <div className="wrap">
            <header className="dhead">
              <h2>A product for every roof and boundary.</h2>
              <p>Colour coated sheets and everything that finishes the roof, plus chainlink, barbed wire and welded mesh to secure the ground around it.</p>
            </header>
            <ProductShowcase />
          </div>
        </section>

        {/* ================= UP CLOSE ================= */}
        <section className="closeup" id="closer">
          <div className="wrap">
            <header className="lhead">
              <h2>Every detail, built in.</h2>
              <p>The hi-rib Zeeshine sheet, as it leaves our plant: printed film on top, a coat on both sides, and ribs that lock into the next sheet.</p>
            </header>
            <div className="cu">
              <figure className="cu-fig">
                <Image src="/images/products/sheet-red.webp" width={900} height={1600} sizes="(min-width: 960px) 30vw, 70vw" alt="A red Zeeshine hi-rib sheet with its printed protective film" />
                {PINS.map(([x, y], i) => <span className="cu-pin" key={i} style={{ left: x + '%', top: y + '%' }} aria-hidden="true">{i + 1}</span>)}
              </figure>
              <ol className="cu-list">
                {SPECS.map(([k, t, d]) => <li key={k}><h3>{t}</h3><p>{d}</p></li>)}
              </ol>
            </div>
            <ul className="hl-list" aria-label="Product highlights">{HIGHLIGHTS.map(h => <li key={h}>{h}</li>)}</ul>
          </div>
        </section>

        {/* ================= COLOURS ================= */}
        <Colours />

        {/* ================= WHERE IT GOES ================= */}
        <section className="pad" id="applications">
          <div className="wrap">
            <header className="lhead">
              <h2>Built for the roofs of Uttarakhand.</h2>
              <p>{USES_MORE}</p>
            </header>
            <Uses />
          </div>
        </section>

        {/* ================= BULK ORDERS ================= */}
        <section className="pad steel" id="bulk">
          <div className="wrap">
            <header className="lhead">
              <h2>Ordering in bulk, step by step.</h2>
              <p>Contractors, dealers and project owners order Zeeshine by the truckload. Here is how an order goes from your site plan to your site.</p>
            </header>
            <BulkSteps />
          </div>
        </section>

        {/* ================= REVIEWS ================= */}
        <section className="pad" id="reviews">
          <div className="wrap">
            <header className="lhead center"><h2>Roofs our customers talk about.</h2></header>
            <Reviews />
          </div>
        </section>

        {/* ================= SPLIT CALLS TO ACTION ================= */}
        <section className="split" aria-label="Work with us">
          <a className="split-b navy" href="#quote">
            <h2>Become a Zeeshine dealer</h2>
            <p>Stock Zeeshine sheets and fencing with dealer pricing and steady supply from Kaladhungi.</p>
            <span className="btn btn-white">Talk to our team <Arrow /></span>
          </a>
          <a className="split-b red" href="#quote">
            <h2>Get a bulk quote</h2>
            <p>Send your roof size, sheet length, colour and site location. We reply with pricing and delivery.</p>
            <span className="btn btn-white">Request a quote <Arrow /></span>
          </a>
        </section>

        {/* ================= FAQ ================= */}
        <section className="pad" id="faq">
          <div className="wrap faq-grid">
            <header className="lhead"><h2>Questions we hear often.</h2><p>Can&rsquo;t find your answer? Call us toll free on <a href={`tel:${TOLL_FREE}`}>{TOLL_FREE_LABEL}</a>.</p></header>
            <div className="faq">
              {FAQS.map(([q, a], i) => (
                <details key={q} open={i === 0}><summary>{q}</summary><p>{a}</p></details>
              ))}
            </div>
          </div>
        </section>

        {/* ================= QUOTE ================= */}
        <section className="pad" id="quote">
          <div className="wrap">
            <div className="quote">
              <div>
                <h2>Get a quote for your next roof.</h2>
                <p>Tell us what you are building. Our team will get back with pricing and availability.</p>
                <div className="contact-list">
                  <a href={MAPS_URL} target="_blank" rel="noopener noreferrer"><Pin /><div><small>Plant</small>{ADDRESS}</div></a>
                  <a href={`tel:${TOLL_FREE}`}><Phone /><div><small>Toll free</small>{TOLL_FREE_LABEL}</div></a>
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
        <FooterTruck />
        <div className="ticker" aria-hidden="true">
          <div className="t">{[...USES, ...USES].map((u, i) => <span key={i}>{u.t}</span>)}</div>
        </div>
        <div className="wrap">
          <div className="foot">
            <div className="foot-brand">
              <Image src="/images/zeeshine-logo-color.webp" width={1000} height={396} alt="Zeeshine" sizes="200px" />
              <address>{ADDRESS}</address>
              <p><a href={`tel:${TOLL_FREE}`}>Toll free {TOLL_FREE_LABEL}</a><br /><a href={`mailto:${EMAIL}`}>{EMAIL}</a></p>
            </div>
            <nav className="foot-col" aria-label="Products"><h4>Products</h4><ul>{PRODUCTS.map(p => <li key={p.id}><a href={'#p-' + p.id}>{p.name}</a></li>)}</ul></nav>
            <nav className="foot-col" aria-label="Explore"><h4>Explore</h4><ul>
              <li><a href="#about">About us</a></li><li><a href="#colours">Colours</a></li><li><a href="#applications">Applications</a></li>
              <li><a href="#bulk">Bulk orders</a></li><li><a href="#faq">FAQ</a></li><li><a href="#quote">Contact</a></li>
            </ul></nav>
            <a className="foot-map" href={MAPS_URL} target="_blank" rel="noopener noreferrer">
              <Image src="/images/map-footer.webp" width={1000} height={643} sizes="(min-width: 960px) 360px, 100vw" alt="Map of the Zeeshine plant near Kaladhungi" />
              <i className="foot-pin" aria-hidden="true" />
              <span>Open in Google Maps <Arrow /></span>
              <small>Map data &copy; OpenStreetMap contributors</small>
            </a>
          </div>
          <div className="legal"><span>&copy; Zeemium Industries Private Limited 2026. All rights reserved.</span><span>Proudly made in India</span></div>
        </div>
      </footer>

      <MobileBar />
      <Motion />
    </>
  );
}
