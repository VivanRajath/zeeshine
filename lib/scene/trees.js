// Realistic procedural trees.
// The branch/leaf generator below is adapted from ez-tree by Daniel Greenheck (MIT, see EZ_TREE_LICENSE.txt):
// https://github.com/dgreenheck/ez-tree. Changes: geometry-only output (no textures bundled into JS),
// trellis removed, PBR materials, canopy-shaped leaf normals, and instancing for many trees.
import * as THREE from 'three';
import oakMedium from './tree-presets/oak_medium.json';
import ashMedium from './tree-presets/ash_medium.json';
import ashSmall from './tree-presets/ash_small.json';
import pineMedium from './tree-presets/pine_medium.json';
import bush1 from './tree-presets/bush_1.json';

class RNG {
  constructor(seed) { this.w = (123456789 + seed) & 0xffffffff; this.z = (987654321 - seed) & 0xffffffff; }
  random(max = 1, min = 0) {
    this.z = (36969 * (this.z & 65535) + (this.z >> 16)) & 0xffffffff;
    this.w = (18000 * (this.w & 65535) + (this.w >> 16)) & 0xffffffff;
    const r = (((this.z << 16) + (this.w & 65535)) >>> 0) / 4294967296;
    return (max - min) * r + min;
  }
}

const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);

/** Generates raw branch + leaf geometry for one tree from an ez-tree preset. */
function generateTree(opts, leafScale = 1) {
  const o = opts, rng = new RNG(o.seed);
  const B = { verts: [], normals: [], uvs: [], indices: [] };
  const L = { verts: [], uvs: [], indices: [] };
  const queue = [{ origin: new THREE.Vector3(), orient: new THREE.Euler(), length: o.branch.length[0], radius: o.branch.radius[0], level: 0, sections: o.branch.sections[0], segments: o.branch.segments[0] }];
  const qForce = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3().copy(o.branch.force.direction));
  const leafCount = Math.max(1, Math.round(o.leaves.count * leafScale));

  function leaf(origin, orient) {
    let i = L.verts.length / 3;
    const s = o.leaves.size * (1 + rng.random(o.leaves.sizeVariance, -o.leaves.sizeVariance));
    const quad = rot => {
      const v = [[-s / 2, s, 0], [-s / 2, 0, 0], [s / 2, 0, 0], [s / 2, s, 0]].map(p =>
        new THREE.Vector3(...p).applyEuler(new THREE.Euler(0, rot, 0)).applyEuler(orient).add(origin));
      for (const p of v) L.verts.push(p.x, p.y, p.z);
      L.uvs.push(0, 1, 0, 0, 1, 0, 1, 1);
      L.indices.push(i, i + 1, i + 2, i, i + 2, i + 3); i += 4;
    };
    quad(0);
    if (o.leaves.billboard === 'double') quad(Math.PI / 2);
  }

  function lerpSection(sections, t) {
    const idx = Math.floor(t * (sections.length - 1));
    const A = sections[idx], Bs = sections[Math.min(idx + 1, sections.length - 1)];
    const a = (t - idx / (sections.length - 1)) * (sections.length - 1);
    const q = new THREE.Quaternion().setFromEuler(Bs.orient).slerp(new THREE.Quaternion().setFromEuler(A.orient), a);
    return { origin: new THREE.Vector3().lerpVectors(A.origin, Bs.origin, a), orient: new THREE.Euler().setFromQuaternion(q), radius: (1 - a) * A.radius + a * Bs.radius };
  }

  function childOrient(parent, angleDeg, radial) {
    const q1 = new THREE.Quaternion().setFromAxisAngle(X, angleDeg / (180 / Math.PI));
    const q2 = new THREE.Quaternion().setFromAxisAngle(UP, radial);
    return new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(parent).multiply(q2.multiply(q1)));
  }

  while (queue.length) {
    const br = queue.shift();
    const offset = B.verts.length / 3;
    const orient = br.orient.clone(), origin = br.origin.clone();
    const secLen = br.length / br.sections;
    const sections = [];
    for (let i = 0; i <= br.sections; i++) {
      let r = br.radius;
      if (i === br.sections && br.level === o.branch.levels) r = 0.001;
      else if (o.type === 'deciduous') r *= 1 - o.branch.taper[br.level] * (i / br.sections);
      else r *= 1 - i / br.sections;
      let first;
      for (let j = 0; j < br.segments; j++) {
        const a = (2 * Math.PI * j) / br.segments;
        const n = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).applyEuler(orient);
        const v = n.clone().multiplyScalar(r).add(origin);
        B.verts.push(v.x, v.y, v.z); B.normals.push(n.x, n.y, n.z); B.uvs.push(j / br.segments, i % 2);
        if (j === 0) first = { v, n, y: i % 2 };
      }
      B.verts.push(first.v.x, first.v.y, first.v.z); B.normals.push(first.n.x, first.n.y, first.n.z); B.uvs.push(1, first.y);
      sections.push({ origin: origin.clone(), orient: orient.clone(), radius: r });
      origin.add(new THREE.Vector3(0, secLen, 0).applyEuler(orient));
      const g = Math.max(1, 1 / Math.sqrt(r)) * o.branch.gnarliness[br.level];
      orient.x += rng.random(g, -g); orient.z += rng.random(g, -g);
      const q = new THREE.Quaternion().setFromEuler(orient);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, o.branch.twist[br.level]));
      q.rotateTowards(qForce, o.branch.force.strength / r);
      orient.setFromQuaternion(q);
    }
    const N = br.segments + 1;
    for (let i = 0; i < br.sections; i++) for (let j = 0; j < br.segments; j++) {
      const v1 = offset + i * N + j, v2 = v1 + 1, v3 = v1 + N, v4 = v2 + N;
      B.indices.push(v1, v3, v2, v2, v3, v4);
    }
    if (o.type === 'deciduous') {
      const last = sections[sections.length - 1];
      if (br.level < o.branch.levels) queue.push({ origin: last.origin, orient: last.orient, length: o.branch.length[br.level + 1], radius: last.radius, level: br.level + 1, sections: br.sections, segments: br.segments });
      else leaf(last.origin, last.orient);
    }
    if (br.level === o.branch.levels) {
      const ro = rng.random();
      for (let i = 0; i < leafCount; i++) {
        const s = lerpSection(sections, rng.random(1, o.leaves.start));
        leaf(s.origin, childOrient(s.orient, o.leaves.angle, 2 * Math.PI * (ro + i / leafCount)));
      }
    } else {
      const lvl = br.level + 1, count = o.branch.children[br.level], ro = rng.random();
      for (let i = 0; i < count; i++) {
        const t = rng.random(1, o.branch.start[lvl]);
        const s = lerpSection(sections, t);
        queue.push({
          origin: s.origin, orient: childOrient(s.orient, o.branch.angle[lvl], 2 * Math.PI * (ro + i / count)),
          length: o.branch.length[lvl] * (o.type === 'evergreen' ? 1 - t : 1), radius: o.branch.radius[lvl] * s.radius,
          level: lvl, sections: o.branch.sections[lvl], segments: o.branch.segments[lvl],
        });
      }
    }
  }

  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(B.verts, 3));
  bg.setAttribute('normal', new THREE.Float32BufferAttribute(B.normals, 3));
  bg.setAttribute('uv', new THREE.Float32BufferAttribute(B.uvs, 2));
  bg.setIndex(B.indices);

  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(L.verts, 3));
  lg.setAttribute('uv', new THREE.Float32BufferAttribute(L.uvs, 2));
  lg.setIndex(L.indices);
  // Canopy normals: point leaves away from the crown centre so the canopy shades like one soft volume
  lg.computeBoundingBox();
  const c = lg.boundingBox.getCenter(new THREE.Vector3()), p = lg.attributes.position, nrm = new Float32Array(p.count * 3), t = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { t.fromBufferAttribute(p, i).sub(c).normalize(); t.y = t.y * 0.6 + 0.4; t.normalize(); nrm.set([t.x, t.y, t.z], i * 3); }
  lg.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return { branches: bg, leaves: lg };
}

const VARIANTS = [
  { preset: oakMedium, seed: 0, bark: 'oak', leaf: 'oak', leafTint: '#b9cfa0' },
  { preset: oakMedium, seed: 731, bark: 'oak', leaf: 'oak', leafTint: '#a9c48f' },
  { preset: ashMedium, seed: 0, bark: 'oak', leaf: 'ash', leafTint: '#c6d6a8' },
  { preset: ashSmall, seed: 0, bark: 'oak', leaf: 'ash', leafTint: '#b6cc96' },
  { preset: pineMedium, seed: 0, bark: 'pine', leaf: 'pine', leafTint: '#ffffff', conifer: true },
  { preset: bush1, seed: 0, bark: 'oak', leaf: 'ash', leafTint: '#a8bf8a', bush: true },
];

/**
 * Builds a forest of instanced realistic trees.
 * @param {{x:number,z:number,s:number}[]} spots  positions + size factor
 * @param {object} tex  { bark: {oak:{map,normalMap}, pine:{…}}, leaf: {oak, ash, pine} }
 * @param {object} q    quality tier { leafScale, singleLeaves }
 * @param {() => number} rnd
 */
export function buildForest(spots, tex, q, rnd) {
  const group = new THREE.Group();
  const built = VARIANTS.map(v => {
    const opts = structuredClone(v.preset);
    opts.seed += v.seed;
    if (q.singleLeaves) opts.leaves.billboard = 'single';
    const g = generateTree(opts, q.leafScale);
    g.branches.computeBoundingBox(); g.leaves.computeBoundingBox();
    const box = g.branches.boundingBox.clone().union(g.leaves.boundingBox);
    return { ...v, ...g, height: box.max.y - box.min.y };
  });

  const barkMat = k => new THREE.MeshStandardMaterial({ ...tex.bark[k], color: '#d8cfc4', roughness: 0.95, metalness: 0, envMapIntensity: 0.5 });
  const barkMats = { oak: barkMat('oak'), pine: barkMat('pine') };
  const leafMat = (k, tint) => {
    const m = new THREE.MeshStandardMaterial({ map: tex.leaf[k], color: tint, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.82, metalness: 0, envMapIntensity: 0.6 });
    m.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex.leaf[k], alphaTest: 0.5, side: THREE.DoubleSide });
    return m;
  };

  // assign each spot a variant; conifers mostly at the edges (far from the site), bushes near houses
  const buckets = built.map(() => []);
  for (const s of spots) {
    const far = Math.hypot(s.x, s.z) > 34;
    let vi;
    if (s.bush) vi = 5;
    else if (far && rnd() < 0.35) vi = 4;
    else vi = Math.floor(rnd() * 4);
    buckets[vi].push(s);
  }

  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
  built.forEach((v, i) => {
    const list = buckets[i]; if (!list.length) return;
    const bm = new THREE.InstancedMesh(v.branches, barkMats[v.bark], list.length);
    const lm = new THREE.InstancedMesh(v.leaves, leafMat(v.leaf, v.leafTint), list.length);
    lm.customDepthMaterial = lm.material.userData.depth;
    list.forEach((s, k) => {
      const target = v.bush ? 1.1 * s.s : v.conifer ? 7.5 * s.s : 6.2 * s.s; // metres
      const f = target / v.height;
      qt.setFromAxisAngle(UP, rnd() * Math.PI * 2);
      m4.compose(ps.set(s.x, 0, s.z), qt, sc.set(f, f * (0.9 + rnd() * 0.2), f));
      bm.setMatrixAt(k, m4); lm.setMatrixAt(k, m4);
    });
    for (const m of [bm, lm]) { m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); group.add(m); }
  });
  return group;
}
