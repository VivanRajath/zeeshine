// Converts source textures in assets-src/ into compact WebP files in public/textures/.
// Run: npm run textures
import sharp from 'sharp';
import { mkdir, copyFile, stat } from 'node:fs/promises';
import path from 'node:path';

const SRC = 'assets-src', OUT = 'public/textures';
await mkdir(OUT, { recursive: true });

// [source, output name, size px, quality, keep alpha]
const jobs = [
  // Poly Haven (CC0) surfaces: colour at 1024, normal maps at 512
  ['polyhaven/aerial_grass_rock_diff_1k.jpg', 'grass_diff', 1024, 78],
  ['polyhaven/aerial_grass_rock_nor_gl_1k.jpg', 'grass_nor', 512, 85],
  ['polyhaven/asphalt_02_diff_1k.jpg', 'asphalt_diff', 1024, 78],
  ['polyhaven/asphalt_02_nor_gl_1k.jpg', 'asphalt_nor', 512, 85],
  ['polyhaven/plastered_wall_02_diff_1k.jpg', 'plaster_diff', 512, 80],
  ['polyhaven/plastered_wall_02_nor_gl_1k.jpg', 'plaster_nor', 512, 85],
  ['polyhaven/concrete_floor_02_diff_1k.jpg', 'concrete_diff', 1024, 78],
  ['polyhaven/concrete_floor_02_nor_gl_1k.jpg', 'concrete_nor', 512, 85],
  ['polyhaven/corrugated_iron_02_diff_1k.jpg', 'iron_diff', 512, 80],
  ['polyhaven/corrugated_iron_02_nor_gl_1k.jpg', 'iron_nor', 512, 85],
  // ez-tree (MIT; bark from Poly Haven / TextureCan) for the procedural trees
  ['ez-tree/oak_color_1k.jpg', 'bark_oak_diff', 512, 80],
  ['ez-tree/oak_normal_1k.jpg', 'bark_oak_nor', 256, 85],
  ['ez-tree/pine_color_1k.jpg', 'bark_pine_diff', 512, 80],
  ['ez-tree/pine_normal_1k.jpg', 'bark_pine_nor', 256, 85],
  ['ez-tree/oak_color.png', 'leaf_oak', 512, 85, true],
  ['ez-tree/ash_color.png', 'leaf_ash', 512, 85, true],
  ['ez-tree/pine_color.png', 'leaf_pine', 512, 85, true],
];

let total = 0;
for (const [src, name, size, quality, alpha] of jobs) {
  const out = path.join(OUT, name + '.webp');
  await sharp(path.join(SRC, src)).resize(size, size, { fit: 'fill' })
    .webp({ quality, alphaQuality: alpha ? 90 : undefined, effort: 6 }).toFile(out);
  const { size: bytes } = await stat(out); total += bytes;
  console.log(name.padEnd(16), (bytes / 1024).toFixed(0).padStart(5), 'KB');
}
await copyFile(path.join(SRC, 'polyhaven/sky_1k.hdr'), path.join(OUT, 'sky_1k.hdr'));
total += (await stat(path.join(OUT, 'sky_1k.hdr'))).size;
console.log('TOTAL', (total / 1024 / 1024).toFixed(2), 'MB');
