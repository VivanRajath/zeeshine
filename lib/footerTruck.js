// Footer brand moment: a long Zeeshine truck drives slowly in from the left along a straight road,
// slows down and parks in the middle of the footer, showing the logo on its side.
// It renders only while moving (and on resize), so a parked truck costs nothing.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createModelLoader } from './scene/models';

const WHEELS = ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR', 'wheel_RL2', 'wheel_RR2'];
const WHEEL_R = 0.54;
const EXTRA_LENGTH = 4.2; // metres added to the container (10.2 m truck -> about 14.4 m)
const LOGO_SCALE = 1.3;   // the side logo, enlarged to suit the longer container
const TILT = THREE.MathUtils.degToRad(7); // camera looks down slightly, so the road and roof read in 3D
// steady cruise for the first 60% of the time, then even braking to a stop (distance 0 -> 1)
const cruiseThenBrake = t => (t <= 0.6 ? 1.25 * t : 0.75 + 1.25 * (t - 0.6) - (1.25 * (t - 0.6) ** 2) / 0.8);

/**
 * Make the container longer without distorting the branding: the model is cut at two plain
 * stretches of panel (just behind the cab, and behind the side logo). Everything behind a cut
 * slides back; only the triangles that bridge a cut (plain panels, rails, trims) get longer.
 */
function lengthen(root, D) {
  const CUT_FRONT = 1.3, CUT_REAR = -3.2; // model x: the side logo sits between these
  const shift = x => (x >= CUT_FRONT ? 0 : x >= CUT_REAR ? -D / 2 : -D);
  const body = root.getObjectByName('body');
  if (!body) return;
  const meshes = []; body.traverse(o => o.isMesh && meshes.push(o));
  for (const m of meshes) {
    const g = m.geometry = m.geometry.clone(), pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + shift(pos.getX(i)));
    // the side logo decal: enlarge it around its own centre so it fills the longer panel
    if ((Array.isArray(m.material) ? m.material[0] : m.material).name === 'truck_branding') {
      g.computeBoundingBox();
      const c = g.boundingBox.getCenter(new THREE.Vector3());
      for (let i = 0; i < pos.count; i++) {
        pos.setX(i, c.x + (pos.getX(i) - c.x) * LOGO_SCALE);
        pos.setY(i, c.y + (pos.getY(i) - c.y) * LOGO_SCALE);
      }
    }
    pos.needsUpdate = true; g.computeBoundingBox(); g.computeBoundingSphere();
  }
  // moving parts keep their shape and just slide back (the rear axles stay together as a tandem)
  for (const n of ['wheel_RL', 'wheel_RR', 'wheel_RL2', 'wheel_RR2']) { const o = root.getObjectByName(n); if (o) o.position.x -= D / 2; }
  for (const n of ['door_L', 'door_R', 'headlights', 'taillights']) { const o = root.getObjectByName(n); if (o) o.position.x -= D; }
}

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas  full-width canvas over the strip
 * @param {HTMLElement} o.strip         the footer strip (sizes the canvas)
 * @returns {Promise<{ driveIn: (ms?: number) => Promise<void>, park: () => void, dispose: () => void }>}
 */
export async function initFooterTruck({ canvas, strip }) {
  const loader = createModelLoader(new THREE.LoadingManager());
  let root;
  // same file as the story's truck, so it usually comes straight from the browser cache
  try { root = await loader.load('zs_truck'); } finally { loader.dispose(); }

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping ?? THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.9;
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(-6, 10, 8);
  scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x8a8f96, 0.6));

  lengthen(root, EXTRA_LENGTH);
  const wheels = WHEELS.map(n => root.getObjectByName(n)).filter(Boolean);
  // centre the truck on its own footprint, so "parked in the middle" means the whole truck is centred
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  root.position.x = -(box.min.x + box.max.x) / 2;
  const truck = new THREE.Group();
  truck.add(root);
  scene.add(truck);

  // soft contact shadow under the truck
  const sc = document.createElement('canvas'); sc.width = 256; sc.height = 64;
  const g = sc.getContext('2d'), grd = g.createRadialGradient(128, 32, 6, 128, 32, 124);
  grd.addColorStop(0, 'rgba(10,26,51,.5)'); grd.addColorStop(1, 'rgba(10,26,51,0)');
  g.setTransform(1, 0, 0, 0.5, 0, 16); g.fillStyle = grd; g.fillRect(0, -32, 256, 128);
  const shadowTex = new THREE.CanvasTexture(sc);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(size.x * 1.12, size.z * 1.6), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.01;
  truck.add(shadow);

  // orthographic camera: a true side view, so the truck travels in a dead-straight line
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  let W = 1, H = 1, viewW = 1;
  function layout() {
    W = strip.clientWidth; H = strip.clientHeight;
    renderer.setSize(W, H, false);
    const aspect = W / H;
    // truck height ~80% of the strip, but never wider than ~94% of the screen (phones)
    const viewH = Math.max((size.y * Math.cos(TILT) + size.z * Math.sin(TILT)) / 0.8, size.x / 0.94 / aspect);
    viewW = viewH * aspect;
    camera.left = -viewW / 2; camera.right = viewW / 2; camera.top = viewH / 2; camera.bottom = -viewH / 2;
    // wheels stand on the strip's road line (7px above its bottom edge)
    const groundOffset = viewH / 2 - viewH * (7 / H);
    const target = new THREE.Vector3(0, groundOffset / Math.cos(TILT), 0);
    camera.position.set(0, target.y + Math.sin(TILT) * 60, Math.cos(TILT) * 60);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }
  layout();

  let x = 0, raf = 0;
  const startX = () => -viewW / 2 - size.x * 0.6; // fully off-screen on the left
  function place(px) {
    x = px; truck.position.x = px;
    for (const w of wheels) w.rotation.z = -(px - startX()) / WHEEL_R;
    renderer.render(scene, camera);
  }
  const onResize = () => { if (raf) return; layout(); place(x); };
  addEventListener('resize', onResize);

  /** Drive in slowly from the left and roll to a stop in the middle. */
  function driveIn(ms = 6500) {
    return new Promise(resolve => {
      const from = startX(), t0 = performance.now();
      const step = now => {
        const t = Math.min(1, (now - t0) / ms);
        place(from * (1 - cruiseThenBrake(t)));
        if (t < 1) raf = requestAnimationFrame(step);
        else { raf = 0; resolve(); }
      };
      raf = requestAnimationFrame(step);
    });
  }
  /** Show the truck already parked (reduced motion). */
  const park = () => place(0);
  place(startX());

  function dispose() {
    cancelAnimationFrame(raf);
    removeEventListener('resize', onResize);
    scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
        for (const k in m) if (m[k]?.isTexture) m[k].dispose();
        m.dispose();
      });
    });
    envRT.dispose(); pmrem.dispose(); renderer.dispose();
  }

  return { driveIn, park, dispose };
}
