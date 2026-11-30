'use client';
import { useEffect, useRef, useState } from 'react';

export default function QuoteForm() {
  const [colour, setColour] = useState('Ruby Scarlet');
  const [req, setReq] = useState('');
  const [sent, setSent] = useState(false);
  const reqRef = useRef(null);

  useEffect(() => {
    const onPrefill = e => { setColour(e.detail.colour); setReq(e.detail.req); setSent(false); };
    addEventListener('zs:prefill', onPrefill);
    return () => removeEventListener('zs:prefill', onPrefill);
  }, []);

  const submit = e => {
    e.preventDefault();
    // TODO: wire to the real enquiry endpoint (API route, email service or CRM)
    setSent(true);
  };

  return (
    <form className="q" onSubmit={submit}>
      <label>Name<input required name="name" autoComplete="name" placeholder="Your name" /></label>
      <label>Phone<input required name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+91" /></label>
      <label className="full">Product
        <select name="product" defaultValue="Colour Coated Roofing Sheets">
          <option>Colour Coated Roofing Sheets</option><option>Chainlink Fencing</option><option>Barbed Wire</option><option>Concertina Wire</option>
        </select>
      </label>
      <label>Colour
        <select name="colour" value={colour} onChange={e => setColour(e.target.value)}>
          <option>Ruby Scarlet</option><option>Ocean Jade</option><option>Celestial Blue</option><option>Pearl Frost</option><option>Not sure yet</option>
        </select>
      </label>
      <label>City<input name="city" autoComplete="address-level2" placeholder="Site location" /></label>
      <label className="full">Requirement
        <textarea ref={reqRef} name="requirement" value={req} onChange={e => setReq(e.target.value)} placeholder="Quantity, sheet length, project type…" />
      </label>
      <button className="btn btn-red full" type="submit">Submit enquiry</button>
      {sent && <div className="sent full" role="status">Thanks — our team will call you shortly.</div>}
    </form>
  );
}
