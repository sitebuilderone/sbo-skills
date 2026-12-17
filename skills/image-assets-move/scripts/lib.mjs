// Shared helpers for the image-assets-move scripts. No dependencies (Node 20+).
import { readdirSync, readFileSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'svg', 'ico', 'bmp', 'tif', 'tiff'];
export const TEXT_EXT = [
  'astro', 'html', 'htm', 'md', 'mdx', 'markdoc', 'json', 'yaml', 'yml', 'toml', 'js', 'mjs', 'cjs', 'ts', 'mts',
  'jsx', 'tsx', 'vue', 'svelte', 'css', 'scss', 'sass', 'less', 'njk', 'liquid', 'hbs', 'webc', 'xml', 'webmanifest', 'txt',
];
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.astro', '.vercel', '.netlify', '.wrangler', '.cache', '_site', '.output']);

// Files a browser or crawler asks for at a fixed root URL: they stay in public/.
export const FIXED_URL = /^\/(favicon[^/]*|apple-touch-icon[^/]*|android-chrome[^/]*|mstile[^/]*|safari-pinned-tab[^/]*|browserconfig\.xml|site\.webmanifest|manifest\.json|icon[^/]*)$/i;

// Image hosts of site builders. A reference to one is a remote file: download it before moving.
export const REMOTE_HOSTS = /(images\.squarespace-cdn\.com|static1\.squarespace\.com|static\.wixstatic\.com|uploads-ssl\.webflow\.com|cdn\.prod\.website-files\.com|assets\.website-files\.com|i[0-3]\.wp\.com|lh[0-9]\.googleusercontent\.com|cdn\.shopify\.com)/i;

export const extOf = (p) => (p.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase();

export function* walk(dir, root = dir) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.well-known') continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) yield* walk(p, root); }
    else if (e.isFile()) yield { abs: p, rel: relative(root, p).split(sep).join('/') };
  }
}

// Every image-looking URL in a text: absolute, protocol-relative, root-relative or relative.
// Group 1 is the URL without query or hash.
export const URL_RE = new RegExp(
  String.raw`((?:https?:)?\/\/[a-z0-9.-]+(?::\d+)?\/[^\s"'()<>,\\]*?\.(?:${IMAGE_EXT.join('|')})|(?:\.{1,2}\/|\/)?[^\s"'()<>,=:;\\]*?\.(?:${IMAGE_EXT.join('|')}))(?:[?#][^\s"'()<>,\\]*)?(?![a-z0-9])`,
  'gi',
);

export function lineOf(text, index) {
  let n = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

// URL path of a reference, relative to the site root, or null when it is not on this site.
export function sitePath(url, hosts) {
  let u = url.replace(/[?#].*$/, '');
  const m = u.match(/^(?:https?:)?\/\/([^/]+)(\/.*)$/i);
  if (m) {
    const host = m[1].toLowerCase().replace(/^www\./, '');
    if (!hosts.some((h) => h === host)) return null;
    u = m[2];
  }
  if (!u.startsWith('/')) return null; // relative: resolved by the caller
  try { u = decodeURI(u); } catch { /* keep as is */ }
  return u;
}

// WordPress keeps the upload and writes resized copies next to it:
// name-300x200.jpg, name-scaled.jpg, name-rotated.jpg, name-e1589456123456.jpg (edited).
const WP_SUFFIX = /(-\d+x\d+|-scaled|-rotated|-e\d{10,13})+$/;
export function variantKey(path) {
  const ext = extOf(path);
  const stem = path.slice(0, -(ext.length + 1));
  return `${stem.replace(WP_SUFFIX, '')}.${ext}`;
}

// Width and height from the file header (png, gif, jpeg, webp, svg); null when unknown.
export function dimensions(abs) {
  const ext = extOf(abs);
  try {
    if (ext === 'svg') {
      const s = readFileSync(abs, 'utf8').slice(0, 2000);
      const w = s.match(/<svg[^>]*\swidth="([\d.]+)/)?.[1];
      const h = s.match(/<svg[^>]*\sheight="([\d.]+)/)?.[1];
      const vb = s.match(/viewBox="[\d.-]+[ ,]+[\d.-]+[ ,]+([\d.]+)[ ,]+([\d.]+)"/);
      return w && h ? { width: +w, height: +h } : vb ? { width: +vb[1], height: +vb[2] } : null;
    }
    const fd = openSync(abs, 'r');
    const b = Buffer.alloc(65536);
    const n = readSync(fd, b, 0, b.length, 0);
    closeSync(fd);
    if (b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    if (b.toString('ascii', 0, 3) === 'GIF') return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
    if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const kind = b.toString('ascii', 12, 16);
      if (kind === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
      if (kind === 'VP8L') { const v = b.readUInt32LE(21); return { width: 1 + (v & 0x3fff), height: 1 + ((v >> 14) & 0x3fff) }; }
      if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < n) {
        if (b[i] !== 0xff) { i++; continue; }
        const marker = b[i + 1];
        const len = b.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
        }
        i += 2 + len;
      }
    }
  } catch { /* unreadable */ }
  return null;
}

export const bytes = (abs) => { try { return statSync(abs).size; } catch { return 0; } };
export const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
export const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;

export function args(argv, flags = {}) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const key = a.slice(2);
    if (flags[key] === 'bool') out[key] = true;
    else if (flags[key] === 'list') (out[key] ??= []).push(...argv[++i].split(','));
    else out[key] = argv[++i];
  }
  return out;
}

// The site's own host names, from astro.config / eleventy config / package.json "homepage".
export function siteHosts(root, extra = []) {
  const hosts = new Set(extra.map((h) => h.toLowerCase().replace(/^www\./, '')));
  for (const f of ['astro.config.mjs', 'astro.config.ts', 'astro.config.js', 'eleventy.config.js', '.eleventy.js', 'package.json']) {
    try {
      const s = readFileSync(join(root, f), 'utf8');
      for (const m of s.matchAll(/(?:site|homepage|url)["']?\s*[:=]\s*["'](https?:\/\/[^"'/]+)/g)) hosts.add(new URL(m[1]).host.replace(/^www\./, ''));
    } catch { /* missing */ }
  }
  return [...hosts];
}
