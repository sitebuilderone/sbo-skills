#!/usr/bin/env node
// Full-page screenshots of a static build, served locally, for before/after comparison.
// Usage: node shoot.mjs <dist-dir> <out-dir> [--widths 1280,390] [--routes /,/blog/] [--limit 30]
// Without --routes, every index.html (and 404.html) in <dist-dir> is shot. Requests to other
// origins (analytics, fonts, embeds) are blocked so shots are stable and nothing is tracked.
// Needs Playwright in the project or globally (npm i -D playwright && npx playwright install chromium).
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, readdirSync } from 'node:fs';
import { join, extname, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  widths: { type: 'string', default: '1280,390' }, routes: { type: 'string' }, limit: { type: 'string', default: '40' } } });
const [dist, out] = positionals;
if (!dist || !out) { console.error('usage: shoot.mjs <dist-dir> <out-dir> [--widths 1280,390] [--routes /,/blog/]'); process.exit(2); }
// Playwright from the project first, then wherever Node finds it. A CommonJS module imported by
// path arrives under default.
const load = async (spec) => { const m = await import(spec); return m.chromium ?? m.default?.chromium; };
let chromium;
try { chromium = await load(createRequire(join(process.cwd(), 'package.json')).resolve('playwright')); } catch {}
if (!chromium) try { chromium = await load('playwright'); } catch {}
if (!chromium) { console.error('Playwright not found: npm i -D playwright && npx playwright install chromium'); process.exit(2); }

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const routes = values.routes ? values.routes.split(',')
  : walk(dist).filter((p) => /(^|\/)index\.html$|(^|\/)404\.html$/.test(p))
    .map((p) => `/${relative(dist, p)}`.replace(/index\.html$/, '')).sort().slice(0, Number(values.limit));
mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const server = createServer((req, res) => {
  let p = join(dist, decodeURIComponent(req.url.split('?')[0]));
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[extname(p).toLowerCase()] ?? 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const browser = await chromium.launch();
let shot = 0;
for (const width of values.widths.split(',').map(Number)) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  for (const route of routes) {
    await page.goto(`http://127.0.0.1:${port}${route}`, { waitUntil: 'load' });
    const name = (route.replace(/\//g, '_').replace(/^_|_$/g, '') || 'home') + `-${width}.png`;
    await page.screenshot({ path: join(out, name), fullPage: true });
    shot += 1;
  }
  await page.close();
}
await browser.close();
server.close();
console.log(`${shot} screenshot(s) of ${routes.length} route(s) in ${out}`);
