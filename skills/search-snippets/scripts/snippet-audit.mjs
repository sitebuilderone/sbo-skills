#!/usr/bin/env node
// Audits what search engines read from every page of a built site: <title>, meta description,
// robots meta, canonical, snippet blockers, plus robots.txt, sitemap.xml and the 404 page.
// Usage: node snippet-audit.mjs <dist> [--all] [--json] [--exclude <substring>]...
//   --all       list every page, not only pages with problems
//   --json      machine-readable output
//   --exclude   skip pages whose path contains this text (repeatable), e.g. --exclude /equipment/
// Lengths count characters after decoding entities and collapsing whitespace (what Google shows).
// Exit code 1 when anything is an error (missing title or description, duplicate, accidental
// noindex risk, snippet blocker, sitemap mismatch, no 404 page). No dependencies.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    all: { type: 'boolean', default: false },
    json: { type: 'boolean', default: false },
    exclude: { type: 'string', multiple: true, default: [] },
  },
});
const [root] = positionals;
if (!root) { console.error('usage: snippet-audit.mjs <dist> [--all] [--json] [--exclude <text>]'); process.exit(2); }

const TITLE = { min: 30, max: 60, hard: 65 };
const DESC = { min: 120, max: 160, hard: 170 };

const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? walk(p) : f.endsWith('.html') ? [p] : [];
});
const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…' };
const decode = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => named[n.toLowerCase()] ?? m);
const clean = (s) => decode(s).replace(/\s+/g, ' ').trim();
const metaTags = (html) => [...html.matchAll(/<meta\b[^>]*>/gis)].map((m) => m[0]);
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'))?.slice(2).find((v) => v !== undefined);
const meta = (html, name) => {
  const t = metaTags(html).find((tag) => (attr(tag, 'name') ?? '').toLowerCase() === name);
  return t ? attr(t, 'content') : undefined;
};
const urlPath = (file) => {
  const r = '/' + relative(root, file).split(sep).join('/');
  return r.replace(/index\.html$/, '').replace(/\.html$/, '');
};

const files = walk(root);
const pages = files.map((file) => {
  const html = readFileSync(file, 'utf8');
  const path = urlPath(file);
  const rawTitle = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const rawDesc = meta(html, 'description');
  const robots = [meta(html, 'robots'), meta(html, 'googlebot')].filter(Boolean).join(', ').toLowerCase();
  const canonical = html.match(/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/i)?.[0];
  return {
    path,
    title: rawTitle === undefined ? undefined : clean(rawTitle),
    titleHasNewline: rawTitle !== undefined && /\n/.test(rawTitle.trim()),
    description: rawDesc === undefined ? undefined : clean(rawDesc),
    robots,
    noindex: /\b(noindex|none)\b/.test(robots),
    canonical: canonical ? attr(canonical, 'href') : undefined,
    nosnippet: /\bnosnippet\b|max-snippet\s*:\s*0\b/.test(robots),
    dataNosnippet: /\sdata-nosnippet\b/i.test(html),
    refresh: metaTags(html).some((t) => (attr(t, 'http-equiv') ?? '').toLowerCase() === 'refresh'),
    viewport: meta(html, 'viewport') !== undefined,
    charset: /<meta\b[^>]*charset/i.test(html),
  };
});

const is404 = (p) => /^\/404\/?$/.test(p.path);
const audited = pages.filter((p) => !is404(p) && !values.exclude.some((x) => p.path.includes(x)));
const indexable = pages.filter((p) => !is404(p) && !p.noindex);

const count = (key) => audited.reduce((m, p) => (p[key] && !p.noindex ? m.set(p[key], (m.get(p[key]) ?? 0) + 1) : m), new Map());
const titleCount = count('title');
const descCount = count('description');

for (const p of audited) {
  const err = [], warn = [];
  if (!p.title) err.push('no <title>');
  else {
    if (p.title.length > TITLE.hard) err.push(`title ${p.title.length} chars (cut off in results)`);
    else if (p.title.length > TITLE.max) warn.push(`title ${p.title.length} chars (over ~${TITLE.max})`);
    if (p.title.length < TITLE.min) warn.push(`title ${p.title.length} chars (short)`);
    if (titleCount.get(p.title) > 1) err.push('duplicate title');
    if (p.titleHasNewline) warn.push('title source spans lines (formatter wrapped it)');
  }
  if (p.noindex) { p.err = err; p.warn = ['noindex (check this is intended)', ...warn]; continue; }
  if (!p.description) err.push('no meta description');
  else {
    if (p.description.length > DESC.hard) err.push(`description ${p.description.length} chars (cut off)`);
    else if (p.description.length > DESC.max) warn.push(`description ${p.description.length} chars (over ~${DESC.max})`);
    if (p.description.length < DESC.min) warn.push(`description ${p.description.length} chars (short)`);
    if (descCount.get(p.description) > 1) err.push('duplicate description');
    if (p.title && p.description.toLowerCase() === p.title.toLowerCase()) warn.push('description repeats the title');
    if ((p.description.match(/,/g) ?? []).length >= 6 && !/[.!?]/.test(p.description)) warn.push('description looks like a keyword list');
  }
  if (p.nosnippet) err.push('robots blocks snippets (nosnippet / max-snippet:0)');
  if (p.dataNosnippet) warn.push('page has data-nosnippet sections');
  if (p.refresh) warn.push('meta refresh (use a 301 instead)');
  if (!p.canonical) warn.push('no canonical');
  if (!p.viewport) warn.push('no viewport meta');
  if (!p.charset) warn.push('no charset meta');
  p.err = err; p.warn = warn;
}

// Site-level checks.
const site = { err: [], warn: [], info: [] };
const robotsTxt = join(root, 'robots.txt');
if (!existsSync(robotsTxt)) site.warn.push('no robots.txt');
else {
  const txt = readFileSync(robotsTxt, 'utf8');
  const blockAll = /^\s*disallow\s*:\s*\/\s*$/im.test(txt);
  if (blockAll) site.err.push('robots.txt has "Disallow: /" (blocks the whole site)');
  const dis = [...txt.matchAll(/^\s*disallow\s*:\s*(\S+)/gim)].map((m) => m[1]);
  const blocked = indexable.filter((p) => dis.some((d) => d !== '/' && p.path.startsWith(d)));
  if (blocked.length) site.err.push(`robots.txt blocks ${blocked.length} indexable page(s), so Google never sees their tags: ${blocked.map((p) => p.path).join(', ')}`);
  if (!/^\s*sitemap\s*:/im.test(txt)) site.warn.push('robots.txt does not name the sitemap');
}
const sitemap = ['sitemap.xml', 'sitemap-index.xml', 'sitemap-0.xml'].map((f) => join(root, f)).find(existsSync);
if (!sitemap) site.warn.push('no sitemap.xml in the build');
else {
  const xml = files.length ? readdirSync(root).filter((f) => /^sitemap.*\.xml$/.test(f)).map((f) => readFileSync(join(root, f), 'utf8')).join('\n') : '';
  const locs = new Set([...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => { try { return new URL(m[1]).pathname; } catch { return m[1]; } }).filter((p) => !p.endsWith('.xml')));
  const missing = indexable.filter((p) => !locs.has(p.path)).map((p) => p.path);
  const noindexListed = pages.filter((p) => p.noindex && locs.has(p.path)).map((p) => p.path);
  if (missing.length) site.err.push(`indexable but not in sitemap: ${missing.join(', ')}`);
  if (noindexListed.length) site.err.push(`noindex but listed in sitemap: ${noindexListed.join(', ')}`);
  site.info.push(`sitemap lists ${locs.size} URL(s); ${indexable.length} indexable page(s) built`);
}
const nf = pages.find(is404);
if (!nf) site.err.push('no 404 page in the build (404.html)');
else if (!nf.noindex) site.warn.push('404 page is not noindex');

const problems = audited.filter((p) => p.err.length || p.warn.length);
const shown = values.all ? audited : problems;
const errors = audited.reduce((n, p) => n + p.err.length, 0) + site.err.length;

if (values.json) {
  console.log(JSON.stringify({ site, pages: shown }, null, 2));
} else {
  for (const p of shown.sort((a, b) => a.path.localeCompare(b.path))) {
    console.log(`\n${p.path}${p.noindex ? '  [noindex]' : ''}`);
    console.log(`  title (${p.title?.length ?? 0}): ${p.title ?? '-'}`);
    if (!p.noindex) console.log(`  desc  (${p.description?.length ?? 0}): ${p.description ?? '-'}`);
    for (const e of p.err) console.log(`  ERROR ${e}`);
    for (const w of p.warn) console.log(`  warn  ${w}`);
  }
  console.log('\nSite');
  for (const e of site.err) console.log(`  ERROR ${e}`);
  for (const w of site.warn) console.log(`  warn  ${w}`);
  for (const i of site.info) console.log(`  info  ${i}`);
  const noindexed = pages.filter((p) => p.noindex && !is404(p)).map((p) => p.path);
  console.log(`  info  noindex pages: ${noindexed.length ? noindexed.join(', ') : 'none'}`);
  console.log(`\n${audited.length} page(s) audited, ${problems.length} with notes, ${errors} error(s).`);
}
process.exit(errors ? 1 : 0);
