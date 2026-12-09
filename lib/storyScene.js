// The scroll-driven 3D delivery story: plant -> road -> unload -> roof -> town -> monsoon -> sky.
// Ported 1:1 from the original design, plus mobile performance tiers and render-on-demand.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildTruck } from './scene/truck';
import { buildForest } from './scene/trees';
import { loadSurfaces, loadSky, worldUV, antiTile } from './scene/surfaces';
import { createModelLoader, prep, makeTinter, bottomPivot, extract, instanceModel, sizeOf, cutOpening } from './scene/models';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p, a, b) => clamp((p - a) / (b - a));
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sine = t => (1 - Math.cos(Math.PI * t)) / 2;
const eOut = t => 1 - Math.pow(1 - t, 3);
const eIn = t => t * t;
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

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
  low: { dpr: 1.5, aa: true, shadow: 1024, soft: false, rain: 900, clouds: 22, storm: 14, segs: 6, leafScale: 0.6, singleLeaves: true, physical: false },
  mid: { dpr: 2, aa: true, shadow: 2048, soft: true, rain: 1500, clouds: 32, storm: 20, segs: 8, leafScale: 0.8, singleLeaves: false, physical: true },
  high: { dpr: 2, aa: true, shadow: 2048, soft: true, rain: 2600, clouds: 46, storm: 26, segs: 10, leafScale: 1, singleLeaves: false, physical: true },
};

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas
 * @param {HTMLElement} o.stage   sticky stage (sizes the renderer)
 * @param {HTMLElement} o.story   tall scroll section (drives progress)
 * @param {string} o.logoUrl
 * @param {string} o.fontFamily
 * @param {boolean} o.reducedMotion
 * @param {() => void} o.onReady
 * @returns {() => void} dispose
 */
export function initStory({ canvas, stage, story, logoUrl, fontFamily, reducedMotion: RM, onReady }) {
  const $ = s => stage.querySelector(s);
  const $$ = s => [...stage.querySelectorAll(s)];
  const Q = TIERS[qualityTier()];

  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647), (seed - 1) / 2147483646);
  const R = (a, b) => a + (b - a) * rnd();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.aa, powerPreference: 'high-performance' });
  // phones have 2-3x screens: render sharp, and step down below only if the phone can't keep up
  let dpr = Math.min(devicePixelRatio, Q.dpr);
  const minDpr = Math.min(devicePixelRatio, 1.25);
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping ?? THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  let dirty = true; // render-on-demand flag
  let assetsReady = false;
  const manager = new THREE.LoadingManager();
  manager.onLoad = () => { assetsReady = true; dirty = true; };
  manager.onError = url => console.warn('[zeeshine] failed to load', url);
  const aniso0 = Math.min(renderer.capabilities.getMaxAnisotropy(), Q.dpr > 1.5 ? 8 : 4);
  const S = loadSurfaces(manager, aniso0);
  // development only: ?zsp=0.42 pins the story at that point, ?zscam=… overrides the camera
  const dbg = process.env.NODE_ENV !== 'production' ? new URLSearchParams(location.search) : null;
  const DEBUG_P = dbg?.get('zsp') ?? null;
  const DEBUG_CAM = dbg?.get('zscam')?.split(',').map(Number) ?? null;
  // artist-made glTF models: each one replaces its code-built placeholder once loaded
  const models = createModelLoader(manager);
  const tint = makeTinter();
  const jobs = [];
  let modelsSettled = false;

  // image-based lighting: neutral studio env first, swapped for the real HDR sky once it loads
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.9;
  scene.fog = new THREE.Fog(0xdfe6ee, 80, 280);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1500);

  /* ---------- sky dome: real HDR sky, blended to a gradient for the storm ---------- */
  const skyU = {
    top: { value: new THREE.Color('#dfe8f2') }, bot: { value: new THREE.Color('#f2f5f9') },
    hdr: { value: null }, hdrMix: { value: 0 }, expo: { value: 0.95 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 48, 24),
    new THREE.ShaderMaterial({
      uniforms: skyU, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vp;\nvoid main(){ vp = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 bot; uniform sampler2D hdr; uniform float hdrMix; uniform float expo; varying vec3 vp;
        void main(){
          vec3 d = normalize(vp);
          float h = clamp(d.y*1.8+0.02,0.0,1.0);
          vec3 c = mix(bot, top, pow(h,0.75));
          if (hdrMix > 0.0) {
            vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y,-1.0,1.0)) * 0.31830989 + 0.5);
            vec3 s = texture2D(hdr, uv).rgb * expo;
            s = s / (1.0 + s * 0.35);
            s = mix(bot, s, smoothstep(-0.02, 0.12, d.y)); // melt the horizon into the fog colour
            c = mix(c, s, hdrMix);
          }
          gl_FragColor = vec4(c,1.0);
          #include <colorspace_fragment>
        }`,
    })
  );
  sky.renderOrder = -1; scene.add(sky);
  let skyReady = false;
  let disposed = false;
  loadSky(manager).then(hdr => {
    if (disposed) { hdr.dispose(); return; }
    const old = envRT; envRT = pmrem.fromEquirectangular(hdr); scene.environment = envRT.texture; old.dispose(); pmrem.dispose();
    skyU.hdr.value = hdr; skyReady = true;
    // fog/horizon colour = average sky colour just above the horizon, so the ground fades into the real sky
    const { data, width, height } = hdr.image, row = Math.floor(height * 0.535), col = new THREE.Color(0, 0, 0);
    const read = v => (data instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(v) : v);
    for (let x = 0; x < width; x += 4) { const i = (row * width + x) * 4; col.r += read(data[i]); col.g += read(data[i + 1]); col.b += read(data[i + 2]); }
    col.multiplyScalar(4 / width * skyU.expo.value);
    col.r /= 1 + col.r * 0.35; col.g /= 1 + col.g * 0.35; col.b /= 1 + col.b * 0.35;
    botBase.copy(col).lerp(new THREE.Color('#e9eef4'), 0.25);
    dirty = true;
  }).catch(() => { /* keep studio lighting + gradient sky */ });

  /* ---------- lights ---------- */
  const hemi = new THREE.HemisphereLight(0xdfeaff, 0x7d8a6a, 0.55); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.8);
  sun.target.position.set(-8, 0, 0); sun.position.set(-8 - 22, 40, 28);
  sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 150 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; sun.shadow.radius = Q.soft ? 3 : 1;
  scene.add(sun, sun.target);

  /* ---------- materials & textures ---------- */
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0, envMapIntensity: 0.55, ...o });
  const mats = {
    ground: M('#bccf92', { roughness: 1, ...S.grass, normalScale: new THREE.Vector2(0.8, 0.8), envMapIntensity: 0.35 }),
    drive: M('#b9b5ad', { roughness: 0.95, ...S.concrete, envMapIntensity: 0.4 }),
    lawn: M('#b2cc84', { roughness: 1, ...S.grass, envMapIntensity: 0.35 }),
    plaster: M('#fffaf0', { roughness: 0.9, ...S.plaster, normalScale: new THREE.Vector2(0.6, 0.6) }),
    plaster2: M('#f3f6fb', { roughness: 0.9, ...S.plaster, normalScale: new THREE.Vector2(0.6, 0.6) }),
    plaster3: M('#fbeedb', { roughness: 0.9, ...S.plaster, normalScale: new THREE.Vector2(0.6, 0.6) }),
    trim: M('#ffffff', { roughness: 0.55 }), glass: M('#26405f', { roughness: 0.08, metalness: 0.4, envMapIntensity: 1.4 }),
    steel: M('#2b394d', { roughness: 0.45, metalness: 0.6 }), wood: M('#b9946a', { roughness: 0.85 }), concrete: M('#d9d6d0', { roughness: 0.95, ...S.concrete, envMapIntensity: 0.4 }),
    red: M('#E2003B', { roughness: 0.4, metalness: 0.1 }), blue: M('#00489A', { roughness: 0.32, metalness: 0.35, envMapIntensity: 1 }),
    white: M('#f5f7fa', { roughness: 0.4, metalness: 0.3, envMapIntensity: 0.9 }), dark: M('#161c26', { roughness: 0.7 }),
    tyre: M('#1a1e25', { roughness: 0.95 }), hub: M('#c9d0d9', { roughness: 0.25, metalness: 0.85 }),
    leaf: M('#7ea689', { roughness: 0.9, flatShading: true }), leaf2: M('#9bbd9f', { roughness: 0.9, flatShading: true }), trunk: M('#7a6656'),
    lamp: M('#fff5d6', { emissive: '#fff0c0', emissiveIntensity: 1.4 }), tail: M('#ff2a3d', { emissive: '#ff1030', emissiveIntensity: 0.8 }),
    clad: M('#e6e9ee', { roughness: 0.42, metalness: 0.45, envMapIntensity: 0.9, side: THREE.DoubleSide, normalMap: S.iron.normalMap, normalScale: new THREE.Vector2(0.25, 0.25) }),
    screw: M('#e9edf2', { roughness: 0.3, metalness: 0.7 }), ridge: M('#8e1a26', { roughness: 0.35, metalness: 0.45 }),
  };
  antiTile(mats.ground);
  S.grass.map.repeat.set(1, 1);
  const aniso = aniso0;
  function canvasTex(w, h, draw, rep) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
    if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); }
    return t;
  }

  // printed protective film on sheets (runs along the length)
  const printTex = canvasTex(512, 1024, (x, w, h) => {
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(20,30,50,.10)'; x.font = `800 30px ${fontFamily}, Arial, sans-serif`;
    x.rotate(Math.PI / 2);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) x.fillText('ZEESHINE  ·  COLOUR PLUS', r * 360 + (c % 2) * 120, -(c * 128 + 46));
  });
  // road: real asphalt photo with lane markings painted over it (one 7 m x 7 m tile, repeated along the road)
  const ROAD_REP = 800 / 7;
  const paintMarkings = (x, w, h) => {
    x.fillStyle = 'rgba(236,238,232,.9)'; x.fillRect(0, h / 2 - 7, w * 0.5, 14);
    x.fillStyle = 'rgba(236,238,232,.8)'; x.fillRect(0, 22, w, 10); x.fillRect(0, h - 32, w, 10);
  };
  const road = canvasTex(512, 512, (x, w, h) => { x.fillStyle = '#4a4d52'; x.fillRect(0, 0, w, h); paintMarkings(x, w, h); }, [ROAD_REP, 1]);
  new THREE.ImageLoader(manager).load('/textures/asphalt_diff.webp', img => {
    const c = road.image, x = c.getContext('2d');
    x.drawImage(img, 0, 0, c.width, c.height);
    x.fillStyle = 'rgba(40,44,50,.18)'; x.fillRect(0, 0, c.width, c.height); // darken the light-grey photo to fresh tarmac
    paintMarkings(x, c.width, c.height);
    road.needsUpdate = true; dirty = true;
  });
  S.asphalt.normalMap.repeat.set(ROAD_REP, 1);
  const shutterTex = canvasTex(64, 256, (x, w, h) => {
    x.fillStyle = '#d7dde5'; x.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) { x.fillStyle = '#b6c0cc'; x.fillRect(0, y, w, 3); x.fillStyle = '#eef2f6'; x.fillRect(0, y + 3, w, 2); }
  });
  const logoTex = new THREE.TextureLoader(manager).load(logoUrl, () => { dirty = true; });
  logoTex.colorSpace = THREE.SRGBColorSpace; logoTex.anisotropy = aniso;
  const logoMat = new THREE.MeshStandardMaterial({ map: logoTex, transparent: true, roughness: 0.5, envMapIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });

  const sheetMats = {};
  const SC = { ruby: '#B5232F', jade: '#16806B', celes: '#3B7FCC', pearl: '#ECEAE3', blue: '#0B57B0' };
  const sheetMat = k => (sheetMats[k] ||= new THREE.MeshStandardMaterial({ color: SC[k], map: printTex, metalness: 0.5, roughness: 0.34, envMapIntensity: 1.05, side: THREE.DoubleSide }));

  /* ---------- geometry helpers ---------- */
  const prof = t => (t < 0.16 ? 1 : t < 0.3 ? 1 - (t - 0.16) / 0.14 : t < 0.86 ? 0 : (t - 0.86) / 0.14);
  const geoCache = {};
  function sheetGeo(W, L, P = 0.3, D = 0.055) {
    const key = W + '|' + L; if (geoCache[key]) return geoCache[key];
    const g = new THREE.PlaneGeometry(W, L, Math.ceil(W / P) * Q.segs, 1); g.rotateX(-Math.PI / 2);
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) { const x = a.getX(i) + W / 2; a.setY(i, prof((((x % P) + P) % P) / P) * D); }
    g.computeVertexNormals(); return (geoCache[key] = g);
  }
  function wallGeo(W, topFn, P = 0.25, D = 0.045) {
    const g = new THREE.PlaneGeometry(W, 1, Math.ceil(W / P) * Math.max(4, Q.segs - 2), 1); g.translate(0, 0.5, 0);
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i); if (a.getY(i) > 0.5) a.setY(i, topFn(x)); else a.setY(i, 0);
      a.setZ(i, prof(((((x + W / 2) % P) + P) % P) / P) * D);
    }
    g.computeVertexNormals(); return g;
  }
  function box(w, h, d, mat, x = 0, y = 0, z = 0, parent = scene) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m; }
  function plane(w, d, mat, x, y, z, parent = scene) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; parent.add(m); return m; }
  function gable(w, h, rise, depth, mat) {
    const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(0, h + rise); s.lineTo(-w / 2, h); s.closePath();
    return new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }), mat);
  }
  function win(parent, x, y, z, w, h, ry = 0) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g);
    box(w + 0.18, h + 0.18, 0.08, mats.trim, 0, 0, 0, g); box(w, h, 0.1, mats.glass, 0, 0, 0.02, g);
    box(0.06, h, 0.14, mats.trim, 0, 0, 0.03, g); box(w + 0.3, 0.08, 0.22, mats.trim, 0, -h / 2 - 0.1, 0.06, g);
    return g;
  }
  // roof transform on a gable roof whose ridge runs along x
  function roofT(x, s, ridgeY, a, side, lift = 0.07) {
    const dir = V(0, -Math.sin(a), side * Math.cos(a)), n = V(0, Math.cos(a), side * Math.sin(a));
    const p = V(x, ridgeY, 0).addScaledVector(dir, s).addScaledVector(n, lift);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(a, side > 0 ? 0 : Math.PI, 0, 'YXZ'));
    return { p, q };
  }

  /* ---------- ground, roads ---------- */
  plane(1400, 1400, mats.ground, 0, 0, 0);
  const roadM = new THREE.MeshStandardMaterial({ map: road, normalMap: S.asphalt.normalMap, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.92, envMapIntensity: 0.3 });
  plane(800, 7, roadM, 0, 0.02, 13);
  plane(800, 0.7, mats.concrete, 0, 0.03, 9.15); plane(800, 0.7, mats.concrete, 0, 0.03, 16.85);
  function ribbon(curve, w, y, mat) {
    const n = 90, pos = [], idx = [], up = V(0, 1, 0);
    for (let i = 0; i <= n; i++) {
      const u = i / n, p = curve.getPointAt(u), t = curve.getTangentAt(u), s = V().crossVectors(t, up).normalize().multiplyScalar(w / 2);
      pos.push(p.x - s.x, y, p.z - s.z, p.x + s.x, y, p.z + s.z);
      if (i < n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m); return m;
  }

  /* ---------- truck paths ---------- */
  const arrive = new THREE.CatmullRomCurve3([V(-22, 0, 13), V(-8, 0, 13), V(2, 0, 13), V(6.6, 0, 12.5), V(9.5, 0, 9.8), V(10, 0, 6), V(10, 0, 2)], false, 'centripetal');
  const depart = new THREE.CatmullRomCurve3([V(10, 0, 2), V(10, 0, -5), V(11.5, 0, -13), V(18, 0, -24), V(32, 0, -38), V(62, 0, -58)], false, 'centripetal');
  const LA = arrive.getLength(), LD = depart.getLength();
  ribbon(new THREE.CatmullRomCurve3([V(5, 0, 13.5), V(9.4, 0, 10), V(10, 0, 4), V(10, 0, -5), V(11.5, 0, -13), V(18, 0, -24), V(32, 0, -38), V(62, 0, -58), V(90, 0, -72)], false, 'centripetal'), 4.6, 0.022, mats.drive);

  /* ---------- the plant (hero warehouse) ---------- */
  const WH = new THREE.Group(); WH.position.set(-31, 0, -1); WH.rotation.y = -Math.PI / 2; scene.add(WH);
  plane(18, 16, mats.concrete, -31, 0.012, 4.5);
  const wh = { posts: [], panels: [], roof: [], late: [] };
  box(12.8, 0.2, 10.8, mats.concrete, 0, 0.1, 0, WH);
  const WHH = 5.2, WHR = 1.8, wa = Math.atan2(WHR, 5);
  for (const x of [-6, -3, 0, 3, 6]) for (const z of [-5, 5]) {
    const g = new THREE.BoxGeometry(0.28, 5, 0.28); g.translate(0, 2.5, 0); const m = new THREE.Mesh(g, mats.steel); m.position.set(x, 0.2, z); WH.add(m); wh.posts.push(m);
  }
  for (const x of [-6, -3, 0, 3, 6]) for (const side of [1, -1]) {
    const t = roofT(x, 2.65, WHH + WHR, wa, side, -0.12); const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 5.5), mats.steel);
    m.position.copy(t.p); m.quaternion.copy(t.q); WH.add(m); wh.posts.push(m);
  }
  const panelTop = h => () => h;
  for (let i = 0; i < 12; i++) for (const side of [1, -1]) {
    const m = new THREE.Mesh(wallGeo(1.0, panelTop(5)), mats.clad); m.position.set(-5.5 + i, 0.2, side * 5.06); m.rotation.y = side > 0 ? 0 : Math.PI; WH.add(m); wh.panels.push(m);
  }
  for (let j = 0; j < 10; j++) for (const side of [1, -1]) {
    const zc = -4.5 + j, top = xl => { const z = zc - side * xl; return 5 + WHR * (1 - Math.min(1, Math.abs(z) / 5)); };
    const m = new THREE.Mesh(wallGeo(1.0, top), mats.clad); m.position.set(side * 6.06, 0.2, zc); m.rotation.y = (side * Math.PI) / 2; WH.add(m); wh.panels.push(m);
  }
  for (let k = 0; k < 10; k++) for (const side of [1, -1]) {
    const t = roofT(-5.625 + k * 1.25, 2.75, WHH + WHR, wa, side, 0.06);
    const m = new THREE.Mesh(sheetGeo(1.25, 5.8), sheetMat('blue')); m.position.copy(t.p); m.quaternion.copy(t.q); m.userData.p = t.p.clone(); WH.add(m); wh.roof.push(m);
  }
  wh.roof.sort((a, b) => a.position.x - b.position.x);
  {
    // shutter, sign, ridge, details (appear late in the intro)
    const sh = box(0.1, 3.7, 4.4, new THREE.MeshStandardMaterial({ map: shutterTex, roughness: 0.5, metalness: 0.4, envMapIntensity: 0.7 }), 6.14, 2.05, 0, WH); wh.late.push(sh);
    wh.late.push(box(0.16, 0.26, 4.8, mats.red, 6.16, 4.0, 0, WH), box(0.16, 3.8, 0.2, mats.red, 6.16, 2.1, 2.3, WH), box(0.16, 3.8, 0.2, mats.red, 6.16, 2.1, -2.3, WH));
    const board = box(0.08, 1.6, 4.3, mats.trim, 6.16, 5.15, 0, WH); wh.late.push(board);
    const lg = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 1.62), logoMat); lg.position.set(6.22, 5.15, 0); lg.rotation.y = Math.PI / 2; WH.add(lg); wh.late.push(lg);
    wh.late.push(box(12.7, 0.14, 0.5, mats.red, 0, WHH + WHR + 0.1, 0, WH));
    for (const z of [-3.6, 3.6]) wh.late.push(box(0.1, 0.9, 1.2, mats.glass, 6.13, 3.2, z, WH));
    for (const x of [-4.5, -1.5, 1.5, 4.5]) wh.late.push(box(1.6, 0.7, 0.1, mats.glass, x, 4.1, 5.13, WH));
  }
  // 3D model of the plant: 16 x 34 m as delivered, scaled so its eaves match the old 5.2 m plant;
  // the shutter (gable) end faces the road. Its parts are fed into the same build-up animation.
  const PLANT = { x: -31, z: -4.6, s: 0.66 };
  jobs.push(models.load('zs_plant').then(root => {
    for (const c of [...WH.children]) WH.remove(c);
    WH.rotation.y = 0; WH.position.set(PLANT.x, 0, PLANT.z); WH.scale.setScalar(PLANT.s);
    WH.add(prep(root)); WH.updateMatrixWorld(true);
    const kids = n => [...(root.getObjectByName(n)?.children ?? [])];
    wh.posts.length = wh.panels.length = wh.roof.length = wh.late.length = 0;
    for (const c of kids('plant_frame')) wh.posts.push(bottomPivot(c));
    for (const c of kids('plant_walls')) wh.panels.push(bottomPivot(c));
    for (const c of kids('plant_roof')) { c.userData.p = c.position.clone(); wh.roof.push(c); }
    wh.roof.sort((a, b) => a.position.z - b.position.z || a.position.x - b.position.x);
    wh.late.push(...kids('plant_details'), ...kids('plant_interior'));
  }).catch(e => console.warn('[zeeshine] plant model', e)));

  // stacked bundles in the yard (kept clear of the plant's footprint)
  const yard = [[-21.2, 6.6, 'ruby'], [-21.2, 3.9, 'jade'], [-41.5, 5.8, 'celes']].map(([x, z, k]) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.PI / 2; scene.add(g);
    box(1.9, 0.14, 4.1, mats.wood, 0, 0.07, 0, g);
    for (let j = 0; j < 9; j++) { const m = new THREE.Mesh(sheetGeo(1.8, 4.0), sheetMat(k)); m.position.y = 0.16 + j * 0.06; g.add(m); }
    return { g, k };
  });
  jobs.push(models.load('zs_bundle').then(root => {
    for (const y of yard) {
      y.g.clear();
      const o = prep(root.clone()); tint.roof(o, SC[y.k]); o.rotation.y = -Math.PI / 2; y.g.add(o);
    }
  }).catch(e => console.warn('[zeeshine] bundle model', e)));

  /* ---------- main house (the site) ---------- */
  const house = new THREE.Group(); scene.add(house);
  plane(15, 11, mats.lawn, 0, 0.015, 0.6);
  const HW = 8, HD = 6, HH = 3, HR = 2, HY = 0.3, ridgeY = HY + HH + HR, ha = Math.atan2(HR, HD / 2);
  box(8.7, 0.3, 6.7, mats.concrete, 0, 0.15, 0, house);
  box(HW, HH, 0.22, mats.plaster, 0, HY + HH / 2, HD / 2 - 0.11, house);
  box(HW, HH, 0.22, mats.plaster, 0, HY + HH / 2, -HD / 2 + 0.11, house);
  for (const s of [1, -1]) { const g = gable(HD, HH, HR, 0.22, mats.plaster); g.rotation.y = Math.PI / 2; g.position.set(s > 0 ? HW / 2 - 0.22 : -HW / 2, HY, 0); house.add(g); }
  win(house, -2.5, 1.95, HD / 2 + 0.02, 1.3, 1.1); win(house, 2.5, 1.95, HD / 2 + 0.02, 1.3, 1.1);
  win(house, -2.2, 1.95, -HD / 2 - 0.02, 1.2, 1.0, Math.PI); win(house, 2.2, 1.95, -HD / 2 - 0.02, 1.2, 1.0, Math.PI);
  win(house, HW / 2 + 0.02, 2.0, 0, 1.1, 1.0, Math.PI / 2); win(house, -HW / 2 - 0.02, 2.0, 0, 1.1, 1.0, -Math.PI / 2);
  box(1.3, 2.3, 0.12, mats.trim, 0, HY + 1.15, HD / 2 + 0.02, house); box(1.05, 2.15, 0.14, mats.red, 0, HY + 1.08, HD / 2 + 0.04, house);
  box(2.2, 0.15, 1.0, mats.concrete, 0, 0.08, HD / 2 + 0.6, house);
  for (const s of [0.25, 1.15, 2.05, 2.95, 3.55]) for (const side of [1, -1]) {
    const t = roofT(0, s, ridgeY, ha, side, -0.05); const m = new THREE.Mesh(new THREE.BoxGeometry(HW + 0.7, 0.1, 0.14), mats.wood); m.position.copy(t.p); m.quaternion.copy(t.q); house.add(m);
  }
  for (const x of [-HW / 2 - 0.05, -1.35, 1.35, HW / 2 + 0.05]) for (const side of [1, -1]) {
    const t = roofT(x, 1.85, ridgeY, ha, side, -0.15); const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 3.9), mats.wood); m.position.copy(t.p); m.quaternion.copy(t.q); house.add(m);
  }
  let ridgeCap = box(HW + 0.9, 0.12, 0.5, mats.ridge, 0, ridgeY + 0.13, 0, house); ridgeCap.visible = false;
  // roof targets: 5 sheets per slope (the 3D house model's roof_slot_01…10 sit on exactly these spots)
  const roofTargets = [];
  for (const side of [1, -1]) for (let k = 0; k < 5; k++) roofTargets.push(roofT((k - 2) * 1.72, 1.9, ridgeY, ha, side, 0.09 + (k % 2) * 0.016));
  jobs.push(models.load('zs_house_main').then(root => {
    house.clear(); house.add(prep(root));
    const rc = root.getObjectByName('ridge_cap');
    if (rc) { rc.material = mats.ridge; ridgeCap = rc; rc.visible = false; }
  }).catch(e => console.warn('[zeeshine] main house model', e)));

  /* ---------- town ---------- */
  function townHouse(x, z, ry, w, d, h, rise, col, wall = mats.plaster) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
    const a = Math.atan2(rise, d / 2), sl = Math.hypot(rise, d / 2), y0 = 0.25, ry2 = y0 + h + rise;
    box(w + 0.5, y0, d + 0.5, mats.concrete, 0, y0 / 2, 0, g);
    box(w, h, d - 0.02, wall, 0, y0 + h / 2, 0, g);
    for (const s of [1, -1]) { const gb = gable(d, 0.001, rise, 0.2, wall); gb.rotation.y = Math.PI / 2; gb.position.set(s > 0 ? w / 2 - 0.2 : -w / 2, y0 + h, 0); g.add(gb); }
    for (const side of [1, -1]) {
      const t = roofT(0, sl / 2 + 0.12, ry2, a, side, 0.05);
      const m = new THREE.Mesh(sheetGeo(+(w + 0.7).toFixed(1), +(sl + 0.45).toFixed(1)), sheetMat(col)); m.position.copy(t.p); m.quaternion.copy(t.q); g.add(m);
    }
    box(w + 0.7, 0.1, 0.4, mats.trim, 0, ry2 + 0.1, 0, g);
    const nw = Math.max(1, Math.floor(w / 3));
    for (let i = 0; i < nw; i++) { const xx = ((i + 0.5) * w) / nw - w / 2; if (Math.abs(xx) < 0.9) continue; win(g, xx, y0 + h * 0.58, d / 2 + 0.02, 1.0, 0.9); }
    box(0.95, 1.9, 0.12, [mats.red, mats.blue, mats.wood][Math.floor(rnd() * 3)], 0, y0 + 0.95, d / 2 + 0.02, g);
    return g;
  }
  const TOWN = [
    [-13, -4, 0.05, 6, 5, 2.6, 1.6, 'jade'], [-15, -17, -0.1, 7, 5.5, 2.8, 1.8, 'celes'], [-2, -15, 0.12, 6.5, 5, 2.6, 1.7, 'pearl'],
    [0, -28, 0, 8, 6, 2.8, 1.9, 'ruby'], [-25, -21, 0.08, 9, 7, 3.4, 1.6, 'jade'], [-44, -10, -0.05, 7, 5.5, 2.7, 1.8, 'ruby'],
    [22, -7, -0.1, 7, 5.5, 2.8, 1.8, 'celes'], [31, -19, 0.1, 6.5, 5.2, 2.6, 1.7, 'ruby'], [38, -3, 0, 6, 5, 2.5, 1.6, 'pearl'],
    [-38, -33, 0.1, 8, 6, 2.8, 2, 'celes'], [14, -37, -0.15, 7, 5.5, 2.7, 1.8, 'jade'], [-13, -39, 0, 7, 5, 2.6, 1.7, 'ruby'],
    [28, 4, -0.05, 6.5, 5, 2.6, 1.7, 'jade'], [-50, 3, 0.05, 6, 5, 2.5, 1.6, 'pearl'], [-11, 25, Math.PI, 7, 5.5, 2.7, 1.8, 'ruby'],
    [7, 26, Math.PI + 0.08, 6.5, 5, 2.6, 1.7, 'celes'], [23, 25, Math.PI - 0.06, 7, 5.5, 2.7, 1.8, 'jade'], [-29, 26, Math.PI, 8, 6, 2.8, 1.9, 'pearl'],
    [45, -30, 0.2, 9, 7, 3.4, 1.6, 'celes'], [-56, -24, -0.1, 7, 5.5, 2.6, 1.7, 'ruby'],
  ];
  const walls = [mats.plaster, mats.plaster2, mats.plaster3];
  const townGroups = TOWN.map((t, i) => townHouse(...t, walls[i % 3]));
  // 3D house models: 6 designs spread around the town, roof tinted per house, scaled to the old plot sizes
  const HOUSE_VARIANTS = ['a', 'b', 'c', 'd', 'e', 'f'];
  const HOUSE_ORDER = [0, 1, 4, 2, 3, 5, 1, 0, 2, 3, 4, 0, 5, 2, 1, 3, 0, 4, 2, 1];
  jobs.push(Promise.all(HOUSE_VARIANTS.map(v => models.load('zs_house_' + v))).then(vars => {
    const sizes = vars.map(sizeOf);
    TOWN.forEach(([x, z, ry, w, d, , , col], i) => {
      const vi = HOUSE_ORDER[i % HOUSE_ORDER.length], sz = sizes[vi];
      const s = clamp(Math.min((w + 1.6) / sz.x, (d + 2.2) / sz.z), 0.62, 1);
      const o = prep(vars[vi].clone()); tint.roof(o, SC[col]);
      o.position.set(x, 0, z); o.rotation.y = ry; o.scale.setScalar(s);
      scene.remove(townGroups[i]); scene.add(o); townGroups[i] = o;
    });
  }).catch(e => console.warn('[zeeshine] house models', e)));
  /* ---------- trees (realistic, instanced) ---------- */
  const treeSpots = [[-6, 4.5], [6, -4], [-7, -6], [-19, 2], [-20, -10], [-8, -22], [6, -21], [16, -14], [26, -12], [34, -10], [20, 3], [33, 9], [-40, 6], [-44, -2],
   [-39, -19], [-30, -29], [-20, -31], [-4, -35], [7, -31], [22, -30], [40, -14], [-2, 23], [30, 21], [-44, 24], [-52, -14], [48, -8],
   [-24, -40], [4, -44], [26, -42], [-46, -40], [-62, -30], [58, -20], [-60, 12], [52, 14], [-30, -48], [36, -50], [10, -55], [-12, -52]]
    .map(([x, z]) => ({ x, z, s: R(0.85, 1.3) }));
  // shrubs along the house fronts and the site lawn
  const bushSpots = [[-3, 6.5], [5.5, 5.8], [-4.6, 4.2], [4.4, 4.0], [-11, -0.6], [-15.5, -13.8], [1.5, -12], [24.5, -3.8], [29.5, 7.2], [-23, -16.8]]
    .map(([x, z]) => ({ x, z, s: R(0.9, 1.4), bush: true }));
  // 3D tree models (broad-leaf + palm + bush), instanced: one draw call per part for the whole town.
  // If they can't load, fall back to the generated trees.
  const treeRot = treeSpots.map(() => R(0, Math.PI * 2)), bushRot = bushSpots.map(() => R(0, Math.PI * 2));
  jobs.push(Promise.all(['zs_tree_a', 'zs_tree_b', 'zs_bush'].map(n => models.load(n))).then(([ta, tb, bu]) => {
    const mtx = (x, z, ry, s) => new THREE.Matrix4().compose(V(x, 0, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), ry), V(s, s, s));
    const broad = [], palm = [];
    treeSpots.forEach((t, i) => (i % 3 === 1 ? palm : broad).push(mtx(t.x, t.z, treeRot[i], t.s * (i % 3 === 1 ? 0.8 : 0.72))));
    scene.add(instanceModel(ta, broad), instanceModel(tb, palm),
      instanceModel(bu, bushSpots.map((b, i) => mtx(b.x, b.z, bushRot[i], b.s * 0.85))));
  }).catch(e => {
    console.warn('[zeeshine] tree models, using generated trees', e);
    scene.add(buildForest([...treeSpots, ...bushSpots], S, Q, rnd));
  }));

  // street furniture from the props model: lamps along the road, power poles, a forklift in the plant yard,
  // a car and a scooter parked in the town
  jobs.push(models.load('zs_props').then(root => {
    const put = (name, x, z, ry = 0) => { const o = extract(root, name); if (!o) return; prep(o); o.position.set(x, 0, z); o.rotation.y = ry; scene.add(o); };
    for (const x of [-56, -30, -4, 22, 48]) put('street_lamp', x, 8.6, Math.PI);
    for (const x of [-64, 34, 62]) put('electric_pole', x, 17.7);
    put('forklift', -23.6, 1.2, 0.5);
    put('car', 17.6, -2.6, 0.12);
    put('scooter', 2.4, 5.6, -0.4);
  }).catch(e => console.warn('[zeeshine] props model', e)));

  /* ---------- the truck ---------- */
  const { truck, wheels, doors, redDeco, cargo } = buildTruck({ logoMat, sheetGeo, sheetMat, aniso, physical: Q.physical, woodMat: mats.wood });
  scene.add(truck);
  let wheelR = 0.5;

  function setTruck(curve, u, dist) {
    const p = curve.getPointAt(u), t = curve.getTangentAt(u);
    truck.position.copy(p); truck.rotation.y = Math.atan2(-t.z, t.x);
    for (const w of wheels) w.rotation.z = -dist / wheelR;
  }

  /* ---------- red bundle in world space ---------- */
  const screwGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.04, 6);
  const bundle = redDeco.map((d, j) => {
    const m = new THREE.Mesh(sheetGeo(1.8, 4.0), sheetMat('ruby')); m.visible = false; scene.add(m);
    const screws = [];
    for (const sx of [0, 2, 4]) for (const sz of [-1.5, 0, 1.5]) {
      const sc = new THREE.Mesh(screwGeo, mats.screw); sc.position.set(-0.9 + sx * 0.3 + 0.024, 0.07, sz); sc.scale.setScalar(0.001); m.add(sc); screws.push(sc);
    }
    return { m, A: V(), q: new THREE.Quaternion(), j, screws };
  });
  // where each red sheet starts: its spot inside the parked truck
  function bundleStart() {
    setTruck(arrive, 1, 0); truck.updateMatrixWorld(true);
    for (const b of bundle) { redDeco[b.j].getWorldPosition(b.A); redDeco[b.j].getWorldQuaternion(b.q); }
  }
  bundleStart();
  const pallet = box(2.0, 0.14, 4.2, mats.wood, 0, 0, 0); pallet.visible = false;

  // 3D truck model (lighter version on low-end phones). It takes over the code truck's cargo load,
  // and its named doors / wheels drive the same animations.
  jobs.push(models.load(Q === TIERS.low ? 'zs_truck_lod1' : 'zs_truck').then(root => {
    for (const c of [...truck.children]) if (c !== cargo) truck.remove(c);
    truck.add(prep(root));
    const ws = ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR', 'wheel_RL2', 'wheel_RR2'].map(n => root.getObjectByName(n)).filter(Boolean);
    const ds = [['door_L', 1], ['door_R', -1]].map(([n, side]) => { const d = root.getObjectByName(n); if (d) d.userData.side = side; return d; }).filter(Boolean);
    wheels.length = 0; wheels.push(...ws);
    doors.length = 0; doors.push(...ds);
    wheelR = 0.54;
    // the delivered container is closed off by a panel right behind the rear doors: cut it out and
    // add a container interior, so the open doors show the load and the bundle can slide out
    const isDoor = o => { for (let p = o; p; p = p.parent) if (p.name === 'door_L' || p.name === 'door_R') return true; return false; };
    // (the white back panel, plus chrome lock rods that are built into the body rather than the doors)
    const only = name => o => isDoor(o) || o.material.name !== name;
    cutOpening(root, new THREE.Box3(V(-4.8, 1.2, -1.25), V(-4.3, 4.05, 1.25)), 0.7, only('WEB_WhitePanel'));
    cutOpening(root, new THREE.Box3(V(-4.8, 1.5, -1.12), V(-4.3, 3.75, 1.12)), 0.0, only('TRK_Chrome'));
    const inner = new THREE.Mesh(new THREE.BoxGeometry(6.0, 2.58, 2.34), new THREE.MeshStandardMaterial({ color: '#b9c0c8', roughness: 0.85, side: THREE.BackSide }));
    inner.position.set(-1.62, 1.36 + 1.29, 0); inner.receiveShadow = true;
    truck.add(inner);
    // the model's container floor is 0.1 m higher and its rear doors 0.42 m further back than the code truck's
    cargo.position.set(-0.42, 0.1, 0);
    bundleStart();
  }).catch(e => console.warn('[zeeshine] truck model', e)));

  // product sheet model: replaces the code-built sheet in the truck load and the sheets that fly onto the roof
  jobs.push(models.load('zs_sheet').then(root => {
    root.updateMatrixWorld(true);
    let paint = null; root.traverse(o => { if (o.isMesh && o.material.name === 'sheet_paint') paint = o; });
    if (!paint) return;
    const g = paint.geometry.clone().applyMatrix4(paint.matrixWorld);
    g.computeBoundingBox(); const bb = g.boundingBox, c = bb.getCenter(V());
    g.translate(-c.x, -bb.min.y, -c.z).scale(1.8 / (bb.max.x - bb.min.x), 1.6, 4.0 / (bb.max.z - bb.min.z));
    const old = sheetGeo(1.8, 4.0), byMat = new Map(Object.entries(sheetMats).map(([k, m]) => [m, k]));
    const matFor = k => { const m = tint(paint.material, SC[k]); m.side = THREE.DoubleSide; return m; };
    scene.traverse(o => { if (o.isMesh && o.geometry === old && byMat.has(o.material)) { o.geometry = g; o.material = matFor(byMat.get(o.material)); } });
  }).catch(e => console.warn('[zeeshine] sheet model', e)));

  /* ---------- clouds, rain ---------- */
  const puff = canvasTex(128, 128, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
  const whiteClouds = [], stormClouds = [];
  const cloudMat = new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, fog: false, opacity: 0, color: 0xffffff });
  const stormMat = new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, fog: false, opacity: 0, color: 0x7a8597 });
  seed = 99;
  for (let c = 0; c < Q.clouds; c++) {
    const cx = c < 8 ? R(-20, 30) : R(-220, 220), cz = c < 8 ? R(10, 70) : R(-320, 60), cy = R(35, 43);
    for (let k = 0; k < 6; k++) {
      const s = new THREE.Sprite(cloudMat); const sz = R(16, 34); s.scale.set(sz * 1.5, sz, 1);
      s.position.set(cx + R(-14, 14), cy + R(-3, 3), cz + R(-10, 10)); s.visible = false; scene.add(s); whiteClouds.push(s);
    }
  }
  for (let c = 0; c < Q.storm; c++) {
    const s = new THREE.Sprite(stormMat); const sz = R(30, 60); s.scale.set(sz * 1.7, sz, 1);
    s.position.set(R(-110, 110), R(24, 34), R(-120, -25)); s.visible = false; scene.add(s); stormClouds.push(s);
  }
  const RN = Q.rain, rainPos = new Float32Array(RN * 6), rainBase = new Float32Array(RN * 4);
  for (let i = 0; i < RN; i++) rainBase.set([R(-75, 65), R(0, 42), R(-65, 55), R(0.8, 1.3)], i * 4);
  const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xc4ccd8, transparent: true, opacity: 0, fog: false }));
  rain.frustumCulled = false; rain.visible = false; scene.add(rain);

  /* ---------- real-world texture scale + shadows ---------- */
  const tileM = new Map([[mats.ground, 7], [mats.lawn, 4], [mats.drive, 3], [mats.concrete, 3], [mats.plaster, 2.4], [mats.plaster2, 2.4], [mats.plaster3, 2.4]]);
  scene.traverse(o => {
    if (o.isMesh && !o.isInstancedMesh && tileM.has(o.material)) worldUV(o.geometry, tileM.get(o.material));
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
  sky.castShadow = sky.receiveShadow = false;

  /* ---------- camera rig ---------- */
  const cA = { p: V(), l: V() }, cB = { p: V(), l: V() }, cam = { p: V(), l: V() };
  let portrait = false;
  const heroCam = o => { o.p.set(-9, 8.8, 31); o.l.set(-36.5, 3.6, 3); if (portrait) { o.p.set(-14, 15, 44); o.l.set(-30, 1.5, 2); } };
  const followCam = o => { const t = truck.position; o.p.set(t.x + 4, 5.2, t.z + 15.5); o.l.set(t.x + 1.5, 1.6, t.z); };
  const rearCam = o => { o.p.set(17.5, 5.6, 18.5); o.l.set(8.6, 2.0, 4.5); };
  const L0 = V(1, 3.3, 1.2);
  const orbitCam = (o, th, h) => { o.l.copy(L0); o.p.set(L0.x + Math.sin(th) * 17, L0.y + h, L0.z + Math.cos(th) * 17); };
  const townCam = o => { o.p.set(8, 27, 62); o.l.set(-4, 1.5, -8); };
  const riseCam = (o, e) => { o.p.set(lerp(8, 6, e), lerp(27, 78, e), lerp(62, 40, e)); o.l.set(-4, lerp(1.5, 64, e), lerp(-8, -110, e)); };
  const mix = (a, b, t, o) => { o.p.lerpVectors(a.p, b.p, t); o.l.lerpVectors(a.l, b.l, t); };
  const orbitTh = p => lerp(0.78, -0.62, ease(seg(p, 0.56, 0.76)));
  const orbitH = p => lerp(4.2, 7.4, seg(p, 0.56, 0.76));
  function camAt(p) {
    if (p < 0.1) heroCam(cam);
    else if (p < 0.25) { heroCam(cA); followCam(cB); mix(cA, cB, ease(seg(p, 0.1, 0.155)), cam); }
    else if (p < 0.31) { followCam(cA); rearCam(cB); mix(cA, cB, ease(seg(p, 0.25, 0.31)), cam); }
    else if (p < 0.56) rearCam(cam);
    else if (p < 0.76) { rearCam(cA); orbitCam(cB, orbitTh(p), orbitH(p)); mix(cA, cB, ease(seg(p, 0.56, 0.615)), cam); }
    else if (p < 0.92) { orbitCam(cA, orbitTh(0.76), orbitH(0.76)); townCam(cB); mix(cA, cB, ease(seg(p, 0.76, 0.845)), cam); }
    else riseCam(cam, ease(seg(p, 0.92, 1)));
    // portrait phones: pull the camera back so the subject fits the narrow frame
    if (portrait && p >= 0.1) cam.p.sub(cam.l).multiplyScalar(p > 0.92 ? 1.1 : 1.4).add(cam.l);
    // development only: ?zscam=px,py,pz,lx,ly,lz overrides the camera (for close-up checks)
    if (DEBUG_CAM) { cam.p.set(DEBUG_CAM[0], DEBUG_CAM[1], DEBUG_CAM[2]); cam.l.set(DEBUG_CAM[3], DEBUG_CAM[4], DEBUG_CAM[5]); }
    camera.position.copy(cam.p); camera.lookAt(cam.l);
  }

  /* ---------- colours of the day ---------- */
  const C = h => new THREE.Color(h);
  const topBase = C('#dbe5f0'), botBase = C('#f1f4f8'), topStorm = C('#6f7c8f'), botStorm = C('#a3adba'), topSky = C('#5a9be2'), botSky = C('#d9eafb');
  const cTop = new THREE.Color(), cBot = new THREE.Color();

  /* ---------- overlays (DOM) ---------- */
  const heroOv = $('[data-hero]');
  const ovs = $$('.ov[data-in]').map(el => ({ el, a: +el.dataset.in, b: +el.dataset.out, last: -1 }));
  const railN = $('#railN'), railT = $('#railT'), railBar = $('#railBar');
  const chapters = [[0, '00', 'The plant'], [0.1, '01', 'On the road'], [0.31, '02', 'Unloading'], [0.555, '03', 'Installing'], [0.765, '04', 'Neighbourhood'], [0.84, '05', 'Monsoon'], [0.925, '06', 'Above the clouds']];
  let lastCh = -1, lastHero = -1;
  function setOv(el, o) {
    el.style.opacity = o; el.style.visibility = o > 0.01 ? 'visible' : 'hidden';
    el.style.transform = `translate3d(0,${(1 - o) * 18}px,0)`;
  }

  /* ---------- update ---------- */
  let introT = RM ? 1 : 0;
  // the plant assembles once the brand loader lifts, so visitors actually see it
  let introStart = window.__zsLoaderOut ? performance.now() : null;
  const onLoaderOut = () => { introStart ??= performance.now(); dirty = true; };
  addEventListener('zs:loader-out', onLoaderOut);
  function update(p, t) {
    // intro: the plant assembles
    const I = introT;
    // each stage is spread over a fixed window, however many parts the plant has
    const at = (arr, i, start, span) => start + (arr.length > 1 ? (i / (arr.length - 1)) * span : 0);
    wh.posts.forEach((m, i, a) => { const t0 = at(a, i, 0, 0.23); const s = eOut(seg(I, t0, t0 + 0.2)); m.visible = s > 0; m.scale.y = Math.max(0.001, s); });
    wh.panels.forEach((m, i, a) => { const t0 = at(a, i, 0.2, 0.2); const s = eOut(seg(I, t0, t0 + 0.16)); m.visible = s > 0; m.scale.y = Math.max(0.001, s); });
    wh.roof.forEach((m, i, a) => { const t0 = at(a, i, 0.52, 0.27); const s = seg(I, t0, t0 + 0.15); m.visible = s > 0; m.position.y = m.userData.p.y + (1 - eOut(s)) * 7; });
    wh.late.forEach(m => { const s = eOut(seg(I, 0.84, 0.97)); m.visible = s > 0; m.scale.setScalar(Math.max(0.001, s)); });

    // truck
    truck.visible = p < 0.62;
    if (p < 0.52) { const u = sine(seg(p, 0.1, 0.31)); setTruck(arrive, u, u * LA); }
    else { const u = eIn(seg(p, 0.52, 0.61)); setTruck(depart, Math.min(u, 1), LA + u * LD); }
    const open = ease(seg(p, 0.31, 0.37)) * (1 - ease(seg(p, 0.49, 0.525)));
    for (const d of doors) d.rotation.y = d.userData.side * open * Math.PI * 1.5;

    // bundle: slide out, lower, then fly to the roof
    const out = p >= 0.38;
    redDeco.forEach(m => (m.visible = !out));
    pallet.visible = out;
    const s1 = ease(seg(p, 0.38, 0.43)), s2 = ease(seg(p, 0.43, 0.48));
    for (const b of bundle) {
      b.m.visible = out;
      if (!out) continue;
      const base = b.A.clone(); base.z += 4.4 * s1; base.y = lerp(b.A.y, 0.2 + b.j * 0.06, s2);
      const i = 9 - b.j, f0 = 0.58 + i * 0.0165, f = seg(p, f0, f0 + 0.03), ef = ease(f), T = roofTargets[i];
      b.m.position.lerpVectors(base, T.p, ef); b.m.position.y += Math.sin(Math.PI * f) * 2.8;
      b.m.quaternion.slerpQuaternions(b.q, T.q, ef);
      const sc = eOut(seg(p, f0 + 0.03, f0 + 0.042));
      for (const s of b.screws) s.scale.setScalar(Math.max(0.001, sc));
    }
    { const b0 = bundle[0]; pallet.position.set(b0.A.x, lerp(b0.A.y, 0.2, s2) - 0.12, b0.A.z + 4.4 * s1); }
    const rc = eOut(seg(p, 0.755, 0.775)); ridgeCap.visible = rc > 0; ridgeCap.scale.x = Math.max(0.001, rc);

    // camera
    camAt(p);
    sky.position.copy(camera.position);

    // weather: storm, rain, lightning, clear sky above the clouds
    const storm = seg(p, 0.815, 0.86) * (1 - seg(p, 0.905, 0.94));
    const skyP = seg(p, 0.915, 0.975);
    cTop.copy(topBase).lerp(topStorm, storm).lerp(topSky, skyP);
    cBot.copy(botBase).lerp(botStorm, storm).lerp(botSky, skyP);
    skyU.top.value.copy(cTop); skyU.bot.value.copy(cBot); scene.fog.color.copy(cBot);
    skyU.hdrMix.value = skyReady ? 1 - storm : 0;
    scene.environmentIntensity = 0.9 * (1 - 0.55 * storm);
    scene.fog.near = lerp(lerp(80, 22, storm), 70, skyP); scene.fog.far = lerp(lerp(280, 150, storm), 330, skyP);
    const flash = storm > 0.55 && !RM ? Math.max(0, Math.sin(t * 2.3) * Math.sin(t * 5.7 + 0.6) * Math.sin(t * 0.83) - 0.5) * 5 : 0;
    sun.intensity = 2.8 * (1 - 0.8 * storm) + flash * 0.5;
    hemi.intensity = 0.55 * (1 + 0.4 * storm) + flash * 2.2;
    stormMat.opacity = storm * 0.92; stormClouds.forEach(s => (s.visible = storm > 0));
    rain.visible = storm > 0; rain.material.opacity = storm * 0.75;
    if (storm > 0) {
      for (let i = 0; i < RN; i++) {
        const k = i * 4, x = rainBase[k], y = rainBase[k + 1], z = rainBase[k + 2], sp = rainBase[k + 3];
        const yy = (((y - t * 30 * sp) % 42) + 42) % 42, xx = x - yy * 0.12, o = i * 6;
        rainPos[o] = xx; rainPos[o + 1] = yy; rainPos[o + 2] = z; rainPos[o + 3] = xx + 0.14; rainPos[o + 4] = yy + 1.2; rainPos[o + 5] = z;
      }
      rainGeo.attributes.position.needsUpdate = true;
    }
    const cl = seg(p, 0.875, 0.93) * (1 - seg(p, 0.995, 1.2));
    cloudMat.opacity = cl * 0.97; whiteClouds.forEach(s => (s.visible = cl > 0));

    // overlays (only touch the DOM when a value actually changes)
    const h = +(1 - seg(p, 0.035, 0.085)).toFixed(3);
    if (h !== lastHero) { lastHero = h; setOv(heroOv, h); heroOv.style.pointerEvents = h > 0.5 ? 'auto' : 'none'; }
    for (const o of ovs) {
      const v = +(seg(p, o.a, o.a + 0.014) * (1 - seg(p, o.b - 0.014, o.b))).toFixed(3);
      if (v !== o.last) { o.last = v; setOv(o.el, v); }
    }
    let ch = 0; chapters.forEach((c, i) => { if (p >= c[0]) ch = i; });
    if (ch !== lastCh) { lastCh = ch; railN.textContent = chapters[ch][1]; railT.textContent = chapters[ch][2]; }
    railBar.style.transform = `scaleX(${p.toFixed(4)})`;

    return storm > 0; // animated weather needs continuous frames
  }

  // all model swaps done (or failed and kept their placeholders): new meshes need shadows like the rest
  Promise.allSettled(jobs).then(() => {
    if (disposed) return;
    models.dispose();
    modelsSettled = true; dirty = true;
  });

  /* ---------- size & loop ---------- */
  let lastW = 0, lastH = 0;
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    // mobile browsers fire resize when the URL bar shows/hides; the stage uses lvh so its size is stable
    if (w === lastW && Math.abs(h - lastH) < 2) return;
    lastW = w; lastH = h;
    renderer.setSize(w, h, false); camera.aspect = w / h; portrait = camera.aspect < 1;
    camera.fov = portrait ? 55 : 38; camera.updateProjectionMatrix();
    dirty = true;
  }
  addEventListener('resize', resize); resize();


  const bootT = performance.now();
  let pS = 0, last = performance.now(), t0 = null, first = true, raf = 0, animating = true, inView = true, pageVisible = !document.hidden;
  const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; if (inView) dirty = true; }, { rootMargin: '100px 0px' });
  io.observe(story);
  const onVis = () => { pageVisible = !document.hidden; last = performance.now(); };
  document.addEventListener('visibilitychange', onVis);

  // dynamic resolution: if back-to-back frames keep coming slower than ~38 fps, drop the
  // pixel ratio a step (never below 1.25x) so scrolling stays smooth on weaker phones
  let prevRender = 0, slow = 0;
  function adaptResolution(now) {
    const gap = now - prevRender; prevRender = now;
    if (now - t0 < 2500 || gap > 120 || dpr <= minDpr) return; // skip warm-up and idle gaps
    slow = gap > 26 ? slow + 1 : Math.max(0, slow - 2);
    if (slow < 40) return;
    slow = 0; dpr = Math.max(minDpr, dpr - 0.25);
    renderer.setPixelRatio(dpr); renderer.setSize(lastW, lastH, false); dirty = true;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if ((!inView || !pageVisible) && !first) return;
    // keep the loader up until textures, HDR sky and 3D models are in (max 8 s), so the scene never pops in half-built
    if (DEBUG_P !== null) document.documentElement.dataset.zsDebug = `assets=${assetsReady} models=${modelsSettled} first=${first} zsReady=${window.__zsReady} out=${window.__zsLoaderOut} t=${Math.round(now - bootT)}`;
    if (first && (!assetsReady || !modelsSettled) && now - bootT < 8000) { last = now; return; }
    if (t0 === null) t0 = now;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const r = story.getBoundingClientRect();
    const target = DEBUG_P !== null ? clamp(+DEBUG_P) : clamp(-r.top / (r.height - innerHeight));
    const moving = Math.abs(target - pS) > 1e-5;
    pS += (target - pS) * (1 - Math.exp(-dt * 7));
    if (Math.abs(target - pS) < 1e-5) pS = target;
    if (DEBUG_P !== null) pS = target;
    if (!RM) introT = introStart === null ? 0 : clamp((now - introStart - 150) / 3400);
    // render on demand: skip GPU work when nothing changes (big battery win on phones)
    if (!first && !moving && !animating && !dirty && (introT >= 1 || introStart === null)) return;
    animating = update(pS, now / 1000);
    renderer.render(scene, camera);
    adaptResolution(now);
    dirty = false;
    if (first) { first = false; onReady?.(); }
  }
  raf = requestAnimationFrame(frame);

  return function dispose() {
    cancelAnimationFrame(raf);
    removeEventListener('resize', resize);
    removeEventListener('zs:loader-out', onLoaderOut);
    document.removeEventListener('visibilitychange', onVis);
    io.disconnect();
    scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.map?.dispose(); m.dispose(); });
    });
    disposed = true;
    envRT.dispose(); pmrem.dispose(); skyU.hdr.value?.dispose();
    Object.values(S).forEach(v => v && typeof v === 'object' && Object.values(v).forEach(t => t?.isTexture ? t.dispose() : t && Object.values(t).forEach(u => u?.isTexture && u.dispose())));
    renderer.dispose();
  };
}
