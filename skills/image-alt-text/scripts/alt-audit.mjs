#!/usr/bin/env node
// Lists every <img> in a built site with its alt text status, grouped by image, so you can see
// which images an SEO checker or Bing Webmaster Tools will report as missing alt.
// Usage: node alt-audit.mjs <dist> [--all] [--json]
//   --all   also list images whose alt looks fine (default: only problems)
//   --json  machine-readable output
// Exit code 1 when any image has missing, bare or empty alt, so it can gate a build.
// No dependencies. Context (inside a labelled link or button, or an aria-hidden link) is found
// with a simple backwards scan, not a full HTML parser: treat it as a hint and read the source.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, basename } from 'node:path';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { all: { type: 'boolean', default: false }, json: { type: 'boolean', default: false } },
});
const [root] = positionals;
if (!root) { console.error('usage: alt-audit.mjs <dist> [--all] [--json]'); process.exit(2); }
const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? walk(p) : f.endsWith('.html') ? [p] : [];
});

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}(?:\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+)))?(?=[\\s/>])`, 'i'));
  if (!m) return undefined;              // attribute absent
  if (m[1] === undefined) return null;   // bare attribute (alt with no value)
  return m[2] ?? m[3] ?? m[4] ?? '';
};

// Readable image name: drop folders, query strings and build hashes (name.Ab12Cd_3x.webp).
const imageName = (src) => {
  if (!src) return '(no src)';
  const file = basename(src.split(/[?#]/)[0]);
  return file.replace(/\.[A-Za-z0-9_-]{6,}(?=\.[a-z0-9]+$)/i, '');
};

const GENERIC = /^(image|img|photo|picture|pic|graphic|logo|icon|banner|hero|thumbnail|untitled|placeholder|default|null|undefined|alt|alt text)\d*$/i;
const status = (alt, src) => {
  if (alt === undefined) return 'missing';
  if (alt === null) return 'bare';
  if (alt.trim() === '') return 'empty';
  const a = alt.trim();
  if (GENERIC.test(a)) return 'generic';
  if (/\.(jpe?g|png|webp|avif|gif|svg)$/i.test(a) || (src && a === imageName(src))) return 'filename';
  if (/^(an?\s+)?(image|picture|photo|graphic)\s+of\b/i.test(a)) return 'redundant-prefix';
  if (a.length > 150) return 'long';
  return 'ok';
};
const FAILING = new Set(['missing', 'bare', 'empty']);

// Nearest open <a> or <button> before the image, if it is not closed in between.
function context(html, index) {
  const before = html.slice(Math.max(0, index - 4000), index);
  const opens = [...before.matchAll(/<(a|button)\b[^>]*>/gi)];
  const open = opens.at(-1);
  if (!open) return '';
  const after = before.slice(open.index + open[0].length);
  if (new RegExp(`</${open[1]}\\s*>`, 'i').test(after)) return '';
  const label = attr(open[0], 'aria-label');
  if (attr(open[0], 'aria-hidden') === 'true') return `inside aria-hidden <${open[1]}>`;
  if (label) return `inside <${open[1]} aria-label="${label}">`;
  return `inside <${open[1]}> (alt becomes its name)`;
}

const images = new Map(); // name -> { src, statuses, alts, pages, title, context }
let total = 0, withTitle = 0;
const pages = walk(root);
for (const file of pages) {
  const html = readFileSync(file, 'utf8');
  const page = '/' + relative(root, file).replace(/index\.html$/, '');
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    total++;
    const tag = m[0];
    const src = attr(tag, 'src') || (attr(tag, 'srcset') || '').split(/\s/)[0];
    const alt = attr(tag, 'alt');
    const title = attr(tag, 'title');
    if (title) withTitle++;
    const name = imageName(src);
    const s = status(alt, src);
    const e = images.get(name) ?? { src, statuses: new Set(), alts: new Set(), pages: new Set(), count: 0, contexts: new Set() };
    e.statuses.add(s); e.alts.add(alt ?? '(none)'); e.pages.add(page); e.count++;
    const c = context(html, m.index); if (c) e.contexts.add(c);
    images.set(name, e);
  }
}

const rows = [...images.entries()].map(([name, e]) => ({
  image: name, src: e.src, uses: e.count, pages: [...e.pages], statuses: [...e.statuses],
  alts: [...e.alts], contexts: [...e.contexts],
}));
const failing = rows.filter((r) => r.statuses.some((s) => FAILING.has(s)));
const warnings = rows.filter((r) => !failing.includes(r) && r.statuses.some((s) => s !== 'ok'));
const counts = {};
for (const r of rows) for (const s of r.statuses) counts[s] = (counts[s] ?? 0) + 1;

if (values.json) {
  console.log(JSON.stringify({ pages: pages.length, imgTags: total, distinctImages: rows.length,
    withTitle, counts, failing, warnings, ...(values.all ? { all: rows } : {}) }, null, 2));
  process.exit(failing.length ? 1 : 0);
}

console.log(`${pages.length} page(s), ${total} <img> tag(s), ${rows.length} distinct image(s) under ${root}`);
console.log(`Status per distinct image: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}`);
console.log(`<img> with a title attribute: ${withTitle} of ${total} (not needed for SEO; see SKILL.md)\n`);
const show = (label, list) => {
  if (!list.length) return;
  console.log(label);
  for (const r of list) {
    console.log(`  ${r.image}  [${r.statuses.join(', ')}]  ${r.uses} use(s) on ${r.pages.length} page(s)`);
    for (const a of r.alts) console.log(`    alt: ${a === '' ? '""' : a}`);
    for (const c of r.contexts) console.log(`    ${c}`);
    console.log(`    e.g. ${r.pages.slice(0, 3).join(', ')}${r.pages.length > 3 ? ', …' : ''}`);
  }
  console.log('');
};
show('Fix (missing, bare or empty alt):', failing);
show('Review (generic, file name, "image of", over 150 characters):', warnings);
if (values.all) show('Fine:', rows.filter((r) => r.statuses.every((s) => s === 'ok')));
if (!failing.length && !warnings.length) console.log('Every image has alt text that looks fine. Still read a few against the images.');
process.exit(failing.length ? 1 : 0);
