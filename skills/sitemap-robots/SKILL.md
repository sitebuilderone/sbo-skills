---
name: sitemap-robots
description: Check and fix the three files that help people and search engines find every page of a built site - the HTML sitemap page (/sitemap/), the XML sitemap (sitemap.xml, sitemap-index.xml, WordPress wp-sitemap.xml or Yoast sitemap_index.xml) and robots.txt with its Sitemap line. Includes a script that reads the build folder and reports a missing or orphaned sitemap page, sitemap XML that lists noindex, redirected, missing or off-domain URLs or leaves pages out, leftover WordPress stylesheet lines and bad lastmod dates, and a robots.txt that is missing, blocks pages or names a sitemap that isn't there. Then fixes them at the source (Astro, Eleventy, plain HTML). Use this whenever someone asks whether a site has a sitemap or robots.txt, wants a sitemap to submit to Google Search Console or Bing, asks if robots.txt links to the sitemap, has a migrated or WordPress-ported site with an old sitemap, or is preparing a site for launch, even if they only say "sitemap" or "robots".
---

# Sitemap and robots.txt

Search engines find a site's pages three ways that the site controls: robots.txt (the first
file a crawler reads, which says what it may crawl and where the sitemap is), the XML sitemap
(the list of every URL that should be indexed) and links between pages, where an HTML sitemap
page linked from the footer gives every page at least one link. Each file goes wrong quietly:
nobody visits robots.txt, a sitemap copied from an old site keeps listing pages that no longer
exist, and a sitemap page nobody links to helps nobody. This skill checks all three against the
pages actually built and fixes them where they are generated.

What good looks like:

| File | Want |
|---|---|
| HTML sitemap page | Exists (`/sitemap/` is usual), linked from every page (footer), links to every indexable page, no links to missing or redirected pages |
| XML sitemap | Lists exactly the indexable pages (not noindex, not redirected, canonical is itself): absolute `https://` URLs on the one production origin, with the same trailing slash style as the pages. Valid XML with the sitemaps.org namespace, under 50,000 URLs per file. No `<?xml-stylesheet?>` pointing at a file that isn't served. `<lastmod>` only if it's accurate |
| robots.txt | At the site root, allows crawling on the production build, blocks no indexable page, and has a `Sitemap:` line with the absolute URL of the top sitemap (the index if there is one) |

Google ignores `<priority>` and `<changefreq>`, and ignores `<lastmod>` on a site whose dates
are wrong, so leaving them out is better than guessing. An HTML sitemap is not required by
Google; it is for visitors and for pages that few other pages link to. If the owner doesn't
want one, run the script with `--no-html-sitemap` and record that choice.

## Script

| Script | What it does |
|---|---|
| `scripts/sitemap-robots-check.mjs <dist> [--origin <url>] [--json] [--exclude <text>]... [--no-html-sitemap]` | Reads every built page (robots meta, canonical, meta refresh, links), every sitemap XML at the build root (an index followed to its children) and robots.txt (groups, Allow/Disallow with Google's longest-match rule, Sitemap lines), plus `_redirects`. Reports by file with ERROR, warn and info lines and names the sitemap to submit. Exits 1 on any error. No dependencies (Node 18+). |

The origin comes from `--origin`, else the home page canonical. Pass `--origin` when the build
has no canonicals or the canonicals are wrong.

**Preview builds.** Many repos keep previews out of Google with `Disallow: /` in robots.txt and a
`noindex` on every page, switched off only in the production build. The script recognizes this
(robots.txt blocks everything and one noindex tag is on every page). It then checks the sitemaps
as if the switch were on and says "preview build". That is the right result for a preview, but
robots.txt can only really be checked on the production build: build it with the repo's switch
(for example `PUBLIC_INDEXABLE=true npm run build`) and run the script again. Never turn the
switch on in a preview deployment or commit it on to make the check pass.

## Workflow

### 1. Read the repo's rules, then baseline
- A CLAUDE.md, AGENTS.md or launch doc may say how robots.txt and the sitemap are made, name an
  indexing switch, or require gates and records for changes (a parity rebuild may have to copy
  the live site's files). Those rules win over this skill.
- Build with the repo's own command, then run the script on the build output. If the repo has an
  indexing switch, run it on both the preview and the production build.

### 2. Find where each file comes from
Find the source before you change anything. Built files are overwritten by the next build.

| Stack | robots.txt | XML sitemap | HTML sitemap page |
|---|---|---|---|
| Astro | `public/robots.txt` (static) or `src/pages/robots.txt.ts`/`.js` (endpoint) | `@astrojs/sitemap` in `astro.config.*` (writes `sitemap-index.xml` + `sitemap-0.xml`, needs `site`), or an endpoint `src/pages/sitemap.xml.ts`/`.js`, or a copied file in `public/` | `src/pages/sitemap.astro` or `sitemap/index.astro`, or a content entry |
| Eleventy | passthrough copy or a `robots.txt.njk` with `permalink` | a `sitemap.xml.njk` over `collections.all`, or a plugin | a template over collections |
| Plain or other static | file at the output root | a file, or the generator's plugin | an HTML page |

Also look for a leftover sitemap from an old site (often copied into `public/` during a migration)
next to a generated one. That produces two top-level sitemaps that list different pages.

### 3. Fix
Fix plain mistakes straight away. Ask the owner before adding a new page (the HTML sitemap) or
changing which pages are indexed.

**XML sitemap**
- Build it from the same list of pages the site builds, not a hand-kept file: missing pages, removed
  pages and redirected URLs then can't drift out of step. In Astro either:
  - `@astrojs/sitemap` with `site: 'https://www.example.com'` in the config and a `filter` that
    leaves out noindex pages (thank-you, form errors, photo attachment pages). It writes
    `sitemap-index.xml`, which is what robots.txt and Search Console should name. Add a
    `sitemap.xml` only if the owner wants that address; Google is happy with the index.
  - or an endpoint `src/pages/sitemap.xml.ts` that returns
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`
    plus a `<url><loc>…</loc></url>` per page from the same source the pages come from (content
    collections, a route list), escaping `&`, `<` and `>`. The URLs are absolute, on the production
    origin, with the slash style the pages use.
- Leave out: noindex pages, pages whose canonical points elsewhere, redirect sources, the 404 page,
  and `?page=` or tag/filter variants.
- Remove what copied sitemaps carry over from WordPress plugins: an `<?xml-stylesheet?>` line for
  a `.xsl` the new site doesn't serve, `<!-- generated by … -->` comments, `http://` or non-www URLs,
  `lastmod` dates from the old CMS, and `priority`/`changefreq`.
- `lastmod`: leave it out unless it comes from a real date for that page (a post's updated date,
  the file's last commit). Setting every page to the build time makes Google ignore it.
- Over 50,000 URLs or 50 MB: split into several files under a sitemap index.

**robots.txt**
- Production build, unless the owner wants something else:

  ```text
  User-agent: *
  Allow: /

  Sitemap: https://www.example.com/sitemap.xml
  ```

  Name whichever top sitemap the build makes (`sitemap-index.xml` for `@astrojs/sitemap`).
- In Astro, make it an endpoint when there is an indexing switch or the origin changes between
  builds, so the `Sitemap:` line is written from the same `site` value as the sitemap:

  ```js
  // src/pages/robots.txt.js
  const indexable = process.env.PUBLIC_INDEXABLE === 'true';
  export function GET({ site }) {
    const body = indexable
      ? `User-agent: *\nAllow: /\n\nSitemap: ${new URL('sitemap.xml', site)}\n`
      : 'User-agent: *\nDisallow: /\n';
    return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  ```

  Otherwise a static `public/robots.txt` is fine.
- Replace a `Sitemap:` line that is relative, on another host, `http://`, or names a file that
  isn't built. A line on a strange path (for example under `/wp-admin/…/temp/`) that nothing
  serves can be a sign of an old compromise of the previous site. Tell the owner, don't just
  delete it.
- `Disallow` only what should not be crawled (admin, search results, cart). Blocking a page does
  not remove it from Google; `noindex` does, and only if the page is *not* blocked.

**HTML sitemap page**
- If there is none and the owner agrees: a page at `/sitemap/` in the site's normal layout, with a
  heading and grouped lists (main pages, services, posts, locations) of links to every indexable
  page, generated from the same source as the XML sitemap so they stay in step. Link it from the
  footer of every page (often in the legal line).
- If it exists: add the missing pages, drop or retarget links to missing or redirected pages, and
  add the footer link if pages don't reach it.

### 4. Prove it
- Rebuild (production variant too, if there is a switch) and rerun the script: 0 errors. Read
  every warning and either fix it or say why it stays.
- Run the repo's own gates. Some rebuilds have a sitemap gate that must agree with this script.
- Open `/sitemap.xml` (or the index) and `/robots.txt` from the dev server or build to confirm
  they are served as XML and plain text.

### 5. Report
Give one table per file: what was found, what changed, and the source file it was changed in.
Say which sitemap URL to submit in Google Search Console and Bing Webmaster Tools, and that it
should be submitted after launch, once the production robots.txt allows crawling. List what the
owner decides (no HTML sitemap, a suspicious old robots line, pages kept out of the sitemap).
Commit, merge or push only when the owner asks.
