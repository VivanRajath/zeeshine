// Kumaon hill country, built in code: plains around the plant and village, one big hill with
// ghat roads cut into it, terraced fields on the gentler slopes, rock on the steep ones, pine
// forest, and blue ridges fading into the haze behind.
import * as THREE from 'three';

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
  /** Height of the mountain itself above the plains (0 out on the plains). */
  const mount = (x, z) => {
    const r = Math.hypot(x - cx, z - cz), b = base(r), k = b / peak;
    return b + fbm(x * 0.03, z * 0.03, 4, 3) * 7 * Math.min(1, k * 3) + 14 * Math.exp(-((x - cx + 70) ** 2 + (z - cz + 60) ** 2) / 1800);
  };
  /** Point on a ring road around the hill: angle `th` (radians), distance `r`, at the base height. */
  const ring = (th, r) => new THREE.Vector3(cx + Math.cos(th) * r, base(r), cz + Math.sin(th) * r);
  return { cx, cz, peak, radius, base, natural, mount, ring };
}

/**
 * Terrain mesh. Roads (sampled points with half-widths) and pads (house plots) are cut / filled into
 * the natural ground, so the ghat roads sit on proper shelves in the hillside.
 */
export function buildTerrain({ hill, x0, z0, size, seg, roads, pads, grassMap, normalMap, plainColor = '#f3f3f0', clean = false, cutPlains = false }) {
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

  // The plains are a clean white ground (the United Carriers look); only the mountain is real
  // ground: the grass/rock photo texture, tinted per vertex for forest floor, terraces, rock on the
  // steep faces and dirt road shoulders. aPlain = 1 on the plains, 0 on the mountain.
  const nrm = g.attributes.normal, col = new Float32Array(pos.count * 3), plain = new Float32Array(pos.count), c = new THREE.Color();
  const grassT = new THREE.Color(0.82, 1.14, 0.6), grassT2 = new THREE.Color(0.72, 1.04, 0.55), terrT = new THREE.Color(0.98, 1.18, 0.62);
  const forestT = new THREE.Color(0.52, 0.66, 0.46), rockT = new THREE.Color(1.05, 1.0, 0.95), dirtT = new THREE.Color(1.25, 1.08, 0.86);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = nrm.getY(i);
    const n1 = noise2(x * 0.05, z * 0.05, 11), n2 = noise2(x * 0.18, z * 0.18, 12);
    const m = smooth(0.6, 4.5, hill.mount(x, z) + fbm(x * 0.04, z * 0.04, 3, 41) * 1.6);
    plain[i] = 1 - m;
    c.copy(grassT).lerp(grassT2, n1);
    const band = (y / 2.4) % 1, flat = smooth(0.8, 0.93, ny);
    const forestK = smooth(0.25, 0.7, noise2(x * 0.02, z * 0.02, 21)) * (1 - flat * 0.5);
    if (band > 0.84) c.multiplyScalar(0.8 + 0.2 * (1 - flat)); // terrace risers
    else c.lerp(terrT, flat * 0.55 * (1 - forestK));
    c.lerp(forestT, forestK * 0.85);
    c.lerp(rockT, smooth(0.76, 0.5, ny));
    const rd = nearestRoad(x, z);
    if (rd && rd.d < rd.s.hw + 2.5) c.lerp(dirtT, 0.6 * (1 - rd.d / (rd.s.hw + 2.5)));
    c.multiplyScalar(0.9 + n2 * 0.16);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPlain', new THREE.BufferAttribute(plain, 1));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, envMapIntensity: 0.35 });
  if (grassMap) {
    for (const t of [grassMap, normalMap]) if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(size / 9, size / 9); }
    mat.map = grassMap; if (normalMap) { mat.normalMap = normalMap; mat.normalScale.set(0.9, 0.9); }
  }
  const plainCol = new THREE.Color(plainColor);
  mat.onBeforeCompile = sh => {
    sh.uniforms.uPlain = { value: plainCol };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPlain;\nvarying float vPlain;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlain = aPlain;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uPlain;\nvarying float vPlain;')
      // break up the texture tiling with a second, rotated and larger lookup
      .replace('#include <map_fragment>', `#ifdef USE_MAP
          vec2 uvB = mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 0.27 + vec2(0.37, 0.71);
          vec4 tA = texture2D(map, vMapUv), tB = texture2D(map, uvB);
          float kk = smoothstep(0.35, 0.65, texture2D(map, vMapUv * 0.031).g * 1.6);
          diffuseColor *= mix(tA, tB, kk * 0.6);
        #endif`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uPlain, smoothstep(0.0, 1.0, vPlain));')
      .replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * (1.0 - vPlain);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.8, vPlain);');
    // let the page's own white show through the flat plains around the mountain
    if (cutPlains) sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vPlain > 0.9) discard;');
  };
  mat.customProgramCacheKey = () => (cutPlains ? 'zsTerrainCut' : 'zsTerrain');
  if (clean) {
    // United Carriers look: the mountain as a clean pale model with fine contour lines; the plains
    // are cut away entirely so the page's own white shows through.
    const cc = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { const k = 0.78 + 0.22 * smooth(0.5, 0.97, nrm.getY(i)); cc.set([0.86 * k, 0.87 * k, 0.86 * k], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    const cm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, envMapIntensity: 0.5 });
    cm.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPlain;\nvarying float vPlain;\nvarying float vH;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlain = aPlain; vH = position.y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPlain;\nvarying float vH;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vPlain > 0.97 || vH < 0.4) discard;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float cl = abs(fract(vH / 4.0 + 0.5) - 0.5) * 4.0;               // distance to the nearest 4 m contour
          float line = 1.0 - smoothstep(0.0, fwidth(vH / 4.0) * 4.0 * 1.2, cl);
          diffuseColor.rgb *= 1.0 - 0.3 * line * (1.0 - vPlain);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), smoothstep(0.55, 0.97, vPlain));`);
    };
    cm.customProgramCacheKey = () => 'zsTerrainClean';
    mat.dispose();
    const mesh = new THREE.Mesh(g, cm); mesh.receiveShadow = true;
    return { mesh, height, nearestRoad, isMountain: (x, z) => hill.mount(x, z) > 2.5 };
  }
  const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true;
  return { mesh, height, nearestRoad, isMountain: (x, z) => hill.mount(x, z) > 2.5 };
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

/**
 * Chir pine / deodar built from photo branch cards: whorls of drooping branch sprays (the pine
 * branch photo, alpha-cut) around a bark trunk, with a dark inner cone so the crown reads full from
 * a distance. About 110 triangles a tree, instanced, so a whole forested hill stays cheap on phones.
 */
export function buildPines(spots, rnd, { leaf, bark } = {}) {
  const UPV = new THREE.Vector3(0, 1, 0);
  const H = 10, T = 8, pos = [], uv = [], nor = [], idx = [];
  const card = (base, dir, L, W, droop, tilt) => {
    const side = new THREE.Vector3().crossVectors(dir, UPV).normalize();
    const w = side.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(UPV, Math.sin(tilt)).multiplyScalar(W / 2);
    const tip = base.clone().addScaledVector(dir, L); tip.y -= droop;
    const b0 = base.clone().addScaledVector(dir, -0.15 * L);
    const v = [b0.clone().sub(w), b0.clone().add(w), tip.clone().add(w), tip.clone().sub(w)];
    const k = pos.length / 3;
    v.forEach(p => {
      pos.push(p.x, p.y, p.z);
      // canopy normals: outward and up, so the crown shades like one volume
      const n = new THREE.Vector3(p.x, (p.y - H * 0.45) * 0.5, p.z).normalize().addScaledVector(UPV, 0.6).normalize();
      nor.push(n.x, n.y, n.z);
    });
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  for (let i = 0; i < T; i++) {
    const t = i / (T - 1), y = 2.2 + t * (H - 3.4), L = 3.1 * (1 - t) + 0.75, n = i < T - 2 ? 7 : 5, a0 = i * 0.9;
    for (let j = 0; j < n; j++) {
      const a = a0 + (j / n) * Math.PI * 2, dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      card(new THREE.Vector3(0, y, 0), dir, L, L * 0.95, L * 0.32, (j % 2 ? 1 : -1) * 0.55);
    }
  }
  // spire
  for (const a of [0, Math.PI / 2]) {
    const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), k = pos.length / 3, y0 = H - 1.6;
    [[-0.6, y0], [0.6, y0], [0.6, H + 0.6], [-0.6, H + 0.6]].forEach(([s2, y]) => { pos.push(d.x * s2, y, d.z * s2); nor.push(0, 1, 0); });
    uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const cards = new THREE.BufferGeometry();
  cards.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cards.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  cards.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  cards.setIndex(idx);
  const core = new THREE.ConeGeometry(1.9, H - 2.2, 7, 1, true).translate(0, 2 + (H - 2.2) / 2, 0);
  const trunk = new THREE.CylinderGeometry(0.14, 0.3, H * 0.75, 6).translate(0, H * 0.375, 0);
  const fMat = leaf
    ? new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, envMapIntensity: 0.5 })
    : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide });
  const cMat = new THREE.MeshStandardMaterial({ color: '#1e3322', roughness: 1, envMapIntensity: 0.3 });
  const tMat = new THREE.MeshStandardMaterial({ map: bark?.map ?? null, normalMap: bark?.normalMap ?? null, color: bark ? '#b8aa9c' : '#5a4636', roughness: 0.95 });
  const F = new THREE.InstancedMesh(cards, fMat, spots.length), C = new THREE.InstancedMesh(core, cMat, spots.length), Tr = new THREE.InstancedMesh(trunk, tMat, spots.length);
  if (leaf) F.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leaf, alphaTest: 0.45, side: THREE.DoubleSide });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  const greens = ['#d6e6c8', '#c4dab4', '#e2ecd2', '#b9cfa6'];
  spots.forEach((sp, i) => {
    const k = sp.s;
    q.setFromAxisAngle(UPV, rnd() * Math.PI * 2); s.set(k * (0.85 + rnd() * 0.3), k * (0.85 + rnd() * 0.35), k * (0.85 + rnd() * 0.3)); p.set(sp.x, sp.y - 0.3, sp.z);
    m.compose(p, q, s); F.setMatrixAt(i, m); C.setMatrixAt(i, m); Tr.setMatrixAt(i, m);
    c.set(greens[i % greens.length]).multiplyScalar(0.85 + rnd() * 0.25); F.setColorAt(i, c);
  });
  for (const im of [F, C, Tr]) { im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); }
  const g = new THREE.Group(); g.add(Tr, C, F);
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
