#!/usr/bin/env node
// Checks a built site's three discovery files against its pages:
//   1. the HTML sitemap page (/sitemap/, /site-map/, sitemap.html, or a page titled "Sitemap"):
//      exists, is linked from other pages, links to every indexable page;
//   2. every XML sitemap in the build (sitemap.xml, sitemap-index.xml + sitemap-0.xml,
//      sitemap_index.xml, wp-sitemap.xml, page-sitemap.xml, ...), an index followed to its
//      children: valid, one origin, absolute https URLs, and exactly the indexable pages;
//   3. robots.txt: exists, does not block indexable pages, and its Sitemap: lines are absolute
//      URLs naming a sitemap that is in the build.
// Usage: node sitemap-robots-check.mjs <dist> [--origin https://www.example.com] [--json]
//          [--exclude <text>]... [--no-html-sitemap]
//   --origin           production origin the sitemap must use (default: the home page canonical)
//   --exclude          leave out pages whose path contains this text (repeatable)
//   --no-html-sitemap  the owner chose to have no HTML sitemap page: don't report it missing
// A page is indexable when it is not noindex, has no meta refresh and its canonical (if any)
// is itself. A preview build (robots.txt "Disallow: /" and one noindex robots tag on every page)
// is checked as if its indexing switch were on, and says so. Exit 1 on any error. No dependencies.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    origin: { type: 'string' },
    json: { type: 'boolean', default: false },
    exclude: { type: 'string', multiple: true, default: [] },
    'no-html-sitemap': { type: 'boolean', default: false },
  },
});
const [root] = positionals;
if (!root || !existsSync(root) || !statSync(root).isDirectory()) {
  console.error('usage: sitemap-robots-check.mjs <dist> [--origin <url>] [--json] [--exclude <text>]... [--no-html-sitemap]');
  process.exit(2);
}

const out = { html: [], xml: [], robots: [], info: [] };
const err = (section, msg) => out[section].push({ level: 'error', msg });
const warn = (section, msg) => out[section].push({ level: 'warn', msg });
const info = (section, msg) => out[section].push({ level: 'info', msg });
const list = (items, max = 12) => (items.length > max ? `${items.slice(0, max).join(', ')} … (+${items.length - max})` : items.join(', '));

// ---------- pages ----------
const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const files = walk(root);
const rel = (file) => '/' + relative(root, file).split(sep).join('/');
const pagePath = (file) => rel(file).replace(/index\.html$/, '').replace(/\.html$/, '');
const norm = (p) => {
  let s = p;
  try { s = decodeURI(p); } catch { /* keep */ }
  return s.length > 1 ? s.replace(/\/+$/, '') : s;
};
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(2).find((v) => v !== undefined);
const amp = (s) => s.replace(/&amp;/g, '&');
const is404 = (path) => /^\/404(\/|$)/.test(path);
const isVerification = (file) => /\/google[0-9a-f]+\.html$|\/yandex_[0-9a-f]+\.html$/i.test(rel(file));

const pages = files.filter((f) => f.endsWith('.html') && !isVerification(f)).map((file) => {
  const html = readFileSync(file, 'utf8');
  const metas = [...html.matchAll(/<meta\b[^>]*>/gis)].map((m) => m[0]);
  const robots = metas.filter((t) => /^(robots|googlebot)$/i.test(attr(t, 'name') ?? '')).map((t) => (attr(t, 'content') ?? '').trim());
  const canonicalTag = html.match(/<link\b[^>]*\brel\s*=\s*["']?canonical\b[^>]*>/i)?.[0];
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, ' ').trim() ?? '';
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() ?? '';
  const links = [...html.matchAll(/<a\b[^>]*>/gis)].map((m) => attr(m[0], 'href')).filter(Boolean).map(amp);
  return {
    file, path: pagePath(file), robots, title, h1, links,
    canonical: canonicalTag ? amp(attr(canonicalTag, 'href') ?? '') : null,
    refresh: metas.some((t) => /^refresh$/i.test(attr(t, 'http-equiv') ?? '')),
  };
}).filter((p) => !values.exclude.some((x) => p.path.includes(x)));

// Origin: --origin, else the home page canonical, else the most common canonical origin.
const originOf = (u) => { try { return new URL(u).origin; } catch { return null; } };
const counts = new Map();
for (const p of pages) { const o = p.canonical && originOf(p.canonical); if (o) counts.set(o, (counts.get(o) ?? 0) + 1); }
const home = pages.find((p) => p.path === '/');
let origin = values.origin ? originOf(values.origin) : (home?.canonical && originOf(home.canonical)) || [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
const originSource = values.origin ? '--origin' : origin ? 'page canonicals' : null;

// ---------- robots.txt parse (Google's rules: groups by user-agent, longest match wins) ----------
const robotsFile = join(root, 'robots.txt');
const robotsTxt = existsSync(robotsFile) ? readFileSync(robotsFile, 'utf8').replace(/^﻿/, '') : null;
const groups = [];
const sitemapLines = [];
if (robotsTxt !== null) {
  let current = null;
  let lastWasAgent = false;
  for (const raw of robotsTxt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (key === 'sitemap') sitemapLines.push(value);
    else if ((key === 'allow' || key === 'disallow') && current) current.rules.push({ allow: key === 'allow', pattern: value });
  }
}
const groupFor = (agent) => groups.find((g) => g.agents.includes(agent)) ?? groups.find((g) => g.agents.includes('*'));
const ruleMatches = (pattern, path) => {
  if (!pattern) return false;
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern).replace(/[.+?^${}()|[\]\\*]/g, (c) => (c === '*' ? '.*' : '\\' + c));
  return new RegExp('^' + body + (anchored ? '$' : '')).test(path);
};
const blockedFor = (agent, path) => {
  const g = groupFor(agent);
  if (!g) return false;
  const hits = g.rules.filter((r) => ruleMatches(r.pattern, path)).sort((a, b) => b.pattern.length - a.pattern.length || (a.allow ? -1 : 1));
  return hits.length ? !hits[0].allow : false;
};
const blocksAll = robotsTxt !== null && ['*', 'googlebot'].some((a) => blockedFor(a, '/') && blockedFor(a, '/a-page/'));

// ---------- preview build: a site-wide noindex while robots.txt blocks everything ----------
const contentPages = pages.filter((p) => !is404(p.path));
const noindexValue = (v) => /\b(noindex|none)\b/i.test(v);
const everywhere = contentPages.length
  ? contentPages[0].robots.filter((v) => noindexValue(v) && contentPages.every((p) => p.robots.includes(v)))
  : [];
const preview = blocksAll && everywhere.length > 0;
const ignored = new Set(preview ? everywhere : []);
if (preview) {
  info('info', `preview build: robots.txt blocks every crawler and every page carries robots "${[...ignored].join('" / "')}". Pages are checked as if the indexing switch were on; build the production variant to check robots.txt for real.`);
}
for (const p of pages) {
  p.noindex = p.robots.some((v) => !ignored.has(v) && noindexValue(v));
  const c = p.canonical && (() => { try { return new URL(p.canonical, origin ?? 'https://x.invalid'); } catch { return null; } })();
  p.canonicalElsewhere = !!c && norm(c.pathname) !== norm(p.path);
  p.indexable = !is404(p.path) && !p.noindex && !p.refresh && !p.canonicalElsewhere;
}
const indexable = pages.filter((p) => p.indexable);
const byPath = new Map(pages.map((p) => [norm(p.path), p]));

// Redirect sources (Netlify / Cloudflare _redirects), so a redirected URL in a sitemap is caught.
const redirectSources = new Set();
if (existsSync(join(root, '_redirects'))) {
  for (const line of readFileSync(join(root, '_redirects'), 'utf8').split(/\r?\n/)) {
    const [from] = line.trim().split(/\s+/);
    if (from && from.startsWith('/') && !from.includes('*') && !from.includes(':')) redirectSources.add(norm(from));
  }
}

// ---------- 1. HTML sitemap page ----------
const htmlSitemapRe = /^\/(site-?map|sitemap\.html|site-map\.html)\/?$/i;
const htmlSitemap = pages.find((p) => htmlSitemapRe.test(p.path))
  ?? pages.find((p) => !is404(p.path) && (/^\s*site\s?map\b/i.test(p.h1) || /^\s*site\s?map\b/i.test(p.title)));
const resolveHref = (href, from) => {
  if (/^(mailto|tel|javascript|data|sms):/i.test(href) || href.startsWith('#')) return null;
  try {
    const u = new URL(href, `${origin ?? 'https://x.invalid'}${from}`);
    if (origin && u.origin !== origin && u.origin !== 'https://x.invalid') {
      const alt = u.origin.replace('://www.', '://') === origin.replace('://www.', '://');
      if (!alt) return null;
    }
    return norm(u.pathname.replace(/index\.html$/, '').replace(/\.html$/, ''));
  } catch { return null; }
};
if (!htmlSitemap) {
  if (values['no-html-sitemap']) info('html', 'no HTML sitemap page (owner choice, --no-html-sitemap)');
  else err('html', 'no HTML sitemap page in the build (looked for /sitemap/, /site-map/, sitemap.html and a page titled or headed "Sitemap")');
} else {
  const target = norm(htmlSitemap.path);
  info('html', `HTML sitemap page: ${htmlSitemap.path}${htmlSitemap.title ? ` ("${htmlSitemap.title}")` : ''}`);
  const linking = contentPages.filter((p) => p !== htmlSitemap && p.links.some((h) => resolveHref(h, p.path) === target));
  const others = contentPages.filter((p) => p !== htmlSitemap).length;
  if (!linking.length) err('html', 'no page links to the HTML sitemap (put it in the footer)');
  else if (linking.length < others) warn('html', `linked from ${linking.length} of ${others} pages; a footer link reaches every page. Not linked from: ${list(contentPages.filter((p) => p !== htmlSitemap && !linking.includes(p)).map((p) => p.path))}`);
  else info('html', `linked from all ${linking.length} other pages`);
  if (htmlSitemap.noindex) warn('html', 'the HTML sitemap page is noindex (fine if on purpose; it is usually left indexable)');
  const listed = new Set(htmlSitemap.links.map((h) => resolveHref(h, htmlSitemap.path)).filter(Boolean));
  const missing = indexable.filter((p) => p !== htmlSitemap && !listed.has(norm(p.path))).map((p) => p.path);
  if (missing.length) warn('html', `does not link to ${missing.length} indexable page(s): ${list(missing)}`);
  else info('html', `links to all ${indexable.length - (htmlSitemap.indexable ? 1 : 0)} other indexable pages`);
  const broken = [...listed].filter((p) => !byPath.has(p) && !existsSync(join(root, p)) && !redirectSources.has(p));
  if (broken.length) err('html', `links to ${broken.length} path(s) not in the build: ${list(broken)}`);
  const redirected = [...listed].filter((p) => !byPath.has(p) && redirectSources.has(p));
  if (redirected.length) warn('html', `links to ${redirected.length} path(s) that redirect; link the target instead: ${list(redirected)}`);
}

// ---------- 2. XML sitemaps ----------
const xmlFiles = readdirSync(root).filter((f) => /sitemap[^/]*\.xml$/i.test(f) && statSync(join(root, f)).isFile());
const locsOf = (xml) => [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[\s*([\s\S]*?)\s*\]\]>|([\s\S]*?))\s*<\/loc>/g)].map((m) => m[1] ?? m[2]);
const sitemaps = new Map();
const load = (name) => {
  if (sitemaps.has(name)) return sitemaps.get(name);
  const file = join(root, name);
  if (!existsSync(file)) return null;
  const xml = readFileSync(file, 'utf8');
  const kind = /<sitemapindex[\s>]/.test(xml) ? 'index' : /<urlset[\s>]/.test(xml) ? 'urlset' : 'invalid';
  const s = { name, xml, kind, locs: locsOf(xml), size: statSync(file).size };
  sitemaps.set(name, s);
  return s;
};
for (const f of xmlFiles) load(f);
const childName = (loc) => { try { return decodeURI(new URL(loc).pathname).replace(/^\/+/, ''); } catch { return null; } };
const children = new Set();
for (const s of [...sitemaps.values()]) {
  if (s.kind !== 'index') continue;
  for (const loc of s.locs) {
    const name = childName(loc);
    if (!name || !load(name)) err('xml', `${s.name} lists ${loc}, which is not in the build`);
    else children.add(name);
  }
}
const tops = [...sitemaps.values()].filter((s) => !children.has(s.name));
const listedUrls = new Map(); // norm path -> { loc, file }
if (!sitemaps.size) {
  err('xml', 'no XML sitemap in the build (sitemap.xml, sitemap-index.xml, ...)');
} else {
  info('xml', `sitemap files: ${[...sitemaps.keys()].join(', ')}; top level (to submit): ${tops.map((s) => '/' + s.name).join(', ') || 'none'}`);
  if (tops.length > 1) warn('xml', `${tops.length} top-level sitemaps not tied together by an index (${tops.map((s) => s.name).join(', ')}): often an old one left behind. Keep one, or list all in robots.txt and Search Console`);
  if (!sitemaps.has('sitemap.xml')) info('xml', 'no /sitemap.xml: fine when robots.txt names the sitemap that exists; /sitemap.xml is where people and tools look first');
  for (const s of sitemaps.values()) {
    if (s.kind === 'invalid') { err('xml', `${s.name} is not a sitemap (no <urlset> or <sitemapindex>)`); continue; }
    if (!/xmlns\s*=\s*["']http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9["']/.test(s.xml)) err('xml', `${s.name} lacks xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"`);
    if (!/^\s*<\?xml\b/.test(s.xml.replace(/^﻿/, ''))) warn('xml', `${s.name} has no <?xml ...?> declaration first`);
    if (s.locs.length > 50000) err('xml', `${s.name} has ${s.locs.length} URLs (limit 50,000 per file)`);
    if (s.size > 50 * 1024 * 1024) err('xml', `${s.name} is over 50 MB uncompressed`);
    if (/<loc>[^<]*&(?!amp;|lt;|gt;|quot;|apos;|#)/.test(s.xml)) err('xml', `${s.name} has an unescaped & in a <loc> (invalid XML)`);
    const xsl = s.xml.match(/<\?xml-stylesheet\b[^?]*href\s*=\s*["']([^"']+)["']/i)?.[1];
    if (xsl) {
      let p = null;
      try { const u = new URL(xsl, `${origin ?? 'https://x.invalid'}/${s.name}`); p = (origin && u.origin !== origin && u.origin !== 'https://x.invalid') ? 'other-origin' : u.pathname; } catch { /* bad */ }
      if (p === 'other-origin') warn('xml', `${s.name} styles itself with ${xsl}, on another origin: browsers block it; drop the line or serve the file`);
      else if (!p || !existsSync(join(root, p))) warn('xml', `${s.name} points at a stylesheet that is not in the build (${xsl}): drop the <?xml-stylesheet?> line or add the file`);
    }
    const now = Date.now() + 36 * 3600 * 1000;
    const bad = [...s.xml.matchAll(/<lastmod>\s*([^<]*?)\s*<\/lastmod>/g)].map((m) => m[1]).filter((d) => !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/.test(d) || Number.isNaN(Date.parse(d)) || new Date(Date.parse(d)).toISOString().slice(0, 10) !== d.slice(0, 10) || Date.parse(d) > now);
    if (bad.length) warn('xml', `${s.name} has ${bad.length} <lastmod> value(s) that are not W3C dates or are in the future: ${list(bad, 5)}`);
    const offOrigin = s.locs.filter((l) => !/^https?:\/\//i.test(l) || (origin && originOf(l) !== origin));
    if (offOrigin.length) err('xml', `${s.name} has ${offOrigin.length} URL(s) ${origin ? `not on ${origin}` : 'that are not absolute'}: ${list(offOrigin, 5)}`);
    const http = s.locs.filter((l) => /^http:\/\//i.test(l));
    if (http.length && !offOrigin.length) warn('xml', `${s.name} uses http:// URLs; use https://`);
    if (s.kind === 'urlset') {
      const seen = new Set();
      for (const loc of s.locs) {
        let path;
        try { path = new URL(loc).pathname; } catch { continue; }
        const key = norm(path);
        if (seen.has(key)) warn('xml', `${s.name} lists ${loc} more than once`);
        seen.add(key);
        if (!listedUrls.has(key)) listedUrls.set(key, { loc, path, file: s.name });
      }
    }
  }
  if (!origin) {
    const o = [...listedUrls.values()].map((v) => originOf(v.loc)).find(Boolean);
    if (o) { origin = o; info('xml', `no canonical on the home page; using the sitemap's origin ${o} (pass --origin to set it)`); }
  }
  // Coverage, both ways.
  const notListed = indexable.filter((p) => !listedUrls.has(norm(p.path))).map((p) => p.path);
  if (notListed.length) err('xml', `${notListed.length} indexable page(s) not in any sitemap: ${list(notListed)}`);
  const problems = { missing: [], noindex: [], redirect: [], canonical: [], slash: [] };
  for (const [key, { loc, path }] of listedUrls) {
    if (/\.xml$/i.test(path)) continue;
    const page = byPath.get(key);
    if (!page) { (redirectSources.has(key) ? problems.redirect : problems.missing).push(loc); continue; }
    if (page.noindex || page.refresh) problems.noindex.push(loc);
    else if (page.canonicalElsewhere) problems.canonical.push(loc);
    else if (decodeURI(path) !== decodeURI(page.path) && !(page.path.endsWith('.html'))) problems.slash.push(`${loc} (page is ${page.path})`);
  }
  if (problems.missing.length) err('xml', `${problems.missing.length} sitemap URL(s) with no page in the build (404 once live): ${list(problems.missing)}`);
  if (problems.redirect.length) err('xml', `${problems.redirect.length} sitemap URL(s) that redirect; list the target instead: ${list(problems.redirect)}`);
  if (problems.noindex.length) err('xml', `${problems.noindex.length} sitemap URL(s) whose page is noindex or a meta refresh: ${list(problems.noindex)}`);
  if (problems.canonical.length) err('xml', `${problems.canonical.length} sitemap URL(s) whose page names another canonical: ${list(problems.canonical)}`);
  if (problems.slash.length) warn('xml', `${problems.slash.length} sitemap URL(s) differ from the page URL by a trailing slash: ${list(problems.slash, 5)}`);
  info('xml', `${listedUrls.size} URL(s) listed; ${indexable.length} indexable page(s) built`);
}

// ---------- 3. robots.txt ----------
if (robotsTxt === null) {
  err('robots', 'no robots.txt in the build');
} else {
  if (!groups.length) info('robots', 'robots.txt has no User-agent group: every crawler may crawl everything');
  if (blocksAll) {
    if (preview) info('robots', 'robots.txt blocks every crawler ("Disallow: /"), as a preview build should');
    else err('robots', 'robots.txt blocks the whole site ("Disallow: /") while pages are indexable: the production build must allow crawling');
  } else {
    const blocked = indexable.filter((p) => blockedFor('*', p.path) || blockedFor('googlebot', p.path)).map((p) => p.path);
    if (blocked.length) err('robots', `robots.txt blocks ${blocked.length} indexable page(s), so search engines never read them: ${list(blocked)}`);
  }
  if (!sitemapLines.length) {
    if (preview) info('robots', 'no Sitemap: line (expected in a preview build; check the production build has one)');
    else err('robots', `no Sitemap: line; add "Sitemap: ${origin ?? 'https://<site>'}/${tops[0]?.name ?? 'sitemap.xml'}"`);
  }
  for (const line of sitemapLines) {
    if (!/^https?:\/\//i.test(line)) { err('robots', `Sitemap: ${line} is not an absolute URL (it must start with https://)`); continue; }
    const o = originOf(line);
    let name = null;
    try { name = decodeURI(new URL(line).pathname).replace(/^\/+/, ''); } catch { /* bad */ }
    if (origin && o !== origin) { err('robots', `Sitemap: ${line} is not on ${origin}`); continue; }
    if (!name || !sitemaps.has(name)) err('robots', `Sitemap: ${line} names a file that is not in the build`);
    else if (children.has(name)) warn('robots', `Sitemap: ${line} names a child sitemap; name the index (${tops.map((s) => s.name).join(', ')}) instead`);
    else info('robots', `Sitemap: ${line} → in the build`);
  }
  const named = new Set(sitemapLines.map((l) => { try { return decodeURI(new URL(l).pathname).replace(/^\/+/, ''); } catch { return null; } }));
  const unnamed = tops.filter((s) => !named.has(s.name)).map((s) => s.name);
  if (sitemapLines.length && unnamed.length) warn('robots', `top-level sitemap(s) not named in robots.txt: ${unnamed.join(', ')}`);
}

// ---------- report ----------
if (originSource) info('info', `origin ${origin} (from ${originSource})`);
else if (origin) { /* set from sitemap above */ } else warn('info', 'no origin: no canonical tags and no --origin; URL origins were not checked');
info('info', `${pages.length} HTML page(s), ${indexable.length} indexable${values.exclude.length ? `, excluding paths with ${values.exclude.join(', ')}` : ''}`);

const sections = [['info', 'Site'], ['html', '1. HTML sitemap page'], ['xml', '2. XML sitemap'], ['robots', '3. robots.txt']];
const all = sections.flatMap(([k]) => out[k]);
const errors = all.filter((x) => x.level === 'error').length;
const warnings = all.filter((x) => x.level === 'warn').length;
if (values.json) {
  console.log(JSON.stringify({ origin, preview, errors, warnings, ...out, indexable: indexable.map((p) => p.path) }, null, 2));
} else {
  for (const [k, label] of sections) {
    console.log(`\n${label}`);
    for (const { level, msg } of out[k]) console.log(`  ${level === 'error' ? 'ERROR' : level === 'warn' ? 'warn ' : 'info '} ${msg}`);
  }
  console.log(`\n${errors} error(s), ${warnings} warning(s).`);
}
process.exit(errors ? 1 : 0);
