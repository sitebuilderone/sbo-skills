#!/usr/bin/env node
// Simplifies page-builder markup (Bricks, Elementor, Divi, Gutenberg, Oxygen...) in HTML fragment
// files, in place. Text, links, images and their attributes stay exactly as they are; only
// presentation goes: classes are mapped to a small vocabulary (classMap) or dropped, builder ids
// and data-* attributes are removed, and decorative or empty leftovers are deleted.
//
// Usage: node simplify-markup.mjs --config cleanup.config.json [--dry-run]
// Needs parse5 in the project (npm i -D parse5). Run it from the project root.
//
// Config (JSON):
// {
//   "files": "src/content/pages",          // a folder (every *.html in it) or one file
//   "match": "\\.main\\.html$",            // optional regex on file names
//   "skip": ["home.main.html"],            // optional file names to leave alone
//   "classMap": { "brxe-section": "band", "fr-lede": "lede", "brxe-button": "btn" },
//   "dropElements": ["bricks-shape-divider", "brx-query-trail"], // classes whose element goes
//                                          // whole, but only when it holds no text, link or image
//   "dropIds": "^(brxe-|elementor-)",      // regex: id values removed (default ^brxe-)
//   "keepData": ["data-id"],               // data-* attributes kept (default none)
//   "dropAttrs": ["pubdate"],              // other attributes removed everywhere
//   "keepImgClass": false,                 // keep class on <img> (default: dropped)
//   "removeEmptyDivs": true,               // attribute-less, childless <div>s (default true)
//   "boxClass": "wrap prose",              // wrap a page whose top level has no <section>,
//                                          // <article> or element with a "wrap" class (null: never)
//   "boxedWhen": "wrap"                    // the class that counts as already boxed
// }
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';

const require = createRequire(join(process.cwd(), 'package.json'));
let parse5;
try { parse5 = await import(require.resolve('parse5')); } catch {
  console.error('parse5 is not installed in this project: npm i -D parse5');
  process.exit(2);
}
const { parseFragment, serialize } = parse5;

const { values } = parseArgs({ options: { config: { type: 'string' }, 'dry-run': { type: 'boolean' } } });
if (!values.config) { console.error('usage: simplify-markup.mjs --config cleanup.config.json [--dry-run]'); process.exit(2); }
const cfg = JSON.parse(readFileSync(values.config, 'utf8'));
const classMap = cfg.classMap ?? {};
const dropElements = cfg.dropElements ?? [];
const dropIds = new RegExp(cfg.dropIds ?? '^brxe-');
const keepData = new Set(cfg.keepData ?? []);
const dropAttrs = new Set(cfg.dropAttrs ?? []);
const removeEmptyDivs = cfg.removeEmptyDivs ?? true;
const boxClass = cfg.boxClass === undefined ? 'wrap prose' : cfg.boxClass;
const boxedWhen = cfg.boxedWhen ?? 'wrap';

const attr = (node, name) => node.attrs?.find((a) => a.name === name)?.value;
const isElement = (n) => Boolean(n.tagName);
const blank = (n) => n.nodeName === '#text' && !n.value.trim();
const classesOf = (n) => (attr(n, 'class') ?? '').split(/\s+/).filter(Boolean);
// Visible text, a link or an image anywhere inside: what must never be lost.
const hasContent = (n) => (n.nodeName === '#text' ? Boolean(n.value.trim())
  : ['a', 'img', 'iframe', 'video', 'picture', 'input', 'button', 'select', 'textarea'].includes(n.tagName)
    || (n.content ?? n).childNodes?.some(hasContent));

const unmapped = new Map();

function cleanAttrs(node) {
  const mapped = [];
  for (const c of classesOf(node)) {
    if (c in classMap) mapped.push(...String(classMap[c]).split(/\s+/).filter(Boolean));
    else unmapped.set(c, (unmapped.get(c) ?? 0) + 1);
  }
  const keepClass = node.tagName === 'img' && cfg.keepImgClass;
  node.attrs = node.attrs.filter(({ name, value }) => {
    if (name === 'class') return keepClass;
    if (name === 'id' && dropIds.test(value)) return false;
    if (name.startsWith('data-') && !keepData.has(name)) return false;
    if (dropAttrs.has(name)) return false;
    if (name === 'style' && !value.trim()) return false;
    return true;
  });
  const unique = [...new Set(mapped)];
  if (unique.length && !keepClass) node.attrs.unshift({ name: 'class', value: unique.join(' ') });
}

function walk(parent) {
  const kids = parent.childNodes ?? [];
  for (const node of [...kids]) {
    if (!isElement(node)) continue;
    if (dropElements.some((c) => classesOf(node).includes(c)) && !hasContent(node)) {
      kids.splice(kids.indexOf(node), 1);
      continue;
    }
    cleanAttrs(node);
    walk(node.content ?? node);
    if (removeEmptyDivs && node.tagName === 'div' && node.attrs.length === 0 && node.childNodes.every(blank)) {
      kids.splice(kids.indexOf(node), 1);
    }
  }
}

function simplify(html) {
  const fragment = parseFragment(html);
  walk(fragment);
  const out = serialize(fragment).trim();
  if (!boxClass) return `${out}\n`;
  const top = fragment.childNodes.filter(isElement);
  const boxed = top.some((n) => ['section', 'article', 'main'].includes(n.tagName) || classesOf(n).includes(boxedWhen));
  return boxed ? `${out}\n` : `<div class="${boxClass}">${out}</div>\n`;
}

const target = cfg.files ?? '.';
const match = cfg.match ? new RegExp(cfg.match) : /\.html?$/;
const skip = new Set(cfg.skip ?? []);
const files = statSync(target).isDirectory()
  ? readdirSync(target).filter((f) => match.test(f) && !skip.has(f)).map((f) => join(target, f))
  : [target];

for (const file of files) {
  const out = simplify(readFileSync(file, 'utf8'));
  if (!values['dry-run']) writeFileSync(file, out);
}
console.log(`${values['dry-run'] ? 'would simplify' : 'simplified'} ${files.length} file(s)`);
const left = [...unmapped].sort((a, b) => b[1] - a[1]);
if (left.length) console.log(`dropped ${left.length} unmapped class(es): ${left.slice(0, 40).map(([c, n]) => `${c}×${n}`).join(' ')}${left.length > 40 ? ' …' : ''}`);
