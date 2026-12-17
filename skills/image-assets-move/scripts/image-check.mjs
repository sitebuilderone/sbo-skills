#!/usr/bin/env node
// Check a built site after moving images into src/assets/.
//
//   node image-check.mjs <dist> [--map src/assets/images/image-map.json] [--redirects <dist>/_redirects]
//                        [--prefix /src/assets/images/] [--site example.com] [--limit 2000] [--no-redirects]
//
// Fails (exit 1) when:
//   - a source path (/src/assets/…) reached the output: the image helper missed a reference;
//   - an old image URL from the map is still used by a page, or its file is still in the output;
//   - an image a page uses (img src/srcset, source srcset, a href, CSS url(), og:image, icons) is missing;
//   - an old URL in the map has no redirect, or its redirect points at a file that is not in the output;
//   - the redirect file has more static rules than --limit (Cloudflare: 2000; 0 turns the check off).
// Warns about <img> without width and height, relative og:image URLs, and large images still served to <img>.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { walk, extOf, IMAGE_EXT, args, sitePath, mb, kb, dimensions } from './lib.mjs';

const a = args(process.argv.slice(2), { site: 'list', 'no-redirects': 'bool' });
const dist = resolve(a._[0] ?? 'dist');
const mapFile = a.map ?? 'src/assets/images/image-map.json';
const prefix = a.prefix ?? '/src/assets/images/';
const limit = Number(a.limit ?? 2000);
const hosts = (a.site ?? []).map((h) => h.replace(/^www\./, ''));
const map = existsSync(mapFile) ? JSON.parse(readFileSync(mapFile, 'utf8')) : {};
if (!existsSync(mapFile)) console.log(`(no ${mapFile}: old-URL and redirect checks skipped)`);

const fails = [];
const warns = [];
const fail = (s) => fails.push(s);
const warn = (s) => warns.push(s);

const outputFile = (url) => {
  const p = decodeURI(url.replace(/[?#].*$/, ''));
  const f = join(dist, p);
  return existsSync(f) && statSync(f).isFile() ? f : null;
};
// Site path of a URL used by a page, or null for other sites and data: URIs.
const local = (url) => {
  if (/^data:|^mailto:|^tel:|^#/.test(url)) return null;
  if (/^(?:https?:)?\/\//i.test(url)) return hosts.length ? sitePath(url, hosts) : null;
  return url.startsWith('/') ? url.replace(/[?#].*$/, '') : null;
};

let pages = 0, imgs = 0;
const served = new Map(); // file -> bytes, images pages use in <img>
for (const f of walk(dist)) {
  const ext = extOf(f.rel);
  if (!['html', 'css', 'xml', 'json', 'webmanifest', 'js', 'txt'].includes(ext)) continue;
  if (f.rel === '_redirects') continue;
  const text = readFileSync(f.abs, 'utf8');
  const where = `/${f.rel}`;
  if (text.includes(prefix)) fail(`${where}: source path ${prefix}… in the output (${text.split(prefix).length - 1}×)`);
  for (const old of Object.keys(map)) if (text.includes(old)) fail(`${where}: still uses old URL ${old}`);
  if (ext !== 'html' && ext !== 'css') continue;
  if (ext === 'html') pages++;

  const used = [];
  if (ext === 'html') {
    for (const m of text.matchAll(/<img\b[^>]*>/gi)) {
      imgs++;
      const tag = m[0];
      const src = tag.match(/\ssrc=["']([^"']+)["']/i)?.[1];
      if (src) used.push(src);
      for (const part of (tag.match(/\ssrcset=["']([^"']+)["']/i)?.[1] ?? '').split(',')) if (part.trim()) used.push(part.trim().split(/\s+/)[0]);
      if (!/\swidth=/i.test(tag) || !/\sheight=/i.test(tag)) warn(`${where}: <img src="${src}"> without width and height (layout shift)`);
      const file = src && local(src) && outputFile(local(src));
      if (file && !/\ssrcset=/i.test(tag)) served.set(file, statSync(file).size);
    }
    for (const m of text.matchAll(/<source\b[^>]*\ssrcset=["']([^"']+)["']/gi)) for (const part of m[1].split(',')) used.push(part.trim().split(/\s+/)[0]);
    for (const m of text.matchAll(/<a\b[^>]*\shref=["']([^"']+)["']/gi)) if (IMAGE_EXT.includes(extOf(m[1].replace(/[?#].*$/, '')))) used.push(m[1]);
    for (const m of text.matchAll(/<meta\b[^>]*(?:property|name)=["'](?:og:image|twitter:image)(?::url)?["'][^>]*>/gi)) {
      const c = m[0].match(/\scontent=["']([^"']+)["']/i)?.[1];
      if (!c) continue;
      if (!/^https?:\/\//.test(c)) warn(`${where}: og/twitter image is not an absolute URL: ${c}`);
      used.push(c);
    }
    // og:image:width/height must describe the file og:image points at.
    for (const m of text.matchAll(/<meta\b[^>]*og:image["'][^>]*>([\s\S]*?)(?=<meta\b[^>]*og:image["']|<\/head>)/gi)) {
      const c = m[0].match(/\scontent=["']([^"']+)["']/i)?.[1];
      const file = c && local(c) && outputFile(local(c));
      const d = file && dimensions(file);
      const w = m[1].match(/og:image:width["'][^>]*content=["'](\d+)/i)?.[1];
      const h = m[1].match(/og:image:height["'][^>]*content=["'](\d+)/i)?.[1];
      if (d && ((w && +w !== d.width) || (h && +h !== d.height))) fail(`${where}: og:image:width/height ${w}x${h} but ${c} is ${d.width}x${d.height}`);
    }
    for (const m of text.matchAll(/<link\b[^>]*rel=["'][^"']*icon[^"']*["'][^>]*>/gi)) { const h = m[0].match(/\shref=["']([^"']+)["']/i)?.[1]; if (h) used.push(h); }
  }
  for (const m of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) if (IMAGE_EXT.includes(extOf(m[1].replace(/[?#].*$/, '')))) used.push(m[1]);

  for (const u of new Set(used)) {
    const p = local(u);
    if (p && !outputFile(p) && !(p in map)) fail(`${where}: uses ${u}, not in the output`);
  }
}

// Old files still shipped.
const leftover = Object.keys(map).filter((u) => outputFile(u));
if (leftover.length) fail(`${leftover.length} old image files are still in the output (e.g. ${leftover[0]}); remove them from the public folder`);

// Redirects.
let rules = 0;
if (Object.keys(map).length && !a['no-redirects']) {
  const rf = a.redirects ?? join(dist, '_redirects');
  if (!existsSync(rf)) fail(`no ${rf}: ${Object.keys(map).length} old image URLs have no redirect`);
  else {
    const table = new Map();
    for (const line of readFileSync(rf, 'utf8').split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      rules++;
      const [from, to, code] = t.split(/\s+/);
      table.set(from, { to, code });
      try { table.set(decodeURI(from), { to, code }); } catch { /* keep */ }
    }
    let missing = 0, broken = 0;
    for (const old of Object.keys(map)) {
      const r = table.get(old) ?? table.get(encodeURI(old));
      if (!r) { if (missing++ < 5) fail(`no redirect for ${old}`); continue; }
      if (!['301', '308'].includes(r.code ?? '')) warn(`${old}: redirect is ${r.code ?? 'no code'}, not 301`);
      const tp = local(r.to);
      if (tp && !outputFile(tp) && broken++ < 5) fail(`${old} redirects to ${r.to}, which is not in the output`);
    }
    if (missing > 5) fail(`… ${missing - 5} more old URLs without a redirect`);
    if (limit && rules > limit) fail(`${rules} redirect rules: over the host's limit of ${limit}`);
    else if (limit && rules > limit * 0.9) warn(`${rules} redirect rules: near the host's limit of ${limit}`);
  }
}

// Sizes.
let totalImages = 0, count = 0;
for (const f of walk(dist)) if (IMAGE_EXT.includes(extOf(f.rel))) { totalImages += statSync(f.abs).size; count++; }
const heavy = [...served].filter(([, b]) => b > 500 * 1024).sort((x, y) => y[1] - x[1]);
for (const [file, b] of heavy.slice(0, 10)) warn(`${file.slice(dist.length)}: ${kb(b)} served to <img> without srcset`);

console.log(`${pages} pages, ${imgs} <img>, ${count} image files in the output (${mb(totalImages)}), ${Object.keys(map).length} old URLs in the map, ${rules} redirect rules`);
const show = (label, list) => {
  if (!list.length) return;
  const uniq = [...new Set(list)];
  console.log(`\n${label} (${uniq.length}):\n  ${uniq.slice(0, 40).join('\n  ')}${uniq.length > 40 ? `\n  … ${uniq.length - 40} more` : ''}`);
};
show('FAIL', fails);
show('warn', warns);
console.log(fails.length ? '\nNot done.' : '\nAll checks passed.');
process.exit(fails.length ? 1 : 0);
