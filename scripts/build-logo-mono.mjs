// Builds the loader's logo images from the source artwork in assets-src/logo/.
// Run: node scripts/build-logo-mono.mjs
import sharp from 'sharp';
const SRC = 'assets-src/logo/';
const OUT = 'public/images/';
const W = 1000; // display max ~520px -> 2x retina

for (const n of ['zeeshine-logo-white', 'zeeshine-logo-color']) {
  await sharp(SRC + n + '.png').resize({ width: W }).webp({ quality: 90, alphaQuality: 100 }).toFile(OUT + n + '.webp');
}
// large watermark shapes for the red background, cropped from the white logo (coords in 1737x687 source)
const white = SRC + 'zeeshine-logo-white.png';
await sharp(white).extract({ left: 85, top: 155, width: 190, height: 290 }).trim().resize({ width: 600 }).webp({ quality: 85 }).toFile(OUT + 'mark-z.webp');
await sharp(white).extract({ left: 470, top: 0, width: 1260, height: 150 }).trim().resize({ width: 1200 }).webp({ quality: 85 }).toFile(OUT + 'mark-roof.webp');
console.log('logo assets ok');
