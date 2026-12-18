#!/usr/bin/env node
// Browser check for assets/tracking.ts on a built or live site.
//
//   node check-tracking.mjs <base-url> [--page /] [--page /about/] [--thanks /contact/thanks/]
//                           [--failed /contact/not-sent/]
//                           [--mobile-menu ".mobile-menu summary" --mobile-panel ".mobile-menu"]
//
// For each page: clicks every visible tel: link and every link to a contact page or an
// on-page form (navigation is blocked, so the page stays put), then lists the dataLayer
// event each click produced with its link_location. Flags links that produced no event or
// more than one. Then checks the lead guard: a pending lead fires generate_lead once on the
// thank-you page, never on a refresh, and is dropped on the failed page.
// --mobile-menu is the button that opens the phone-width menu, --mobile-panel the element
// holding its links: those links are clicked at 390 px wide, reopening the menu before each.
//
// Tag Manager and Turnstile are blocked so only the site's own events show and nothing
// reaches GA4. Needs Playwright: run `npm i playwright` in a scratch folder and run this
// script from there; it uses the installed Chrome (channel "chrome"), so no browser download.

import { chromium } from 'playwright';

const args = process.argv.slice(2);
const base = args.find((a) => /^https?:/.test(a));
if (!base) {
	console.error('Usage: node check-tracking.mjs <base-url> [--page /path/]... [--thanks path] [--failed path] [--mobile-menu opener --mobile-panel selector]');
	process.exit(2);
}
const opt = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
const pages = opt('--page').length ? opt('--page') : ['/'];
const thanks = opt('--thanks')[0] ?? '/contact/thanks/';
const failed = opt('--failed')[0] ?? '/contact/not-sent/';
const mobileMenu = opt('--mobile-menu')[0];
const mobilePanel = opt('--mobile-panel')[0] ?? '.mobile-menu';
/** sessionStorage key of the pending lead; matches KEY in assets/tracking.ts. */
const KEY = opt('--key')[0] ?? 'lead-tracking:pending';

const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 } });
await ctx.route(/googletagmanager|google-analytics|challenges\.cloudflare/, (r) => r.abort());

const ours = (p) =>
	p.evaluate(() => (window.dataLayer || []).filter((e) => e && e.event && !String(e.event).startsWith('gtm')));

async function clickAll(p, label, scope = 'body', reopen = async () => {}) {
	await p.evaluate(() =>
		document.addEventListener('click', (e) => e.target.closest?.('a') && e.preventDefault(), true),
	);
	const links = await p.$$(['a[href^="tel:"]', 'a[href*="contact"]', 'a[href^="#"]'].map((s) => `${scope} ${s}`).join(', '));
	let problems = 0;
	let prevHref = '';
	for (const link of links) {
		await reopen();
		if (!(await link.isVisible())) continue;
		const href = await link.getAttribute('href');
		if (href === '#' || href === '#main') continue;
		// The site ignores a repeat click on the same link within 2 s (double taps).
		if (href === prevHref) await p.waitForTimeout(2100);
		prevHref = href;
		const before = (await ours(p)).length;
		await link.click({ timeout: 2000 }).catch(() => {});
		await p.waitForTimeout(50);
		const added = (await ours(p)).slice(before);
		const expected = /^tel:/i.test(href) || /contact/.test(href);
		if (!added.length && !expected) continue; // a plain in-page anchor, not a form jump
		const text = (await link.innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 40);
		const got = added.map((e) => `${e.event} @ ${e.link_location}`).join(', ') || 'NO EVENT';
		const bad = added.length !== 1;
		if (bad) problems++;
		console.log(`${bad ? '✗' : '✓'} ${label} ${href} "${text}" → ${got}`);
	}
	return problems;
}

let problems = 0;
const p = await ctx.newPage();
for (const path of pages) {
	await p.goto(new URL(path, base).href);
	problems += await clickAll(p, path);
}

if (mobileMenu) {
	const m = await ctx.newPage();
	await m.setViewportSize({ width: 390, height: 800 });
	await m.goto(new URL(pages[0], base).href);
	const reopen = async () => {
		if (!(await m.locator(`${mobilePanel} a`).first().isVisible())) await m.click(mobileMenu);
	};
	problems += await clickAll(m, `${pages[0]} (mobile menu)`, mobilePanel, reopen);
}

// Lead guard.
const lead = async (path) => {
	await p.goto(new URL(path, base).href);
	return (await ours(p)).filter((e) => e.event === 'generate_lead').length;
};
const setPending = () =>
	p.evaluate(
		([k, next]) => sessionStorage.setItem(k, JSON.stringify({ form: 'check', route: '', page: '/', next, at: Date.now() })),
		[KEY, thanks],
	);
await p.goto(new URL('/', base).href);
await setPending();
const first = await lead(thanks);
await p.reload();
const refresh = (await ours(p)).filter((e) => e.event === 'generate_lead').length;
const direct = await lead(thanks);
await setPending();
await lead(failed);
const afterFailed = await lead(thanks);
const checks = [
	['thank-you page after a send fires generate_lead once', first === 1],
	['refresh of the thank-you page fires nothing', refresh === 0],
	['direct visit to the thank-you page fires nothing', direct === 0],
	['failed page drops the pending lead', afterFailed === 0],
];
for (const [name, ok] of checks) {
	if (!ok) problems++;
	console.log(`${ok ? '✓' : '✗'} lead: ${name}`);
}

await browser.close();
console.log(problems ? `\n${problems} problem(s)` : '\nAll checks passed');
process.exit(problems ? 1 : 0);
