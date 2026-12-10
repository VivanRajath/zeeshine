// Second design: "From our plant to the hills" (Kumaon).
// Plant door rolls up -> the sheet truck drives out left to right (side view) -> the camera lifts to a
// top view -> village roofs turn Zeeshine as the truck passes -> the barbed-wire truck joins at the
// junction, the sheet truck takes the other road -> the wire truck climbs the ghat road and fences
// the risky bends -> pull back over the whole hill (sheet truck at the hilltop hamlet) -> into the sky.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadSky } from './scene/surfaces';
import { createModelLoader, prep, makeTinter, extract, instanceModel, sizeOf } from './scene/models';
import { makeHill, buildTerrain, buildRidges, buildPines, roadRibbon, sampleRoad, noise2 } from './scene/hills';
import { lengthen, addRoofLogo, addHeadlamps, makeFlatbed, WHEELS, WHEEL_R } from './scene/longTruck';
import { buildCoils, buildFence } from './scene/wire';
import { buildTruck } from './scene/truck';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p, a, b) => clamp((p - a) / (b - a));
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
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
  low: { dpr: 1.5, aa: true, shadow: 1024, soft: false, clouds: 14, terrain: 150, pines: 520 },
  mid: { dpr: 2, aa: true, shadow: 2048, soft: true, clouds: 20, terrain: 200, pines: 900 },
  high: { dpr: 2, aa: true, shadow: 2048, soft: true, clouds: 28, terrain: 250, pines: 1400 },
};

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
  const models = createModelLoader(manager);
  const tint = makeTinter();
  const jobs = [];

  /* ---------- light & sky ---------- */
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.85;
  scene.fog = new THREE.Fog(0xdfe6ee, 160, 800);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 4000);

  const skyU = { top: { value: new THREE.Color('#dfe8f2') }, bot: { value: new THREE.Color('#eef2f6') }, hdr: { value: null }, hdrMix: { value: 0 }, expo: { value: 0.95 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 24), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vp;\nvoid main(){ vp = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 bot; uniform sampler2D hdr; uniform float hdrMix; uniform float expo; varying vec3 vp;
      void main(){
        vec3 d = normalize(vp);
        float h = clamp(d.y*1.8+0.02,0.0,1.0);
        vec3 c = mix(bot, top, pow(h,0.75));
        if (hdrMix > 0.0) {
          vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y,-1.0,1.0)) * 0.31830989 + 0.5);
          vec3 s = texture2D(hdr, uv).rgb * expo; s = s / (1.0 + s * 0.35);
          s = mix(bot, s, smoothstep(-0.02, 0.12, d.y));
          c = mix(c, s, hdrMix);
        }
        gl_FragColor = vec4(c,1.0);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -1; scene.add(sky);
  const botBase = new THREE.Color('#e4eaf0');
  let skyReady = false;
  loadSky(manager).then(hdr => {
    if (disposed) { hdr.dispose(); return; }
    const old = envRT; envRT = pmrem.fromEquirectangular(hdr); scene.environment = envRT.texture; old.dispose(); pmrem.dispose();
    skyU.hdr.value = hdr; skyReady = true;
    const { data, width, height } = hdr.image, row = Math.floor(height * 0.535), col = new THREE.Color(0, 0, 0);
    const read = v => (data instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(v) : v);
    for (let x = 0; x < width; x += 4) { const i = (row * width + x) * 4; col.r += read(data[i]); col.g += read(data[i + 1]); col.b += read(data[i + 2]); }
    col.multiplyScalar(4 / width * skyU.expo.value);
    col.r /= 1 + col.r * 0.35; col.g /= 1 + col.g * 0.35; col.b /= 1 + col.b * 0.35;
    botBase.copy(col).lerp(new THREE.Color('#dfe7ef'), 0.3);
    dirty = true;
  }).catch(() => {});

  const hemi = new THREE.HemisphereLight(0xdfeaff, 0x6d7d5a, 0.55); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.7);
  const SUN_DIR = V(-0.45, 0.8, 0.42).normalize();
  sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05; sun.shadow.radius = Q.soft ? 3 : 1;
  scene.add(sun, sun.target);
  let shadowHalf = 0;
  function aimSun(focus, half) {
    sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(SUN_DIR, 220);
    if (Math.abs(half - shadowHalf) > 0.5) {
      shadowHalf = half; Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 520 });
      sun.shadow.camera.updateProjectionMatrix();
    }
  }

  /* ---------- materials & textures ---------- */
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0, envMapIntensity: 0.55, ...o });
  const mats = {
    concrete: M('#cfcbc3', { roughness: 0.95 }), wood: M('#b9946a', { roughness: 0.85 }),
    steel: M('#3a4352', { roughness: 0.45, metalness: 0.6 }), deck: M('#4b5563', { roughness: 0.6, metalness: 0.5 }),
    rail: M('#1D4ED8', { roughness: 0.4, metalness: 0.3 }),
  };
  const tl = new THREE.TextureLoader(manager);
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
  const roadTex = canvasTex(512, 512, (x, w, h) => { x.fillStyle = '#4a4d52'; x.fillRect(0, 0, w, h); paintMarkings(x, w, h); });
  new THREE.ImageLoader(manager).load('/textures/asphalt_diff.webp', img => {
    const c = roadTex.image, x = c.getContext('2d');
    x.drawImage(img, 0, 0, c.width, c.height);
    x.fillStyle = 'rgba(40,44,50,.2)'; x.fillRect(0, 0, c.width, c.height);
    paintMarkings(x, c.width, c.height);
    roadTex.needsUpdate = true; dirty = true;
  });
  const roadNor = tl.load('/textures/asphalt_nor.webp'); roadNor.wrapS = roadNor.wrapT = THREE.RepeatWrapping;
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, normalMap: roadNor, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.92, envMapIntensity: 0.3, polygonOffset: true, polygonOffsetFactor: -2 });
  const logoTex = tl.load(logoUrl, () => { dirty = true; });
  logoTex.colorSpace = THREE.SRGBColorSpace; logoTex.anisotropy = aniso;
  const logoMat = new THREE.MeshStandardMaterial({ map: logoTex, transparent: true, roughness: 0.5, envMapIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -4 });
  const SC = { ruby: '#B5232F', jade: '#16806B', celes: '#3B7FCC', pearl: '#ECEAE3' };
  const COLS = ['ruby', 'jade', 'celes', 'pearl'];
  const RUST = new THREE.Color('#7a6253');

  /* ---------- layout: the hill, roads and truck routes ---------- */
  const hill = makeHill({ cx: 165, cz: -95, peak: 62, radius: 125 });
  const DOOR_X = -72;                 // the plant's roller door (faces +x, down the main road)
  const TRUCK_X0 = DOOR_X - 6.4;      // sheet truck origin when parked inside (cab front just behind the door)
  const JUNCTION_X = 36, FORK_X = 58; // wire truck joins at the junction; the routes split at the fork
  const VILLAGE = [[-8, 14, 0], [1, -14, 1], [10, 14, 2], [19, -14, 3], [27, 14, 4], [-2, 15.5, 5], [26, -15, 0]].slice(0, 6);
  const spiralA = [], spiralB = [];
  // ghat road A (wire truck): from the south foot, a full loop clockwise on screen up to near the top
  for (let th = 95; th >= -235; th -= 7.5) { const k = (95 - th) / 330; spiralA.push(hill.ring(th * DEG, lerp(114, 34, k))); }
  // road B (sheet truck): up the west flank to a hamlet on the north shoulder
  for (let th = 172; th <= 245; th += 6) { const k = (th - 172) / 73; spiralB.push(hill.ring(th * DEG, lerp(110, 84, k))); }
  const mainPts = [V(TRUCK_X0, 0, 0), V(-30, 0, 0), V(10, 0, 0), V(JUNCTION_X, 0, 0), V(50, 0, 0)];
  const sheetRoute = new THREE.CatmullRomCurve3([...mainPts, V(FORK_X, 0, -1.5), V(62, 0, -12), V(61, 0.6, -32), V(58, 2.2, -56), ...spiralB], false, 'centripetal');
  const wireRoute = new THREE.CatmullRomCurve3([V(JUNCTION_X, 0, 140), V(JUNCTION_X, 0, 60), V(JUNCTION_X, 0, 16), V(41, 0, 3), V(50, 0, 0), V(FORK_X, 0, 0.4), V(80, 0, 4), V(110, 0.6, 11), V(140, 1.8, 16), ...spiralA], false, 'centripetal');
  const LS = sheetRoute.getLength(), LW = wireRoute.getLength();
  // road surfaces (each road is laid separately so the fork / junction overlap cleanly)
  const mainRoad = new THREE.CatmullRomCurve3([V(DOOR_X + 0.5, 0, 0), V(0, 0, 0), V(FORK_X + 2, 0, 0)]);
  const sideRoad = new THREE.CatmullRomCurve3([V(JUNCTION_X, 0, 150), V(JUNCTION_X, 0, 60), V(JUNCTION_X, 0, 16), V(41, 0, 3.4), V(48, 0, 0)], false, 'centripetal');
  const roadA = new THREE.CatmullRomCurve3([V(FORK_X - 2, 0, 0), V(FORK_X, 0, 0.4), V(80, 0, 4), V(110, 0.6, 11), V(140, 1.8, 16), ...spiralA], false, 'centripetal');
  const roadB = new THREE.CatmullRomCurve3([V(FORK_X - 5, 0, 0), V(FORK_X, 0, -1.5), V(62, 0, -12), V(61, 0.6, -32), V(58, 2.2, -56), ...spiralB], false, 'centripetal');
  const ROAD_W = 7;

  /** Distance along a curve of the point nearest to `pt`. */
  function distOf(curve, pt, n = 1600) {
    let best = 0, bd = Infinity;
    for (let i = 0; i <= n; i++) { const d = curve.getPointAt(i / n).distanceToSquared(pt); if (d < bd) { bd = d; best = i / n; } }
    return best * curve.getLength();
  }
  const D_FORK_W = distOf(wireRoute, V(FORK_X, 0, 0.4)), D_JUNC_W = distOf(wireRoute, V(41, 0, 3)), D_SPIRAL_W = distOf(wireRoute, spiralA[0]);

  // houses: plains village (roofs turn Zeeshine as the truck passes), hamlet at the end of road B,
  // and a few homes above the upper bends of road A
  const hamlet = [], upper = [];
  const along = (curve, d) => { const u = clamp(d / curve.getLength()); return { p: curve.getPointAt(u), t: curve.getTangentAt(u) }; };
  const outward = p => V(p.x - hill.cx, 0, p.z - hill.cz).normalize();
  for (let i = 0; i < 6; i++) {
    const { p, t } = along(roadB, roadB.getLength() - 8 - i * 13), side = i % 2 ? 1 : -1, o = outward(p);
    const pos = p.clone().addScaledVector(o, side * 13.5);
    hamlet.push({ x: pos.x, z: pos.z, y: p.y, ry: Math.atan2(-o.x * side, -o.z * side), col: COLS[(i + 1) % 4] });
  }
  for (let i = 0; i < 4; i++) {
    const { p } = along(roadA, roadA.getLength() * (0.62 + i * 0.07)), o = outward(p);
    const pos = p.clone().addScaledVector(o, -12.5);
    upper.push({ x: pos.x, z: pos.z, y: p.y, ry: Math.atan2(o.x, o.z), col: COLS[(i + 2) % 4] });
  }

  /* ---------- terrain ---------- */
  const roadSamples = [
    ...sampleRoad(mainRoad, ROAD_W / 2), ...sampleRoad(sideRoad, ROAD_W / 2), ...sampleRoad(roadA, ROAD_W / 2), ...sampleRoad(roadB, ROAD_W / 2),
    ...sampleRoad(new THREE.CatmullRomCurve3([V(DOOR_X - 32, 0, 0), V(DOOR_X + 2, 0, 0)]), 12), // plant yard
  ];
  const pads = [
    ...VILLAGE.map(([x, z]) => ({ x, z, y: 0, r: 8 })),
    ...hamlet.map(h => ({ x: h.x, z: h.z, y: h.y, r: 7.5 })),
    ...upper.map(h => ({ x: h.x, z: h.z, y: h.y, r: 7 })),
  ];
  const terrain = buildTerrain({ hill, x0: -230, z0: -340, size: 640, seg: Math.round(Q.terrain * 1.18), roads: roadSamples, pads, normalMap: tl.load('/textures/grass_nor.webp') });
  scene.add(terrain.mesh);
  for (const h of [...hamlet, ...upper]) h.y = terrain.height(h.x, h.z);
  const ridges = buildRidges({ cx: 90, cz: -20, inner: 290, outer: 1200 });
  ridges.position.y = -1; scene.add(ridges);
  for (const c of [mainRoad, sideRoad, roadA, roadB]) scene.add(roadRibbon(c, ROAD_W, roadMat, 0.14));
  // plant forecourt
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(34, 24), mats.concrete); m.rotation.x = -Math.PI / 2; m.position.set(DOOR_X - 12, 0.06, 0); m.receiveShadow = true; scene.add(m); }

  /* ---------- the plant (door end faces down the main road) ---------- */
  const PLANT_S = 0.9;
  const plant = new THREE.Group(); scene.add(plant);
  let roller = null;
  {
    // simple stand-in until the model arrives
    const b = new THREE.Mesh(new THREE.BoxGeometry(30, 9, 14), M('#1D4ED8', { roughness: 0.5 })); b.position.set(DOOR_X - 15, 4.5, 0); plant.add(b);
  }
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
    slats.repeat.set(1, 1);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, -h / 2, 0), new THREE.MeshStandardMaterial({ map: slats, roughness: 0.45, metalness: 0.55, envMapIntensity: 0.8, side: THREE.DoubleSide }));
    const piv = new THREE.Group(); piv.position.set((box.min.x + box.max.x) / 2, box.max.y - 0.02, box.max.z + 0.03);
    piv.add(sh); root.add(piv); roller = piv;
  }).catch(e => console.warn('[zeeshine] plant model', e)));

  /* ---------- trucks ---------- */
  const EXTRA = 4.2;
  function makeTruckRig() { const g = new THREE.Group(); g.rotation.order = 'YZX'; scene.add(g); return { g, wheels: [], lamps: { set() {} } }; }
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
  const tmpT = V();
  function placeTruck(rig, curve, d) {
    const L = curve.getLength(), u = clamp(d / L), p = curve.getPointAt(u); curve.getTangentAt(u, tmpT);
    rig.g.position.copy(p);
    rig.g.rotation.set(0, Math.atan2(-tmpT.z, tmpT.x), Math.atan2(tmpT.y, Math.hypot(tmpT.x, tmpT.z)));
    for (const w of rig.wheels) w.rotation.z = -d / WHEEL_R;
  }

  /* ---------- houses ---------- */
  const village = VILLAGE.map(([x, z, ci]) => ({ x, z, ci, k: -1, mats: [], decal: null }));
  const decals = []; // { m, hit, n } re-oriented when the screen turns portrait/landscape
  const rayc = new THREE.Raycaster();
  function addRoofDecal(obj, size) {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(V()), sz = box.getSize(V());
    // probe the roof slope a quarter of the way in, on the side that faces the sun-lit top view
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
  jobs.push(Promise.all(['a', 'b', 'c', 'd', 'e'].map(v => models.load('zs_house_' + v))).then(vars => {
    const sizes = vars.map(sizeOf);
    const place = (vi, x, y, z, ry, s) => { const o = prep(vars[vi].clone()); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); scene.add(o); return o; };
    village.forEach((h, i) => {
      const vi = [0, 1, 2, 3, 0, 2][i % 6], s = clamp(9 / Math.max(sizes[vi].x, sizes[vi].z), 0.7, 1);
      // face the main road
      const o = place(vi, h.x, 0, h.z, h.z > 0 ? Math.PI : 0, s);
      // every house gets its own roof material so it can change from rust to its Zeeshine colour
      const roofMat = new Map();
      o.traverse(m => {
        if (!m.isMesh) return;
        const swap = mat => { if (mat.name !== 'sheet_paint') return mat; if (!roofMat.has(mat)) { const c = mat.clone(); c.color.copy(RUST); c.roughness = 0.75; c.metalness = 0.25; roofMat.set(mat, c); } return roofMat.get(mat); };
        m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material);
      });
      h.mats = [...roofMat.values()];
      h.decal = addRoofDecal(o, 0.55);
      if (h.decal) { h.decal.material.opacity = 0; h.decal.visible = false; }
    });
    [...hamlet, ...upper].forEach((h, i) => {
      const vi = [2, 0, 3, 1, 4, 0, 2, 1, 3, 0][i % 10], s = clamp(9 / Math.max(sizes[vi].x, sizes[vi].z), 0.7, 1);
      const o = place(vi, h.x, h.y, h.z, h.ry, s); tint.roof(o, SC[h.col]); addRoofDecal(o, 0.55);
    });
  }).catch(e => console.warn('[zeeshine] house models', e)));

  /* ---------- barbed-wire safety fences on the risky bends of road A ---------- */
  const RISKY = [[0.17, 0.3], [0.45, 0.57], [0.72, 0.84]]; // fractions of the spiral part of road A
  const spiralLen = LW - D_SPIRAL_W;
  const fences = RISKY.map(([a, b]) => {
    const d0 = D_SPIRAL_W + a * spiralLen, d1 = D_SPIRAL_W + b * spiralLen, pts = [];
    for (let d = d0; d <= d1; d += 3.2) {
      const { p, t } = along(wireRoute, d);
      // outer edge = the side away from the hill
      const side = V(t.z, 0, -t.x).normalize(), o = outward(p);
      const out = side.dot(o) > 0 ? side : side.negate();
      const pos = p.clone().addScaledVector(out, ROAD_W / 2 + 0.7); pos.y = terrain.height(pos.x, pos.z) - 0.05;
      pts.push({ pos, out });
    }
    const f = buildFence({ points: pts, logoMat }); scene.add(f.group);
    return { ...f, d0, d1 };
  });

  /* ---------- trees ---------- */
  const busy = (x, z) => {
    const n = terrain.nearestRoad(x, z);
    if (n && n.d < n.s.hw + 5) return true;
    if (x > DOOR_X - 36 && x < DOOR_X + 6 && Math.abs(z) < 16) return true; // plant + yard
    for (const p of pads) if (Math.hypot(x - p.x, z - p.z) < p.r + 3) return true;
    return false;
  };
  {
    const pines = [];
    let guard = 0;
    while (pines.length < Q.pines && guard++ < Q.pines * 12) {
      const x = R(-230, 410), z = R(-340, 300);
      const hk = hill.base(Math.hypot(x - hill.cx, z - hill.cz)) / hill.peak;
      const wood = noise2(x * 0.02, z * 0.02, 21);
      // forest on the hill (thicker on the shady, wooded patches) and in clumps on the plains
      const want = hk > 0.03 ? 0.25 + wood * 0.75 : wood > 0.62 ? 0.5 : 0.04;
      if (rnd() > want || busy(x, z)) continue;
      // keep the side-view corridor in front of the plant clear
      if (z > 4 && z < 40 && x < 40 && x > -110) continue;
      pines.push({ x, z, y: terrain.height(x, z), s: R(0.8, 1.35) });
    }
    scene.add(buildPines(pines, rnd));
  }
  const broadSpots = [], bushSpots = [];
  for (let i = 0; i < 60; i++) {
    const x = R(-110, 60), z = R(-70, 70);
    if (busy(x, z) || (z > 4 && z < 40 && x < 40)) continue;
    broadSpots.push({ x, z, s: R(0.8, 1.2) });
  }
  for (const [x, z] of VILLAGE) for (let k = 0; k < 2; k++) { const a = R(0, 6.28), bx = x + Math.cos(a) * 9, bz = z + Math.sign(z) * R(4, 9); if (!busy(bx, bz)) bushSpots.push({ x: bx, z: bz, s: R(0.9, 1.4) }); }
  jobs.push(Promise.all(['zs_tree_a', 'zs_bush'].map(n => models.load(n))).then(([ta, bu]) => {
    const mtx = (x, z, s) => new THREE.Matrix4().compose(V(x, terrain.height(x, z), z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), R(0, 6.28)), V(s, s, s));
    scene.add(instanceModel(ta, broadSpots.map(t => mtx(t.x, t.z, t.s * 0.8))), instanceModel(bu, bushSpots.map(b => mtx(b.x, b.z, b.s))));
  }).catch(e => console.warn('[zeeshine] tree models', e)));

  /* ---------- props: poles along the main road, yard bundles, a car and scooter in the village ---------- */
  jobs.push(models.load('zs_props').then(root => {
    const put = (name, x, z, ry = 0) => { const o = extract(root, name); if (!o) return; prep(o); o.position.set(x, terrain.height(x, z), z); o.rotation.y = ry; scene.add(o); };
    for (const x of [-56, -24, 8, 44]) put('electric_pole', x, -9.5);
    put('forklift', DOOR_X - 4, -10, 0.6);
    put('car', 5, -21, 0.1);
    put('scooter', 13, 20.5, 2.6);
  }).catch(e => console.warn('[zeeshine] props model', e)));
  jobs.push(models.load('zs_bundle').then(root => {
    [[DOOR_X - 10, -10.5, 'ruby'], [DOOR_X - 15, -10.5, 'jade'], [DOOR_X - 20, -10.5, 'celes']].forEach(([x, z, k]) => {
      const o = prep(root.clone()); tint.roof(o, SC[k]); o.position.set(x, 0.06, z); scene.add(o);
    });
  }).catch(e => console.warn('[zeeshine] bundle model', e)));

  /* ---------- clouds: mist on the hill, and the cloud layer the camera rises through ---------- */
  const puff = canvasTex(128, 128, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
  const mistMat = new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, fog: false, opacity: 0.32 });
  const cloudMat = new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, fog: false, opacity: 0 });
  const clouds = [];
  for (let i = 0; i < 9; i++) {
    const a = R(0, 6.28), r = R(70, 150), s = new THREE.Sprite(mistMat), sz = R(40, 70);
    s.scale.set(sz * 1.8, sz, 1); s.position.set(hill.cx + Math.cos(a) * r, R(70, 92), hill.cz + Math.sin(a) * r); scene.add(s);
  }
  const CLOUD_Y = 95; // above the overview camera (the layer is lifted to the current overview height)
  const cloudLayer = new THREE.Group(); scene.add(cloudLayer);
  for (let c = 0; c < Q.clouds; c++) {
    const cx = 110 + R(-360, 360), cz = -60 + R(-520, 240);
    for (let k = 0; k < 5; k++) {
      const s = new THREE.Sprite(cloudMat), sz = R(50, 110); s.scale.set(sz * 1.6, sz, 1);
      s.position.set(cx + R(-40, 40), CLOUD_Y + R(-18, 18), cz + R(-30, 30)); s.visible = false; cloudLayer.add(s); clouds.push(s);
    }
  }

  /* ---------- shadows on everything solid ---------- */
  function shadowAll(root) { root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); }
  terrain.mesh.castShadow = false; ridges.castShadow = false; ridges.receiveShadow = false;

  /* ---------- scroll timeline ---------- */
  // sheet truck: parked -> out of the door (side view) -> village -> fork -> road B to the hamlet
  const KS = [[0, 0], [0.16, 0], [0.3, 46], [0.4, 66], [0.55, 125], [0.845, LS - 2]];
  // wire truck: side road -> junction -> fork -> up road A (fences go up on the risky bends)
  const KW = [[0, 0], [0.55, 20], [0.6, D_JUNC_W], [0.62, D_FORK_W], [0.665, D_SPIRAL_W], [0.88, LW - 4]];
  function keyed(K, p) {
    if (p <= K[0][0]) return K[0][1];
    for (let i = 1; i < K.length; i++) {
      if (p <= K[i][0]) {
        const [p0, d0] = K[i - 1], [p1, d1] = K[i];
        let t = (p - p0) / (p1 - p0);
        // pull away gently after a stop, and roll to a stop at the end
        if (i === K.length - 1) t = 1 - (1 - t) * (1 - t);
        else if (i > 1 && K[i - 2][1] === d0) t = t * t;
        return lerp(d0, d1, t);
      }
    }
    return K[K.length - 1][1];
  }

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
  const junctionV = o => { o.l.set(48, 0, 12); o.p.set(48, topH() * 1.6, 12.01); o.u.copy(topUp()); };
  const chaseV = (o, p) => {
    const T = wireT.g.position, out = outward(T), e = ease(seg(p, 0.66, 0.82)), k = portrait ? 1.4 : 1;
    o.l.copy(T).y += 1.8;
    o.p.copy(T).addScaledVector(out, lerp(24, 58, e) * k); o.p.y += lerp(11, 36, e) * k;
    // keep the camera above the hillside
    o.p.y = Math.max(o.p.y, terrain.height(o.p.x, o.p.z) + 6);
    o.u.copy(Y);
  };
  // final overview: high above the hill, tilted ~60 deg so the slopes, roads and houses read in 3D
  const HILL_VIEW = V(115, 8, -92);
  const hillH = () => (portrait ? 520 : 330);
  const hillTopV = o => { const h = hillH(); o.l.copy(HILL_VIEW); o.p.set(HILL_VIEW.x, h * 0.87, HILL_VIEW.z + h * 0.5); o.u.copy(Y); };
  // then up through the cloud layer to the open sky, levelling out towards the horizon
  const skyV = (o, e) => {
    const h = hillH();
    o.p.set(HILL_VIEW.x, lerp(h * 0.87, h * 0.87 + 230, e), lerp(HILL_VIEW.z + h * 0.5, HILL_VIEW.z + h * 0.5 + 120, e));
    o.l.set(HILL_VIEW.x, lerp(HILL_VIEW.y, h * 0.87 + 200, e), lerp(HILL_VIEW.z, HILL_VIEW.z - 900, e));
    o.u.copy(Y);
  };
  const mixC = (a, b, t, o) => { o.p.lerpVectors(a.p, b.p, t); o.l.lerpVectors(a.l, b.l, t); o.u.lerpVectors(a.u, b.u, t).normalize(); };
  function camAt(p) {
    if (p < 0.07) heroV(cam);
    else if (p < 0.16) { heroV(cA); doorV(cB); mixC(cA, cB, ease(seg(p, 0.07, 0.15)), cam); }
    else if (p < 0.3) { doorV(cA); sideV(cB); mixC(cA, cB, ease(seg(p, 0.16, 0.23)), cam); }
    else if (p < 0.4) arcV(cam, ease(seg(p, 0.3, 0.4)));
    else if (p < 0.55) followV(cam);
    else if (p < 0.64) { followV(cA); junctionV(cB); mixC(cA, cB, ease(seg(p, 0.55, 0.6)), cam); }
    else if (p < 0.82) { junctionV(cA); chaseV(cB, p); mixC(cA, cB, ease(seg(p, 0.64, 0.69)), cam); }
    else if (p < 0.9) { chaseV(cA, p); hillTopV(cB); mixC(cA, cB, ease(seg(p, 0.82, 0.9)), cam); }
    else skyV(cam, ease(seg(p, 0.9, 1)));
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
  const topSky = new THREE.Color('#5a9be2'), botSky = new THREE.Color('#d9eafb'), topBase = new THREE.Color('#dbe5f0');
  const tmpC = new THREE.Color(), focus = V();
  function update(p) {
    // plant door + headlights
    const door = ease(seg(p, 0.075, 0.15));
    if (roller) roller.scale.y = Math.max(0.04, 1 - door * 0.96);
    sheetT.lamps.set(seg(p, 0.095, 0.14) * (1 - 0.55 * seg(p, 0.22, 0.28)));
    wireT.lamps.set(0.45);

    // trucks
    const dS = keyed(KS, p), dW = keyed(KW, p);
    placeTruck(sheetT, sheetRoute, dS);
    wireT.g.visible = p > 0.53;
    placeTruck(wireT, wireRoute, dW);

    // village roofs: rust -> Zeeshine colour as the truck's cab passes each house
    const front = TRUCK_X0 + dS + 5.5;
    for (const h of village) {
      const k = +ease(seg(front, h.x - 3, h.x + 5)).toFixed(3);
      if (k === h.k) continue;
      h.k = k;
      for (const m of h.mats) { m.color.copy(RUST).lerp(tmpC.set(SC[COLS[h.ci % 4]]), k); m.roughness = lerp(0.75, 0.34, k); m.metalness = lerp(0.25, 0.5, k); }
      if (h.decal) { h.decal.visible = k > 0.02; h.decal.material.opacity = k; }
    }
    // fences go up just behind the wire truck as it passes each risky bend
    for (const f of fences) f.set((dW - 9 - f.d0) / (f.d1 - f.d0));

    // camera, shadows, sky
    camAt(p);
    sky.position.copy(camera.position);
    focus.copy(cam.l); focus.y = Math.max(0, focus.y);
    aimSun(focus, p < 0.55 ? 45 : p < 0.64 ? 70 : p < 0.82 ? 90 : 230);
    const up = seg(p, 0.92, 0.985);
    skyU.top.value.copy(topBase).lerp(topSky, up); skyU.bot.value.copy(botBase).lerp(botSky, up);
    skyU.hdrMix.value = skyReady ? 1 - up * 0.6 : 0;
    scene.fog.color.copy(skyU.bot.value);
    const ch = Math.max(0, camera.position.y);
    // as the camera climbs into the clouds the land fades into the sky haze
    const haze = seg(p, 0.9, 0.96);
    scene.fog.near = lerp(180 + ch * 0.9, 120, haze); scene.fog.far = lerp(820 + ch * 2.2, 640, haze);
    const cl = seg(p, 0.9, 0.95) * (1 - seg(p, 0.995, 1.2));
    cloudMat.opacity = cl * 0.95; for (const s of clouds) s.visible = cl > 0;
    cloudLayer.position.y = hillH() * 0.87 + 30;
    mistMat.opacity = 0.32 * (1 - seg(p, 0.86, 0.92));

    // overlays (only touch the DOM when a value actually changes)
    const h = +(1 - seg(p, 0.03, 0.07)).toFixed(3);
    if (h !== lastHero) { lastHero = h; setOv(heroOv, h); heroOv.style.pointerEvents = h > 0.5 ? 'auto' : 'none'; }
    for (const o of ovs) {
      const v = +(seg(p, o.a, o.a + 0.014) * (1 - seg(p, o.b - 0.014, o.b))).toFixed(3);
      if (v !== o.last) { o.last = v; setOv(o.el, v); }
    }
    return false;
  }

  Promise.allSettled(jobs).then(() => {
    if (disposed) return;
    models.dispose();
    shadowAll(scene); terrain.mesh.castShadow = false; ridges.castShadow = ridges.receiveShadow = false; sky.castShadow = sky.receiveShadow = false;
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
    if (!first && !moving && !dirty) return; // render on demand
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
    envRT.dispose(); pmrem.dispose(); skyU.hdr.value?.dispose();
    renderer.dispose();
  };
}
