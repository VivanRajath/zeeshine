// Loading + helpers for the artist-made glTF models in /public/models (Draco + WebP compressed).
// Every model is optional: if one fails to load, the scene keeps the code-built placeholder for it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

export function createModelLoader(manager) {
  const draco = new DRACOLoader().setDecoderPath('/draco/');
  draco.setWorkerLimit(2);
  const gltf = new GLTFLoader(manager).setDRACOLoader(draco);
  const cache = new Map();
  const load = name => {
    if (!cache.has(name)) cache.set(name, gltf.loadAsync(`/models/${name}.glb`).then(g => g.scene));
    return cache.get(name);
  };
  return { load, dispose: () => draco.dispose() };
}

/** Shadows on, and keep the materials looking right under the scene's sky lighting. */
export function prep(root, { cast = true } = {}) {
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = cast; o.receiveShadow = true;
  });
  return root;
}

/** Re-colour every `sheet_paint` material under `root` (roof sheets) to a brand colour. Materials are cached per colour. */
export function makeTinter() {
  const cache = new Map();
  const tint = (mat, hex) => {
    const k = mat.uuid + hex;
    if (!cache.has(k)) { const m = mat.clone(); m.color.set(hex); cache.set(k, m); }
    return cache.get(k);
  };
  tint.roof = (root, hex) => root.traverse(o => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) o.material = o.material.map(m => (m.name === 'sheet_paint' ? tint(m, hex) : m));
    else if (o.material.name === 'sheet_paint') o.material = tint(o.material, hex);
  });
  return tint;
}

/**
 * Wrap a node in a pivot at the bottom-centre of its bounding box, so scaling the pivot on Y
 * "grows" the part up from the ground (used for the plant assembling itself).
 */
export function bottomPivot(node) {
  const parent = node.parent;
  parent.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(node).applyMatrix4(parent.matrixWorld.clone().invert());
  const piv = new THREE.Group();
  piv.position.set((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
  parent.add(piv);
  piv.updateWorldMatrix(true, false);
  piv.attach(node);
  return piv;
}

/** Copy one named node out of a model, re-centred so its footprint centre sits on the origin at ground level. */
export function extract(root, name) {
  const src = root.getObjectByName(name);
  if (!src) return null;
  const o = src.clone();
  o.position.set(0, 0, 0); o.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(o);
  o.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  const g = new THREE.Group(); g.name = name; g.add(o);
  return g;
}

/** Turn a model into instanced meshes (one draw call per part), placed with the given matrices. */
export function instanceModel(root, matrices) {
  const g = new THREE.Group(), m = new THREE.Matrix4();
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isMesh || !matrices.length) return;
    const im = new THREE.InstancedMesh(o.geometry, o.material, matrices.length);
    matrices.forEach((mat, i) => im.setMatrixAt(i, m.multiplyMatrices(mat, o.matrixWorld)));
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = true; im.receiveShadow = true;
    im.computeBoundingSphere();
    g.add(im);
  });
  return g;
}

/**
 * Cut an opening into a model: removes the triangles of `root`'s meshes that lie inside `box`
 * (in root space) and face along X (|normal.x| > minNx). Used to open the truck container's
 * back panel, which the delivered model closes off behind the rear doors.
 * @returns number of triangles removed
 */
export function cutOpening(root, box, minNx = 0.7, skip = () => false) {
  let removed = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), ab = new THREE.Vector3();
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4(), inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  root.traverse(o => {
    if (!o.isMesh || skip(o)) return;
    const g = o.geometry, pos = g.attributes.position;
    toRoot.multiplyMatrices(inv, o.matrixWorld);
    const idx = g.index ? g.index.array : null, count = idx ? idx.length : pos.count;
    const keep = [];
    for (let i = 0; i < count; i += 3) {
      const i0 = idx ? idx[i] : i, i1 = idx ? idx[i + 1] : i + 1, i2 = idx ? idx[i + 2] : i + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(toRoot); b.fromBufferAttribute(pos, i1).applyMatrix4(toRoot); c.fromBufferAttribute(pos, i2).applyMatrix4(toRoot);
      n.subVectors(c, b).cross(ab.subVectors(a, b)).normalize();
      if (box.containsPoint(a) && box.containsPoint(b) && box.containsPoint(c) && Math.abs(n.x) > minNx) { removed++; continue; }
      keep.push(i0, i1, i2);
    }
    if (keep.length !== count) {
      const ng = g.clone(); ng.setIndex(keep); o.geometry = ng;
    }
  });
  return removed;
}

/** Size of a model's bounding box. */
export function sizeOf(root) {
  root.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
}
