// Barbed wire, built in code: coils for the flatbed load, and a roadside safety fence (striped
// parapet posts + barbed strands + Zeeshine tags) that is put up section by section.
import * as THREE from 'three';

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Wound barbed wire: crossing steel strands with barbs, on a transparent background. */
function wireTexture() {
  const t = canvasTex(256, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.lineCap = 'round';
    for (let k = 0; k < 18; k++) {
      const off = (k / 18) * h, dir = k % 2 ? 1 : -1;
      x.strokeStyle = k % 3 ? '#9aa3ad' : '#c3cad2'; x.lineWidth = 3.2;
      x.beginPath();
      for (let i = 0; i <= 32; i++) { const px = (i / 32) * w, py = (off + dir * (i / 32) * h * 0.55 + Math.sin(i * 0.9 + k) * 3 + h) % h; i ? x.lineTo(px, py) : x.moveTo(px, py); }
      x.stroke();
      // barbs: short crossing spikes along the strand
      x.strokeStyle = '#7d8691'; x.lineWidth = 2;
      for (let i = 2; i < 32; i += 5) {
        const px = (i / 32) * w, py = (off + dir * (i / 32) * h * 0.55 + Math.sin(i * 0.9 + k) * 3 + h) % h;
        x.beginPath(); x.moveTo(px - 5, py - 5); x.lineTo(px + 5, py + 5); x.moveTo(px + 5, py - 5); x.lineTo(px - 5, py + 5); x.stroke();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1);
  return t;
}

/**
 * Barbed-wire coils standing on a flatbed deck: `cols` x `rows` coils (two layers), each with a
 * Zeeshine tag. Returns a group positioned in the truck's local space.
 */
export function buildCoils({ x0, x1, deckY, logoMat, rows = 2, cols = 5, layers = 2 }) {
  const g = new THREE.Group();
  const R = 0.5, H = 0.62;
  const shellMat = new THREE.MeshStandardMaterial({ map: wireTexture(), alphaTest: 0.45, side: THREE.DoubleSide, metalness: 0.75, roughness: 0.35, envMapIntensity: 1.1 });
  const coreMat = new THREE.MeshStandardMaterial({ color: '#4a525c', metalness: 0.6, roughness: 0.45 });
  const shells = [new THREE.CylinderGeometry(R, R, H, 20, 1, true), new THREE.CylinderGeometry(R * 0.82, R * 0.82, H, 18, 1, true)];
  const core = new THREE.CylinderGeometry(R * 0.38, R * 0.38, H * 0.98, 12);
  const n = rows * cols * layers;
  const S0 = new THREE.InstancedMesh(shells[0], shellMat, n), S1 = new THREE.InstancedMesh(shells[1], shellMat, n), C = new THREE.InstancedMesh(core, coreMat, n);
  const tagGeo = new THREE.PlaneGeometry(0.62, 0.245);
  const m = new THREE.Matrix4(); let i = 0;
  const dx = (x1 - x0 - 0.4) / cols;
  for (let l = 0; l < layers; l++) for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const x = x0 + 0.2 + dx * (c + 0.5), z = (r - (rows - 1) / 2) * 1.1, y = deckY + H / 2 + l * (H + 0.02);
    m.makeTranslation(x, y, z); S0.setMatrixAt(i, m); S1.setMatrixAt(i, m); C.setMatrixAt(i, m); i++;
    // Zeeshine tag on the outward-facing side of every outer coil
    if (r === 0 || r === rows - 1) {
      const side = r === 0 ? -1 : 1;
      const tag = new THREE.Mesh(tagGeo, logoMat); tag.position.set(x, y, z + side * (R + 0.02)); tag.rotation.y = side > 0 ? 0 : Math.PI; g.add(tag);
    }
    // and one on top of each coil in the top layer, for the shots from above
    if (l === layers - 1) {
      const top = new THREE.Mesh(tagGeo, logoMat); top.position.set(x, y + H / 2 + 0.02, z); top.rotation.x = -Math.PI / 2; g.add(top);
    }
  }
  for (const im of [S0, S1, C]) { im.castShadow = true; g.add(im); }
  return g;
}

/**
 * Safety fence along the outer edge of a road section. `points` are the post positions (world) and
 * a unit vector per post pointing away from the road. Concrete parapet posts painted in black and
 * white bands (as on Kumaon ghat roads), four galvanised barbed strands with real barbs, and a white
 * Zeeshine plate on every 3rd post. `set(k)` builds the fence up to fraction k (0..1): posts rise one
 * after another and the strands run out behind them.
 */
export function buildFence({ points, logoMat, tagEvery = 3, closed = false }) {
  const g = new THREE.Group();
  const stripes = canvasTex(16, 64, (x, w, h) => {
    for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? '#1c1f24' : '#f4f4f0'; x.fillRect(0, (i * h) / 4, w, h / 4); }
  });
  const postMat = new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.7 });
  const POST_H = 1.6;
  const postGeo = new THREE.BoxGeometry(0.3, POST_H, 0.3).translate(0, POST_H / 2, 0);
  const posts = new THREE.InstancedMesh(postGeo, postMat, points.length);
  posts.castShadow = true;
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();

  // Zeeshine plates: white enamel plate with the logo, facing outward (towards the valley)
  const tags = [];
  const plateGeo = new THREE.BoxGeometry(1.06, 0.44, 0.03), plateMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
  const logoGeo = new THREE.PlaneGeometry(0.98, 0.387);
  points.forEach((p, i) => {
    if (i % tagEvery !== 1) return;
    const t = new THREE.Group();
    const plate = new THREE.Mesh(plateGeo, plateMat), logo = new THREE.Mesh(logoGeo, logoMat);
    logo.position.z = 0.017; t.add(plate, logo);
    t.position.copy(p.pos).addScaledVector(p.out, 0.17); t.position.y += POST_H * 0.6;
    t.lookAt(t.position.clone().add(p.out)); t.visible = false; g.add(t); tags.push({ t, i });
  });

  // strands with barbs every 0.55 m
  const wireMat = new THREE.MeshStandardMaterial({ color: '#aeb6bf', metalness: 0.85, roughness: 0.3, envMapIntensity: 1.1 });
  const pts = closed ? [...points, points[0]] : points;
  const HEIGHTS = [0.45, 0.8, 1.15, 1.5];
  const curves = HEIGHTS.map(h => new THREE.CatmullRomCurve3(pts.map(p => p.pos.clone().addScaledVector(p.out, 0.16).setY(p.pos.y + h))));
  const strands = curves.map(curve => {
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 4, 0.04, 4, false), wireMat);
    tube.geometry.setDrawRange(0, 0); tube.castShadow = true; return tube;
  });
  const barbGeo = new THREE.BoxGeometry(0.03, 0.26, 0.03);
  const barbs = curves.map(curve => {
    const L = curve.getLength(), n = Math.max(2, Math.floor(L / 0.55));
    const im = new THREE.InstancedMesh(barbGeo, wireMat, n * 2), t = new THREE.Vector3(), p = new THREE.Vector3(), x = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < n; i++) {
      curve.getPointAt(i / n, p); curve.getTangentAt(i / n, t);
      for (let k = 0; k < 2; k++) {
        // two short spikes crossing the strand at +-55 degrees, twisted around it
        const qa = new THREE.Quaternion().setFromUnitVectors(x, t);
        const qb = new THREE.Quaternion().setFromAxisAngle(x, i * 1.3 + k * Math.PI / 2);
        const qc = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), k ? 0.95 : -0.95);
        mtx.compose(p, qa.multiply(qb).multiply(qc), sc.set(1, 1, 1)); im.setMatrixAt(i * 2 + k, mtx);
      }
    }
    im.count = 0; im.userData.total = n * 2; return im;
  });
  g.add(posts, ...strands, ...barbs);
  const total = strands[0].geometry.index.count;
  let last = -1;
  function set(k) {
    k = Math.max(0, Math.min(1, k));
    if (Math.abs(k - last) < 1e-4) return;
    last = k;
    const f = k * points.length;
    points.forEach((p, i) => {
      const s = Math.max(0, Math.min(1, (f - i) * 1.5));
      q.setFromUnitVectors(v.set(0, 0, 1), p.out); sc.set(1, Math.max(0.001, s), 1);
      mtx.compose(p.pos, q, sc); posts.setMatrixAt(i, mtx);
    });
    posts.instanceMatrix.needsUpdate = true;
    for (const t of tags) t.t.visible = f > t.i + 0.8;
    // strands follow one post behind the newest one; draw ranges are whole triangles
    const frac = Math.max(0, f - 1) / Math.max(1, pts.length - 1);
    const n = Math.floor(frac * total / 3) * 3;
    for (const s of strands) s.geometry.setDrawRange(0, Math.min(total, n));
    for (const b of barbs) b.count = Math.min(b.userData.total, Math.floor(frac * b.userData.total / 2) * 2);
  }
  set(0);
  return { group: g, set };
}
