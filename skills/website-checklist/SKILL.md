---
name: website-checklist
description: Run a website through its pre-launch or test checklist, one skill at a time, tracking what passed, what was fixed and what is left in a checklist file in the repo. Covers clean-up of ported WordPress markup and inline CSS, content and copy, image alt text, design and accessibility, SEO and structured data, AI search, conversion, analytics and conversion tracking, launch day, and the weeks after. Use this whenever someone is about to launch, relaunch or migrate a website, asks "is the site ready", wants a QA, test or audit pass over a whole site, asks what to check before go-live, or wants to resume a launch checklist, even if they don't say "checklist".
---

# Website checklist

A launch goes wrong in the gaps between specialities: the SEO was checked but the form posts
nowhere, the design was polished but the site still says `noindex`. This skill walks a site
through every area in a sensible order, hands each area to the skill that knows it best, and
keeps one running record so nothing is skipped silently and a long run can resume later.

## The checklist

Edit this table to add, remove or reorder items: the order below is the order of the run. The
**Mode** column says which runs include the item: `launch` (full pre-launch), `test` (quick QA
pass on a site that is already live or in staging), or both.

| # | Phase | Item | Skill | Mode | Skip when |
|---|---|---|---|---|---|
| 1 | Build | Repo builds and its own checks pass (build, tests, verify gates) | none, run the repo's commands | launch, test | no build step |
| 2 | Build | Built HTML is readable: HTML compression off (Astro `compressHTML: false`) and every page formatted with Prettier after the build (`prettier` dev dependency, `format(html, { parser: 'html' })` in an `astro:build:done` hook). The formatter runs last, after any hook that reads the built HTML (sitemap, redirects), and those hooks' patterns allow attributes split across lines. After a build, JSON-LD still parses and pages render the same | none, manual (build, open a page in `dist/`, parse every JSON-LD block) | launch | the site owner wants minified HTML |
| 3 | Build | Built CSS, JS and images served from a plainly named folder: Astro `build: { assets: 'assets' }` instead of the default `/_astro/`. Cosmetic only (folder names don't affect indexing), so do it before launch, because every asset URL changes. Don't use a folder that old-site redirects still cover (e.g. WordPress `/media/`), where new files could match a redirect rule. Update anything that names the old folder (`_headers` cache rules, Worker code, comments), and confirm the built HTML, `_redirects` and share-image URLs have no `/_astro/` left | none, manual (build, search `dist/` for `/_astro/`) | launch | not an Astro site, or the owner is happy with `/_astro/` |
| 4 | Build | No CSS repeated inline in every page: font `@font-face` rules and component styles live in cached external stylesheets, and font faces the site never uses (often italics) are dropped. In Astro, `<Font />` always inlines its CSS, so self-host the fonts in a `fonts.css` with the generated fallback faces kept, and set `build: { inlineStylesheets: 'never' }` for component styles. After a build, no page has a `<style>` block, every linked stylesheet and font file exists, preload URLs match the CSS, and pages look the same | `inline-css-cleanup` | launch | the owner prefers inline CSS for first-page speed, or the build inlines nothing |
| 5 | Build | Legacy WordPress/page-builder markup and CSS cleaned up | `wp-markup-cleanup` | launch | site wasn't ported from WordPress, or already clean |
| 6 | Build | Code tidy-up of recent changes | `simplify` | launch | nothing changed in code |
| 7 | Content | Copy proofread: typos, wrong numbers, placeholder text ("Suggested text:", lorem ipsum) | `copy-editing` | launch, test | |
| 8 | Content | Image files have descriptive, lowercase, hyphenated names that say what the image shows (`west-coast-geothermal.png`, `seabird-island-school-geothermal.jpg`), not generic ones (`logo`, `hero`, `image1`, `IMG_0042`) and no typos (`commerical`). Rename the source file and update its imports; a build hash added after the name is fine | none, manual (list the image source folders and the built image names) | launch | |
| 9 | Content | Every image in the built HTML has non-empty alt text that describes what it shows (look at the image, don't guess from the file name), fixed at the source so it can't come back. Bing Webmaster Tools reports `alt=""` as missing, and Astro writes it as a bare `alt`, so give hero backgrounds, card thumbnails and logos real alt without making screen readers read it twice; markdown images need `![description](…)`, not `![](…)`. Image `title` attributes are not needed | `image-alt-text` | launch, test | |
| 10 | Design | Visual and UX audit, polish pass | `impeccable` | launch | design signed off by a designer |
| 11 | Design | Accessibility and interface guidelines review | `web-design-guidelines` | launch, test | |
| 12 | Design | Back-to-top button: fixed bottom right, appears after about a screen of scrolling, scrolls smoothly (instantly under reduced motion), has an accessible name, moves focus back to the top, and doesn't cover footer links or other fixed UI on desktop or mobile | none, manual (scroll a long page with mouse and keyboard, check at phone width) | launch, test | every page is short (about two screens or less) |
| 13 | Design | Scroll progress bar on desktop: fills left to right as the page scrolls and is full at the bottom; pure CSS (`animation-timeline: scroll()`) inside `@supports`, so unsupported browsers (Firefox) keep a plain bar; decorative only, no effect on mobile. Check the built CSS: minifiers can fold `animation-timeline` into the `animation` shorthand, which browsers reject, so write the longhands | none, manual (scroll a long page in Chrome or Safari at desktop width; read the compiled CSS) | launch, test | the design has no progress bar |
| 14 | SEO | Every page has a unique title of about 60 characters and a meta description of about 140–160 that says what the page covers, using only facts the page states (read from the built HTML, so blog and location pages show their real titles). Everything meant to be found is indexable: `noindex` only on thank-you and form-error pages, no snippet blockers, robots.txt allows it, sitemap.xml lists exactly the indexable pages. A custom 404 page exists, is `noindex` and links to the main sections | `search-snippets` | launch, test | |
| 15 | SEO | Sitemap and robots.txt: an HTML sitemap page (`/sitemap/`) linked from every page's footer and linking to every indexable page; an XML sitemap built from the site's own page list with exactly the indexable pages as absolute https URLs on the production origin, and no leftovers from an old site (`<?xml-stylesheet?>` to a missing file, old `lastmod` dates, a second stale sitemap); robots.txt at the root that allows crawling in the production build and names the sitemap with an absolute URL | `sitemap-robots` | launch, test | |
| 16 | SEO | Technical SEO: canonicals, headings, redirects, site speed and anything `search-snippets` doesn't cover | `seo-audit` | launch, test | |
| 17 | SEO | Structured data (JSON-LD) valid and fitting each page type | `schema` | launch | |
| 18 | SEO | Navigation, URL structure and internal links | `site-architecture` | launch | small site with unchanged structure |
| 19 | SEO | Visibility in AI answers (ChatGPT, Perplexity, AI Overviews) | `ai-seo` | launch | |
| 20 | Conversion | Key pages and contact or lead forms convert | `cro` | launch | |
| 21 | Tracking | Analytics installed and firing on every page | `analytics` | launch, test | |
| 22 | Tracking | Conversions sent to ad platforms (Google Ads, Meta) where the site runs ads; GA4 lead tracking is row 28 | `conversion-tracking` | launch | no ads |
| 23 | Launch day | Indexing switch on (no `noindex`, robots.txt allows crawling), only on the production build | none, manual | launch | |
| 24 | Launch day | Redirects from old URLs answer with one hop to the right page | none, manual (curl each) | launch | brand-new site |
| 25 | Launch day | One real test submission through every form, received at the right address | none, manual | launch, test | no forms |
| 26 | Launch day | Live 404 page answers with a 404 status (`curl -sI` a made-up URL), HTTPS, www/non-www and trailing-slash behaviour | none, manual (curl) | launch, test | |
| 27 | Launch day | Sitemap submitted in Google Search Console and Bing Webmaster Tools | none, manual | launch | |
| 28 | After deploy | Lead tracking live: phone clicks, Contact button clicks and real form sends reach GA4 through Tag Manager with the page and spot on the page (`phone_click`, `contact_click`, `generate_lead` once per successful send, never on refresh); the owner has the Tag Manager and GA4 steps (variables, trigger, tag, key events, custom dimensions) and old events that would double-count leads are found. Do it once the site is deployed, because the container must be published and checked against the live site | `lead-tracking` | launch, test | no phone number and no forms, or the site has no Tag Manager and the owner doesn't want one |
| 29 | After launch | Re-run technical SEO 2 to 4 weeks after launch (coverage, 404s in Search Console) | `seo-audit` | launch | |

A row whose skill isn't installed stays on the list as a manual item: do the check by hand and
note that the skill was missing.

## Running it

1. **Find the site and the record.** Work out the repo, the build output, the live or staging
   URL, and the mode (`launch` unless the user says test, QA or audit of a live site). Look for
   `docs/website-checklist.md` (or the path the user names). If it exists, resume from it; if
   not, create it from the template below with every item for this mode set to `todo`.
2. **Read the repo's own rules first.** A CLAUDE.md, AGENTS.md or launch doc may already define
   gates, an indexing switch, or who approves what. Its rules win over this checklist: for
   example, never flip an indexing switch in a preview build because a row says so.
3. **Go through the rows in order.** For each one: say which item you're on, run the skill
   named in the row (or do the manual check), fix what is in scope, and update the record
   before moving on. Fix the plain mistakes the item turns up (a broken link, a missing alt
   text). Anything that changes wording, design or tracking, ask the user first. If the repo has a proposals or
   approvals process, use it.
4. **Keep the record honest.** `pass` means checked and nothing to fix; `fixed` means problems
   found and fixed (say what); `open` means found and not fixed (say why and who decides);
   `skipped` needs the reason from the Skip column or the user; `blocked` names what is missing
   (access, credentials, a decision).
5. **Stop at natural breaks.** After each phase, give a short summary and ask whether to go
   on. Launch-day rows change the live site; do them only when the user says it is launch day.
6. **Finish with the summary** from the record: counts per status, the open items with owners,
   and the after-launch dates.

## Record template (`docs/website-checklist.md`)

```markdown
# Website checklist: <site> (<mode>)

Started <date> · Site <url> · Repo <path>

| # | Item | Skill | Status | Notes |
|---|---|---|---|---|
| 1 | Repo builds and its own checks pass | repo commands | todo | |
| … | | | | |

## Open items
- #<n> <item>: <what is wrong>, <who decides / what is needed>

## After launch
- <date + 2–4 weeks>: re-run #29
```

## Adding a skill to the checklist

Add a row to the table above with its phase, a one-line item written as the outcome you want
("Images compressed and sized"), the skill name exactly as it appears in the skills list, the
mode, and when to skip it. Put it where it belongs in the order: clean-up before content, content
before design, design before SEO, everything before launch day.
