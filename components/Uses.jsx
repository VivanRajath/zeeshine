'use client';
import { useState } from 'react';
import Image from 'next/image';
import { USES } from '@/lib/content';

/** Expanding photo panels: one is open; hover, focus or tap opens another. */
export default function Uses() {
  const [open, setOpen] = useState(0);
  return (
    <div className="uses">
      {USES.map((u, i) => (
        <button key={u.t} type="button" className="use" aria-expanded={i === open}
          onClick={() => setOpen(i)} onMouseEnter={() => setOpen(i)} onFocus={() => setOpen(i)}>
          <Image src={u.img} fill sizes="(min-width: 960px) 60vw, 100vw" alt="" />
          <span className="use-c">
            <span className="use-t">{u.t}</span>
            <span className="use-d"><span>{u.d}</span></span>
          </span>
        </button>
      ))}
    </div>
  );
}
