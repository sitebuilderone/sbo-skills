#!/usr/bin/env node
// Inventory of legacy presentation in built HTML: class frequency, inline styles, and which
// stylesheets and scripts each page loads (with their sizes when they are local files).
// Usage: node inventory.mjs <dir-of-html> [--root dist] [--top 80]
// <dir-of-html> is a build output (dist/) or a folder of HTML fragments. No dependencies.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { root: { type: 'string' }, top: { type: 'string', default: '80' } } });
const dir = positionals[0];
if (!dir) { console.error('usage: inventory.mjs <dir-of-html> [--root dist] [--top 80]'); process.exit(2); }
const root = values.root ?? dir;
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.html?$/.test(f) ? [p] : []; });
const files = walk(dir);

const classes = new Map(), sheets = new Map(), scripts = new Map();
let inlineStyleAttrs = 0, styleBlocks = 0, styleBytes = 0;
const bump = (m, k) => m.set(k, (m.get(k) ?? 0) + 1);
// Builder ids like brxe-1a2b3c or elementor-element-6f1d2 are counted as one pattern.
const norm = (c) => c.replace(/-[a-z0-9]{6,}$/i, (m) => (/\d/.test(m) ? '-<id>' : m));

for (const f of files) {
  const html = readFileSync(f, 'utf8');
  for (const [, v] of html.matchAll(/\sclass="([^"]*)"/g)) for (const c of v.split(/\s+/).filter(Boolean)) bump(classes, norm(c));
  inlineStyleAttrs += (html.match(/\sstyle="[^"]+"/g) ?? []).length;
  for (const [, css] of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) { styleBlocks += 1; styleBytes += css.length; }
  for (const [tag] of html.matchAll(/<link\b[^>]*rel=["']?stylesheet[^>]*>/g)) bump(sheets, (tag.match(/href=["']([^"']+)/) ?? [])[1]);
  for (const [tag] of html.matchAll(/<script\b[^>]*\ssrc=["'][^"']+[^>]*>/g)) bump(scripts, (tag.match(/src=["']([^"']+)/) ?? [])[1]);
}
const size = (href) => {
  if (!href || /^(https?:)?\/\//.test(href)) return 'remote';
  const p = join(root, href.split('?')[0]);
  return existsSync(p) ? `${(statSync(p).size / 1024).toFixed(1)} KB` : 'missing';
};
const top = Number(values.top);
console.log(`${files.length} HTML file(s) under ${dir}\n`);
console.log(`Stylesheets (pages that link it, size):`);
for (const [h, n] of [...sheets].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${size(h).padStart(9)}  ${h}`);
console.log(`\nScripts (pages, size):`);
for (const [h, n] of [...scripts].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${size(h).padStart(9)}  ${h}`);
console.log(`\n<style> blocks: ${styleBlocks} (${(styleBytes / 1024).toFixed(1)} KB); style="" attributes: ${inlineStyleAttrs}`);
console.log(`\nClasses: ${classes.size} distinct. Top ${top}:`);
for (const [c, n] of [...classes].sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`  ${String(n).padStart(5)}  ${c}`);
