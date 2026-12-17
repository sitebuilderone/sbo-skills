#!/usr/bin/env node
// Inventory a site's images before moving them into src/assets/.
//
//   node image-inventory.mjs [root] [--public public] [--src src] [--scan dir,dir] [--from /wp-content/uploads/]
//                            [--site example.com] [--target src/assets/images] [--out image-plan.json] [--json]
//
// Finds every image file under the public folder (except files that must keep a fixed root URL, such as
// favicon.ico), groups each original with the size copies a CMS wrote next to it (WordPress -300x200,
// -scaled, -e1589…), finds every reference to any of them in the source folders, and writes a draft plan:
// one entry per original with its copies, references (file, line, kind, alt) and a suggested file name.
// Fill in "name" for each entry, then run image-move.mjs on the plan. Writes nothing else.
import { existsSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, resolve, dirname, relative, sep } from 'node:path';
import {
  IMAGE_EXT, TEXT_EXT, FIXED_URL, REMOTE_HOSTS, URL_RE, extOf, walk, lineOf, sitePath, variantKey,
  dimensions, bytes, mb, args, siteHosts,
} from './lib.mjs';

const a = args(process.argv.slice(2), { src: 'list', scan: 'list', from: 'list', site: 'list', json: 'bool' });
const root = resolve(a._[0] ?? '.');
const publicDir = a.public ?? 'public';
const srcDirs = a.src ?? ['src'];
const scanDirs = [...srcDirs, ...(a.scan ?? [])];
const target = a.target ?? 'src/assets/images';
const out = a.out ?? 'image-plan.json';
const from = (a.from ?? []).map((p) => (p.startsWith('/') ? p : `/${p}`));
const hosts = siteHosts(root, a.site ?? []);

if (!existsSync(join(root, publicDir))) {
  console.error(`No ${publicDir}/ in ${root}. Pass --public <dir> (the folder served at the site root).`);
  process.exit(2);
}

// 1. Image files in the public folder, by URL path.
const files = new Map(); // url path -> { abs, url, bytes }
const skipped = [];
for (const f of walk(join(root, publicDir))) {
  if (!IMAGE_EXT.includes(extOf(f.rel))) continue;
  const url = `/${f.rel}`;
  if (FIXED_URL.test(url)) { skipped.push({ url, reason: 'fixed root URL (browser or crawler asks for it by name)' }); continue; }
  if (from.length && !from.some((p) => url.startsWith(p))) continue;
  files.set(url, { abs: f.abs, url, bytes: bytes(f.abs) });
}

// 2. Group copies under their original.
const groups = new Map(); // key -> [file]
for (const file of files.values()) {
  const key = variantKey(file.url);
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(file);
}

// 3. References in the source folders.
const refs = new Map(); // url path -> [ref]
const remote = [];
const KIND_BY_EXT = {
  astro: 'component', jsx: 'component', tsx: 'component', vue: 'component', svelte: 'component',
  html: 'template', htm: 'template', njk: 'template', liquid: 'template', hbs: 'template', webc: 'template',
  md: 'markdown', mdx: 'markdown', markdoc: 'markdown',
  css: 'css', scss: 'css', sass: 'css', less: 'css',
  json: 'data', yaml: 'data', yml: 'data', toml: 'data',
  js: 'code', mjs: 'code', cjs: 'code', ts: 'code', mts: 'code',
};
const META = /(og:image|twitter:image|itemprop=\\?["']image|["']?image["']?\s*:|thumbnailUrl|["']logo["']\s*:|rel=\\?["']?(?:icon|apple-touch-icon|preload|image_src))[^<>]{0,160}$/i;

function kindOf(rel, text, index) {
  const before = text.slice(Math.max(0, index - 200), index);
  if (META.test(before)) return 'meta';
  if (/url\(\s*\\?["']?$/i.test(before)) return 'css-url';
  const base = KIND_BY_EXT[extOf(rel)] ?? 'other';
  if ((base === 'data' || base === 'code') && insideTag(text, index)) return `${base}-html`;
  return base;
}

// True when the reference sits inside an <img>, <source> or <a> tag written in a string (HTML in JSON or JS).
function insideTag(text, index) {
  const open = Math.max(text.lastIndexOf('<img', index), text.lastIndexOf('<source', index), text.lastIndexOf('<a ', index));
  return open >= 0 && index - open < 4000 && !text.slice(open + 1, index).includes('>');
}

function altOf(text, index) {
  const open = text.lastIndexOf('<img', index);
  if (open < 0 || index - open > 2000) return null;
  const close = text.indexOf('>', index);
  const tag = text.slice(open, close + 1);
  if (tag.slice(5).includes('<')) return null;
  return tag.match(/\salt=\\?["']([^"'\\]*)/)?.[1] ?? null;
}

let scanned = 0;
for (const dir of scanDirs) {
  for (const f of walk(join(root, dir))) {
    if (!TEXT_EXT.includes(extOf(f.rel))) continue;
    if (statSync(f.abs).size > 8 * 1048576) continue;
    const rel = `${dir}/${f.rel}`;
    const text = readFileSync(f.abs, 'utf8');
    scanned++;
    for (const m of text.matchAll(URL_RE)) {
      const url = m[1];
      if (REMOTE_HOSTS.test(url)) { remote.push({ url: m[0], file: rel, line: lineOf(text, m.index) }); continue; }
      let path = sitePath(url, hosts);
      if (path === null && !/^(?:https?:)?\/\//i.test(url)) {
        // Relative reference: resolve against the referencing file, then see if it lands in public/.
        const absTarget = resolve(dirname(f.abs), url);
        const pubRel = relative(join(root, publicDir), absTarget).split(sep).join('/');
        if (!pubRel.startsWith('..')) path = `/${pubRel}`;
      }
      if (!path || !files.has(path)) continue;
      if (!refs.has(path)) refs.set(path, []);
      refs.get(path).push({ file: rel, line: lineOf(text, m.index), kind: kindOf(rel, text, m.index), url: m[0], alt: altOf(text, m.index) });
    }
  }
}

// 4. Old paths outside the scanned folders: reported, never changed (captures, baselines, docs).
const untouched = new Map();
const scanTops = new Set(scanDirs.map((d) => d.split('/')[0]));
for (const f of walk(root)) {
  const top = f.rel.split('/')[0];
  if (scanTops.has(top) || top === publicDir || !f.rel.includes('/') || !TEXT_EXT.includes(extOf(f.rel))) continue;
  if (statSync(f.abs).size > 8 * 1048576) continue;
  const text = readFileSync(f.abs, 'utf8');
  for (const m of text.matchAll(URL_RE)) {
    const path = sitePath(m[1], hosts);
    if (path && files.has(path)) untouched.set(top, (untouched.get(top) ?? 0) + 1);
  }
}

// 5. Draft names. Generic camera or CMS names are flagged: look at the picture before naming it.
const GENERIC = /^(img|dsc|dscn|dcim|pxl|screenshot|screen-shot|image|photo|pic|untitled|unnamed|whatsapp|fb|mvimg|p\d+|\d+)([-_ ]|\d|$)/i;
function suggest(key) {
  const ext = extOf(key);
  const base = key.split('/').pop().slice(0, -(ext.length + 1));
  const slug = base
    .replace(/^cropped-/i, '')
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/%20|[\s_+.]+/g, '-')
    .replace(/[()[\]{}'"!,]/g, '')
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return { suggested: `${slug || 'image'}.${ext === 'jpeg' ? 'jpg' : ext}`, look: GENERIC.test(base) || /-\d+$/.test(slug) || slug.length < 6 };
}

const images = [];
for (const [key, group] of groups) {
  // The original is the file without a size suffix; if WordPress kept only copies, the largest one.
  const withDims = group.map((f) => ({ ...f, dims: dimensions(f.abs) }));
  const original = withDims.find((f) => f.url === key)
    ?? withDims.sort((x, y) => (y.dims?.width ?? 0) * (y.dims?.height ?? 0) - (x.dims?.width ?? 0) * (x.dims?.height ?? 0) || y.bytes - x.bytes)[0];
  const r = group.flatMap((f) => refs.get(f.url) ?? []);
  const { suggested, look } = suggest(key);
  images.push({
    key,
    original: original.url,
    file: `${publicDir}${original.url}`,
    width: original.dims?.width ?? null,
    height: original.dims?.height ?? null,
    bytes: original.bytes,
    copies: group.filter((f) => f !== original && f.url !== original.url).map((f) => f.url).sort(),
    copiesBytes: group.filter((f) => f.url !== original.url).reduce((s, f) => s + f.bytes, 0),
    refs: r,
    alts: [...new Set(r.map((x) => x.alt).filter(Boolean))],
    suggested,
    look,
    name: null,
  });
}
images.sort((x, y) => x.key.localeCompare(y.key));

// Name clashes among suggestions: flag both.
const seen = new Map();
for (const img of images) seen.set(img.suggested, (seen.get(img.suggested) ?? 0) + 1);
for (const img of images) if (seen.get(img.suggested) > 1) img.look = true;

const plan = {
  version: 1,
  root,
  public: publicDir,
  target,
  scan: scanDirs,
  hosts,
  from,
  images,
  remote,
  skipped,
  untouched: Object.fromEntries(untouched),
};
writeFileSync(resolve(root, out), `${JSON.stringify(plan, null, 2)}\n`);

if (a.json) { console.log(JSON.stringify(plan, null, 2)); process.exit(0); }

const byKind = {};
for (const img of images) for (const r of img.refs) byKind[r.kind] = (byKind[r.kind] ?? 0) + 1;
const totalBytes = images.reduce((s, i) => s + i.bytes + i.copiesBytes, 0);
const copies = images.reduce((s, i) => s + i.copies.length, 0);
const unreferenced = images.filter((i) => !i.refs.length);
const tops = {};
for (const f of files.values()) { const t = f.url.split('/').slice(0, 3).join('/'); tops[t] = (tops[t] ?? 0) + 1; }

console.log(`Images in ${publicDir}/: ${files.size} files, ${mb(totalBytes)}`);
for (const [t, n] of Object.entries(tops).sort((x, y) => y[1] - x[1]).slice(0, 8)) console.log(`  ${t}/…  ${n}`);
console.log(`Originals: ${images.length}  (+${copies} size copies, ${mb(images.reduce((s, i) => s + i.copiesBytes, 0))})`);
console.log(`Referenced: ${images.length - unreferenced.length}   unreferenced: ${unreferenced.length}`);
console.log(`References in ${scanDirs.join(', ')} (${scanned} files): ${Object.entries(byKind).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}`);
console.log(`Names to check by looking at the picture: ${images.filter((i) => i.look).length}`);
if (remote.length) console.log(`Remote builder-CDN references (download first, not moved): ${remote.length}, e.g. ${remote[0].file}:${remote[0].line}`);
if (skipped.length) console.log(`Kept in ${publicDir}/ (fixed URL): ${skipped.map((s) => s.url).join(', ')}`);
if (untouched.size) console.log(`Old paths outside ${scanDirs.join(', ')} (left as they are): ${[...untouched].map(([d, n]) => `${d}/ ${n}`).join(', ')}`);
const big = images.filter((i) => i.bytes > 25 * 1048576);
if (big.length) console.log(`Over 25 MiB (too big for Cloudflare static assets even after the move): ${big.map((i) => i.key).join(', ')}`);
console.log(`\nPlan written to ${out}. Fill in "name" for every image, then: node image-move.mjs ${out}`);
