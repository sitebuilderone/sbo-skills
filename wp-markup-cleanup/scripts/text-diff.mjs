#!/usr/bin/env node
// Compares the visible text, links and image sources of every page in two builds, so a markup
// clean-up can prove it changed presentation only. For repos without their own content gates.
// Usage: node text-diff.mjs <before-dist> <after-dist> [--scope main|body]
// --scope main (default): text inside <main> (or the whole body when a page has none), minus
// header/nav/footer/aside; body: the whole <body>. No dependencies.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { scope: { type: 'string', default: 'main' } } });
const [before, after] = positionals;
if (!before || !after) { console.error('usage: text-diff.mjs <before-dist> <after-dist> [--scope main|body]'); process.exit(2); }
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.html$/.test(f) ? [p] : []; });

// Named entities WordPress and page builders commonly write; numeric ones are decoded generally.
const NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", hellip: '…', ndash: '–', mdash: '—',
  lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', laquo: '«', raquo: '»', copy: '©', reg: '®',
  trade: '™', deg: '°', times: '×', middot: '·', bull: '•', euro: '€', pound: '£', cent: '¢', frac12: '½', frac14: '¼', frac34: '¾' };
const decode = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z0-9]+);/gi, (m, name) => NAMED[name.toLowerCase()] ?? m)
  .replace(/\u00a0/g, ' ');
function extract(html) {
  let body = (html.match(/<body[^>]*>([\s\S]*)<\/body>/i) ?? [, html])[1];
  body = body.replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  if (values.scope === 'main') {
    const m = body.match(/<main\b[^>]*>([\s\S]*)<\/main>/i);
    if (m) body = m[1];
    body = body.replace(/<(header|nav|footer|aside)\b[\s\S]*?<\/\1>/gi, ' ');
  }
  // In-page anchors (#main, #footer) are reported but never fail: skip links change targets.
  const links = [...body.matchAll(/<a\b[^>]*\shref=["']([^"']*)/gi)].map((m) => m[1]).filter((h) => !h.startsWith('#'));
  const anchors = [...body.matchAll(/<a\b[^>]*\shref=["'](#[^"']*)/gi)].map((m) => m[1]);
  const media = [...body.matchAll(/<(?:img|source|video|iframe)\b[^>]*\ssrc=["']([^"']*)/gi)].map((m) => m[1]);
  const text = decode(body.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  return { text, links, media, anchors };
}
const diffList = (a, b) => ({ gone: a.filter((x) => !b.includes(x)), added: b.filter((x) => !a.includes(x)) });
function firstDiff(a, b) {
  const wa = a.split(' '), wb = b.split(' ');
  let i = 0; while (i < wa.length && wa[i] === wb[i]) i += 1;
  return `…${wa.slice(Math.max(0, i - 5), i + 8).join(' ')}…  ⟶  …${wb.slice(Math.max(0, i - 5), i + 8).join(' ')}…`;
}
let failed = 0, checked = 0;
for (const fb of walk(before)) {
  const rel = relative(before, fb), fa = join(after, rel);
  if (!existsSync(fa)) { console.log(`MISSING  ${rel}`); failed += 1; continue; }
  checked += 1;
  const a = extract(readFileSync(fb, 'utf8')), b = extract(readFileSync(fa, 'utf8'));
  const problems = [];
  if (a.text !== b.text) problems.push(`text: ${firstDiff(a.text, b.text)}`);
  for (const [k, d] of [['links', diffList(a.links, b.links)], ['media', diffList(a.media, b.media)]]) {
    if (d.gone.length) problems.push(`${k} gone: ${d.gone.slice(0, 5).join(', ')}`);
    if (d.added.length) problems.push(`${k} added: ${d.added.slice(0, 5).join(', ')}`);
  }
  const anchorDiff = diffList(a.anchors, b.anchors);
  const notes = anchorDiff.gone.length || anchorDiff.added.length ? `  (note: in-page anchors ${anchorDiff.gone.join(' ')} -> ${anchorDiff.added.join(' ')})` : '';
  if (problems.length) { failed += 1; console.log(`DIFF     ${rel}\n  ${problems.join('\n  ')}${notes ? `\n${notes}` : ''}`); }
  else if (notes) console.log(`OK       ${rel}\n${notes}`);
}
console.log(`\n${checked} page(s) compared, ${failed} with differences`);
process.exit(failed ? 1 : 0);
