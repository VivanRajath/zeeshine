// Detailed delivery truck (cab-over tractor + Zeeshine container) with PBR materials.
// Local frame: +x is forward, +y up, z across. Wheel radius 0.5, wheel centres at y = 0.5.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

function treadTexture(aniso) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, 512, 64);
  x.fillStyle = '#2a2a2a';
  for (let i = 0; i < 512; i += 16) { // chevron tread blocks around the circumference
    x.beginPath(); x.moveTo(i, 18); x.lineTo(i + 6, 32); x.lineTo(i, 46); x.lineTo(i + 4, 46); x.lineTo(i + 10, 32); x.lineTo(i + 4, 18); x.fill();
  }
  x.fillRect(0, 30, 512, 4);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
  return t;
}

/** horizontal-pitch corrugated panel (for container sides) */
function corrugated(W, H, P = 0.28, D = 0.05) {
  const g = new THREE.PlaneGeometry(W, H, Math.ceil(W / P) * 6, 1);
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const t = ((((a.getX(i) + W / 2) % P) + P) % P) / P;
    a.setZ(i, (t < 0.2 ? 1 : t < 0.35 ? 1 - (t - 0.2) / 0.15 : t < 0.85 ? 0 : (t - 0.85) / 0.15) * D);
  }
  g.computeVertexNormals(); return g;
}

/**
 * @param {object} ctx { logoMat, sheetGeo, sheetMat, aniso, physical }
 */
export function buildTruck({ logoMat, sheetGeo, sheetMat, aniso, physical, woodMat }) {
  const truck = new THREE.Group();
  const P = physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const tread = treadTexture(aniso);
  const M = {
    cab: new P({ color: '#0a4ea6', metalness: 0.35, roughness: 0.3, ...(physical && { clearcoat: 1, clearcoatRoughness: 0.06 }), envMapIntensity: 1.1 }),
    box: new P({ color: '#f1f3f6', metalness: 0.25, roughness: 0.38, ...(physical && { clearcoat: 0.6, clearcoatRoughness: 0.12 }), envMapIntensity: 1, side: THREE.DoubleSide }),
    red: new P({ color: '#d8003a', metalness: 0.2, roughness: 0.35, ...(physical && { clearcoat: 0.8, clearcoatRoughness: 0.1 }) }),
    chrome: new THREE.MeshStandardMaterial({ color: '#f2f4f7', metalness: 1, roughness: 0.12, envMapIntensity: 1.3 }),
    alu: new THREE.MeshStandardMaterial({ color: '#c9ced5', metalness: 0.9, roughness: 0.32, envMapIntensity: 1.1 }),
    plastic: new THREE.MeshStandardMaterial({ color: '#1d2026', metalness: 0.1, roughness: 0.62 }),
    chassis: new THREE.MeshStandardMaterial({ color: '#22262d', metalness: 0.5, roughness: 0.55 }),
    rubber: new THREE.MeshStandardMaterial({ color: '#2a2b2e', roughness: 0.93, metalness: 0, roughnessMap: tread, bumpMap: tread, bumpScale: 2.5 }),
    rim: new THREE.MeshStandardMaterial({ color: '#b8bfc8', metalness: 0.75, roughness: 0.3, envMapIntensity: 1.1 }),
    glass: new P({ color: '#0c1724', metalness: 0.2, roughness: 0.03, envMapIntensity: 1.8 }),
    lamp: new P({ color: '#ffffff', metalness: 0.1, roughness: 0.05, emissive: '#fff4d6', emissiveIntensity: 0.6 }),
    amber: new THREE.MeshStandardMaterial({ color: '#ffb02e', emissive: '#ff9a00', emissiveIntensity: 0.5, roughness: 0.2 }),
    tail: new THREE.MeshStandardMaterial({ color: '#ff2a3d', emissive: '#ff1030', emissiveIntensity: 0.8, roughness: 0.2 }),
  };
  const box = (w, h, d, m, x, y, z, parent = truck) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); parent.add(o); return o; };
  const rbox = (w, h, d, r, m, x, y, z, parent = truck) => { const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m); o.position.set(x, y, z); parent.add(o); return o; };
  const cyl = (r1, r2, h, m, seg = 20) => new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m);

  /* ---------- chassis ---------- */
  for (const z of [0.46, -0.46]) box(8.6, 0.26, 0.12, M.chassis, -0.25, 0.8, z);
  for (const x of [-3.9, -2.4, -0.6, 1.2, 3.6]) box(0.12, 0.2, 0.92, M.chassis, x, 0.8, 0);
  // fuel tank (alu) + straps, battery/air tank box on the other side
  const tank = cyl(0.3, 0.3, 1.15, M.alu, 28); tank.rotation.z = Math.PI / 2; tank.position.set(1.35, 0.72, -0.92); truck.add(tank);
  for (const dx of [-0.35, 0.35]) { const s = cyl(0.31, 0.31, 0.05, M.chassis, 28); s.rotation.z = Math.PI / 2; s.position.set(1.35 + dx, 0.72, -0.92); truck.add(s); }
  rbox(0.9, 0.5, 0.5, 0.04, M.plastic, 1.35, 0.72, 0.92);
  // side under-run guards
  for (const z of [1.18, -1.18]) for (const y of [0.52, 0.78]) box(3.3, 0.07, 0.05, M.alu, 0.15, y, z);
  // rear under-run bumper
  box(0.14, 0.16, 2.3, M.red, -4.62, 0.52, 0);
  for (const z of [0.9, -0.9]) box(0.1, 0.35, 0.08, M.chassis, -4.55, 0.68, z);

  /* ---------- wheels ---------- */
  const tyreProfile = [];
  for (let i = 0; i <= 12; i++) { // rounded tyre cross-section in (radius, width)
    const a = (i / 12) * Math.PI;
    tyreProfile.push(new THREE.Vector2(0.43 + Math.sin(a) * 0.07, -Math.cos(a) * 0.17));
  }
  const tyreG = new THREE.LatheGeometry([new THREE.Vector2(0.29, -0.16), ...tyreProfile, new THREE.Vector2(0.29, 0.16)], 40);
  tyreG.rotateX(Math.PI / 2);
  // stretch tread UVs around the circumference
  const tuv = tyreG.attributes.uv; for (let i = 0; i < tuv.count; i++) tuv.setXY(i, tuv.getX(i) * 6, tuv.getY(i));
  const rimG = new THREE.CylinderGeometry(0.29, 0.29, 0.26, 32); rimG.rotateX(Math.PI / 2);
  const discG = new THREE.CylinderGeometry(0.24, 0.27, 0.04, 32); discG.rotateX(Math.PI / 2);
  const hubG = new THREE.CylinderGeometry(0.1, 0.13, 0.1, 18); hubG.rotateX(Math.PI / 2);
  const nutG = new THREE.CylinderGeometry(0.022, 0.022, 0.05, 6); nutG.rotateX(Math.PI / 2);
  const wheels = [];
  function wheel(x, z, dual) {
    const g = new THREE.Group(); g.position.set(x, 0.5, z); truck.add(g);
    const s = Math.sign(z);
    const addTyre = dz => {
      const t = new THREE.Mesh(tyreG, M.rubber); t.position.z = dz; g.add(t);
      const r = new THREE.Mesh(rimG, M.rim); r.position.z = dz; g.add(r);
    };
    addTyre(0); if (dual) addTyre(-s * 0.36);
    const face = s * 0.14;
    const d = new THREE.Mesh(discG, M.rim); d.position.z = face; g.add(d);
    const h = new THREE.Mesh(hubG, M.chrome); h.position.z = face + s * 0.04; g.add(h);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, n = new THREE.Mesh(nutG, M.chrome); n.position.set(Math.cos(a) * 0.17, Math.sin(a) * 0.17, face + s * 0.03); g.add(n); }
    wheels.push(g);
  }
  for (const z of [1.08, -1.08]) { wheel(3.3, z, false); wheel(-1.9, z, true); wheel(-3.1, z, true); }

  // mudguards: front arches (half-cylinder shells) and flat rear guards with mud flaps
  const archG = new THREE.CylinderGeometry(0.62, 0.62, 0.42, 24, 1, true, Math.PI / 2 - 0.15, Math.PI + 0.3); // after rotateX this covers the top half archG.rotateX(Math.PI / 2);
  for (const z of [1.08, -1.08]) {
    const a = new THREE.Mesh(archG, new THREE.MeshStandardMaterial({ color: '#1d2026', roughness: 0.6, side: THREE.DoubleSide })); a.position.set(3.3, 0.5, z); truck.add(a);
    box(2.45, 0.05, 0.5, M.plastic, -2.5, 1.12, z);
    box(0.04, 0.55, 0.48, M.plastic, -3.78, 0.52, z);
    box(0.04, 0.55, 0.48, M.plastic, -1.25, 0.6, z);
  }

  /* ---------- cab ---------- */
  const CW = 2.3; // cab width
  const s = new THREE.Shape();
  s.moveTo(2.5, 1.02); s.lineTo(4.42, 1.02); s.lineTo(4.45, 1.95);
  s.quadraticCurveTo(4.36, 2.6, 4.28, 3.0); s.quadraticCurveTo(4.24, 3.22, 4.0, 3.24);
  s.lineTo(2.68, 3.24); s.quadraticCurveTo(2.5, 3.24, 2.5, 3.05); s.closePath();
  const cabG = new THREE.ExtrudeGeometry(s, { depth: CW - 0.12, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 4, curveSegments: 10 });
  cabG.translate(0, 0, -(CW - 0.12) / 2);
  truck.add(new THREE.Mesh(cabG, M.cab));
  // windscreen (follows the front slope), visor, wipers
  const ws = box(0.04, 0.98, 2.12, M.glass, 4.39, 2.5, 0); ws.rotation.z = 0.2;
  box(0.2, 0.06, 2.2, M.plastic, 4.33, 3.08, 0);
  for (const z of [0.5, -0.5]) { const w = box(0.03, 0.03, 0.7, M.plastic, 4.47, 2.04, z); w.rotation.x = z > 0 ? 0.3 : -0.3; }
  // side windows, door seams, handles, steps
  for (const z of [1, -1]) {
    const zz = z * (CW / 2 + 0.005);
    box(0.95, 0.78, 0.02, M.glass, 3.72, 2.6, zz);
    box(0.02, 1.6, 0.012, M.plastic, 3.05, 2.05, zz); box(0.02, 1.6, 0.012, M.plastic, 4.25, 2.05, zz);
    box(0.22, 0.05, 0.03, M.chrome, 3.2, 2.08, zz + z * 0.01);
    box(0.5, 0.05, 0.28, M.alu, 3.62, 0.86, z * 1.06); box(0.5, 0.05, 0.28, M.alu, 3.62, 0.56, z * 1.06);
    // Zeeshine red stripe on the doors
    box(1.85, 0.12, 0.012, M.red, 3.47, 1.72, zz);
    // mirror arm + head
    const arm = cyl(0.018, 0.018, 0.42, M.plastic, 8); arm.rotation.x = Math.PI / 2; arm.position.set(4.12, 2.75, z * 1.33); truck.add(arm);
    rbox(0.08, 0.46, 0.2, 0.03, M.plastic, 4.1, 2.62, z * 1.55);
    box(0.01, 0.4, 0.15, M.glass, 4.145, 2.62, z * 1.55);
  }
  // front: grille with chrome slats, badge stripe, headlamps, bumper, fog lamps, indicator lamps
  box(0.06, 0.55, 1.5, M.plastic, 4.48, 1.6, 0);
  for (let i = 0; i < 4; i++) box(0.04, 0.035, 1.42, M.chrome, 4.51, 1.4 + i * 0.13, 0);
  box(0.03, 0.12, 2.0, M.red, 4.47, 1.98, 0);
  for (const z of [0.88, -0.88]) {
    rbox(0.12, 0.3, 0.42, 0.04, M.chrome, 4.46, 1.42, z);
    box(0.04, 0.24, 0.36, M.lamp, 4.52, 1.42, z);
    box(0.04, 0.08, 0.12, M.amber, 4.5, 1.66, z * 1.12);
  }
  rbox(0.32, 0.34, 2.46, 0.06, M.chassis, 4.46, 0.94, 0);
  for (const z of [0.82, -0.82]) { const f = cyl(0.07, 0.07, 0.05, M.lamp, 16); f.rotation.z = Math.PI / 2; f.position.set(4.63, 0.92, z); truck.add(f); }
  box(0.03, 0.06, 1.0, M.plastic, 4.63, 1.04, 0);
  // roof air deflector (wedge) and marker lamps
  const ds = new THREE.Shape(); ds.moveTo(2.6, 0); ds.lineTo(4.0, 0); ds.quadraticCurveTo(3.5, 0.5, 2.6, 0.62); ds.closePath();
  const defl = new THREE.Mesh(new THREE.ExtrudeGeometry(ds, { depth: 2.0, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 }), M.cab);
  defl.geometry.translate(0, 0, -1); defl.position.y = 3.28; truck.add(defl);
  for (const z of [-0.6, -0.2, 0.2, 0.6]) box(0.05, 0.05, 0.1, M.amber, 4.18, 3.32, z);
  // exhaust stack behind the cab
  const ex = cyl(0.07, 0.07, 1.6, M.chrome, 14); ex.position.set(2.38, 2.4, -1.02); truck.add(ex);

  /* ---------- container ---------- */
  const CX0 = -4.3, CX1 = 2.3, CL = CX1 - CX0, CXM = (CX0 + CX1) / 2, CY0 = 1.08, CH = 2.85;
  box(CL, 0.14, 2.5, M.chassis, CXM, CY0 - 0.02, 0);
  const sideG = corrugated(CL - 0.16, CH - 0.24);
  for (const z of [1, -1]) {
    const p = new THREE.Mesh(sideG, M.box); p.position.set(CXM, CY0 + CH / 2, z * 1.22); if (z < 0) p.rotation.y = Math.PI; truck.add(p);
    box(CL, 0.14, 0.08, M.alu, CXM, CY0 + 0.08, z * 1.25);         // bottom rail
    box(CL, 0.12, 0.08, M.alu, CXM, CY0 + CH - 0.06, z * 1.25);    // top rail
    box(CL + 0.02, 0.2, 0.02, M.red, CXM, CY0 + 0.32, z * 1.29);   // brand stripes
    box(CL + 0.02, 0.1, 0.02, M.cab, CXM, CY0 + CH - 0.22, z * 1.29);
    // logo on a flat panel so it reads cleanly over the corrugation
    box(4.5, 1.85, 0.02, M.box, CXM + 0.3, CY0 + CH / 2 + 0.05, z * 1.285);
    const lg = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 1.7), logoMat); lg.position.set(CXM + 0.3, CY0 + CH / 2 + 0.05, z * 1.3); if (z < 0) lg.rotation.y = Math.PI; truck.add(lg);
    for (const x of [-3.2, -1.4, 0.4, 2.0]) box(0.08, 0.06, 0.02, M.amber, x, CY0 + 0.12, z * 1.3); // side markers
  }
  box(CL, 0.08, 2.56, M.box, CXM, CY0 + CH + 0.02, 0);          // roof
  box(0.08, CH, 2.5, M.box, CX1 - 0.04, CY0 + CH / 2, 0);        // front wall
  for (const z of [1.25, -1.25]) for (const x of [CX0 - 0.02, CX1 - 0.02]) box(0.12, CH + 0.06, 0.12, M.alu, x, CY0 + CH / 2, z);
  box(0.12, 0.14, 2.62, M.alu, CX0 - 0.02, CY0 + CH, 0);
  box(0.16, 0.26, 2.5, M.chassis, CX0 - 0.05, 0.85, 0);
  for (const z of [0.95, -0.95]) { rbox(0.06, 0.2, 0.34, 0.02, M.tail, CX0 - 0.14, 0.9, z); box(0.06, 0.1, 0.12, M.amber, CX0 - 0.14, 0.9, z * 0.72); }

  // rear doors on hinges, with lock rods and handles
  const doors = [];
  for (const side of [1, -1]) {
    const piv = new THREE.Group(); piv.position.set(CX0 - 0.06, CY0 + CH / 2, side * 1.33); truck.add(piv);
    box(0.06, CH - 0.04, 1.24, M.box, 0, 0, -side * 0.63, piv);
    for (const dz of [0.3, 0.86]) {
      const rod = cyl(0.022, 0.022, CH - 0.15, M.chrome, 8); rod.position.set(-0.06, 0, -side * dz); piv.add(rod);
      box(0.05, 0.05, 0.22, M.chrome, -0.08, -0.15, -side * (dz - 0.1), piv);
    }
    box(0.02, 0.22, 1.2, M.red, -0.04, -CH / 2 + 0.3, -side * 0.63, piv);
    for (const y of [-1.1, 0, 1.1]) box(0.05, 0.12, 0.08, M.chassis, -0.02, y, -side * 0.02, piv); // hinges
    piv.userData.side = side; doors.push(piv);
  }

  // cargo: bundles of sheets on a pallet, red on top (the red bundle goes on the roof)
  // (kept in its own group so a delivered 3D truck model can take it over)
  const cargo = new THREE.Group(); cargo.name = 'cargo_load'; truck.add(cargo);
  const redDeco = [];
  const order = [['pearl', 8], ['celes', 8], ['jade', 8], ['ruby', 10]];
  let lay = 0;
  box(4.1, 0.12, 1.95, woodMat, -2.15, CY0 + 0.12, 0, cargo);
  for (const [k, n] of order) for (let j = 0; j < n; j++, lay++) {
    const m = new THREE.Mesh(sheetGeo(1.8, 4.0), sheetMat(k)); m.position.set(-2.15, CY0 + 0.2 + lay * 0.06, 0); m.rotation.y = Math.PI / 2; cargo.add(m);
    if (k === 'ruby') redDeco.push(m);
  }

  return { truck, wheels, doors, redDeco, cargo };
}
