// Second design, in the United Carriers style: a white page with no scenery. The 3D canvas is
// transparent, so the page's own white (and the giant words behind it) show through, and the
// website content moves with the truck:
//   hero (the plant) -> roller door opens -> side view: the truck drives along the top edge of a
//   dark content panel while the colour cards slide past underneath -> the camera lifts to a top
//   view of a black road on white -> village roofs turn Zeeshine (close-up on one house) -> the
//   truck turns right at the curve and heads down the screen with "Why Zeeshine" either side ->
//   the camera pulls back through the clouds to a map of the plant's real location (Kaladhungi)
//   with a Zeeshine pin -> About.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadSky } from './scene/surfaces';
import { createModelLoader, prep, makeTinter, sizeOf } from './scene/models';
import { roadRibbon } from './scene/hills';
import { lengthen, addRoofLogo, addHeadlamps, WHEELS, WHEEL_R } from './scene/longTruck';
import { buildTruck } from './scene/truck';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p, a, b) => clamp((p - a) / (b - a));
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const backOut = t => { const c = 1.9; return t <= 0 ? 0 : 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DEG = Math.PI / 180;

/** Pick a quality tier from the device. Most traffic is mobile, so phones get a lighter scene. */
function qualityTier() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 820;
  const lowMem = (navigator.deviceMemory || 8) <= 4;
  const fewCores = (navigator.hardwareConcurrency || 8) <= 4;
  if (coarse && small && (lowMem || fewCores)) return 'low';
  if (coarse && small) return 'mid';
  return 'high';
}
const TIERS = {
  low: { dpr: 1.5, aa: true, shadow: 1024, soft: false, clouds: 9 },
  mid: { dpr: 2, aa: true, shadow: 2048, soft: true, clouds: 12 },
  high: { dpr: 2, aa: true, shadow: 2048, soft: true, clouds: 16 },
};

/**
 * A truck route sampled every ~0.6 m: an open lead-in (`prefix`) followed by a closed loop (`cycle`)
 * that the truck can drive round for ever. at(d) works for any distance d >= 0.
 */
function makePath(prefix, cycle) {
  const sample = c => c.getSpacedPoints(Math.max(4, Math.ceil(c.getLength() / 0.6)));
  const pts = sample(new THREE.CatmullRomCurve3(prefix, false, 'centripetal'));
  const cycleIndex = pts.length - 1;
  if (cycle) pts.push(...sample(new THREE.CatmullRomCurve3(cycle, true, 'centripetal')).slice(1));
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const total = cum[cum.length - 1], cs = cycle ? cum[cycleIndex] : total;
  const wrap = d => (cycle && d > total ? cs + ((d - cs) % (total - cs)) : clamp(d, 0, total));
  function index(d) {
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    return lo;
  }
  return {
    total,
    at(d, p, t) {
      d = wrap(d);
      const i = index(d), j = Math.min(i + 1, pts.length - 1), k = cum[j] > cum[i] ? (d - cum[i]) / (cum[j] - cum[i]) : 0;
      p.lerpVectors(pts[i], pts[j], k);
      if (t) t.subVectors(pts[Math.min(i + 4, pts.length - 1)], pts[Math.max(i - 3, 0)]).normalize();
      return p;
    },
    /** Distance of the sample nearest to `pt`, searching between distances a and b. */
    nearest(pt, a = 0, b = total) {
      let best = a, bd = Infinity;
      for (let i = index(a); i < pts.length && cum[i] <= b; i++) { const dd = pts[i].distanceToSquared(pt); if (dd < bd) { bd = dd; best = cum[i]; } }
      return best;
    },
  };
}

/**
 * Roof sheets that change from old rusty iron to new Zeeshine sheets with a bright seam sweeping
 * across the roof (along +x, the truck's direction). uK 0..1 drives the sweep.
 */
function makeWipeMaterial(src, x0, x1, hex) {
  const m = src.clone(); m.color.set('#ffffff');
  const u = { uK: { value: 0 }, uX0: { value: x0 }, uX1: { value: x1 }, uOld: { value: new THREE.Color('#8d6b55') }, uNew: { value: new THREE.Color(hex) } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uK, uX0, uX1; uniform vec3 uOld, uNew; varying vec3 vWP; float zsDone; float zsBand;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float zs = (vWP.x - uX0) / (uX1 - uX0), ze = uK * 1.3 - 0.15;
        zsDone = smoothstep(ze + 0.03, ze - 0.03, zs);
        zsBand = exp(-pow((zs - ze) * 9.0, 2.0)) * step(0.001, uK) * step(uK, 0.999);
        float n1 = fract(sin(dot(floor(vWP.xz * 2.3), vec2(12.9898, 78.233))) * 43758.5453);
        float n2 = fract(sin(dot(floor(vWP.xz * 7.1), vec2(39.3468, 11.135))) * 24634.6345);
        vec3 rust = uOld * (0.6 + 0.4 * n1) * (0.85 + 0.2 * n2);
        diffuseColor.rgb *= mix(rust, uNew, zsDone);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.88, 0.3, zsDone);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(0.1, 0.5, zsDone);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.97, 0.88) * zsBand * 1.8;');
  };
  m.customProgramCacheKey = () => 'zsWipe';
  m.userData.wipe = u;
  return m;
}

export function initStory({ canvas, stage, story, logoUrl, reducedMotion: RM, onReady }) {
  const $ = s => stage.querySelector(s);
  const $$ = s => [...stage.querySelectorAll(s)];
  const Q = TIERS[qualityTier()];

  // transparent canvas: the page's white (and the giant words behind it) show through
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.aa, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0xffffff, 0);
  // phones have 2-3x screens: render sharp, and step down below only if the phone can't keep up
  let dpr = Math.min(devicePixelRatio, Q.dpr);
  const minDpr = Math.min(devicePixelRatio, 1.25);
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping ?? THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  let dirty = true, assetsReady = false, modelsSettled = false, disposed = false;
  const manager = new THREE.LoadingManager();
  manager.onLoad = () => { assetsReady = true; dirty = true; };
  manager.onError = url => console.warn('[zeeshine] failed to load', url);
  const aniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  // development only: ?zsp=0.42 pins the story at that point, ?zscam=… overrides the camera, ?zst=… seconds of free driving
  const dbg = process.env.NODE_ENV !== 'production' ? new URLSearchParams(location.search) : null;
  const DEBUG_P = dbg?.get('zsp') ?? null;
  const DEBUG_CAM = dbg?.get('zscam')?.split(',').map(Number) ?? null;
  const DEBUG_T = dbg?.get('zst') ? +dbg.get('zst') : null;
  const models = createModelLoader(manager);
  const tint = makeTinter();
  const jobs = [];

  /* ---------- light: lit by the real HDR sky, fading into white with distance ---------- */
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.85;
  scene.fog = new THREE.Fog(0xffffff, 300, 1200);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 40000);
  loadSky(manager).then(hdr => {
    if (disposed) { hdr.dispose(); return; }
    const old = envRT; envRT = pmrem.fromEquirectangular(hdr); scene.environment = envRT.texture; old.dispose(); pmrem.dispose(); hdr.dispose();
    dirty = true;
  }).catch(() => {});
  const hemi = new THREE.HemisphereLight(0xf2f5ff, 0xe4e2dc, 0.7); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.4);
  const SUN_DIR = V(-0.4, 0.85, 0.35).normalize();
  sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05; sun.shadow.radius = Q.soft ? 4 : 1;
  scene.add(sun, sun.target);
  let shadowHalf = 0;
  function aimSun(focus, half) {
    sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(SUN_DIR, 320);
    if (Math.abs(half - shadowHalf) > 0.5) {
      shadowHalf = half; Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 700 });
      sun.shadow.camera.updateProjectionMatrix();
    }
  }
  // the white page itself catches the shadows
  { const g = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.ShadowMaterial({ opacity: 0.13 })); g.rotation.x = -Math.PI / 2; g.position.y = -0.02; g.receiveShadow = true; scene.add(g); }

  /* ---------- materials & textures ---------- */
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0, envMapIntensity: 0.55, ...o });
  const mats = {
    deck: M('#4b5563', { roughness: 0.6, metalness: 0.5 }), rail: M('#1D4ED8', { roughness: 0.4, metalness: 0.3 }),
    pole: M('#c9ced6', { roughness: 0.35, metalness: 0.7 }), wood: M('#b9946a'), steel: M('#3a4352', { roughness: 0.45, metalness: 0.6 }),
  };
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  // black road, faint dashed centre line and edge lines (texture x runs along the road, one tile = 7 m)
  const roadTex = canvasTex(512, 256, (x, w, h) => {
    x.fillStyle = '#121315'; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(255,255,255,.26)'; x.fillRect(0, h / 2 - 5, w * 0.45, 10);
    x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(0, 14, w, 5); x.fillRect(0, h - 19, w, 5);
  });
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647), (seed - 1) / 2147483646);
  const R = (a, b) => a + rnd() * (b - a);
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.95, metalness: 0, envMapIntensity: 0.15, polygonOffset: true, polygonOffsetFactor: -2 });
  const logoTex = new THREE.TextureLoader(manager).load(logoUrl, () => { dirty = true; });
  logoTex.colorSpace = THREE.SRGBColorSpace; logoTex.anisotropy = aniso;
  const logoMat = new THREE.MeshStandardMaterial({ map: logoTex, transparent: true, roughness: 0.5, envMapIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -4 });
  const SC = { ruby: '#B5232F', jade: '#16806B', celes: '#3B7FCC', pearl: '#ECEAE3' };
  const COLS = ['ruby', 'jade', 'celes', 'ruby', 'jade', 'celes', 'pearl'];

  /* ---------- layout ---------- */
  // plains (world coordinates): plant -> main road east -> village -> turn -> road south down the screen
  const ROAD_W = 7, LANE = 1.75; // India drives on the left
  const DOOR_X = -72, TRUCK_X0 = DOOR_X - 6.4;
  const X_C = 150, R_C = 25, VX = X_C + R_C; // corner, and the x of the road that runs south
  const cornerPts = [0, 15, 30, 45, 60, 75, 90].map(a => V(X_C + R_C * Math.sin(a * DEG), 0, R_C - R_C * Math.cos(a * DEG)));
  const ROAD_END = 760; // the south road runs on out of shot; the truck keeps driving down it as the camera pulls away

  // the sheet truck's route: out of the plant, east through the village, right at the curve, then south
  const sheetPath = makePath([
    V(TRUCK_X0, 0, 0), V(-30, 0, 0), V(40, 0, 0), V(110, 0, 0), ...cornerPts, V(VX, 0, 70), V(VX, 0, 140), V(VX, 0, ROAD_END),
  ]);
  const dSCorner = sheetPath.nearest(V(X_C, 0, 0), 0, 400), dSV0 = sheetPath.nearest(V(VX, 0, 25), 0, 500);
  const mainRoad = new THREE.CatmullRomCurve3([V(DOOR_X + 0.5, 0, 0), V(40, 0, 0), ...cornerPts, V(VX, 0, 120), V(VX, 0, ROAD_END + 20)], false, 'centripetal');
  scene.add(roadRibbon(mainRoad, ROAD_W, roadMat, 0.15));

  // [x, z, colour, hero]: village along the main road; hero = the house the camera dives in to
  const VILLAGE = [[56, -13, 0], [68, 13, 1], [78, -13, 2], [90, 13, 0, true], [102, -13, 1], [114, 13, 2], [126, -13, 6], [138, 13, 0]];

  /* ---------- the plant (door end faces down the main road) ---------- */
  const PLANT_S = 0.9;
  const plant = new THREE.Group(); scene.add(plant);
  let roller = null;
  { const b = new THREE.Mesh(new THREE.BoxGeometry(30, 9, 14), M('#1D4ED8', { roughness: 0.5 })); b.position.set(DOOR_X - 15, 4.5, 0); plant.add(b); }
  jobs.push(models.load('zs_plant').then(root => {
    plant.clear();
    root.rotation.y = Math.PI / 2; root.scale.setScalar(PLANT_S); root.position.set(DOOR_X - 15.16 * PLANT_S, 0, 0);
    plant.add(prep(root)); root.updateMatrixWorld(true);
    // roller shutter over the loading bay (the model's bay is open): slats texture, pivot at the top so it rolls up
    const bay = root.getObjectByName('bay_roller');
    const box = bay ? new THREE.Box3().setFromObject(bay).applyMatrix4(root.matrixWorld.clone().invert()) : new THREE.Box3(V(-4.08, 0.2, 14.35), V(4.08, 6.42, 15.16));
    const w = box.max.x - box.min.x - 0.1, h = box.max.y - box.min.y - 0.05;
    const slats = canvasTex(64, 512, (x, cw, ch) => {
      x.fillStyle = '#d4dae2'; x.fillRect(0, 0, cw, ch);
      for (let y = 0; y < ch; y += 18) { x.fillStyle = '#aeb8c4'; x.fillRect(0, y, cw, 3); x.fillStyle = '#eef2f6'; x.fillRect(0, y + 3, cw, 2); }
    });
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, -h / 2, 0), new THREE.MeshStandardMaterial({ map: slats, roughness: 0.45, metalness: 0.55, envMapIntensity: 0.8, side: THREE.DoubleSide }));
    const piv = new THREE.Group(); piv.position.set((box.min.x + box.max.x) / 2, box.max.y - 0.02, box.max.z + 0.03);
    piv.add(sh); root.add(piv); roller = piv;
  }).catch(e => console.warn('[zeeshine] plant model', e)));
  // sheet bundles waiting in the yard, behind the truck's lane
  jobs.push(models.load('zs_bundle').then(root => {
    [[DOOR_X + 5, -10, 'ruby'], [DOOR_X + 9, -10, 'jade'], [DOOR_X + 13, -10, 'celes']].forEach(([x, z, k]) => {
      const o = prep(root.clone()); tint.roof(o, SC[k]); o.position.set(x, 0, z); o.rotation.y = Math.PI / 2; scene.add(o);
    });
  }).catch(e => console.warn('[zeeshine] bundle model', e)));

  /* ---------- trucks ---------- */
  const EXTRA = 4.2;
  function makeTruckRig() {
    const g = new THREE.Group(); g.rotation.order = 'YZX'; scene.add(g);
    return { g, wheels: [], lamps: { set() {} } };
  }
  const sheetT = makeTruckRig();
  jobs.push(models.load('zs_truck').then(src => {
    const root = src;
    lengthen(root, EXTRA, 1.3);
    addRoofLogo(root, EXTRA, logoMat);
    sheetT.g.add(prep(root)); sheetT.wheels = WHEELS.map(n => root.getObjectByName(n)).filter(Boolean); sheetT.lamps = addHeadlamps(root);
  }).catch(e => {
    console.warn('[zeeshine] truck model, using the code truck', e);
    const t = buildTruck({ logoMat, sheetGeo: () => new THREE.BoxGeometry(1.8, 0.05, 4), sheetMat: () => mats.steel, aniso, physical: false, woodMat: mats.wood });
    sheetT.g.add(t.truck); sheetT.wheels = t.wheels;
  }));
  const tmpP = V(), tmpT = V();
  function placeTruck(rig, path, d) {
    path.at(d, tmpP, tmpT);
    const h = Math.hypot(tmpT.x, tmpT.z) || 1;
    rig.g.position.set(tmpP.x + (tmpT.z / h) * LANE, tmpP.y + 0.1, tmpP.z - (tmpT.x / h) * LANE);
    rig.g.rotation.set(0, Math.atan2(-tmpT.z, tmpT.x), Math.atan2(tmpT.y, h));
    for (const w of rig.wheels) w.rotation.z = -d / WHEEL_R;
    rig.fwd = (rig.fwd || V()).set(tmpT.x / h, 0, tmpT.z / h);
  }

  /* ---------- houses ---------- */
  const village = VILLAGE.map(([x, z, ci, hero]) => ({ x, z, col: SC[COLS[ci]], hero: !!hero, k: -1, wipes: [], decal: null }));
  const rayc = new THREE.Raycaster();
  function addRoofDecal(obj, size, parent) {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(V()), sz = box.getSize(V());
    const probes = [V(c.x, box.max.y + 5, c.z + sz.z * 0.22), V(c.x + sz.x * 0.22, box.max.y + 5, c.z), V(c.x, box.max.y + 5, c.z)];
    for (const o of probes) {
      rayc.set(o, V(0, -1, 0));
      const hit = rayc.intersectObject(obj, true).find(h => h.face);
      if (!hit) continue;
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
      if (n.y < 0.5) continue;
      const w = Math.min(sz.x, sz.z) * size;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 2.53), logoMat.clone());
      // the logo reads left-to-right with north up, matching the top view
      const right = V(1, 0, 0), x = right.addScaledVector(n, -right.dot(n)).normalize(), y = V().crossVectors(n, x);
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, n));
      m.position.copy(hit.point).addScaledVector(n, 0.07);
      if (parent) parent.attach(m); else scene.add(m);
      return m;
    }
    return null;
  }
  jobs.push(Promise.all(['a', 'b', 'c', 'd', 'e', 'f'].map(v => models.load('zs_house_' + v).catch(() => null))).then(all => {
    const vars = all.map((v, i) => v || all[i % 4]).filter(Boolean);
    if (!vars.length) return;
    const sizes = vars.map(sizeOf);
    village.forEach((h, i) => {
      const vi = [0, 1, 2, 3, 4, 2, 5, 1][i % 8] % vars.length, s = clamp(9.5 / Math.max(sizes[vi].x, sizes[vi].z), 0.7, 1.05);
      const o = prep(vars[vi].clone()); o.position.set(h.x, 0, h.z); o.rotation.y = h.z > 0 ? Math.PI : 0; o.scale.setScalar(s); scene.add(o);
      o.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(o);
      // each house gets its own roof material: rusty old iron that turns into its Zeeshine colour
      const roofMat = new Map();
      o.traverse(m => {
        if (!m.isMesh) return;
        const swap = mat => { if (mat.name !== 'sheet_paint') return mat; if (!roofMat.has(mat)) roofMat.set(mat, makeWipeMaterial(mat, box.min.x, box.max.x, h.col)); return roofMat.get(mat); };
        m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material);
      });
      h.wipes = [...roofMat.values()].map(m => m.userData.wipe);
      h.k = -1; // apply the current roof state to the new materials on the next frame
      h.decal = addRoofDecal(o, 0.55);
      if (h.decal) { h.decal.material.opacity = 0; h.decal.visible = false; }
    });
    dirty = true;
  }).catch(e => console.warn('[zeeshine] house models', e)));

  /* ---------- scroll timeline ---------- */
  // the timeline runs 0..END (END < 1 since the mountain chapter was cut; the story section is shorter to match)
  // the products chapter is spliced into the south road at P0: for PD of scroll the truck keeps driving past the
  // product cards while everything else holds at P0; after it, the rest of the timeline runs as before (p - PD)
  const P0 = 0.72, PD = 0.18;
  const END = 0.9 + PD;
  const warp = p => (p <= P0 ? p : p <= P0 + PD ? P0 : p - PD);
  const KS = [[0, 0], [0.1, 0], [0.145, 3], [0.34, 112], [0.4, 132], [0.46, 152], [0.49, 158], [0.515, 164], [0.545, dSCorner - 6],
    [0.565, dSV0 + 4], [0.72, dSV0 + 190], [P0 + PD - 0.04, dSV0 + 356], [P0 + PD, dSV0 + 380]]; // truck time is unwarped
  function keyed(K, p) {
    if (p <= K[0][0]) return K[0][1];
    for (let i = 1; i < K.length; i++) {
      if (p <= K[i][0]) {
        const [p0, d0] = K[i - 1], [p1, d1] = K[i];
        let t = (p - p0) / (p1 - p0);
        if (i === K.length - 1) t = 1 - (1 - t) * (1 - t);           // roll to a stop at the end
        else if (i > 1 && K[i - 2][1] === d0) t = t * t;              // pull away gently after a stop
        return lerp(d0, d1, t);
      }
    }
    return K[K.length - 1][1];
  }
  const AUTO_FROM = 0.72, AUTO_FULL = 0.74, AUTO_STOP = 0.8, AUTO_SPEED = 8.5; // the truck drives on by itself as the camera pulls away

  /* ---------- camera rig: every shot is {position, look-at, up, fov} and shots blend as a dolly ---------- */
  let portrait = false, aspect = 1;
  const Y = V(0, 1, 0), NORTH = V(0, 0, -1);
  const shot = () => ({ p: V(), l: V(), u: V(), f: 38 });
  const cA = shot(), cB = shot(), cam = shot();
  const F0 = () => (portrait ? 55 : 38);
  const distFor = (vh, f) => vh / (2 * Math.tan((f * DEG) / 2));
  const heroV = o => { o.p.set(DOOR_X + 19, 6.5, 27); o.l.set(DOOR_X - 10, 3.6, -1); if (portrait) { o.p.set(DOOR_X + 22, 11, 44); o.l.set(DOOR_X - 9, 12.5, -1); }
    else {
      // landscape: slide the view so the plant sits to the right of the headline column (wider screens, wider column)
      o.p.sub(o.l).multiplyScalar(1.2).add(o.l); // pull back a little so the whole plant fits beside the text
      const d = o.p.distanceTo(o.l), vw = 2 * d * Math.tan((F0() * DEG) / 2) * aspect;
      const right = V().subVectors(o.l, o.p).cross(Y).normalize(), k = -vw * clamp((aspect - 1.2) * 0.17, 0, 0.11);
      o.p.addScaledVector(right, k); o.l.addScaledVector(right, k);
    }
    o.u.copy(Y); o.f = F0(); };
  const doorV = o => { o.p.set(DOOR_X + 14, 4.4, 15); o.l.set(DOOR_X - 2, 2.6, 0); if (portrait) o.p.set(DOOR_X + 20, 7, 30); o.u.copy(Y); o.f = F0(); };
  // side view: a long lens from far away, so it reads flat like a drawing; the ground line sits where
  // the dark content panel's top edge is
  const sideVH = () => (portrait ? 19.5 / aspect : 15.5);
  const groundFrac = () => (portrait ? 0.5 : 0.58);
  const sideV = o => {
    const f = portrait ? 9 : 7, vh = sideVH(), vw = vh * aspect;
    const mid = sheetT.g.position.x - 2.4, x = Math.max(DOOR_X + vw * 0.3, mid + vw * 0.05);
    o.l.set(x, (groundFrac() - 0.5) * vh, -LANE); o.p.copy(o.l); o.p.z += distFor(vh, f); o.u.copy(Y); o.f = f;
  };
  // top view following a truck, north up, looking a little ahead of it
  const topVH = () => (portrait ? 92 : 60);
  const topV = (o, rig, vh = topVH()) => {
    const T = rig.g.position, fwd = rig.fwd || V(1, 0, 0);
    o.l.copy(T).addScaledVector(fwd, Math.min(vh * 0.12, vh * aspect * 0.12)); o.l.y = 0;
    // heading south on a phone, the road runs down the left of the screen and the text sits to its right
    if (portrait) o.l.x += vh * aspect * 0.27 * clamp(fwd.z);
    o.p.copy(o.l); o.p.y += distFor(vh, F0()); o.p.z += 0.01; o.u.copy(NORTH); o.f = F0();
  };
  const HERO = village.find(h => h.hero);
  const houseV = (o, t) => {
    const push = lerp(1.08, 0.94, t);
    o.l.set(HERO.x + (portrait ? 2.5 : 0.5), portrait ? 3 : 3.6, HERO.z - (portrait ? 1.5 : 0.5));
    if (portrait) o.p.set(HERO.x - 5 * push, 13.5 * push, HERO.z + 17 * push);
    else o.p.set(HERO.x - 9.5 * push, 9.5 * push, HERO.z + 13 * push);
    o.u.copy(Y); o.f = F0();
  };
  // zoom out from the truck to the map: a smooth (logarithmic) climb, straight down, north up, ending on the pin
  const mapV = (o, e) => {
    topV(o, sheetT);
    const d0 = o.p.distanceTo(o.l), dir0 = V().subVectors(o.p, o.l).normalize();
    const vw = (portrait ? 17000 : 38000) / MAP_M, vh = Math.min(vw / aspect, MAP_H * 0.9);
    const d1 = distFor(vh, F0());
    const l1 = PIN.clone().add(V(0, 0, portrait ? vh * 0.08 : vh * 0.04)); // the pin sits a little above centre, its card below
    o.l.lerp(l1, ease(seg(e, 0, 0.7)));
    const dir = dir0;
    o.p.copy(o.l).addScaledVector(dir, Math.exp(lerp(Math.log(d0), Math.log(d1), e)));
    o.u.copy(NORTH);
  };
  /* ---------- clouds: drift in under the camera as it pulls back over the mountain, then it rises through them ---------- */
  // a cumulus-like puff: overlapping soft blobs with a defined edge, lightly shaded underneath
  const puff = canvasTex(256, 160, (x, w, h) => {
    let sd = 3; const rr = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 16; i++) {
      const cx = w * (0.22 + rr() * 0.56), cy = h * (0.42 + rr() * 0.22), r = h * (0.16 + rr() * 0.2);
      const g = x.createRadialGradient(cx, cy - r * 0.2, 0, cx, cy, r);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.7, 'rgba(250,251,253,.9)'); g.addColorStop(1, 'rgba(236,240,246,0)');
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    }
  });
  const cloudMat = new THREE.SpriteMaterial({ map: puff, color: '#f2f5f9', transparent: true, depthWrite: false, fog: false, opacity: 0, toneMapped: false });
  const cloudLayer = new THREE.Group();
  scene.add(cloudLayer);
  const CC = V(110, 0, 300); // around where the truck is when the camera pulls away (end of the products stretch)
  const cloudBits = [];
  for (let c = 0; c < Q.clouds; c++) {
    // a loose ring round the scene, kept off the truck's road so it stays in view
    const a = (c / Q.clouds) * Math.PI * 2 + R(-0.2, 0.2), r = R(150, 300);
    const cx = CC.x + Math.cos(a) * r, cz = CC.z + Math.sin(a) * r * 0.9, sz0 = R(1.2, 1.9);
    for (let k = 0; k < 2; k++) {
      const s = new THREE.Sprite(cloudMat), sz = R(34, 50) * sz0; s.scale.set(sz * 1.6, sz, 1);
      s.userData.base = V(cx + R(-14, 14), R(-6, 6), cz + R(-10, 10)); cloudLayer.add(s); cloudBits.push(s);
    }
  }
  cloudLayer.visible = false;

  /* ---------- the real location: an OpenStreetMap map of the Kaladhungi area the camera zooms out to ---------- */
  // public/images/map-kaladhungi.webp is built by scripts/build-map.mjs: bbox lat 29.10-29.45, lon 79.05-79.60,
  // 53,406 x 38,701 m. 1 scene unit = MAP_M metres on the map; the pin sits on the plant.
  const MAP_M = 5, MAP_W = 53406 / MAP_M, MAP_H = 38701 / MAP_M;
  const PLANT_LL = [29.2789641, 79.3087988], MAP_C = [(29.10 + 29.45) / 2, (79.05 + 79.60) / 2];
  const kx = 111320 * Math.cos((MAP_C[0] * Math.PI) / 180), kz = 110574;
  const PIN = V(DOOR_X - 14, 0, 0);
  const mapCentre = PIN.clone().add(V(-((PLANT_LL[1] - MAP_C[1]) * kx) / MAP_M, 0, ((PLANT_LL[0] - MAP_C[0]) * kz) / MAP_M));
  const mapTex = new THREE.TextureLoader(manager).load('/images/map-kaladhungi.webp', () => { dirty = true; });
  mapTex.colorSpace = THREE.SRGBColorSpace; mapTex.anisotropy = aniso;
  const mapMat = new THREE.MeshBasicMaterial({ map: mapTex, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false });
  const mapPlane = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_H), mapMat);
  mapPlane.rotation.x = -Math.PI / 2; mapPlane.position.copy(mapCentre).setY(-0.6); mapPlane.renderOrder = -1; // under the 3D world, which shrinks into it as the camera climbs mapPlane.visible = false;
  scene.add(mapPlane);
  function updateClouds(p, t) {
    // the camera climbs up through them, then they thin out before the map is reached
    const show = seg(p, 0.724, 0.738), gone = seg(p, 0.752, 0.766);
    cloudLayer.visible = show > 0.001 && gone < 0.999;
    if (!cloudLayer.visible) return;
    cloudMat.opacity = show * (1 - gone);
    const drift = Math.sin(t * 0.06) * 22; // a slow sway in the wind
    cloudLayer.position.y = 220;
    for (const o of cloudBits) { const b = o.userData.base; o.position.set(b.x + drift, b.y, b.z); }
  }

  /** Blend two shots like a dolly: look-at, viewing direction, field of view and framed height all interpolate. */
  const _da = V(), _db = V();
  function mixC(a, b, t, o) {
    o.l.lerpVectors(a.l, b.l, t);
    const la = a.p.distanceTo(a.l), lb = b.p.distanceTo(b.l);
    const vha = 2 * la * Math.tan((a.f * DEG) / 2), vhb = 2 * lb * Math.tan((b.f * DEG) / 2);
    o.f = lerp(a.f, b.f, t);
    _da.subVectors(a.p, a.l).normalize(); _db.subVectors(b.p, b.l).normalize();
    _da.lerp(_db, t); if (_da.lengthSq() < 1e-6) _da.copy(_db); _da.normalize();
    o.p.copy(o.l).addScaledVector(_da, distFor(lerp(vha, vhb, t), o.f));
    o.u.lerpVectors(a.u, b.u, t).normalize();
  }
  function camAt(p) {
    if (p < 0.05) heroV(cam);
    else if (p < 0.1) { heroV(cA); doorV(cB); mixC(cA, cB, ease(seg(p, 0.05, 0.1)), cam); }
    else if (p < 0.145) { doorV(cA); sideV(cB); mixC(cA, cB, ease(seg(p, 0.1, 0.145)), cam); }
    else if (p < 0.34) sideV(cam);
    else if (p < 0.4) { sideV(cA); topV(cB, sheetT); mixC(cA, cB, ease(seg(p, 0.34, 0.4)), cam); }
    else if (p < 0.46) topV(cam, sheetT);
    else if (p < 0.49) { topV(cA, sheetT); houseV(cB, 0); mixC(cA, cB, ease(seg(p, 0.46, 0.49)), cam); }
    else if (p < 0.515) houseV(cam, seg(p, 0.49, 0.515));
    else if (p < 0.545) { houseV(cA, 1); topV(cB, sheetT); mixC(cA, cB, ease(seg(p, 0.515, 0.545)), cam); }
    else if (p <= 0.72) topV(cam, sheetT);
    else mapV(cam, ease(seg(p, 0.72, 0.8)));
    if (DEBUG_CAM) { cam.p.set(DEBUG_CAM[0], DEBUG_CAM[1], DEBUG_CAM[2]); cam.l.set(DEBUG_CAM[3], DEBUG_CAM[4], DEBUG_CAM[5]); cam.u.copy(Y); }
    camera.position.copy(cam.p); camera.up.copy(cam.u); camera.lookAt(cam.l);
    const nearW = clamp(cam.p.distanceTo(cam.l) * 0.004, 0.5, 30);
    if (Math.abs(camera.near - nearW) > 0.05) { camera.near = nearW; camera.updateProjectionMatrix(); }
    if (Math.abs(camera.fov - cam.f) > 1e-3) { camera.fov = cam.f; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  /* ---------- the page content that moves with the truck (DOM) ---------- */
  const heroOv = $('[data-hero]');
  const ovs = $$('.ov[data-in]').map(el => ({ el, a: +el.dataset.in, b: +el.dataset.out, last: -1 }));
  const panel = $('[data-panel]'), track = $('[data-track]'), giant = $('[data-giant]'), kmh = $('[data-kmh]'), kmhB = kmh?.querySelector('b'), stats = $('[data-stats]');
  // "Why Zeeshine" blocks pinned to points along the south road
  const anchors = $$('[data-anchor]').map(el => {
    const k = el.dataset.anchor;
    const z = k === 'head' ? 52 : k === 'phead' ? 228 : k[0] === 'p' ? 262 + +k.slice(1) * 30 : 82 + +k * 22;
    return { el, w: V(VX, 0, z), last: '' };
  });
  const pinEl = $('[data-pin]'), creditEl = $('[data-credit]');
  let lastHero = -1, sizes = { trackW: 0, giantW: 0, giantH: 0 };
  function measure() {
    sizes = { trackW: track?.scrollWidth || 0, giantW: giant?.scrollWidth || 0, giantH: giant?.offsetHeight || 0 };
    for (const a of anchors) a.h = a.el.offsetHeight;
  }
  function setOv(el, o) {
    el.style.opacity = o; el.style.visibility = o > 0.01 ? 'visible' : 'hidden';
    el.style.transform = `translate3d(0,${(1 - o) * 18}px,0)`;
  }
  const memo = new Map();
  function css(el, vis, transform) {
    if (!el) return;
    const key = vis ? transform : 'hidden';
    if (memo.get(el) === key) return;
    memo.set(el, key);
    el.style.visibility = vis ? 'visible' : 'hidden';
    if (vis) el.style.transform = transform;
  }
  const _s = V();
  const screenY = v => { _s.copy(v).project(camera); return ((1 - _s.y) / 2) * lastH; };
  let speedShown = 0, lastDist = null;
  function updateDom(p, dt, dActive, pr) {
    // dark panel: rises from the bottom, rides on the ground line in the side view, then drops away
    const gY = screenY(V(sheetT.g.position.x, 0, -LANE));
    const inE = ease(seg(p, 0.105, 0.145)), outE = ease(seg(p, 0.34, 0.37));
    const top = p < 0.145 ? lerp(lastH, gY, inE) : lerp(gY, lastH, outE);
    css(panel, p > 0.105 && p < 0.37, `translate3d(0,${top.toFixed(1)}px,0)`);
    const k = ease(seg(p, 0.15, 0.335));
    const tx = `translate3d(${(-k * Math.max(0, sizes.trackW - lastW)).toFixed(1)}px,0,0)`;
    if (track && memo.get(track) !== tx) { memo.set(track, tx); track.style.transform = tx; } // no visibility: the panel's own hides it
    // giant words slide behind the truck, standing on the panel's top edge
    const gx = lerp(lastW * 0.85, -sizes.giantW + lastW * 0.1, seg(p, 0.13, 0.37));
    css(giant, p > 0.12 && p < 0.37, `translate3d(${gx.toFixed(1)}px,${(top - sizes.giantH * 0.9).toFixed(1)}px,0)`);
    // speed read-out from how fast the truck is covering ground
    if (dActive !== null && lastDist !== null && dt > 0) {
      const v = Math.abs(dActive - lastDist) / dt; // m/s
      speedShown += (Math.min(88, v * 3.6 * 0.45) - speedShown) * Math.min(1, dt * 4);
    }
    lastDist = dActive;
    const showK = p > 0.145 && p < (portrait ? 0.34 : 0.53);
    css(kmh, showK, 'none');
    if (showK && kmhB) { const t = String(Math.round(speedShown)); if (kmhB.textContent !== t) kmhB.textContent = t; }
    // "Why Zeeshine" beside the south road: each block is pinned to its point on the road
    const showA = pr > 0.53 && pr < P0 + PD;
    for (const a of anchors) {
      const y = screenY(a.w), vis = showA && y > -a.h && y < lastH + a.h;
      css(a.el, vis, `translate3d(0,${(y - a.h / 2).toFixed(1)}px,0)`);
    }
    // the Zeeshine pin on the map, pinned to the plant's real position
    if (pinEl) {
      _s.copy(PIN).project(camera);
      const k = seg(p, 0.785, 0.8) * (1 - seg(p, 0.835, 0.85));
      const px = ((_s.x + 1) / 2) * lastW, py = ((1 - _s.y) / 2) * lastH;
      css(pinEl, k > 0.01, `translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0) scale(${(0.6 + 0.4 * backOut(k)).toFixed(3)})`);
      pinEl.style.opacity = k.toFixed(3);
    }
    css(creditEl, p > 0.755 && p < 0.86, 'none');
    // stats panel slides up while the camera pulls away
    const sIn = ease(seg(p, 0.735, 0.75)), sOut = ease(seg(p, 0.775, 0.785));
    css(stats, p > 0.735 && p < 0.785, `translate3d(0,${((1 - sIn + sOut) * 100).toFixed(1)}%,0)`);
    // hero copy + timed overlays (About)
    const h = +(1 - seg(p, 0.025, 0.05)).toFixed(3);
    if (h !== lastHero) { lastHero = h; setOv(heroOv, h); heroOv.style.pointerEvents = h > 0.5 ? 'auto' : 'none'; }
    for (const o of ovs) {
      const v = +(seg(p, o.a, o.a + 0.012) * (1 - seg(p, o.b - 0.012, o.b))).toFixed(3);
      if (v !== o.last) { o.last = v; setOv(o.el, v); }
    }
  }

  /* ---------- update ---------- */
  let autoT = 0; // seconds of free driving in the overview
  function setRoof(h, k) {
    k = +k.toFixed(3);
    if (k === h.k) return;
    h.k = k;
    for (const u of h.wipes) u.uK.value = k;
    if (h.decal) {
      const s = backOut(seg(k, 0.7, 1));
      h.decal.visible = s > 0.01; h.decal.material.opacity = Math.min(1, s); h.decal.scale.setScalar(Math.max(0.001, s));
    }
  }
  const focus = V();
  function update(pr, dt) {
    const p = warp(pr);
    // plant door + headlights
    const door = ease(seg(p, 0.06, 0.1));
    if (roller) roller.scale.y = Math.max(0.04, 1 - door * 0.96);
    sheetT.lamps.set(seg(p, 0.075, 0.11) * (1 - 0.55 * seg(p, 0.2, 0.26)));

    // the truck: scripted by scroll, then it drives on down the road by itself as the camera pulls away
    const auto = seg(p, AUTO_FROM, AUTO_FULL) * autoT * AUTO_SPEED;
    const dS = keyed(KS, pr) + auto;
    placeTruck(sheetT, sheetPath, dS);
    updateClouds(p, autoT);

    // village roofs: rusty -> Zeeshine as the sheet truck's cab passes each house; the hero house
    // changes slowly while the camera is in close
    const front = TRUCK_X0 + dS + 5.5;
    for (const h of village) setRoof(h, h.hero ? ease(seg(p, 0.492, 0.513)) : ease(seg(front, h.x - 4, h.x + 7)));

    camAt(p);
    focus.copy(cam.l); focus.y = Math.max(0, focus.y);
    aimSun(focus, p < 0.37 ? 40 : p <= 0.72 ? 60 : 200);
    // up and away at the end: the world fades into the white page
    const ch = Math.max(0, camera.position.y);
    const haze = seg(p, 0.84, 0.86); // behind the About block the 3D world fades into the white page
    scene.fog.near = lerp(320 + ch * 0.9, ch * 0.3, haze); scene.fog.far = lerp(1100 + ch * 2.2, ch * 0.75, haze);
    // the map fades in under the white page as the camera climbs, and softens behind the About block
    const mapK = seg(p, 0.745, 0.772) * (1 - 0.86 * seg(p, 0.84, 0.86));
    mapPlane.visible = mapK > 0.001; mapMat.opacity = mapK;
    updateDom(p, dt, dS, pr);
  }

  Promise.allSettled(jobs).then(() => {
    if (disposed) return;
    models.dispose();
    scene.traverse(o => { if (o.isMesh && o.material && !o.material.transparent && !o.material.isShadowMaterial) { o.castShadow = true; o.receiveShadow = true; } });
    modelsSettled = true; dirty = true;
  });

  /* ---------- size & loop ---------- */
  let lastW = 0, lastH = 0;
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (w === lastW && Math.abs(h - lastH) < 2) return;
    lastW = w; lastH = h;
    // big or high-density screens (1440p, 4K, 5K): cap the drawn pixels near 4K so the GPU keeps up
    const capDpr = Math.sqrt(8.3e6 / Math.max(1, w * h));
    if (dpr > capDpr) { dpr = Math.max(1, capDpr); renderer.setPixelRatio(dpr); }
    renderer.setSize(w, h, false); aspect = w / h; camera.aspect = aspect;
    portrait = aspect < 1;
    camera.updateProjectionMatrix();
    memo.clear(); measure();
    dirty = true;
  }
  addEventListener('resize', resize); resize();
  document.fonts?.ready.then(() => { measure(); memo.clear(); dirty = true; });

  const bootT = performance.now();
  let pS = 0, last = performance.now(), t0 = null, first = true, raf = 0, inView = true, pageVisible = !document.hidden;
  const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; if (inView) dirty = true; }, { rootMargin: '100px 0px' });
  io.observe(story);
  const onVis = () => { pageVisible = !document.hidden; last = performance.now(); };
  document.addEventListener('visibilitychange', onVis);

  // dynamic resolution: if back-to-back frames keep coming slower than ~38 fps, drop the pixel ratio a step
  let prevRender = 0, slow = 0;
  function adaptResolution(now) {
    const gap = now - prevRender; prevRender = now;
    if (now - t0 < 2500 || gap > 120 || dpr <= minDpr) return;
    slow = gap > 26 ? slow + 1 : Math.max(0, slow - 2);
    if (slow < 40) return;
    slow = 0; dpr = Math.max(minDpr, dpr - 0.25);
    renderer.setPixelRatio(dpr); renderer.setSize(lastW, lastH, false); dirty = true;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if ((!inView || !pageVisible) && !first) return;
    // keep the loader up until textures, sky and models are in (max 8 s)
    if (first && (!assetsReady || !modelsSettled) && now - bootT < 8000) { last = now; return; }
    if (t0 === null) t0 = now;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const r = story.getBoundingClientRect();
    const target = DEBUG_P !== null ? clamp(+DEBUG_P) : clamp(-r.top / (r.height - innerHeight));
    const moving = Math.abs(target - pS) > 1e-5;
    pS += (target - pS) * (1 - Math.exp(-dt * 7));
    if (Math.abs(target - pS) < 1e-5 || DEBUG_P !== null) pS = target;
    // while the camera pulls away the truck drives on by itself, so keep rendering there (and only there);
    // the speed read-out also needs a few frames to settle back to 0 after scrolling stops
    const pT = warp(pS * END);
    const driving = !RM && pT > AUTO_FROM && pT < AUTO_STOP;
    if (driving) autoT += dt; else if (pT < AUTO_FROM) autoT = 0;
    if (DEBUG_T !== null) autoT = DEBUG_T;
    const settling = speedShown > 0.5;
    if (!first && !moving && !dirty && !driving && !settling) return; // render on demand
    update(pS * END, dt);
    renderer.render(scene, camera);
    adaptResolution(now);
    dirty = false;
    if (first) { first = false; onReady?.(); }
  }
  raf = requestAnimationFrame(frame);

  return function dispose() {
    cancelAnimationFrame(raf);
    removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVis);
    io.disconnect();
    disposed = true;
    scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { for (const k in m) if (m[k]?.isTexture) m[k].dispose(); m.dispose(); });
    });
    envRT.dispose(); pmrem.dispose();
    renderer.dispose();
  };
}
