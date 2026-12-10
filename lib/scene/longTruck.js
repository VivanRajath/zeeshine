// Variants of the artist's truck model (zs_truck.glb): the long Zeeshine sheet truck (lengthened
// container, bigger side logo, logo on the roof for top-down shots) and the blue-cab flatbed that
// carries barbed-wire coils. Both are built from the same model so they match.
import * as THREE from 'three';

export const WHEELS = ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR', 'wheel_RL2', 'wheel_RR2'];
export const WHEEL_R = 0.54;
const FRONT_X = 5.47; // cab front, model x

const firstMat = m => (Array.isArray(m.material) ? m.material[0] : m.material);

/**
 * Make the container longer by `D` metres without distorting the branding: the model is cut at two
 * plain stretches of panel (just behind the cab, and behind the side logo). Everything behind a cut
 * slides back; only the triangles that bridge a cut (plain panels, rails, trims) get longer.
 * The side logo decal is enlarged by `logoScale` around its own centre.
 */
export function lengthen(root, D, logoScale = 1) {
  const CUT_FRONT = 1.3, CUT_REAR = -3.2; // model x: the side logo sits between these
  const shift = x => (x >= CUT_FRONT ? 0 : x >= CUT_REAR ? -D / 2 : -D);
  const body = root.getObjectByName('body');
  if (!body) return;
  const meshes = []; body.traverse(o => o.isMesh && meshes.push(o));
  for (const m of meshes) {
    const g = m.geometry = m.geometry.clone(), pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + shift(pos.getX(i)));
    if (logoScale !== 1 && firstMat(m).name === 'truck_branding') {
      g.computeBoundingBox();
      const c = g.boundingBox.getCenter(new THREE.Vector3());
      for (let i = 0; i < pos.count; i++) {
        pos.setX(i, c.x + (pos.getX(i) - c.x) * logoScale);
        pos.setY(i, c.y + (pos.getY(i) - c.y) * logoScale);
      }
    }
    pos.needsUpdate = true; g.computeBoundingBox(); g.computeBoundingSphere();
  }
  // moving parts keep their shape and just slide back (the rear axles stay together as a tandem)
  for (const n of ['wheel_RL', 'wheel_RR', 'wheel_RL2', 'wheel_RR2']) { const o = root.getObjectByName(n); if (o) o.position.x -= D / 2; }
  for (const n of ['door_L', 'door_R', 'headlights', 'taillights']) { const o = root.getObjectByName(n); if (o) o.position.x -= D; }
}

/** Zeeshine logo printed on the container roof, so the truck reads from straight above. */
export function addRoofLogo(root, D, logoMat) {
  const rear = -4.6 - D, front = 2.7, len = Math.min(front - rear - 0.8, 7.2);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(len, len / 2.53), logoMat);
  m.rotation.x = -Math.PI / 2;
  m.position.set((rear + front) / 2, 4.02, 0);
  root.add(m);
  return m;
}

/** Headlamp glows at the cab front (the model's own headlight mesh sits at the rear). */
export function addHeadlamps(root) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0, toneMapped: false });
  const g = new THREE.CircleGeometry(0.2, 16);
  const lamps = [-0.88, 0.88].map(z => {
    const m = new THREE.Mesh(g, mat); m.position.set(FRONT_X - 0.16, 0.98, z); m.rotation.y = Math.PI / 2; root.add(m); return m;
  });
  // soft beam glow on the ground ahead
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(10, 32, 2, 10, 32, 118);
  gr.addColorStop(0, 'rgba(255,240,190,.9)'); gr.addColorStop(1, 'rgba(255,240,190,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 64);
  const beamMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), beamMat);
  beam.rotation.x = -Math.PI / 2; beam.position.set(FRONT_X + 4.3, 0.05, 0); root.add(beam);
  return { set: v => { mat.opacity = v; beamMat.opacity = v * 0.55; lamps.forEach(l => (l.visible = v > 0.01)); beam.visible = v > 0.01; } };
}

/**
 * Turn a clone of the truck into a flatbed with a blue cab: the container (panels, trims, branding,
 * rear doors) is hidden, a steel deck is added on the chassis, and the cab paint goes blue.
 * Returns the deck height so the load can be placed on it.
 */
export function makeFlatbed(root, { deckMat, railMat, cabColor = '#1D4ED8' }) {
  const hide = new Set(['WEB_WhitePanel', 'TRK_GreyTrim', 'truck_branding', 'WEB_SatinBlack', 'TRK_Chrome', 'TRK_Amber', 'TRK_ReflRed', 'TRK_ReflWhite']);
  const body = root.getObjectByName('body');
  body?.traverse(o => {
    if (!o.isMesh) return;
    const n = firstMat(o).name;
    if (hide.has(n)) o.visible = false;
    if (n === 'WEB_RedPaint') { o.material = firstMat(o).clone(); o.material.color.set(cabColor); }
  });
  for (const n of ['door_L', 'door_R']) { const d = root.getObjectByName(n); if (d) d.visible = false; }
  const DECK_Y = 1.3, x0 = -4.7, x1 = 2.75;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.16, 2.5), deckMat);
  deck.position.set((x0 + x1) / 2, DECK_Y - 0.08, 0); root.add(deck);
  for (const z of [-1.22, 1.22]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.3, 0.08), railMat);
    rail.position.set((x0 + x1) / 2, DECK_Y + 0.15, z); root.add(rail);
  }
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.6, 2.5), railMat);
  head.position.set(x1 - 0.05, DECK_Y + 0.8, 0); root.add(head);
  return { deckY: DECK_Y, x0, x1 };
}
