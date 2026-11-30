// Photo-real surface textures (Poly Haven, CC0) + HDR sky lighting.
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

const BASE = '/textures/';

export function loadSurfaces(manager, aniso) {
  const tl = new THREE.TextureLoader(manager);
  const tex = (name, srgb, repeat) => {
    const t = tl.load(BASE + name + '.webp');
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.repeat.set(repeat, repeat);
    return t;
  };
  const pair = (k, repeat) => ({ map: tex(k + '_diff', true, repeat), normalMap: tex(k + '_nor', false, repeat) });
  return {
    grass: pair('grass'),
    asphalt: pair('asphalt'),
    plaster: pair('plaster'),
    concrete: pair('concrete'),
    iron: pair('iron'),
    bark: {
      oak: { map: tex('bark_oak_diff', true), normalMap: tex('bark_oak_nor', false) },
      pine: { map: tex('bark_pine_diff', true), normalMap: tex('bark_pine_nor', false) },
    },
    leaf: { oak: tex('leaf_oak', true), ash: tex('leaf_ash', true), pine: tex('leaf_pine', true) },
    loader: tl,
  };
}

/** Loads the HDR sky; resolves with the equirect DataTexture. */
export function loadSky(manager) {
  return new Promise((res, rej) => new HDRLoader(manager).load(BASE + 'sky_1k.hdr', t => { t.mapping = THREE.EquirectangularReflectionMapping; res(t); }, undefined, rej));
}

/**
 * Replaces a geometry's UVs with world-scale planar UVs (box projection by face normal),
 * so a texture keeps a constant real-world size whatever the mesh dimensions.
 * @param {THREE.BufferGeometry} g
 * @param {number} metres  size of one texture tile
 */
export function worldUV(g, metres) {
  const p = g.attributes.position, n = g.attributes.normal;
  if (!n) g.computeVertexNormals();
  const N = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / metres; uv[i * 2 + 1] = v / metres;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Breaks up visible tiling on large ground planes by blending two rotated, differently scaled lookups. */
export function antiTile(material, scaleB = 0.23) {
  material.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec2 uvB = mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * ${scaleB.toFixed(3)} + vec2(0.37, 0.71);
        vec4 tA = texture2D(map, vMapUv), tB = texture2D(map, uvB);
        float k = smoothstep(0.35, 0.65, texture2D(map, vMapUv * 0.031).g * 1.6);
        diffuseColor *= mix(tA, tB, k * 0.6) * vec4(vec3(0.85 + 0.3 * tB.g), 1.0);
      #endif`);
  };
  material.customProgramCacheKey = () => 'antiTile' + scaleB;
}
