// Second design: "From our plant to the hills" (Kumaon), United Carriers style: a clean white world
// where only the mountain is real ground (grass, rock, pine forest).
// Plant door rolls up -> the sheet truck drives out left to right (side view) -> the camera lifts to a
// top view -> village roofs turn Zeeshine as the truck passes (the camera dives in to one house to
// show it close up) -> the barbed-wire truck joins at the junction and the two split at the fork ->
// the wire truck climbs the ghat road and fences the risky bends (close-up on the first fence) ->
// it reaches the summit viewpoint -> pull back over the whole hill while both trucks keep driving
// round the mountain loop on their own -> up into the sky.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadSky } from './scene/surfaces';
import { createModelLoader, prep, makeTinter, extract, instanceModel, sizeOf } from './scene/models';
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
  low: { dpr: 1.5, aa: true, shadow: 1024, soft: false, clouds: 14, terrain: 170, pines: 650 },
  mid: { dpr: 2, aa: true, shadow: 2048, soft: true, clouds: 20, terrain: 230, pines: 1000 },
  high: { dpr: 2, aa: true, shadow: 2048, soft: true, clouds: 28, terrain: 290, pines: 1400 },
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
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647), (seed - 1) / 2147483646);
  const R = (a, b) => a + (b - a) * rnd();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.aa, powerPreference: 'high-performance' });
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
  // development only: ?zsp=0.42 pins the story at that point, ?zscam=… overrides the camera
  const dbg = process.env.NODE_ENV !== 'production' ? new URLSearchParams(location.search) : null;
  const DEBUG_P = dbg?.get('zsp') ?? null;
  const DEBUG_CAM = dbg?.get('zscam')?.split(',').map(Number) ?? null;
  const DEBUG_T = dbg?.get('zst') ? +dbg.get('zst') : null; // seconds of free driving in the overview
  const models = createModelLoader(manager);
  const tint = makeTinter();
  const jobs = [];

  /* ---------- light & sky: a white world, lit by the real HDR sky ---------- */
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.85;
  const WHITE = new THREE.Color('#f5f6f7');
  scene.fog = new THREE.Fog(WHITE.clone(), 200, 900);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 5000);

  const skyU = { top: { value: WHITE.clone() }, bot: { value: WHITE.clone() } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2400, 32, 16), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vp;\nvoid main(){ vp = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 bot; varying vec3 vp;
      void main(){ float h = clamp(normalize(vp).y * 1.6 + 0.05, 0.0, 1.0); gl_FragColor = vec4(mix(bot, top, pow(h, 0.7)), 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -1; scene.add(sky);
  loadSky(manager).then(hdr => {
    if (disposed) { hdr.dispose(); return; }
    const old = envRT; envRT = pmrem.fromEquirectangular(hdr); scene.environment = envRT.texture; old.dispose(); pmrem.dispose(); hdr.dispose();
    dirty = true;
  }).catch(() => {});

  const hemi = new THREE.HemisphereLight(0xeef3ff, 0xd8d4cc, 0.6); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2e0, 2.6);
  const SUN_DIR = V(-0.45, 0.8, 0.42).normalize();
  sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05; sun.shadow.radius = Q.soft ? 3 : 1;
  scene.add(sun, sun.target);
  let shadowHalf = 0;
  function aimSun(focus, half) {
    sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(SUN_DIR, 320);
    if (Math.abs(half - shadowHalf) > 0.5) {
      shadowHalf = half; Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 700 });
      sun.shadow.camera.updateProjectionMatrix();
    }
  }

  /* ---------- materials & textures ---------- */
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0, envMapIntensity: 0.55, ...o });
  const mats = {
    concrete: M('#d9d6cf', { roughness: 0.95 }), wood: M('#b9946a', { roughness: 0.85 }),
    steel: M('#3a4352', { roughness: 0.45, metalness: 0.6 }), deck: M('#4b5563', { roughness: 0.6, metalness: 0.5 }),
    rail: M('#1D4ED8', { roughness: 0.4, metalness: 0.3 }), pole: M('#c9ced6', { roughness: 0.35, metalness: 0.7 }),
  };
  const tl = new THREE.TextureLoader(manager);
  const tex = (name, srgb) => { const t = tl.load('/textures/' + name + '.webp'); t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  // road: asphalt photo with lane markings (texture x runs along the road, one tile = 7 m)
  const paintMarkings = (x, w, h) => {
    x.fillStyle = 'rgba(236,238,232,.9)'; x.fillRect(0, h / 2 - 7, w * 0.5, 14);
    x.fillStyle = 'rgba(236,238,232,.85)'; x.fillRect(0, 18, w, 10); x.fillRect(0, h - 28, w, 10);
  };
  const roadTex = canvasTex(512, 512, (x, w, h) => { x.fillStyle = '#55585d'; x.fillRect(0, 0, w, h); paintMarkings(x, w, h); });
  new THREE.ImageLoader(manager).load('/textures/asphalt_diff.webp', img => {
    const c = roadTex.image, x = c.getContext('2d');
    x.drawImage(img, 0, 0, c.width, c.height);
    x.fillStyle = 'rgba(40,44,50,.12)'; x.fillRect(0, 0, c.width, c.height);
    paintMarkings(x, c.width, c.height);
    roadTex.needsUpdate = true; dirty = true;
  });
  const roadNor = tex('asphalt_nor'); roadNor.wrapS = roadNor.wrapT = THREE.RepeatWrapping;
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, normalMap: roadNor, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.92, envMapIntensity: 0.3, polygonOffset: true, polygonOffsetFactor: -2 });
  const concTex = tex('concrete_diff', true), concNor = tex('concrete_nor');
  for (const t of [concTex, concNor]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  const plazaMat = new THREE.MeshStandardMaterial({ map: concTex, normalMap: concNor, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3 });
  const logoTex = tl.load(logoUrl, () => { dirty = true; });
  logoTex.colorSpace = THREE.SRGBColorSpace; logoTex.anisotropy = aniso;
  const logoMat = new THREE.MeshStandardMaterial({ map: logoTex, transparent: true, roughness: 0.5, envMapIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -4 });
  const SC = { ruby: '#B5232F', jade: '#16806B', celes: '#3B7FCC', pearl: '#ECEAE3' };
  const COLS = ['ruby', 'jade', 'celes', 'ruby', 'jade', 'celes', 'pearl'];

  /* ---------- layout: the hill, its road loop, the ghat spur to the summit ---------- */
  const hill = makeHill({ cx: 165, cz: -95, peak: 62, radius: 125 });
  const center = V(hill.cx, 0, hill.cz);
  const ROAD_W = 7, LANE = 1.75; // India drives on the left
  const DOOR_X = -72;
  const TRUCK_X0 = DOOR_X - 6.4;
  const thList = (a, b, step) => { const n = Math.max(1, Math.ceil(Math.abs(b - a) / step)), o = []; for (let i = 0; i <= n; i++) o.push(a + ((b - a) * i) / n); return o; };
  // ghat road A: one spiral from the south foot up to the summit; the loop leaves it at J
  const rA = th => 114 - (95 - th) * (80 / 330);
  const ringA = th => hill.ring(th * DEG, rA(th));
  const J_TH = -75, J = ringA(J_TH), E_TH = -235, E = ringA(E_TH);
  // road B climbs the west side and meets road A at J, closing the loop round the mountain
  const rB = th => lerp(110, rA(J_TH), (th - 172) / (285 - 172));
  const ringB = th => hill.ring(th * DEG, rB(th));
  const C1 = V(62, 0, -12);
  const westFoot = [C1, V(61, 0.6, -32), V(58, 2.2, -56)];
  const southFoot = [V(140, 1.8, 16), V(110, 0.6, 11), V(80, 0, 4)];
  const corner = [V(66, 0, 1.5), V(60.5, 0, -4)];
  const bUp = thList(172, 285, 6).map(ringB);             // ends at J
  const aUpLoop = thList(95, J_TH, 7.5).map(ringA);        // starts at the south foot, ends at J
  const spurUp = thList(J_TH, E_TH, 7.5).map(ringA);       // J -> E (summit viewpoint)
  // the loop, driven anticlockwise on screen: up B, down A, round the corner at the fork
  const loopPts = [...westFoot, ...bUp, ...aUpLoop.slice(0, -1).reverse(), ...southFoot, ...corner];
  // summit viewpoint: a round plaza with a turning circle
  const yP = E.y;
  const PC = hill.ring(-250 * DEG, 25); PC.y = yP;
  const uE = V(E.x - PC.x, 0, E.z - PC.z).normalize(), aE = Math.atan2(uE.z, uE.x);
  const PLAZA_R = 13, TURN_R = 7.2;
  const turn = thList(60, 330, 30).map(a => V(PC.x + Math.cos(aE + a * DEG) * TURN_R, yP, PC.z + Math.sin(aE + a * DEG) * TURN_R));

  // truck routes
  const sheetPath = makePath([V(TRUCK_X0, 0, 0), V(-40, 0, 0), V(0, 0, 0), V(36, 0, 0), V(50, 0, 0), V(56.5, 0, -1), V(60.5, 0, -4), C1], loopPts);
  const wirePath = makePath([
    V(36, 0, 150), V(36, 0, 60), V(36, 0, 16), V(41, 0, 3), V(50, 0, 0.3), V(60, 0, 0.8), ...southFoot.slice().reverse(),
    ...aUpLoop, ...spurUp.slice(1), ...turn, E.clone(), ...spurUp.slice(0, -1).reverse(), ...aUpLoop.slice(0, -1).reverse(), ...southFoot, ...corner, C1,
  ], loopPts);
  // landmarks along the routes
  const dWJunction = wirePath.nearest(V(41, 0, 3)), dWFork = wirePath.nearest(V(60, 0, 0.8));
  const dWA0 = wirePath.nearest(aUpLoop[0], 0, 600), dWE = wirePath.nearest(E, 0, 1500);
  const dWTurnMid = wirePath.nearest(turn[Math.floor(turn.length / 2)], dWE, dWE + 120);
  const HAMLET_TH = 249;
  const dSHamlet = sheetPath.nearest(ringB(HAMLET_TH), 100, 1200);

  // road surfaces (each road laid separately; slightly different heights so overlaps don't flicker)
  const mainRoad = new THREE.CatmullRomCurve3([V(DOOR_X + 0.5, 0, 0), V(0, 0, 0), V(64, 0, 0)]);
  const sideRoad = new THREE.CatmullRomCurve3([V(36, 0, 170), V(36, 0, 60), V(36, 0, 16), V(40, 0, 4.5), V(46, 0, 0)], false, 'centripetal');
  const loopRoad = new THREE.CatmullRomCurve3(loopPts, true, 'centripetal');
  const spurRoad = new THREE.CatmullRomCurve3([...spurUp, V(PC.x, yP, PC.z).addScaledVector(uE, 5)], false, 'centripetal');

  /* ---------- houses: village on the plains, hamlet on road B, homes along the spur ---------- */
  // [x, z, colour, hero]: hero = the house the camera dives in to
  const VILLAGE = [[-22, -14, 0], [-12, 14, 1], [-2, -14, 2], [8, 14, 0, true], [17, -14, 1], [24, 14, 2], [44, -14, 6]];
  const hamlet = thList(224, 266, 8.4).map((th, i) => {
    const p = ringB(th), o = V(p.x - hill.cx, 0, p.z - hill.cz).normalize(), pos = p.clone().addScaledVector(o, 13.5);
    return { x: pos.x, z: pos.z, y: p.y, ry: Math.atan2(-o.x, -o.z), col: COLS[(i + 1) % 7] };
  });
  const upper = [-118, -152, -188].map((th, i) => {
    const p = ringA(th), o = V(p.x - hill.cx, 0, p.z - hill.cz).normalize(), pos = p.clone().addScaledVector(o, -12.5);
    return { x: pos.x, z: pos.z, y: p.y, ry: Math.atan2(o.x, o.z), col: COLS[(i + 2) % 7] };
  });

  /* ---------- terrain ---------- */
  const roadSamples = [
    ...sampleRoad(mainRoad, ROAD_W / 2), ...sampleRoad(sideRoad, ROAD_W / 2), ...sampleRoad(loopRoad, ROAD_W / 2), ...sampleRoad(spurRoad, ROAD_W / 2),
    ...sampleRoad(new THREE.CatmullRomCurve3([V(DOOR_X - 32, 0, 0), V(DOOR_X + 22, 0, 0)]), 14), // plant yard
  ];
  const pads = [
    ...VILLAGE.map(([x, z]) => ({ x, z, y: 0, r: 8 })),
    ...hamlet.map(h => ({ x: h.x, z: h.z, y: h.y, r: 7.5 })),
    ...upper.map(h => ({ x: h.x, z: h.z, y: h.y, r: 7 })),
    { x: PC.x, z: PC.z, y: yP - 0.1, r: PLAZA_R + 1 },
  ];
  const grassMap = tex('grass_diff', true), grassNor = tex('grass_nor');
  const terrain = buildTerrain({ hill, x0: -260, z0: -360, size: 700, seg: Q.terrain, roads: roadSamples, pads, grassMap, normalMap: grassNor, plainColor: '#f3f3f0' });
  scene.add(terrain.mesh);
  for (const h of [...hamlet, ...upper]) h.y = terrain.height(h.x, h.z);
  // the white ground runs on to the horizon past the terrain's edges
  { const g = new THREE.Mesh(new THREE.CircleGeometry(4000, 48), new THREE.MeshStandardMaterial({ color: '#f3f3f0', roughness: 0.8 })); g.rotation.x = -Math.PI / 2; g.position.y = -1.6; g.receiveShadow = true; scene.add(g); }
  [[mainRoad, 0.15], [sideRoad, 0.16], [loopRoad, 0.14], [spurRoad, 0.145]].forEach(([c, lift]) => scene.add(roadRibbon(c, ROAD_W, roadMat, lift)));
  // plant forecourt, summit plaza
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(24, 28), mats.concrete); m.rotation.x = -Math.PI / 2; m.position.set(DOOR_X + 11, 0.06, 0); m.receiveShadow = true; scene.add(m); }
  {
    const pg = new THREE.CircleGeometry(PLAZA_R, 40); pg.rotateX(-Math.PI / 2);
    const uv = pg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - 0.5) * PLAZA_R / 2.5, (uv.getY(i) - 0.5) * PLAZA_R / 2.5);
    const plaza = new THREE.Mesh(pg, plazaMat); plaza.position.set(PC.x, yP + 0.17, PC.z); plaza.receiveShadow = true; scene.add(plaza);
    // centre island with a flagpole flying the Zeeshine flag
    const island = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.45, 28), M('#e9e6df', { roughness: 0.8 })); island.position.set(PC.x, yP + 0.3, PC.z); scene.add(island);
    const lawn = new THREE.Mesh(new THREE.CircleGeometry(2.9, 28), M('#6f8f45', { roughness: 1 })); lawn.rotation.x = -Math.PI / 2; lawn.position.set(PC.x, yP + 0.54, PC.z); scene.add(lawn);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 12, 10), mats.pole); pole.position.set(PC.x, yP + 6.5, PC.z); scene.add(pole);
    const flagT = canvasTex(512, 300, (x, w, h) => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); });
    const img = new Image(); img.onload = () => { const c = flagT.image, x = c.getContext('2d'); x.drawImage(img, 40, 40, 432, 432 * img.height / img.width); flagT.needsUpdate = true; dirty = true; }; img.src = logoUrl;
    const fg = new THREE.PlaneGeometry(3.6, 2.1, 12, 1); const fp = fg.attributes.position;
    for (let i = 0; i < fp.count; i++) { const x = fp.getX(i) + 1.8; fp.setZ(i, Math.sin(x * 1.7) * 0.16 * x / 3.6); fp.setX(i, x); }
    fg.computeVertexNormals();
    const flag = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: flagT, side: THREE.DoubleSide, roughness: 0.8 })); flag.position.set(PC.x + 0.1, yP + 11.2, PC.z); flag.rotation.y = -0.6; scene.add(flag);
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

  /* ---------- trucks ---------- */
  const EXTRA = 4.2;
  function makeTruckRig(color) {
    const g = new THREE.Group(); g.rotation.order = 'YZX'; scene.add(g);
    // a soft coloured ring under the truck so it reads in the wide overview shots
    const ringT = canvasTex(128, 128, (x, w, h) => {
      const gr = x.createRadialGradient(w / 2, h / 2, w * 0.18, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,.95)'); gr.addColorStop(0.7, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
    });
    const marker = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ringT, color, transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false, fog: false }));
    marker.rotation.x = -Math.PI / 2; marker.renderOrder = 5; marker.visible = false; scene.add(marker);
    return { g, wheels: [], lamps: { set() {} }, marker };
  }
  const sheetT = makeTruckRig('#e3263a'), wireT = makeTruckRig('#2563eb');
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
  }

  /* ---------- houses ---------- */
  const village = VILLAGE.map(([x, z, ci, hero]) => ({ x, z, col: SC[COLS[ci]], hero: !!hero, k: -1, wipes: [], decal: null }));
  const decals = []; // { m, hit, n } re-oriented when the screen turns portrait/landscape
  const rayc = new THREE.Raycaster();
  function addRoofDecal(obj, size) {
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
      scene.add(m); const d = { m, hit: hit.point.clone(), n }; decals.push(d); orientDecal(d);
      return m;
    }
    return null;
  }
  function orientDecal({ m, hit, n }) {
    const right = portrait ? V(0, 0, 1) : V(1, 0, 0);
    const x = right.addScaledVector(n, -right.dot(n)).normalize(), y = V().crossVectors(n, x);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, n));
    m.position.copy(hit).addScaledVector(n, 0.07);
  }
  jobs.push(Promise.all(['a', 'b', 'c', 'd', 'e', 'f'].map(v => models.load('zs_house_' + v).catch(() => null))).then(all => {
    const vars = all.map((v, i) => v || all[i % 4]).filter(Boolean);
    if (!vars.length) return;
    const sizes = vars.map(sizeOf);
    const place = (vi, x, y, z, ry, s) => { const o = prep(vars[vi].clone()); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); scene.add(o); return o; };
    village.forEach((h, i) => {
      const vi = [0, 1, 2, 3, 4, 2, 5][i % 7] % vars.length, s = clamp(9.5 / Math.max(sizes[vi].x, sizes[vi].z), 0.7, 1.05);
      const o = place(vi, h.x, 0, h.z, h.z > 0 ? Math.PI : 0, s);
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
      h.roofY = box.max.y;
    });
    dirty = true;
    [...hamlet, ...upper].forEach((h, i) => {
      const vi = [2, 0, 3, 1, 4, 5, 0, 2, 1, 3][i % 10] % vars.length, s = clamp(9 / Math.max(sizes[vi].x, sizes[vi].z), 0.7, 1);
      const o = place(vi, h.x, h.y, h.z, h.ry, s); tint.roof(o, SC[h.col]); addRoofDecal(o, 0.55);
    });
  }).catch(e => console.warn('[zeeshine] house models', e)));

  /* ---------- barbed-wire safety fences on the risky bends, and round the summit plaza ---------- */
  function fenceAlong(path, d0, d1) {
    const pts = [];
    for (let d = d0; d <= d1; d += 3.2) {
      path.at(d, tmpP, tmpT);
      const side = V(tmpT.z, 0, -tmpT.x).normalize(), o = V(tmpP.x - hill.cx, 0, tmpP.z - hill.cz);
      const out = side.dot(o) > 0 ? side : side.negate(); // the valley side
      const pos = tmpP.clone().addScaledVector(out, ROAD_W / 2 + 0.75); pos.y = terrain.height(pos.x, pos.z) - 0.05;
      pts.push({ pos, out });
    }
    return pts;
  }
  const fences = [[25, -8], [-102, -134], [-168, -200]].map(([a, b]) => {
    const d0 = wirePath.nearest(ringA(a), 0, dWE), d1 = wirePath.nearest(ringA(b), 0, dWE);
    const f = buildFence({ points: fenceAlong(wirePath, d0, d1), logoMat }); scene.add(f.group);
    return { ...f, d0, d1 };
  });
  const F1 = fences[0];
  const fenceMid = (() => { const pts = fenceAlong(wirePath, F1.d0, F1.d1); return pts[Math.floor(pts.length * 0.45)]; })();
  {
    // the plaza's edge: fenced all round except where the road comes in
    const pts = [];
    for (let a = 28; a <= 332; a += 9) {
      const out = V(Math.cos(aE + a * DEG), 0, Math.sin(aE + a * DEG));
      pts.push({ pos: V(PC.x, yP + 0.12, PC.z).addScaledVector(out, PLAZA_R - 0.4), out });
    }
    const f = buildFence({ points: pts, logoMat, tagEvery: 4 }); f.set(1); scene.add(f.group);
  }

  /* ---------- trees: on the mountain only (pines, a few broadleaf trees near the hamlet) ---------- */
  const busy = (x, z) => {
    const n = terrain.nearestRoad(x, z);
    if (n && n.d < n.s.hw + 4.5) return true;
    for (const p of pads) if (Math.hypot(x - p.x, z - p.z) < p.r + 3) return true;
    return false;
  };
  {
    const pines = [];
    let guard = 0;
    while (pines.length < Q.pines && guard++ < Q.pines * 14) {
      const x = R(hill.cx - 170, hill.cx + 150), z = R(hill.cz - 150, hill.cz + 150);
      if (!terrain.isMountain(x, z) || busy(x, z)) continue;
      // keep the valley side of the fence close-up clear so the camera sees the fence, not a tree
      const fx = x - fenceMid.pos.x, fz = z - fenceMid.pos.z;
      if (Math.hypot(fx, fz) < 26 && fx * fenceMid.out.x + fz * fenceMid.out.z > -6) continue;
      const wood = noise2(x * 0.02, z * 0.02, 21), k = hill.mount(x, z) / hill.peak;
      if (rnd() > 0.18 + wood * 0.82 * Math.min(1, k * 4)) continue;
      pines.push({ x, z, y: terrain.height(x, z), s: R(0.75, 1.25) });
    }
    const leaf = tex('leaf_pine', true), bark = { map: tex('bark_pine_diff', true), normalMap: tex('bark_pine_nor') };
    scene.add(buildPines(pines, rnd, { leaf, bark }));
  }
  const broadSpots = [], bushSpots = [];
  for (const h of hamlet) for (let k = 0; k < 2; k++) {
    const a = R(0, 6.28), x = h.x + Math.cos(a) * R(9, 13), z = h.z + Math.sin(a) * R(9, 13);
    if (!busy(x, z) && terrain.isMountain(x, z)) (k ? bushSpots : broadSpots).push({ x, z, s: R(0.8, 1.15) });
  }
  jobs.push(Promise.all(['zs_tree_a', 'zs_tree_b', 'zs_bush'].map(n => models.load(n).catch(() => null))).then(([ta, tb, bu]) => {
    const mtx = (x, z, s) => new THREE.Matrix4().compose(V(x, terrain.height(x, z), z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), R(0, 6.28)), V(s, s, s));
    if (ta) scene.add(instanceModel(ta, broadSpots.filter((_, i) => i % 2 === 0).map(t => mtx(t.x, t.z, t.s * 0.75))));
    if (tb) scene.add(instanceModel(tb, broadSpots.filter((_, i) => i % 2 === 1).map(t => mtx(t.x, t.z, t.s * 0.75))));
    if (bu) scene.add(instanceModel(bu, bushSpots.map(b => mtx(b.x, b.z, b.s))));
  }).catch(e => console.warn('[zeeshine] tree models', e)));

  /* ---------- props: compound wall + gate at the plant, lamps and poles along the main road, yard bundles, a car and a scooter ---------- */
  jobs.push(models.load('zs_props').then(root => {
    const put = (name, x, z, ry = 0, y = 0) => { const o = extract(root, name); if (!o) return null; prep(o); o.position.set(x, y, z); o.rotation.y = ry; scene.add(o); return o; };
    // compound wall behind the plant yard (the front stays open so the side view is clear)
    for (let x = DOOR_X - 33; x < DOOR_X + 20; x += 6.4) put('boundary_wall', x, -19);
    put('gate', DOOR_X + 22, -6.2);
    for (const x of [-34, -6, 30]) put('street_lamp', x, 5.6, 0);
    for (const x of [-58, -30, 4, 34]) put('electric_pole', x, -8);
    put('forklift', DOOR_X + 9, -11, 0.6);
    put('car', -9, -6.8, Math.PI / 2);
    put('scooter', 13.5, 8.8, 2.6);
    put('street_lamp', PC.x + 9, PC.z, Math.PI / 2, yP + 0.17);
  }).catch(e => console.warn('[zeeshine] props model', e)));
  jobs.push(models.load('zs_bundle').then(root => {
    [[DOOR_X + 4, -12, 'ruby'], [DOOR_X + 4, -15.5, 'jade'], [DOOR_X + 14, -15.5, 'celes']].forEach(([x, z, k]) => {
      const o = prep(root.clone()); tint.roof(o, SC[k]); o.position.set(x, 0.06, z); o.rotation.y = Math.PI / 2; scene.add(o);
    });
  }).catch(e => console.warn('[zeeshine] bundle model', e)));

  /* ---------- clouds the camera rises through at the end ---------- */
  const puff = canvasTex(128, 128, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
  const cloudMat = new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, fog: false, opacity: 0 });
  const clouds = [], cloudLayer = new THREE.Group(); scene.add(cloudLayer);
  for (let c = 0; c < Q.clouds; c++) {
    const cx = 140 + R(-380, 380), cz = -90 + R(-560, 260);
    for (let k = 0; k < 5; k++) {
      const s = new THREE.Sprite(cloudMat), sz = R(50, 110); s.scale.set(sz * 1.6, sz, 1);
      s.position.set(cx + R(-40, 40), 95 + R(-18, 18), cz + R(-30, 30)); s.visible = false; cloudLayer.add(s); clouds.push(s);
    }
  }

  /* ---------- scroll timeline ---------- */
  // sheet truck: parked -> out of the door (side view) -> slow past the hero house -> village -> fork -> up road B to the hamlet
  const KS = [[0, 0], [0.11, 0], [0.2, 44], [0.26, 64], [0.3, 74], [0.4, 90], [0.47, 108], [0.5, 142], [0.82, dSHamlet]];
  // wire truck: side road -> junction -> fork -> up road A (fences go up on the risky bends) -> summit plaza
  const KW = [[0, 0], [0.45, 0], [0.51, dWJunction], [0.535, dWFork], [0.565, dWA0], [0.6, F1.d0 - 16], [0.705, F1.d1 + 8], [0.8, dWE], [0.84, dWTurnMid]];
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
  const AUTO_FROM = 0.835, AUTO_FULL = 0.86, AUTO_SPEED = 8.5; // free driving round the loop in the overview

  /* ---------- camera rig ---------- */
  let portrait = false;
  const Y = V(0, 1, 0);
  const topUp = () => (portrait ? V(1, 0, 0) : V(0, 0, -1));
  const cA = { p: V(), l: V(), u: V() }, cB = { p: V(), l: V(), u: V() }, cam = { p: V(), l: V(), u: V() };
  const topH = () => (portrait ? 92 : 62);
  const heroV = o => { o.p.set(DOOR_X + 19, 6.5, 27); o.l.set(DOOR_X - 10, 3.6, -1); o.u.copy(Y); if (portrait) o.p.set(DOOR_X + 19, 9, 39); };
  const doorV = o => { o.p.set(DOOR_X + 14, 4.4, 15); o.l.set(DOOR_X - 2, 2.6, 0); o.u.copy(Y); if (portrait) o.p.set(DOOR_X + 20, 7, 30); };
  const sideV = o => { const x = sheetT.g.position.x + 2, k = portrait ? 1.9 : 1; o.p.set(x, 3.6 + (k - 1) * 2, 25 * k); o.l.set(x, 2.3, 0); o.u.copy(Y); };
  const arcV = (o, e) => {
    const x = sheetT.g.position.x + lerp(2, 6, e), k = portrait ? 1.9 : 1, rho = lerp(25 * k, topH(), e), phi = lerp(8 * DEG, 89.6 * DEG, e);
    o.l.set(x, lerp(2.3, 0, e), 0); o.p.set(x, o.l.y + rho * Math.sin(phi), rho * Math.cos(phi)); o.u.copy(Y).lerp(topUp(), e).normalize();
  };
  const followV = o => { const x = sheetT.g.position.x + 6; o.l.set(x, 0, 0); o.p.set(x, topH(), 0.01); o.u.copy(topUp()); };
  // close-up on the hero house's roof as it changes (slow push-in while it happens)
  const HERO = village.find(h => h.hero);
  const houseV = (o, t) => {
    const push = lerp(1.08, 0.94, t);
    o.l.set(HERO.x + (portrait ? 2.5 : 0.5), portrait ? 3 : 3.6, HERO.z - (portrait ? 1.5 : 0.5));
    if (portrait) o.p.set(HERO.x - 5 * push, 13.5 * push, HERO.z + 17 * push);
    else o.p.set(HERO.x - 9.5 * push, 9.5 * push, HERO.z + 13 * push);
    o.u.copy(Y);
  };
  const junctionV = o => { o.l.set(46, 0, 14); o.p.set(46, topH() * 1.7, 14.01); o.u.copy(topUp()); };
  const chaseV = (o, p) => {
    const T = wireT.g.position, out = V(T.x - hill.cx, 0, T.z - hill.cz).normalize(), e = ease(seg(p, 0.715, 0.8)), k = portrait ? 1.4 : 1;
    o.l.copy(T); o.l.y += 1.8;
    o.p.copy(T).addScaledVector(out, lerp(22, 60, e) * k); o.p.y += lerp(10, 38, e) * k;
    o.p.y = Math.max(o.p.y, terrain.height(o.p.x, o.p.z) + 6);
    o.u.copy(Y);
  };
  // close-up on the first fence going up as the wire truck passes: low, from the valley side
  const fenceV = (o, t) => {
    const k = portrait ? 1.6 : 1, { pos, out } = fenceMid;
    const along = V(-out.z, 0, out.x);
    o.l.copy(pos).addScaledVector(out, -3).addScaledVector(along, lerp(-1.5, 1.5, t)); o.l.y = pos.y + 1.3;
    o.p.copy(pos).addScaledVector(out, 8.5 * k).addScaledVector(along, lerp(-4, 2, t) * k); o.p.y = Math.max(pos.y + 2.4 * k, terrain.height(o.p.x, o.p.z) + 1.6);
    o.u.copy(Y);
  };
  // overview: high above the hill, tilted ~60 deg so the slopes, roads and houses read in 3D
  const HV_L = V(140, 10, -72), HV_P = V(163, 10, -92); // phones centre on the hill itself
  const hillH = () => (portrait ? 720 : 360);
  const hillTopV = o => { const h = hillH(), c = portrait ? HV_P : HV_L; o.l.copy(c); o.p.set(c.x, h * 0.87, c.z + h * 0.5); o.u.copy(Y); };
  const skyV = (o, e) => {
    const h = hillH(), c = portrait ? HV_P : HV_L;
    o.p.set(c.x, lerp(h * 0.87, h * 0.87 + 230, e), lerp(c.z + h * 0.5, c.z + h * 0.5 + 120, e));
    o.l.set(c.x, lerp(c.y, h * 0.87 + 200, e), lerp(c.z, c.z - 900, e));
    o.u.copy(Y);
  };
  const mixC = (a, b, t, o) => { o.p.lerpVectors(a.p, b.p, t); o.l.lerpVectors(a.l, b.l, t); o.u.lerpVectors(a.u, b.u, t).normalize(); };
  function camAt(p) {
    if (p < 0.05) heroV(cam);
    else if (p < 0.11) { heroV(cA); doorV(cB); mixC(cA, cB, ease(seg(p, 0.05, 0.1)), cam); }
    else if (p < 0.2) { doorV(cA); sideV(cB); mixC(cA, cB, ease(seg(p, 0.11, 0.16)), cam); }
    else if (p < 0.26) arcV(cam, ease(seg(p, 0.2, 0.26)));
    else if (p < 0.3) followV(cam);
    else if (p < 0.335) { followV(cA); houseV(cB, 0); mixC(cA, cB, ease(seg(p, 0.3, 0.335)), cam); }
    else if (p < 0.385) houseV(cam, seg(p, 0.335, 0.385));
    else if (p < 0.42) { houseV(cA, 1); followV(cB); mixC(cA, cB, ease(seg(p, 0.385, 0.42)), cam); }
    else if (p < 0.47) followV(cam);
    else if (p < 0.53) { followV(cA); junctionV(cB); mixC(cA, cB, ease(seg(p, 0.47, 0.5)), cam); }
    else if (p < 0.6) { junctionV(cA); chaseV(cB, p); mixC(cA, cB, ease(seg(p, 0.53, 0.575)), cam); }
    else if (p < 0.625) { chaseV(cA, p); fenceV(cB, 0); mixC(cA, cB, ease(seg(p, 0.6, 0.625)), cam); }
    else if (p < 0.69) fenceV(cam, seg(p, 0.625, 0.69));
    else if (p < 0.715) { fenceV(cA, 1); chaseV(cB, p); mixC(cA, cB, ease(seg(p, 0.69, 0.715)), cam); }
    else if (p < 0.8) chaseV(cam, p);
    else if (p < 0.92) { chaseV(cA, p); hillTopV(cB); mixC(cA, cB, ease(seg(p, 0.8, 0.86)), cam); }
    else skyV(cam, ease(seg(p, 0.92, 1)));
    if (DEBUG_CAM) { cam.p.set(DEBUG_CAM[0], DEBUG_CAM[1], DEBUG_CAM[2]); cam.l.set(DEBUG_CAM[3], DEBUG_CAM[4], DEBUG_CAM[5]); cam.u.copy(Y); }
    camera.position.copy(cam.p); camera.up.copy(cam.u); camera.lookAt(cam.l);
  }

  /* ---------- overlays (DOM) ---------- */
  const heroOv = $('[data-hero]');
  const ovs = $$('.ov[data-in]').map(el => ({ el, a: +el.dataset.in, b: +el.dataset.out, last: -1 }));
  let lastHero = -1;
  function setOv(el, o) {
    el.style.opacity = o; el.style.visibility = o > 0.01 ? 'visible' : 'hidden';
    el.style.transform = `translate3d(0,${(1 - o) * 18}px,0)`;
  }

  /* ---------- update ---------- */
  const skyBlueTop = new THREE.Color('#5d9de2'), skyBlueBot = new THREE.Color('#dcebfa');
  const focus = V();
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
  function update(p) {
    // plant door + headlights
    const door = ease(seg(p, 0.055, 0.105));
    if (roller) roller.scale.y = Math.max(0.04, 1 - door * 0.96);
    sheetT.lamps.set(seg(p, 0.07, 0.11) * (1 - 0.55 * seg(p, 0.18, 0.24)));
    wireT.lamps.set(0.45);

    // trucks: scripted by scroll, then free-driving round the loop once the overview is reached
    const auto = seg(p, AUTO_FROM, AUTO_FULL) * autoT * AUTO_SPEED;
    const dS = keyed(KS, p) + auto, dW = keyed(KW, p) + auto;
    placeTruck(sheetT, sheetPath, dS);
    wireT.g.visible = p > 0.44;
    placeTruck(wireT, wirePath, dW);
    const mk = seg(p, 0.81, 0.86) * (1 - seg(p, 0.93, 0.97)), ms = portrait ? 30 : 24;
    for (const t of [sheetT, wireT]) {
      t.marker.visible = mk > 0.01 && t.g.visible; t.marker.material.opacity = mk * 0.85;
      t.marker.position.copy(t.g.position); t.marker.position.y += 0.4; t.marker.scale.set(ms, ms, 1);
    }

    // village roofs: rusty -> Zeeshine as the sheet truck's cab passes each house; the hero house
    // changes slowly while the camera is in close
    const front = TRUCK_X0 + dS + 5.5;
    for (const h of village) setRoof(h, h.hero ? ease(seg(p, 0.338, 0.383)) : ease(seg(front, h.x - 4, h.x + 7)));
    // fences go up just behind the wire truck as it passes each risky bend
    for (const f of fences) f.set((dW - 6 - f.d0) / (f.d1 - f.d0));

    // camera, shadows, sky
    camAt(p);
    sky.position.copy(camera.position);
    focus.copy(cam.l); focus.y = Math.max(0, focus.y);
    aimSun(focus, p < 0.47 ? 45 : p < 0.6 ? 75 : p < 0.8 ? 90 : 190);
    const up = seg(p, 0.92, 0.985);
    skyU.top.value.copy(WHITE).lerp(skyBlueTop, up); skyU.bot.value.copy(WHITE).lerp(skyBlueBot, up);
    scene.fog.color.copy(skyU.bot.value);
    const ch = Math.max(0, camera.position.y);
    const haze = seg(p, 0.92, 0.97);
    scene.fog.near = lerp(260 + ch * 0.9, 120, haze); scene.fog.far = lerp(900 + ch * 2.2, 640, haze);
    const cl = seg(p, 0.92, 0.95) * (1 - seg(p, 0.995, 1.2));
    cloudMat.opacity = cl * 0.95; for (const s of clouds) s.visible = cl > 0;
    cloudLayer.position.y = hillH() * 0.87 + 30;

    // overlays (only touch the DOM when a value actually changes)
    const h = +(1 - seg(p, 0.025, 0.05)).toFixed(3);
    if (h !== lastHero) { lastHero = h; setOv(heroOv, h); heroOv.style.pointerEvents = h > 0.5 ? 'auto' : 'none'; }
    for (const o of ovs) {
      const v = +(seg(p, o.a, o.a + 0.014) * (1 - seg(p, o.b - 0.014, o.b))).toFixed(3);
      if (v !== o.last) { o.last = v; setOv(o.el, v); }
    }
  }

  Promise.allSettled(jobs).then(() => {
    if (disposed) return;
    models.dispose();
    scene.traverse(o => { if (o.isMesh && !o.isSprite && o.material && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });
    terrain.mesh.castShadow = false; sky.castShadow = sky.receiveShadow = false;
    modelsSettled = true; dirty = true;
  });

  /* ---------- size & loop ---------- */
  let lastW = 0, lastH = 0;
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (w === lastW && Math.abs(h - lastH) < 2) return;
    lastW = w; lastH = h;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const wasPortrait = portrait; portrait = camera.aspect < 1;
    camera.fov = portrait ? 55 : 38; camera.updateProjectionMatrix();
    if (wasPortrait !== portrait) decals.forEach(orientDecal);
    dirty = true;
  }
  addEventListener('resize', resize); resize();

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
    if (DEBUG_P !== null) document.documentElement.dataset.zsDebug = `assets=${assetsReady} models=${modelsSettled} first=${first} t=${Math.round(now - bootT)}`;
    // keep the loader up until textures, sky and models are in (max 8 s)
    if (first && (!assetsReady || !modelsSettled) && now - bootT < 8000) { last = now; return; }
    if (t0 === null) t0 = now;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const r = story.getBoundingClientRect();
    const target = DEBUG_P !== null ? clamp(+DEBUG_P) : clamp(-r.top / (r.height - innerHeight));
    const moving = Math.abs(target - pS) > 1e-5;
    pS += (target - pS) * (1 - Math.exp(-dt * 7));
    if (Math.abs(target - pS) < 1e-5 || DEBUG_P !== null) pS = target;
    // in the overview the trucks drive on by themselves, so keep rendering there (and only there)
    const driving = !RM && pS > AUTO_FROM && pS < 0.975;
    if (driving) autoT += dt; else if (pS < AUTO_FROM) autoT = 0;
    if (DEBUG_T !== null) autoT = DEBUG_T;
    if (!first && !moving && !dirty && !driving) return; // render on demand
    update(pS);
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
