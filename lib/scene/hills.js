// Kumaon hill country, built in code: plains around the plant and village, one big hill with
// ghat roads cut into it, terraced fields on the gentler slopes, rock on the steep ones, pine
// forest, and blue ridges fading into the haze behind.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* ---------- noise ---------- */
function hash2(x, y, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 982451653);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function noise2(x, y, s = 1) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; // 0..1
}
export function fbm(x, y, oct = 4, s = 1) {
  let f = 0, amp = 0.5, fr = 1;
  for (let i = 0; i < oct; i++) { f += amp * (noise2(x * fr, y * fr, s + i) * 2 - 1); fr *= 2.03; amp *= 0.5; }
  return f; // about -1..1
}

/* ---------- the hill ---------- */
export function makeHill({ cx, cz, peak, radius }) {
  /** Smooth base profile of the hill at distance r from its centre (what the roads follow). */
  const base = r => {
    const t = Math.min(1, r / radius);
    return peak * Math.pow(Math.cos(t * Math.PI / 2), 1.6);
  };
  /** Natural ground height: gentle plains + the hill with ridges and gullies. */
  const natural = (x, z) => {
    const r = Math.hypot(x - cx, z - cz), b = base(r), k = b / peak;
    const plains = fbm(x * 0.012, z * 0.012, 3, 7) * 1.4;
    const rough = fbm(x * 0.03, z * 0.03, 4, 3) * 7 * Math.min(1, k * 3);
    // a shoulder ridge running off the hill to the north-west, like the spurs of the Kumaon ranges
    const spur = 14 * Math.exp(-((x - cx + 70) ** 2 + (z - cz + 60) ** 2) / 1800);
    return plains + b + rough + spur;
  };
  /** Point on a ring road around the hill: angle `th` (radians), distance `r`, at the base height. */
  const ring = (th, r) => new THREE.Vector3(cx + Math.cos(th) * r, base(r), cz + Math.sin(th) * r);
  return { cx, cz, peak, radius, base, natural, ring };
}

/**
 * Terrain mesh. Roads (sampled points with half-widths) and pads (house plots) are cut / filled into
 * the natural ground, so the ghat roads sit on proper shelves in the hillside.
 */
export function buildTerrain({ hill, x0, z0, size, seg, roads, pads, normalMap }) {
  // spatial hash of road samples for fast nearest-road lookups
  const CELL = 12, grid = new Map();
  const key = (i, j) => i * 73856093 ^ j * 19349663;
  for (const s of roads) {
    const i = Math.floor(s.x / CELL), j = Math.floor(s.z / CELL), k = key(i, j);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(s);
  }
  /** Nearest road sample (horizontal distance) within ~2 cells, or null. */
  function nearestRoad(x, z) {
    const i0 = Math.floor(x / CELL), j0 = Math.floor(z / CELL);
    let best = null, bd = Infinity;
    for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) {
      const list = grid.get(key(i, j)); if (!list) continue;
      for (const s of list) { const d = (s.x - x) ** 2 + (s.z - z) ** 2; if (d < bd) { bd = d; best = s; } }
    }
    return best ? { s: best, d: Math.sqrt(bd) } : null;
  }
  const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  /** Final ground height at (x, z), after cutting the roads and house pads in. */
  function height(x, z) {
    let h = hill.natural(x, z);
    const n = nearestRoad(x, z);
    if (n) {
      const w = 1 - smooth(n.s.hw + 1.2, n.s.hw + 11, n.d);
      if (w > 0) h += (n.s.y - 0.12 - h) * w;
    }
    for (const p of pads) {
      const d = Math.hypot(x - p.x, z - p.z), w = 1 - smooth(p.r, p.r + 9, d);
      if (w > 0) h += (p.y - h) * w;
    }
    return h;
  }

  const g = new THREE.PlaneGeometry(size, size, seg, seg); g.rotateX(-Math.PI / 2);
  g.translate(x0 + size / 2, 0, z0 + size / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
  g.computeVertexNormals();

  // colours: plains grass, terraced fields on gentle hill slopes, forest floor, rock on cliffs
  const nrm = g.attributes.normal, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  const grass = new THREE.Color('#6a8742'), grass2 = new THREE.Color('#7d9449'), terrA = new THREE.Color('#9aa858'), terrB = new THREE.Color('#78903f');
  const terrEdge = new THREE.Color('#566634'), forest = new THREE.Color('#3e5830'), rock = new THREE.Color('#7a7466'), rock2 = new THREE.Color('#8c8574'), dirt = new THREE.Color('#a8916b');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = nrm.getY(i);
    const n1 = noise2(x * 0.05, z * 0.05, 11), n2 = noise2(x * 0.18, z * 0.18, 12);
    c.copy(grass).lerp(grass2, n1);
    const hillK = hill.base(Math.hypot(x - hill.cx, z - hill.cz)) / hill.peak;
    if (hillK > 0.04) {
      // terraces: stripes that follow the contour lines, only where the slope is farmable
      const band = (y / 2.4) % 1, flat = smooth(0.78, 0.92, ny);
      const terr = band < 0.82 ? (Math.floor(y / 2.4) % 2 ? terrA : terrB) : terrEdge;
      const forestK = smooth(0.2, 0.75, noise2(x * 0.02, z * 0.02, 21)) * (1 - flat * 0.6);
      c.lerp(terr, flat * smooth(0.04, 0.12, hillK) * (1 - forestK));
      c.lerp(forest, forestK * smooth(0.04, 0.2, hillK));
      c.lerp(n2 > 0.5 ? rock : rock2, smooth(0.74, 0.52, ny));
    }
    const rd = nearestRoad(x, z);
    if (rd && rd.d < rd.s.hw + 2.5) c.lerp(dirt, 0.55 * (1 - rd.d / (rd.s.hw + 2.5))); // road shoulders
    c.multiplyScalar(0.86 + n2 * 0.2 + noise2(x * 0.6, z * 0.6, 13) * 0.08);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, envMapIntensity: 0.4 });
  if (normalMap) {
    // ground detail: the grass photo's normal map, tiled every ~5 m
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping; normalMap.repeat.set(size / 5, size / 5);
    mat.normalMap = normalMap; mat.normalScale.set(0.7, 0.7);
  }
  const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true;
  return { mesh, height, nearestRoad };
}

/** Blue ranges on the horizon: a wide ring of ridges that fade into the haze (fog does the rest). */
export function buildRidges({ cx, cz, inner, outer, seg = 160 }) {
  const rings = 14, pos = [], idx = [], col = [], c = new THREE.Color(), near = new THREE.Color('#6d8a58'), far = new THREE.Color('#5d7690');
  for (let j = 0; j <= rings; j++) {
    const t = j / rings, r = inner + (outer - inner) * t;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const ridge = 1 - Math.abs(fbm(Math.cos(a) * 3 + t * 2, Math.sin(a) * 3 + t * 2, 4, 31));
      const h = -3 + Math.min(1, t * 3.2) * (40 + 190 * ridge * ridge) * (0.6 + 0.4 * noise2(a * 5, t * 4, 33));
      pos.push(x, h, z); c.copy(near).lerp(far, Math.min(1, t * 1.6)); col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, b = a + seg + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.3, side: THREE.DoubleSide }));
}

/** Chir pine / deodar: trunk + three stacked cones, as two instanced meshes. */
export function buildPines(spots, rnd) {
  const foliage = mergeGeometries([
    new THREE.ConeGeometry(2.3, 4.2, 7).translate(0, 3.4, 0),
    new THREE.ConeGeometry(1.8, 3.6, 7).translate(0, 5.4, 0),
    new THREE.ConeGeometry(1.15, 3.0, 7).translate(0, 7.3, 0),
  ]);
  const trunk = new THREE.CylinderGeometry(0.16, 0.26, 2.4, 5).translate(0, 1.2, 0);
  const fMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true, envMapIntensity: 0.4 });
  const tMat = new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 0.95 });
  const F = new THREE.InstancedMesh(foliage, fMat, spots.length), T = new THREE.InstancedMesh(trunk, tMat, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  const greens = ['#2f5236', '#3a5e3a', '#284a33', '#466a3e'];
  spots.forEach((sp, i) => {
    const k = sp.s;
    q.setFromAxisAngle(up, rnd() * Math.PI * 2); s.set(k * (0.85 + rnd() * 0.3), k * (0.9 + rnd() * 0.35), k); p.set(sp.x, sp.y - 0.2, sp.z);
    m.compose(p, q, s); F.setMatrixAt(i, m); T.setMatrixAt(i, m);
    c.set(greens[i % greens.length]).multiplyScalar(0.9 + rnd() * 0.2); F.setColorAt(i, c);
  });
  F.castShadow = T.castShadow = true; F.receiveShadow = true;
  const g = new THREE.Group(); g.add(F, T);
  return g;
}

/**
 * Road surface laid along a 3D curve: asphalt texture with lane markings, one 7 m texture tile per
 * 7 m of road, lifted slightly off the carved ground.
 */
export function roadRibbon(curve, width, mat, lift = 0.1) {
  const L = curve.getLength(), n = Math.max(8, Math.ceil(L / 1.5));
  const pos = [], uv = [], idx = [], up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    const u = i / n, p = curve.getPointAt(u), t = curve.getTangentAt(u);
    side.set(t.x, 0, t.z).normalize().cross(up).multiplyScalar(width / 2);
    pos.push(p.x - side.x, p.y + lift, p.z - side.z, p.x + side.x, p.y + lift, p.z + side.z);
    uv.push((u * L) / 7, 0, (u * L) / 7, 1);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true;
  return m;
}

/** Sample a curve every `step` metres as {x, y, z, hw} points for the terrain cutter. */
export function sampleRoad(curve, hw, step = 2) {
  const L = curve.getLength(), n = Math.ceil(L / step), out = [];
  for (let i = 0; i <= n; i++) { const p = curve.getPointAt(i / n); out.push({ x: p.x, y: p.y, z: p.z, hw }); }
  return out;
}
