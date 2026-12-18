// Site-wide click and lead tracking for Google Tag Manager -> GA4.
// Copy to src/scripts/tracking.ts and load it once from the base layout:
//   <script>import '../scripts/tracking';</script>
// Then fill in the CONFIG block below for this site. No dependencies.
//
// Events pushed to window.dataLayer:
//   phone_click     any tel: link
//   contact_click   any link to a contact page in CONTACT_PATHS, or a same-page link to a
//                   form (e.g. a "Contact us" button that jumps to #request)
//   generate_lead   a website form was actually sent (see "Form leads" below)
//   <data-track>    links marked data-track="event_name" (financing, reviews, downloads...)
//
// Click events carry link_location (where on the page: header, mobile menu, hero, footer,
// a section id...), link_text and link_url. GA4 adds the page (page_location) by itself.
// Name a spot by hand with data-track-location="..." on the link or any wrapper.

// ---- CONFIG (per site) -------------------------------------------------------------

/** Pages whose links count as contact_click. Match the site's trailing-slash style. */
const CONTACT_PATHS = new Set(['/contact/']);

/** Selector of forms that count as leads (the forms that post to the form handler). */
const LEAD_FORMS = 'form[action="/api/form"]';

/** Default thank-you path when a form has no hidden _next field. */
const THANKS_PATH = '/contact/thanks/';

/** Pages the form handler sends people to when sending failed. A pending lead is dropped there. */
const FAILED_PATHS = new Set(['/contact/not-sent/']);

/** Ordered checks for link_location, first match wins. Adjust selectors to the site's markup. */
const REGIONS: Array<[selector: string, name: string]> = [
	['.mobile-menu, .mobile-nav, [data-mobile-menu]', 'mobile menu'],
	['header, .site-header', 'header'],
	['footer, .site-footer', 'footer'],
];

// ---- events ----------------------------------------------------------------------

type Params = Record<string, string>;
const w = window as unknown as { dataLayer?: unknown[] };

function push(event: string, params: Params) {
	(w.dataLayer ??= []).push({ event, ...params });
	if (import.meta.env?.DEV) console.debug('[tracking]', event, params);
}

/** Where on the page an element sits, in words someone can read in a GA4 report. */
function locationOf(el: Element): string {
	const named = el.closest<HTMLElement>('[data-track-location]');
	if (named?.dataset.trackLocation) return named.dataset.trackLocation;
	for (const [selector, name] of REGIONS) if (el.closest(selector)) return name;
	const section = el.closest('section');
	if (section) {
		if (/\bhero\b|page-hero/.test(section.className)) return 'hero';
		if (section.id) return section.id;
		const label = section.getAttribute('aria-labelledby');
		if (label) return label.replace(/-(title|heading)$/, '');
	}
	if (el.closest('article')) return 'article';
	return 'body';
}

/** Visible text with spaces between stacked spans ("Questions or service" + "Contact us"). */
function linkText(a: HTMLAnchorElement) {
	const parts: string[] = [];
	const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) parts.push(walker.currentNode.textContent ?? '');
	const text = parts.join(' ').replace(/\s+/g, ' ').trim();
	return (text || a.getAttribute('aria-label') || '').slice(0, 100);
}

function isContactLink(a: HTMLAnchorElement): boolean {
	let url: URL;
	try {
		url = new URL(a.href, location.href);
	} catch {
		return false;
	}
	if (url.origin !== location.origin) return false;
	if (CONTACT_PATHS.has(url.pathname)) return true;
	// Same-page jump to a form, e.g. a Contact button on a location page.
	if (url.pathname === location.pathname && url.hash.length > 1) {
		const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
		return !!target && (target.matches('form') || !!target.querySelector(LEAD_FORMS));
	}
	return false;
}

// A double tap on mobile shouldn't count twice.
let last = { key: '', at: 0 };

document.addEventListener('click', (e) => {
	const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
	if (!a) return;
	const href = a.getAttribute('href') ?? '';

	let event = '';
	if (/^tel:/i.test(href)) event = 'phone_click';
	else if (a.dataset.track) event = a.dataset.track;
	else if (isContactLink(a)) event = 'contact_click';
	if (!event) return;

	const key = event + href;
	const now = Date.now();
	if (key === last.key && now - last.at < 2000) return;
	last = { key, at: now };

	push(event, { link_location: locationOf(a), link_text: linkText(a), link_url: a.href });
});

// ---- Form leads --------------------------------------------------------------------
// Count a lead only when the send succeeded, never on the submit click (that counts
// failed validation, bots and errors).
//
// Redirect forms (POST, then the server redirects to a thank-you page): call
// markFormSent(form) once the submit has passed validation and is really going out.
// The page the browser lands on then decides: the thank-you page fires generate_lead once;
// a failed page, a refresh or a direct visit fires nothing.
//
// AJAX forms (fetch, then a success message on the same page): call leadSent(form) in the
// success branch, after the response says it was sent.

const KEY = 'lead-tracking:pending';
const MAX_AGE = 30 * 60 * 1000;

type Pending = { form: string; route: string; page: string; next: string; at: number };

function describe(form: HTMLFormElement) {
	const field = (name: string) => (form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? '';
	return {
		form: field('form-name') || form.getAttribute('name') || form.id || 'form',
		route: field('route'),
		page: location.pathname,
		next: field('_next') || THANKS_PATH,
	};
}

export function markFormSent(form: HTMLFormElement) {
	const pending: Pending = { ...describe(form), at: Date.now() };
	try {
		sessionStorage.setItem(KEY, JSON.stringify(pending));
	} catch {
		/* storage off: no lead event, nothing else breaks */
	}
}

export function leadSent(form: HTMLFormElement) {
	const d = describe(form);
	push('generate_lead', { form_name: d.form, form_route: d.route, form_page: d.page });
}

function checkPendingLead() {
	let pending: Pending | null = null;
	try {
		pending = JSON.parse(sessionStorage.getItem(KEY) || 'null');
	} catch {
		return;
	}
	if (!pending) return;
	const here = location.pathname;
	if (Date.now() - pending.at > MAX_AGE || FAILED_PATHS.has(here)) {
		sessionStorage.removeItem(KEY);
		return;
	}
	if (here !== pending.next) return;
	sessionStorage.removeItem(KEY);
	push('generate_lead', { form_name: pending.form, form_route: pending.route, form_page: pending.page });
}

checkPendingLead();
