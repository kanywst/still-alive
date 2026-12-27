// Finds each repository's own logo and bakes it into public/logos/.
//
// The README comes first, because a logo shown there is the one the author chose. Then files
// named like a logo, in the folders where they usually live. Nothing is guessed beyond that.
import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path/posix';
import sharp from 'sharp';

export const LOGO_DIRS = [
  '', 'assets', 'logo', 'art', 'media', 'images', 'img', '.github', '.github/assets', 'docs',
  'docs/assets', 'docs/images', 'docs/public', 'public', 'static', 'site', 'src/assets',
  'src/app', 'src/img', 'website/public', 'website/src/assets', 'website/static', 'resources',
];
const IMAGE = /\.(svg|png|webp|jpe?g)$/i;
// Best first.
const NAMES = ['logo', 'mark', 'emblem', 'crest', 'seal', 'mascot', 'icon', 'favicon'];
const MAX_BYTES = 5_000_000;
const HOSTS = new Set(['raw.githubusercontent.com', 'github.com', 'user-images.githubusercontent.com']);

const words = (text) => text.toLowerCase().split(/[^a-z]+/).map((w) => w.replace(/s$/, ''));
const stem = (file) => path.basename(file).replace(/\.\w+$/, '');

/** Lower is better, Infinity is "not a logo". Variants for dark pages lose to plain ones. */
function rank(file, repo) {
  if (!IMAGE.test(file)) return Infinity;
  const name = stem(file);
  const kind = NAMES.findIndex((n) => words(name).includes(n));
  if (kind === -1) return Infinity;
  const variant = /dark|white|mono/i.test(name) ? 1 : 0;
  return kind * 100 + variant * 50 + file.split('/').length * 5 + name.length / 100 + (words(name).includes(repo.toLowerCase()) ? -1 : 0);
}

export function pickFromFiles(files, repo) {
  return (
    files
      .map((file) => ({ file, score: rank(file, repo) }))
      .filter((x) => x.score < Infinity)
      .sort((a, b) => a.score - b.score)[0]?.file ?? null
  );
}

/** The first README image that calls itself a logo or carries the repository's name. */
export function pickFromReadme(readme, repo) {
  const images = [...readme.matchAll(/<(?:img|source)\b[^>]*?\bsrc(?:set)?=["']([^"' ]+)|!\[[^\]]*\]\(<?([^)\s>]+)/gi)]
    .map((m) => m[1] ?? m[2])
    .slice(0, 12)
    .filter((src) => IMAGE.test(src.split(/[?#]/)[0]));
  const isLogo = (src) => {
    const file = src.split(/[?#]/)[0];
    const name = stem(file).toLowerCase().replace(/[-_](dark|light)$/, '');
    const folder = words(path.basename(path.dirname(file)));
    return (
      NAMES.some((n) => words(name).includes(n)) ||
      name === repo.toLowerCase() ||
      ['logo', 'mark'].some((n) => folder.includes(n))
    );
  };
  const logos = images.filter(isLogo);
  return logos.find((src) => !/dark/i.test(stem(src))) ?? logos[0] ?? null;
}

/** Turns a path from a README into a URL we are willing to download, or null. */
export function resolve(src, owner, repo) {
  const root = `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/`;
  let url;
  try {
    url = /^https?:/i.test(src) ? new URL(src) : new URL(src.replace(/^\/+/, ''), root);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !HOSTS.has(url.hostname)) return null;
  if (url.hostname === 'github.com') url.pathname = url.pathname.replace(/^(\/[^/]+\/[^/]+)\/blob\//, '$1/raw/');
  return url.href;
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) return null;
  const body = Buffer.from(await response.arrayBuffer());
  return body.length && body.length <= MAX_BYTES ? body : null;
}

/** Trims the empty margin (`crop` also trims a plain background), shrinks, and says whether the picture needs a dark background. */
export async function bake(input, crop = true) {
  const meta = await sharp(input).metadata();
  const side = Math.max(meta.width, meta.height);
  const vector = meta.format === 'svg';
  if (!vector && side < 48) return null; // too small to show
  const density = vector ? Math.min(2400, Math.max(1, (72 * 900) / side)) : 72;
  const base = await sharp(input, { density, limitInputPixels: 60_000_000 }).resize(900, 900, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  const { isOpaque } = await sharp(base).stats();
  const trimmed = isOpaque && !crop ? base : await sharp(base).trim({ threshold: 12 }).png().toBuffer().catch(() => base);
  const { data, info } = await sharp(trimmed)
    .resize(360, 240, { fit: 'inside', withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let light = 0, ink = 0;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255;
    ink += alpha;
    light += alpha * (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
  }
  const pixels = data.length / 4;
  if (ink < pixels * 0.01) return null;
  const { width, height } = info;
  // A picture with its own background sits on a plate of the same color, so no edge shows.
  // Read it before trimming, which can leave the picture itself in the corners.
  const full = await sharp(base).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = full.info;
  const corners = [0, w - 1, (h - 1) * w, h * w - 1].map((p) => [...full.data.subarray(p * 4, p * 4 + 4)]);
  const solid = corners.every((c) => c[3] > 250 && c.every((v, i) => Math.abs(v - corners[0][i]) < 14));
  return {
    file: await sharp(data, { raw: { width, height, channels: 4 } }).webp({ quality: 88 }).toBuffer(),
    width,
    height,
    plate: solid ? `#${Buffer.from(corners[0].slice(0, 3)).toString('hex')}` : null,
    opaque: isOpaque,
    pale: !isOpaque && light / ink > 200,
  };
}

/**
 * @param {{ key: string, urls: string[] }[]} wanted candidates per picture, best first
 * @param {URL} dir where the files go; it is replaced
 */
export async function saveLogos(wanted, dir) {
  const found = new Map();
  const queue = [...wanted];
  await Promise.all(
    Array.from({ length: 12 }, async () => {
      for (let job; (job = queue.shift()); ) {
        for (const url of job.urls) {
          const baked = await download(url).then((b) => b && bake(b, job.key.includes('/'))).catch(() => null);
          if (!baked) continue;
          found.set(job.key, { ...baked, hash: createHash('sha256').update(baked.file).digest('hex').slice(0, 16) });
          break;
        }
      }
    }),
  );

  // The same picture in three or more repositories is a template's default, not a logo.
  const uses = new Map();
  for (const { hash } of found.values()) uses.set(hash, (uses.get(hash) ?? 0) + 1);

  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const logos = {};
  for (const [key, { file, hash, ...rest }] of found) {
    if (key.includes('/') && uses.get(hash) > 2) continue;
    await writeFile(new URL(`${hash}.webp`, dir), file);
    logos[key] = { file: `${hash}.webp`, ...rest };
  }
  return logos;
}
