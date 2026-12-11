// Second design, in the United Carriers style: a white page with no scenery. The 3D canvas is
// transparent, so the page's own white (and the giant words behind it) show through, and the
// website content moves with the truck:
//   hero (the plant) -> roller door opens -> side view: the truck drives along the top edge of a
//   dark content panel while the colour cards slide past underneath and giant words slide behind ->
//   the camera lifts to a top view of a black road on white -> village roofs turn Zeeshine (close-up
//   on one house) -> the road turns and runs down the screen with "Why Zeeshine" either side ->
//   the barbed-wire truck joins; at the fork the trucks split -> the wire truck climbs the ghat
//   road of a clean, model-like mountain and fences the risky bends (close-up), with the barbed
//   wire product beside it -> overview: both trucks drive round the mountain on their own, stats
//   panel -> up and out to the About block.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadSky } from './scene/surfaces';
import { createModelLoader, prep, makeTinter, sizeOf, instanceModel } from './scene/models';
import { makeHill, buildTerrain, buildPines, roadRibbon, sampleRoad, noise2 } from './scene/hills';
import { lengthen, addRoofLogo, addHeadlamps, makeFlatbed, WHEELS, WHEEL_R } from './scene/longTruck';
import { buildCoils, buildFence } from './scene/wire';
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
  low: { dpr: 1.5, aa: true, shadow: 1024, soft: false, terrain: 150, pines: 550, clouds: 9 },
  mid: { dpr: 2, aa: true, shadow: 2048, soft: true, terrain: 200, pines: 850, clouds: 12 },
  high: { dpr: 2, aa: true, shadow: 2048, soft: true, terrain: 250, pines: 1200, clouds: 16 },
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
  const tl = new THREE.TextureLoader(manager);
  const tex = (name, srgb) => { const t = tl.load('/textures/' + name + '.webp'); t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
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
  // the mountain is laid out in its own frame (local) and turned to sit at the end of the south road
  const MP = V(VX, 0, 177);
  const toW = p => V(MP.x - p.z, p.y, MP.z + p.x);
  const toL = p => V(p.z - MP.z, p.y, MP.x - p.x);
  const dirW = t => V(-t.z, t.y, t.x), dirL = t => V(t.z, t.y, -t.x);
  const mtn = new THREE.Group(); mtn.position.copy(MP); mtn.rotation.y = -Math.PI / 2; scene.add(mtn);

  // mountain (local frame): ghat road A spirals up to the summit; road B climbs the other side and
  // meets A at J, closing a loop round the mountain; a spur runs on from J to the summit viewpoint
  const hill = makeHill({ cx: 165, cz: -95, peak: 58, radius: 125 });
  const thList = (a, b, step) => { const n = Math.max(1, Math.ceil(Math.abs(b - a) / step)), o = []; for (let i = 0; i <= n; i++) o.push(a + ((b - a) * i) / n); return o; };
  const rA = th => 114 - (95 - th) * (80 / 330);
  const ringA = th => hill.ring(th * DEG, rA(th));
  const J_TH = -75, E_TH = -235, E = ringA(E_TH);
  const rB = th => lerp(110, rA(J_TH), (th - 172) / (285 - 172));
  const ringB = th => hill.ring(th * DEG, rB(th));
  const C1 = V(62, 0, -12);
  const westFoot = [C1, V(61, 0.6, -32), V(58, 2.2, -56)];
  const southFoot = [V(140, 1.8, 16), V(110, 0.6, 11), V(80, 0, 4)];
  const cornerL = [V(66, 0, 1.5), V(60.5, 0, -4)];
  const bUp = thList(172, 285, 6).map(ringB);
  const aUpLoop = thList(95, J_TH, 7.5).map(ringA);
  const spurUp = thList(J_TH, E_TH, 7.5).map(ringA);
  const loopPts = [...westFoot, ...bUp, ...aUpLoop.slice(0, -1).reverse(), ...southFoot, ...cornerL];
  const yP = E.y;
  const PC = hill.ring(-250 * DEG, 25); PC.y = yP;
  const uE = V(E.x - PC.x, 0, E.z - PC.z).normalize(), aE = Math.atan2(uE.z, uE.x);
  const PLAZA_R = 13, TURN_R = 7.2;
  const turn = thList(60, 330, 30).map(a => V(PC.x + Math.cos(aE + a * DEG) * TURN_R, yP, PC.z + Math.sin(aE + a * DEG) * TURN_R));

  // truck routes (world)
  const W = pts => pts.map(toW);
  const sheetPath = makePath([
    V(TRUCK_X0, 0, 0), V(-30, 0, 0), V(40, 0, 0), V(110, 0, 0), ...cornerPts, V(VX, 0, 70), V(VX, 0, 140),
    ...W([V(36, 0, 0), V(50, 0, 0), V(56.5, 0, -1), V(60.5, 0, -4), C1]),
  ], W(loopPts));
  const wirePath = makePath(W([
    V(36, 0, 150), V(36, 0, 60), V(36, 0, 16), V(41, 0, 3), V(50, 0, 0.3), V(60, 0, 0.8), ...southFoot.slice().reverse(),
    ...aUpLoop, ...spurUp.slice(1), ...turn, E.clone(), ...spurUp.slice(0, -1).reverse(), ...aUpLoop.slice(0, -1).reverse(), ...southFoot, ...cornerL, C1,
  ]), W(loopPts));
  const dSCorner = sheetPath.nearest(V(X_C, 0, 0), 0, 400), dSV0 = sheetPath.nearest(V(VX, 0, 25), 0, 500);
  const dSJ = sheetPath.nearest(toW(V(41, 0, 3)), 0, 700), dSFork = sheetPath.nearest(toW(V(58, 0, 0)), 0, 700);
  const dSHamlet = sheetPath.nearest(toW(ringB(249)), dSFork, dSFork + 900);
  const dWJunction = wirePath.nearest(toW(V(41, 0, 3))), dWFork = wirePath.nearest(toW(V(60, 0, 0.8)));
  const dWA0 = wirePath.nearest(toW(aUpLoop[0]), 0, 600), dWE = wirePath.nearest(toW(E), 0, 1500);
  const dWTurnMid = wirePath.nearest(toW(turn[Math.floor(turn.length / 2)]), dWE, dWE + 120);

  // roads: plains roads in world space, mountain roads in the mountain's frame
  const mainRoad = new THREE.CatmullRomCurve3([V(DOOR_X + 0.5, 0, 0), V(40, 0, 0), ...cornerPts, V(VX, 0, 120), V(VX, 0, 212)], false, 'centripetal');
  const stubL = new THREE.CatmullRomCurve3([V(26, 0, 0), V(64, 0, 0)]);
  const sideL = new THREE.CatmullRomCurve3([V(36, 0, 170), V(36, 0, 60), V(36, 0, 16), V(40, 0, 4.5), V(46, 0, 0)], false, 'centripetal');
  const loopL = new THREE.CatmullRomCurve3(loopPts, true, 'centripetal');
  const spurL = new THREE.CatmullRomCurve3([...spurUp, V(PC.x, yP, PC.z).addScaledVector(uE, 5)], false, 'centripetal');
  scene.add(roadRibbon(mainRoad, ROAD_W, roadMat, 0.15));
  [[stubL, 0.155], [sideL, 0.16], [loopL, 0.14], [spurL, 0.145]].forEach(([c, lift]) => mtn.add(roadRibbon(c, ROAD_W, roadMat, lift)));

  /* ---------- houses: village along the main road (world), hamlet + spur homes on the mountain (local) ---------- */
  // [x, z, colour, hero]: hero = the house the camera dives in to
  const VILLAGE = [[56, -13, 0], [68, 13, 1], [78, -13, 2], [90, 13, 0, true], [102, -13, 1], [114, 13, 2], [126, -13, 6], [138, 13, 0]];
  const hamlet = thList(224, 266, 8.4).map((th, i) => {
    const p = ringB(th), o = V(p.x - hill.cx, 0, p.z - hill.cz).normalize(), pos = p.clone().addScaledVector(o, 13.5);
    return { x: pos.x, z: pos.z, y: p.y, ry: Math.atan2(-o.x, -o.z), col: COLS[(i + 1) % 7] };
  });
  const upper = [-118, -152, -188].map((th, i) => {
    const p = ringA(th), o = V(p.x - hill.cx, 0, p.z - hill.cz).normalize(), pos = p.clone().addScaledVector(o, -12.5);
    return { x: pos.x, z: pos.z, y: p.y, ry: Math.atan2(o.x, o.z), col: COLS[(i + 2) % 7] };
  });

  /* ---------- the mountain: real grass and rock (local frame); the plains around it stay page-white ---------- */
  const terrain = buildTerrain({
    hill, x0: 0, z0: -280, size: 340, seg: Q.terrain, cutPlains: true, plainColor: '#ffffff',
    grassMap: tex('grass_diff', true), normalMap: tex('grass_nor'),
    roads: [...sampleRoad(stubL, ROAD_W / 2), ...sampleRoad(sideL, ROAD_W / 2), ...sampleRoad(loopL, ROAD_W / 2), ...sampleRoad(spurL, ROAD_W / 2)],
    pads: [...hamlet.map(h => ({ x: h.x, z: h.z, y: h.y, r: 7.5 })), ...upper.map(h => ({ x: h.x, z: h.z, y: h.y, r: 7 })), { x: PC.x, z: PC.z, y: yP - 0.1, r: PLAZA_R + 1 }],
  });
  mtn.add(terrain.mesh);
  for (const h of [...hamlet, ...upper]) h.y = terrain.height(h.x, h.z);
  const HCW = toW(V(hill.cx, 0, hill.cz)); // the mountain's centre, world
  {
    // summit viewpoint: plaza, centre island, flagpole flying the Zeeshine flag
    const pg = new THREE.CircleGeometry(PLAZA_R, 40); pg.rotateX(-Math.PI / 2);
    const plaza = new THREE.Mesh(pg, M('#dcdcd8', { roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3 })); plaza.position.set(PC.x, yP + 0.17, PC.z); plaza.receiveShadow = true; mtn.add(plaza);
    const island = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.45, 28), M('#f2f1ee')); island.position.set(PC.x, yP + 0.3, PC.z); mtn.add(island);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 12, 10), mats.pole); pole.position.set(PC.x, yP + 6.5, PC.z); mtn.add(pole);
    const flagT = canvasTex(512, 300, (x, w, h) => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); });
    const img = new Image(); img.onload = () => { const c = flagT.image, x = c.getContext('2d'); x.drawImage(img, 40, 40, 432, 432 * img.height / img.width); flagT.needsUpdate = true; dirty = true; }; img.src = logoUrl;
    const fg = new THREE.PlaneGeometry(3.6, 2.1, 12, 1); const fp = fg.attributes.position;
    for (let i = 0; i < fp.count; i++) { const x = fp.getX(i) + 1.8; fp.setZ(i, Math.sin(x * 1.7) * 0.16 * x / 3.6); fp.setX(i, x); }
    fg.computeVertexNormals();
    const flag = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: flagT, side: THREE.DoubleSide, roughness: 0.8 })); flag.position.set(PC.x + 0.1, yP + 11.2, PC.z); flag.rotation.y = -0.6; mtn.add(flag);
  }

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
  const sheetT = makeTruckRig(), wireT = makeTruckRig();
  jobs.push(models.load('zs_truck').then(src => {
    const flat = src.clone(true);
    const root = src;
    lengthen(root, EXTRA, 1.3);
    addRoofLogo(root, EXTRA, logoMat);
    sheetT.g.add(prep(root)); sheetT.wheels = WHEELS.map(n => root.getObjectByName(n)).filter(Boolean); sheetT.lamps = addHeadlamps(root);
    // wire truck: same model as a blue-cab flatbed with barbed-wire coils
    const deck = makeFlatbed(flat, { deckMat: mats.deck, railMat: mats.rail });
    flat.add(buildCoils({ x0: deck.x0, x1: deck.x1, deckY: deck.deckY, logoMat }));
    const roofTag = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.83), logoMat); roofTag.rotation.x = -Math.PI / 2; roofTag.position.set(4.3, 3.62, 0); flat.add(roofTag);
    wireT.g.add(prep(flat)); wireT.wheels = WHEELS.map(n => flat.getObjectByName(n)).filter(Boolean); wireT.lamps = addHeadlamps(flat);
  }).catch(e => {
    console.warn('[zeeshine] truck model, using the code truck', e);
    const t = buildTruck({ logoMat, sheetGeo: () => new THREE.BoxGeometry(1.8, 0.05, 4), sheetMat: () => mats.steel, aniso, physical: false, woodMat: mats.wood });
    sheetT.g.add(t.truck); sheetT.wheels = t.wheels;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 2.4), mats.rail); cab.position.set(3.6, 1.9, 0);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(7, 0.3, 2.4), mats.deck); bed.position.set(-1.2, 1.2, 0);
    wireT.g.add(cab, bed, buildCoils({ x0: -4.6, x1: 2.2, deckY: 1.35, logoMat }));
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
    scene.updateMatrixWorld(true);
    [...hamlet, ...upper].forEach((h, i) => {
      const vi = [2, 0, 3, 1, 4, 5, 0, 2, 1, 3][i % 10] % vars.length, s = clamp(9 / Math.max(sizes[vi].x, sizes[vi].z), 0.7, 1);
      const o = prep(vars[vi].clone()); o.position.set(h.x, h.y, h.z); o.rotation.y = h.ry; o.scale.setScalar(s); mtn.add(o);
      tint.roof(o, SC[h.col]); addRoofDecal(o, 0.55, mtn);
    });
    dirty = true;
  }).catch(e => console.warn('[zeeshine] house models', e)));

  /* ---------- barbed-wire safety fences on the risky bends (built in the mountain's frame) ---------- */
  function fenceAlong(d0, d1) {
    const pts = [];
    for (let d = d0; d <= d1; d += 3.2) {
      wirePath.at(d, tmpP, tmpT);
      const p = toL(tmpP), t = dirL(tmpT);
      const side = V(t.z, 0, -t.x).normalize(), o = V(p.x - hill.cx, 0, p.z - hill.cz);
      const out = side.dot(o) > 0 ? side : side.negate(); // the valley side
      const pos = p.clone().addScaledVector(out, ROAD_W / 2 + 0.75); pos.y = terrain.height(pos.x, pos.z) - 0.05;
      pts.push({ pos, out });
    }
    return pts;
  }
  const fences = [[25, -8], [-102, -134], [-168, -200]].map(([a, b]) => {
    const d0 = wirePath.nearest(toW(ringA(a)), 0, dWE), d1 = wirePath.nearest(toW(ringA(b)), 0, dWE);
    const f = buildFence({ points: fenceAlong(d0, d1), logoMat }); mtn.add(f.group);
    return { ...f, d0, d1 };
  });
  const F1 = fences[0];
  const fenceMid = (() => { const pts = fenceAlong(F1.d0, F1.d1), m = pts[Math.floor(pts.length * 0.45)]; return { pos: toW(m.pos), out: dirW(m.out) }; })();
  {
    const pts = [];
    for (let a = 28; a <= 332; a += 9) {
      const out = V(Math.cos(aE + a * DEG), 0, Math.sin(aE + a * DEG));
      pts.push({ pos: V(PC.x, yP + 0.12, PC.z).addScaledVector(out, PLAZA_R - 0.4), out });
    }
    const f = buildFence({ points: pts, logoMat, tagEvery: 4 }); f.set(1); mtn.add(f.group);
  }

  /* ---------- trees: pine forest on the mountain only, a few broadleaf trees and bushes round the hamlet ---------- */
  const PADS = [...hamlet.map(h => ({ x: h.x, z: h.z, r: 7.5 })), ...upper.map(h => ({ x: h.x, z: h.z, r: 7 })), { x: PC.x, z: PC.z, r: PLAZA_R + 1 }];
  const busy = (x, z) => {
    const n = terrain.nearestRoad(x, z);
    if (n && n.d < n.s.hw + 4.5) return true;
    for (const p of PADS) if (Math.hypot(x - p.x, z - p.z) < p.r + 3) return true;
    return false;
  };
  {
    const fm = { pos: toL(fenceMid.pos), out: dirL(fenceMid.out) };
    const pines = [];
    let guard = 0;
    while (pines.length < Q.pines && guard++ < Q.pines * 14) {
      const x = R(hill.cx - 130, hill.cx + 130), z = R(hill.cz - 130, hill.cz + 130);
      if (!terrain.isMountain(x, z) || busy(x, z)) continue;
      // the chase camera rides on the valley side of the road: keep a clear strip there
      const nr = terrain.nearestRoad(x, z);
      if (nr && nr.d < 24 && Math.hypot(x - hill.cx, z - hill.cz) > Math.hypot(nr.s.x - hill.cx, nr.s.z - hill.cz)) continue;
      // keep the valley side of the fence close-up clear so the camera sees the fence, not a tree
      const fx = x - fm.pos.x, fz = z - fm.pos.z;
      if (Math.hypot(fx, fz) < 30 && fx * fm.out.x + fz * fm.out.z > -6) continue;
      const wood = noise2(x * 0.02, z * 0.02, 21), k = hill.mount(x, z) / hill.peak;
      if (rnd() > 0.18 + wood * 0.82 * Math.min(1, k * 4)) continue;
      pines.push({ x, z, y: terrain.height(x, z), s: R(0.75, 1.25) });
    }
    mtn.add(buildPines(pines, rnd, { leaf: tex('leaf_pine', true), bark: { map: tex('bark_pine_diff', true), normalMap: tex('bark_pine_nor') } }));
  }
  {
    const broad = [], bush = [];
    for (const h of hamlet) for (let k = 0; k < 2; k++) {
      const a = R(0, 6.28), x = h.x + Math.cos(a) * R(9, 13), z = h.z + Math.sin(a) * R(9, 13);
      if (!busy(x, z) && terrain.isMountain(x, z)) (k ? bush : broad).push({ x, z, s: R(0.8, 1.15) });
    }
    jobs.push(Promise.all(['zs_tree_a', 'zs_tree_b', 'zs_bush'].map(n => models.load(n).catch(() => null))).then(([ta, tb, bu]) => {
      const mtx = (x, z, s) => new THREE.Matrix4().compose(V(x, terrain.height(x, z), z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), R(0, 6.28)), V(s, s, s));
      if (ta) mtn.add(instanceModel(ta, broad.filter((_, i) => i % 2 === 0).map(t => mtx(t.x, t.z, t.s * 0.75))));
      if (tb) mtn.add(instanceModel(tb, broad.filter((_, i) => i % 2 === 1).map(t => mtx(t.x, t.z, t.s * 0.75))));
      if (bu) mtn.add(instanceModel(bu, bush.map(b => mtx(b.x, b.z, b.s))));
    }).catch(e => console.warn('[zeeshine] tree models', e)));
  }

  /* ---------- scroll timeline ---------- */
  const KS = [[0, 0], [0.1, 0], [0.145, 3], [0.34, 112], [0.4, 132], [0.46, 152], [0.49, 158], [0.515, 164], [0.545, dSCorner - 6],
    [0.565, dSV0 + 4], [0.7, dSJ - 8], [0.715, dSJ + 24], [0.73, dSFork + 16], [0.875, dSHamlet]];
  const KW = [[0, 0], [0.68, 0], [0.715, dWJunction], [0.735, dWFork], [0.755, dWA0], [0.775, F1.d0 - 14], [0.81, F1.d1 + 8], [0.86, dWE], [0.88, dWTurnMid]];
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
  const AUTO_FROM = 0.875, AUTO_FULL = 0.9, AUTO_SPEED = 8.5; // free driving round the loop in the overview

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
  const JUNC = toW(V(46, 0, 10));
  const junctionV = o => { o.l.copy(JUNC); if (portrait) o.l.x += 6; o.p.copy(o.l); o.p.y += distFor(portrait ? 130 : 85, F0()); o.p.z += 0.01; o.u.copy(NORTH); o.f = F0(); };
  const hW = (x, z) => { const l = toL(V(x, 0, z)); return terrain.height(l.x, l.z); };
  const chaseV = (o, p) => {
    const T = wireT.g.position, out = V(T.x - HCW.x, 0, T.z - HCW.z).normalize(), e = ease(seg(p, 0.825, 0.86)), k = portrait ? 1.4 : 1;
    o.l.copy(T); o.l.y += 1.8;
    o.p.copy(T).addScaledVector(out, lerp(22, 60, e) * k); o.p.y += lerp(10, 38, e) * k;
    o.p.y = Math.max(o.p.y, hW(o.p.x, o.p.z) + 6);
    o.u.copy(Y); o.f = F0();
  };
  // close-up on the first fence going up as the wire truck passes: low, from the valley side
  const fenceV = (o, t) => {
    const k = portrait ? 1.6 : 1, { pos, out } = fenceMid, along = V(-out.z, 0, out.x);
    o.l.copy(pos).addScaledVector(out, portrait ? 1.5 : -3).addScaledVector(along, lerp(-1.5, 1.5, t)); o.l.y = pos.y + (portrait ? -2.6 : 1.3);
    o.p.copy(pos).addScaledVector(out, 13 * k).addScaledVector(along, lerp(-6, 3, t) * k); o.p.y = Math.max(pos.y + 4.5 * k, hW(o.p.x, o.p.z) + 2);
    o.u.copy(Y); o.f = F0();
  };
  // overview: high above the mountain, tilted ~60 deg, north up like the top views
  const OV = toW(V(150, 10, -80));
  const hillH = () => (portrait ? 560 : 360);
  const hillTopV = o => { const h = hillH(), c = portrait ? HCW.clone().setY(10).add(V(0, 0, 55)) : OV; o.l.copy(c); o.p.set(c.x, h * 0.87, c.z + h * 0.5); o.u.copy(Y); o.f = F0(); };
  // zoom out from the mountain to the map: a smooth (logarithmic) climb, tilting to straight down, north up
  const mapV = (o, e) => {
    hillTopV(o);
    const d0 = o.p.distanceTo(o.l), dir0 = V().subVectors(o.p, o.l).normalize();
    const vw = (portrait ? 17000 : 38000) / MAP_M, vh = Math.min(vw / aspect, MAP_H * 0.9);
    const d1 = distFor(vh, F0());
    const l1 = PIN.clone().add(V(0, 0, portrait ? vh * 0.08 : vh * 0.04)); // the pin sits a little above centre, its card below
    o.l.lerp(l1, ease(seg(e, 0, 0.7)));
    const dir = dir0.lerp(V(0, 1, 0.0001), ease(seg(e, 0.15, 1))).normalize();
    o.p.copy(o.l).addScaledVector(dir, Math.exp(lerp(Math.log(d0), Math.log(d1), e)));
    o.u.copy(Y).lerp(NORTH, ease(seg(e, 0.5, 1))).normalize();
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
  const shade = canvasTex(128, 128, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.5, 'rgba(0,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
  const cloudMat = new THREE.SpriteMaterial({ map: puff, color: '#f2f5f9', transparent: true, depthWrite: false, fog: false, opacity: 0, toneMapped: false });
  const shadeMat = new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false, opacity: 0, fog: false, polygonOffset: true, polygonOffsetFactor: -6 });
  const cloudLayer = new THREE.Group(), skyLayer = new THREE.Group(), shadeLayer = new THREE.Group();
  scene.add(cloudLayer, skyLayer, shadeLayer);
  const cloudBits = [];
  for (let c = 0; c < Q.clouds; c++) {
    // a ring round the mountain, kept off its centre so the trucks stay in view
    const a = (c / Q.clouds) * Math.PI * 2 + R(-0.2, 0.2), r = R(105, 175);
    const cx = HCW.x + Math.cos(a) * r, cz = HCW.z + Math.sin(a) * r * 0.8, sz0 = R(0.8, 1.25);
    for (let k = 0; k < 2; k++) {
      const s = new THREE.Sprite(cloudMat), sz = R(30, 44) * sz0; s.scale.set(sz * 1.6, sz, 1);
      s.userData.base = V(cx + R(-14, 14), R(-6, 6), cz + R(-10, 10)); cloudLayer.add(s); cloudBits.push(s);
    }
    { const l = toL(V(cx, 0, cz)); if (!terrain.isMountain(l.x, l.z)) continue; } // shadows only fall on the mountain, not the white page
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadeMat); sh.rotation.x = -Math.PI / 2;
    sh.scale.set(70 * sz0, 46 * sz0, 1); sh.userData.base = V(cx, 0, cz); sh.renderOrder = 2; shadeLayer.add(sh); cloudBits.push(sh);
  }
  for (let k = 0; k < Q.clouds * 2; k++) { // the bank the camera climbs into at the very end
    const s = new THREE.Sprite(cloudMat), sz = R(90, 170); s.scale.set(sz * 1.5, sz, 1);
    s.userData.base = V(HCW.x + R(-170, 170), R(-25, 25), HCW.z + R(-130, 150)); skyLayer.add(s); cloudBits.push(s);
  }
  cloudLayer.visible = skyLayer.visible = shadeLayer.visible = false;

  /* ---------- the real location: an OpenStreetMap map of the Kaladhungi area the camera zooms out to ---------- */
  // public/images/map-kaladhungi.webp is built by scripts/build-map.mjs: bbox lat 29.10-29.45, lon 79.05-79.60,
  // 53,406 x 38,701 m. 1 scene unit = MAP_M metres on the map; the pin (the plant) sits at the mountain's centre.
  const MAP_M = 5, MAP_W = 53406 / MAP_M, MAP_H = 38701 / MAP_M;
  const PLANT_LL = [29.2789641, 79.3087988], MAP_C = [(29.10 + 29.45) / 2, (79.05 + 79.60) / 2];
  const kx = 111320 * Math.cos((MAP_C[0] * Math.PI) / 180), kz = 110574;
  const PIN = HCW.clone().setY(0);
  const mapCentre = PIN.clone().add(V(-((PLANT_LL[1] - MAP_C[1]) * kx) / MAP_M, 0, ((PLANT_LL[0] - MAP_C[0]) * kz) / MAP_M));
  const mapTex = new THREE.TextureLoader(manager).load('/images/map-kaladhungi.webp', () => { dirty = true; });
  mapTex.colorSpace = THREE.SRGBColorSpace; mapTex.anisotropy = aniso;
  const mapMat = new THREE.MeshBasicMaterial({ map: mapTex, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false });
  const mapPlane = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_H), mapMat);
  mapPlane.rotation.x = -Math.PI / 2; mapPlane.position.copy(mapCentre).setY(-0.6); mapPlane.renderOrder = -1; mapPlane.visible = false;
  scene.add(mapPlane);
  function updateClouds(p, t) {
    const show = seg(p, 0.845, 0.885), sky = seg(p, 0.925, 0.96);
    cloudLayer.visible = shadeLayer.visible = skyLayer.visible = show > 0.001;
    if (!cloudLayer.visible) return;
    const gone = seg(p, 0.948, 0.962);
    cloudMat.opacity = show * (1 - gone); shadeMat.opacity = show * 0.16 * (1 - sky);
    cloudLayer.visible = shadeLayer.visible = skyLayer.visible = show > 0.001 && gone < 0.999;
    if (!cloudLayer.visible) return;
    const camH = hillH() * 0.87, drift = Math.sin(t * 0.06) * 22; // a slow sway in the wind
    cloudLayer.position.y = camH * 0.55; skyLayer.position.y = camH + 150;
    for (const o of cloudBits) {
      const b = o.userData.base;
      o.position.set(b.x + drift, o.parent === shadeLayer ? 0 : b.y, b.z);
    }
    // ground shadows follow the terrain under each cloud
    for (const o of shadeLayer.children) o.position.y = Math.max(0.3, hW(o.position.x, o.position.z) + 0.6);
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
    else if (p < 0.69) topV(cam, sheetT);
    else if (p < 0.735) { topV(cA, sheetT); junctionV(cB); mixC(cA, cB, ease(seg(p, 0.69, 0.712)), cam); }
    else if (p < 0.76) { junctionV(cA); chaseV(cB, p); mixC(cA, cB, ease(seg(p, 0.735, 0.76)), cam); }
    else if (p < 0.775) { chaseV(cA, p); fenceV(cB, 0); mixC(cA, cB, ease(seg(p, 0.76, 0.775)), cam); }
    else if (p < 0.81) fenceV(cam, seg(p, 0.775, 0.81));
    else if (p < 0.825) { fenceV(cA, 1); chaseV(cB, p); mixC(cA, cB, ease(seg(p, 0.81, 0.825)), cam); }
    else if (p < 0.845) chaseV(cam, p);
    else if (p < 0.93) { chaseV(cA, p); hillTopV(cB); mixC(cA, cB, ease(seg(p, 0.845, 0.875)), cam); }
    else mapV(cam, ease(seg(p, 0.93, 0.975)));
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
    const k = el.dataset.anchor, i = k === 'head' ? -1 : +k;
    return { el, w: V(VX, 0, i < 0 ? 52 : 82 + i * 22), last: '' };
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
  function updateDom(p, dt, dActive) {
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
    const showK = p > 0.145 && p < (portrait ? 0.34 : 0.875);
    css(kmh, showK, 'none');
    if (showK && kmhB) { const t = String(Math.round(speedShown)); if (kmhB.textContent !== t) kmhB.textContent = t; }
    // "Why Zeeshine" beside the south road: each block is pinned to its point on the road
    const showA = p > 0.53 && p < 0.72;
    for (const a of anchors) {
      const y = screenY(a.w), vis = showA && y > -a.h && y < lastH + a.h;
      css(a.el, vis, `translate3d(0,${(y - a.h / 2).toFixed(1)}px,0)`);
    }
    // stats panel slides up under the overview
    // the Zeeshine pin on the map, pinned to the plant's real position
    if (pinEl) {
      _s.copy(PIN).project(camera);
      const k = seg(p, 0.955, 0.965) * (1 - seg(p, 0.982, 0.99));
      const px = ((_s.x + 1) / 2) * lastW, py = ((1 - _s.y) / 2) * lastH;
      css(pinEl, k > 0.01, `translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0) scale(${(0.6 + 0.4 * backOut(k)).toFixed(3)})`);
      pinEl.style.opacity = k.toFixed(3);
    }
    css(creditEl, p > 0.945 && p < 0.99, 'none');
    const sIn = ease(seg(p, 0.88, 0.9)), sOut = ease(seg(p, 0.925, 0.94));
    css(stats, p > 0.88 && p < 0.94, `translate3d(0,${((1 - sIn + sOut) * 100).toFixed(1)}%,0)`);
    // hero copy + timed overlays (wire product, About)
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
  function update(p, dt) {
    // plant door + headlights
    const door = ease(seg(p, 0.06, 0.1));
    if (roller) roller.scale.y = Math.max(0.04, 1 - door * 0.96);
    sheetT.lamps.set(seg(p, 0.075, 0.11) * (1 - 0.55 * seg(p, 0.2, 0.26)));
    wireT.lamps.set(0.45);

    // trucks: scripted by scroll, then free-driving round the loop once the overview is reached
    const auto = seg(p, AUTO_FROM, AUTO_FULL) * autoT * AUTO_SPEED;
    const dS = keyed(KS, p) + auto, dW = keyed(KW, p) + auto;
    placeTruck(sheetT, sheetPath, dS);
    wireT.g.visible = p > 0.67;
    placeTruck(wireT, wirePath, dW);
    updateClouds(p, autoT);

    // village roofs: rusty -> Zeeshine as the sheet truck's cab passes each house; the hero house
    // changes slowly while the camera is in close
    const front = TRUCK_X0 + dS + 5.5;
    for (const h of village) setRoof(h, h.hero ? ease(seg(p, 0.492, 0.513)) : ease(seg(front, h.x - 4, h.x + 7)));
    // fences go up just behind the wire truck as it passes each risky bend
    for (const f of fences) f.set((dW - 6 - f.d0) / (f.d1 - f.d0));

    camAt(p);
    focus.copy(cam.l); focus.y = Math.max(0, focus.y);
    aimSun(focus, p < 0.37 ? 40 : p < 0.69 ? 60 : p < 0.845 ? 90 : 200);
    // up and away at the end: the world fades into the white page
    const ch = Math.max(0, camera.position.y);
    const haze = seg(p, 0.984, 0.996); // behind the About block the 3D world fades into the white page
    scene.fog.near = lerp(320 + ch * 0.9, ch * 0.3, haze); scene.fog.far = lerp(1100 + ch * 2.2, ch * 0.75, haze);
    // the map fades in under the white page as the camera climbs, and softens behind the About block
    const mapK = seg(p, 0.935, 0.958) * (1 - 0.86 * seg(p, 0.984, 0.996));
    mapPlane.visible = mapK > 0.001; mapMat.opacity = mapK;
    updateDom(p, dt, p < 0.72 ? dS : dW);
  }

  Promise.allSettled(jobs).then(() => {
    if (disposed) return;
    models.dispose();
    scene.traverse(o => { if (o.isMesh && o.material && !o.material.transparent && !o.material.isShadowMaterial) { o.castShadow = true; o.receiveShadow = true; } });
    terrain.mesh.castShadow = false;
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
    // in the overview the trucks drive on by themselves, so keep rendering there (and only there);
    // the speed read-out also needs a few frames to settle back to 0 after scrolling stops
    const driving = !RM && pS > AUTO_FROM && pS < 0.99;
    if (driving) autoT += dt; else if (pS < AUTO_FROM) autoT = 0;
    if (DEBUG_T !== null) autoT = DEBUG_T;
    const settling = speedShown > 0.5;
    if (!first && !moving && !dirty && !driving && !settling) return; // render on demand
    update(pS, dt);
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
