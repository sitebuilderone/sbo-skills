#!/usr/bin/env node
// Apply a reviewed image plan (from image-inventory.mjs): move each original into the target folder under
// its new name, delete the size copies, rewrite every reference in the scanned source folders, and write
// <target>/image-map.json (every old URL -> new file name), which the build reads for redirects.
//
//   node image-move.mjs image-plan.json            dry run: what would change
//   node image-move.mjs image-plan.json --apply    do it (git mv / git rm when the files are tracked)
//
// "name" per image: a new file name (kebab-case, same format), "keep" (stays in public/, untouched) or
// "delete" (removed with its copies; no redirect; only with the owner's OK).
// References become:
//   markdown (.md/.mdx) and CSS in the source folder: a relative path to the new file (the build resolves it);
//   everything else: /<target>/<name>, e.g. /src/assets/images/oak-pruning.jpg, which the site's image helper
//   turns into optimized files at build time (see references/astro.md). No such path may reach the build output.
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync, readdirSync, rmdirSync, statSync } from 'node:fs';
import { join, resolve, dirname, relative, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
import { TEXT_EXT, URL_RE, extOf, walk, sitePath, args } from './lib.mjs';

const a = args(process.argv.slice(2), { apply: 'bool' });
if (!a._[0]) { console.error('usage: image-move.mjs <image-plan.json> [--apply]'); process.exit(2); }
const plan = JSON.parse(readFileSync(a._[0], 'utf8'));
const root = plan.root;
const target = plan.target;
const apply = !!a.apply;

// 1. Validate names.
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(jpg|png|gif|webp|avif|svg|ico)$/;
const errors = [];
const used = new Map();
let existing = {};
const mapFile = join(root, target, 'image-map.json');
if (existsSync(mapFile)) existing = JSON.parse(readFileSync(mapFile, 'utf8'));
const taken = new Set(Object.values(existing));
for (const img of plan.images) {
  const n = img.name;
  if (n === 'keep' || n === 'delete') continue;
  if (!n) { errors.push(`${img.key}: no name`); continue; }
  if (!NAME.test(n)) errors.push(`${img.key}: "${n}" is not a lowercase kebab-case file name`);
  const want = extOf(img.original).replace('jpeg', 'jpg');
  if (extOf(n) !== want) errors.push(`${img.key}: "${n}" changes the format (.${want}); keep the extension, the build converts`);
  if (used.has(n)) errors.push(`${img.key}: "${n}" is also used by ${used.get(n)}`);
  if (taken.has(n) || existsSync(join(root, target, n))) errors.push(`${img.key}: ${target}/${n} already exists`);
  used.set(n, img.key);
}
if (errors.length) { console.error(`Plan not applied, ${errors.length} problem(s):\n  ${errors.join('\n  ')}`); process.exit(1); }

// 2. Old URL -> image.
const byUrl = new Map();
for (const img of plan.images) for (const url of [img.original, ...img.copies]) byUrl.set(url, img);

// 3. Rewrite references.
const changes = []; // { file, count, kinds }
const handEdits = [];
let refCount = 0;
for (const dir of plan.scan) {
  for (const f of walk(join(root, dir))) {
    const ext = extOf(f.rel);
    if (!TEXT_EXT.includes(ext)) continue;
    if (statSync(f.abs).size > 8 * 1048576) continue;
    const rel = `${dir}/${f.rel}`;
    if (rel === `${target}/image-map.json`) continue;
    const text = readFileSync(f.abs, 'utf8');
    let count = 0;
    const next = text.replace(URL_RE, (whole, url) => {
      let path = sitePath(url, plan.hosts);
      if (path === null && !/^(?:https?:)?\/\//i.test(url)) {
        const pubRel = relative(join(root, plan.public), resolve(dirname(f.abs), url)).split(sep).join('/');
        if (!pubRel.startsWith('..')) path = `/${pubRel}`;
      }
      const img = path && byUrl.get(path);
      if (!img || img.name === 'keep') return whole;
      if (img.name === 'delete') { handEdits.push(`${rel}: still refers to deleted ${path}`); return whole; }
      count++;
      if (['md', 'mdx', 'markdoc', 'css', 'scss', 'sass', 'less'].includes(ext)) {
        const r = relative(dirname(f.abs), join(root, target, img.name)).split(sep).join('/');
        return r.startsWith('.') ? r : `./${r}`;
      }
      return `/${target}/${img.name}`;
    });
    if (!count) continue;
    refCount += count;
    changes.push({ file: rel, count });
    if (['astro', 'jsx', 'tsx', 'vue', 'svelte'].includes(ext)) handEdits.push(`${rel}: ${count} reference(s); use the framework's image component or import (see references)`);
    if (apply) writeFileSync(f.abs, next);
  }
}

// 4. Move originals, delete copies.
const tracked = (() => {
  try { return new Set(execFileSync('git', ['-C', root, 'ls-files', '-z', plan.public], { maxBuffer: 1 << 28 }).toString().split('\0')); }
  catch { return new Set(); }
})();
const git = (...cmd) => execFileSync('git', ['-C', root, ...cmd], { stdio: 'pipe' });
const pub = (url) => `${plan.public}${url}`;
let moved = 0, deleted = 0, freed = 0;
const map = { ...existing };
if (apply) mkdirSync(join(root, target), { recursive: true });
const dirs = new Set();
for (const img of plan.images) {
  if (img.name === 'keep') continue;
  const remove = img.name === 'delete' ? [img.original, ...img.copies] : img.copies;
  if (img.name !== 'delete') {
    const from = pub(img.original);
    const to = `${target}/${img.name}`;
    if (apply) tracked.has(from) ? git('mv', from, to) : renameSync(join(root, from), join(root, to));
    moved++;
    for (const url of [img.original, ...img.copies]) map[url] = img.name;
  }
  for (const url of remove) {
    const p = pub(url);
    if (apply) tracked.has(p) ? git('rm', '-q', p) : existsSync(join(root, p)) && unlinkSync(join(root, p));
    deleted++;
  }
  freed += img.copiesBytes ?? 0;
  for (const url of [img.original, ...img.copies]) dirs.add(dirname(join(root, pub(url))));
}
if (apply) {
  const sorted = Object.fromEntries(Object.entries(map).sort(([x], [y]) => x.localeCompare(y)));
  writeFileSync(mapFile, `${JSON.stringify(sorted, null, 2)}\n`);
  // Remove folders the move emptied (year/month folders), up to the public folder.
  const stop = join(root, plan.public);
  for (let d of [...dirs].sort((x, y) => y.length - x.length)) {
    while (d.startsWith(stop) && d !== stop && existsSync(d) && !readdirSync(d).length) { rmdirSync(d); d = dirname(d); }
  }
}

const redirects = plan.images.filter((i) => i.name !== 'keep' && i.name !== 'delete').reduce((s, i) => s + 1 + i.copies.length, 0);
console.log(`${apply ? 'Applied' : 'Dry run'}: ${moved} images to ${target}/, ${deleted} files deleted (${(freed / 1048576).toFixed(1)} MB of size copies), ${refCount} references in ${changes.length} files.`);
console.log(`Old URLs in ${target}/image-map.json (each needs a redirect): ${redirects}${Object.keys(existing).length ? ` (+${Object.keys(existing).length} from an earlier move)` : ''}`);
for (const c of changes.slice(0, apply ? 0 : 12)) console.log(`  ${c.file}: ${c.count}`);
if (!apply && changes.length > 12) console.log(`  … ${changes.length - 12} more files`);
if (handEdits.length) console.log(`\nEdit by hand:\n  ${[...new Set(handEdits)].join('\n  ')}`);
if (plan.untouched && Object.keys(plan.untouched).length) console.log(`\nNot touched (outside ${plan.scan.join(', ')}): ${Object.entries(plan.untouched).map(([d, n]) => `${d}/ ${n}`).join(', ')}`);
if (!apply) console.log('\nNothing written. Add --apply to do it.');
