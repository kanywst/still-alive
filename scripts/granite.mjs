// Draws src/assets/granite.webp, the seamless stone behind archived repositories.
// Only needed again to change the look: node scripts/granite.mjs
import sharp from 'sharp';

const N = 512;
let seed = 7;
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);

/** Seamless value noise with `cells` cells per side. */
function noise(cells) {
  const grid = Float32Array.from({ length: cells * cells }, random);
  const at = (x, y) => grid[(y % cells) * cells + (x % cells)];
  const ease = (t) => t * t * (3 - 2 * t);
  return (px, py) => {
    const x = (px / N) * cells, y = (py / N) * cells;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const u = ease(x - x0), v = ease(y - y0);
    const top = at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u;
    return top * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v - 0.5;
  };
}

const [cloud, patch, grain, crystal, fleck, mica] = [4, 11, 150, 240, 236, 256].map(noise);
const pixels = Buffer.alloc(N * N * 3);
for (let y = 0; y < N; y++) {
  for (let x = 0; x < N; x++) {
    let v = 166 + cloud(x, y) * 12 + patch(x, y) * 7 + grain(x, y) * 14 + crystal(x, y) * 24 + (random() - 0.5) * 16;
    const dark = fleck(x, y);
    if (dark > 0.25) v -= (dark - 0.25) * 170;
    const bright = mica(x, y);
    if (bright > 0.36) v += (bright - 0.36) * 260;
    pixels.set([v, v + 0.5, v + 1.5].map((c) => Math.max(0, Math.min(255, Math.round(c)))), (y * N + x) * 3);
  }
}
await sharp(pixels, { raw: { width: N, height: N, channels: 3 } })
  .webp({ quality: 72 })
  .toFile(new URL('../src/assets/granite.webp', import.meta.url).pathname);
