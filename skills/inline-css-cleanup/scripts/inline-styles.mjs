#!/usr/bin/env node
// Lists the inline <style> blocks and style="" attributes in a built site, groups identical
// blocks, and labels what each holds, so you can see what a framework inlines into every page
// and what moving it to an external stylesheet would save.
// Usage: node inline-styles.mjs <dist> [--top 15] [--json]
// No dependencies. Sizes are bytes as served (whitespace counts; a formatted build looks bigger
// than a minified one, so compare runs of the same build setup).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { top: { type: 'string', default: '15' }, json: { type: 'boolean', default: false } },
});
const [root] = positionals;
if (!root) { console.error('usage: inline-styles.mjs <dist> [--top 15] [--json]'); process.exit(2); }
const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? walk(p) : f.endsWith('.html') ? [p] : [];
});

// What a block mostly is. Order matters: a font block also defines :root variables.
function kind(css) {
  const faces = (css.match(/@font-face/g) ?? []).length;
  if (faces && css.replace(/@font-face\s*\{[^}]*\}/g, '').replace(/:root\s*\{[^}]*\}/g, '').trim() === '') return 'fonts';
  if (faces) return 'fonts+other';
  if (/data-astro-cid-|\[data-v-|svelte-[a-z0-9]+/.test(css)) return 'component (scoped)';
  if (/^\s*:root\s*\{[^}]*\}\s*$/.test(css)) return 'variables';
  return 'other';
}

const pages = walk(root);
const blocks = new Map(); // hash -> { kind, bytes, pages: Set, preview }
const perPage = [];
let styleAttrs = 0, styleAttrBytes = 0;
const attrPages = new Map();

for (const file of pages) {
  const html = readFileSync(file, 'utf8');
  const rel = relative(root, file);
  let count = 0, bytes = 0;
  for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const css = m[1];
    const key = createHash('sha1').update(css.replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 10);
    const b = blocks.get(key) ?? { kind: kind(css), bytes: Buffer.byteLength(css), pages: new Set(),
      preview: css.replace(/\s+/g, ' ').trim().slice(0, 90) };
    b.pages.add(rel);
    blocks.set(key, b);
    count++; bytes += Buffer.byteLength(css);
  }
  // style="" attributes, ignoring ones inside inline <svg> (icon markup, not page styling).
  const noSvg = html.replace(/<svg\b[\s\S]*?<\/svg>/gi, '');
  for (const m of noSvg.matchAll(/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/gi)) {
    styleAttrs++; styleAttrBytes += Buffer.byteLength(m[0]);
    attrPages.set(rel, (attrPages.get(rel) ?? 0) + 1);
  }
  perPage.push({ page: rel, blocks: count, bytes });
}

const list = [...blocks.entries()].map(([hash, b]) => ({
  hash, kind: b.kind, bytes: b.bytes, pages: b.pages.size, repeated: b.bytes * b.pages.size, preview: b.preview,
})).sort((a, b) => b.repeated - a.repeated);

const byKind = {};
for (const b of list) {
  const k = (byKind[b.kind] ??= { blocks: 0, servedBytes: 0, uniqueBytes: 0 });
  k.blocks += b.pages; k.servedBytes += b.repeated; k.uniqueBytes += b.bytes;
}
const total = perPage.reduce((s, p) => s + p.bytes, 0);

if (values.json) {
  console.log(JSON.stringify({ pages: pages.length, totalBytes: total, byKind, blocks: list, perPage,
    styleAttributes: { count: styleAttrs, bytes: styleAttrBytes, pages: Object.fromEntries(attrPages) } }, null, 2));
  process.exit(0);
}

const kb = (n) => (n / 1024).toFixed(1).padStart(7) + ' KB';
console.log(`${pages.length} page(s) under ${root}`);
console.log(`Inline <style>: ${perPage.reduce((s, p) => s + p.blocks, 0)} block(s), ${kb(total).trim()} served in total, ${list.length} distinct\n`);
console.log('By kind (served = summed over every page that carries it; unique = one copy of each):');
for (const [k, v] of Object.entries(byKind).sort((a, b) => b[1].servedBytes - a[1].servedBytes))
  console.log(`  ${k.padEnd(20)} ${String(v.blocks).padStart(4)} block(s)  served ${kb(v.servedBytes)}  unique ${kb(v.uniqueBytes)}`);
console.log(`\nTop ${values.top} distinct blocks by bytes served:`);
console.log('  pages     size      served  kind                 preview');
for (const b of list.slice(0, +values.top))
  console.log(`  ${String(b.pages).padStart(5)} ${kb(b.bytes)} ${kb(b.repeated)}  ${b.kind.padEnd(20)} ${b.preview}`);
console.log('\nPages with the most inline CSS:');
for (const p of [...perPage].sort((a, b) => b.bytes - a.bytes).slice(0, 5))
  console.log(`  ${kb(p.bytes)}  ${p.blocks} block(s)  ${p.page}`);
console.log(`\nstyle="" attributes (outside inline SVG): ${styleAttrs} on ${attrPages.size} page(s), ${kb(styleAttrBytes).trim()}`);
