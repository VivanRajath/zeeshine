// Builds public/images/map-kaladhungi.webp: the location map the second design zooms out to.
// Source: assets-src/map/kaladhungi-osm.json (OpenStreetMap data, (c) OpenStreetMap contributors, ODbL).
// Style matches the site: a white page, black main roads, grey minor roads, pale forest and water.
// Run: node scripts/build-map.mjs
import fs from 'node:fs';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const data = JSON.parse(fs.readFileSync(new URL('../assets-src/map/kaladhungi-osm.json', import.meta.url), 'utf8'));
const [S, W0, N, E0] = data.bbox; // south, west, north, east
const lat0 = (S + N) / 2, kx = 111320 * Math.cos((lat0 * Math.PI) / 180), kz = 110574;
const widthM = (E0 - W0) * kx, heightM = (N - S) * kz;
const PX = 3072, PY = Math.round((PX * heightM) / widthM);
const X = lon => ((lon - W0) * kx * PX) / widthM, Y = lat => ((N - lat) * kz * PY) / heightM;
const f = v => v.toFixed(1);
const path = (g, close) => 'M' + g.map(([la, lo]) => f(X(lo)) + ' ' + f(Y(la))).join('L') + (close ? 'Z' : '');
const plain = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');

const by = k => data.ways.filter(w => (Array.isArray(k) ? k.includes(w.k) : w.k === k));
const svg = [];
svg.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${PX}" height="${PY}" viewBox="0 0 ${PX} ${PY}">`);
svg.push(`<defs>
  <linearGradient id="hills" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#eef0ea" stop-opacity="0"/><stop offset=".35" stop-color="#e6e9e1"/><stop offset="1" stop-color="#dde2d6"/></linearGradient>
  <pattern id="hatch" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><line x1="0" y1="0" x2="0" y2="14" stroke="#cfd6c8" stroke-width="2"/></pattern>
</defs>`);
svg.push(`<rect width="${PX}" height="${PY}" fill="#fafaf8"/>`);
// the Kumaon foothills: everything north of the hill front (roughly Ramnagar - Kaladhungi - Kathgodam)
const front = [[29.36, 79.05], [29.34, 79.15], [29.31, 79.25], [29.295, 79.33], [29.285, 79.42], [29.27, 79.5], [29.25, 79.6]];
const hillPoly = 'M' + front.map(([la, lo]) => f(X(lo)) + ' ' + f(Y(la))).join('L') + `L${PX} 0L0 0Z`;
svg.push(`<path d="${hillPoly}" fill="url(#hills)"/>`);
svg.push(`<path d="${hillPoly}" fill="url(#hatch)" opacity=".35"/>`);
// forest and water areas
for (const w of by(['forest', 'wood'])) svg.push(`<path d="${path(w.g, true)}" fill="#d9e6d0" opacity=".85"/>`);
for (const w of by('water')) svg.push(`<path d="${path(w.g, true)}" fill="#cfe1f0"/>`);
// rivers and canals
for (const w of by('river')) svg.push(`<path d="${path(w.g)}" fill="none" stroke="#a9cbe6" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`);
for (const w of by('canal')) svg.push(`<path d="${path(w.g)}" fill="none" stroke="#bcd7ec" stroke-width="2.5"/>`);
// roads: casing first, then the line (minor roads under major ones)
const roads = [['tertiary', 3, '#c9ccd2'], ['secondary', 5, '#9aa0a9'], ['primary', 8, '#2a2d33'], ['trunk', 11, '#121315'], ['motorway', 12, '#121315']];
for (const [k, w, c] of roads) for (const r of by(k)) svg.push(`<path d="${path(r.g)}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`);
// labels: towns and the city; the plant itself gets a live pin on the site, not a label here
const label = (x, y, text, size, weight, color, spacing = 0) =>
  `<text x="${f(x)}" y="${f(y)}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}" letter-spacing="${spacing}" text-anchor="middle" stroke="#fafaf8" stroke-width="${size * 0.28}" paint-order="stroke">${text}</text>`;
for (const p of data.places) {
  if (!['town', 'city'].includes(p.k) || !p.n) continue;
  const x = X(p.lon), y = Y(p.lat), big = p.k === 'city';
  svg.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${big ? 11 : 8}" fill="#fff" stroke="#121315" stroke-width="4"/>`);
  svg.push(label(x, y - 22, plain(p.n).toUpperCase(), big ? 44 : 34, 700, '#3a3f47', 3));
}
svg.push(label(X(79.42), Y(29.405), 'KUMAON HILLS', 54, 700, '#8c9a84', 18));
svg.push(label(X(79.2), Y(29.13), 'TERAI PLAINS', 46, 700, '#b2b6ae', 16));
svg.push(label(PX - 260, PY - 26, '© OpenStreetMap contributors', 26, 400, '#8a8f97'));
svg.push('</svg>');

const out = new URL('../public/images/map-kaladhungi.webp', import.meta.url);
await sharp(Buffer.from(svg.join('\n'))).webp({ quality: 82, effort: 6 }).toFile(fileURLToPath(out));
const meta = { widthM: Math.round(widthM), heightM: Math.round(heightM), bbox: data.bbox, px: [PX, PY] };
console.log('map-kaladhungi.webp', meta, Math.round(fs.statSync(out).size / 1024) + ' KB');
