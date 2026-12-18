---
name: search-snippets
description: Review and fix what a site shows in Google results and whether every page can get there. Covers page titles (about 60 characters), meta descriptions (about 140–160 characters, unique, true to the page), indexing tags (robots meta, noindex, canonical, snippet blockers, robots.txt, sitemap.xml) and a custom 404 page. Includes a script that reads the built HTML and lists every page's title and description with lengths, duplicates, noindex pages, sitemap mismatches and a missing 404 page. Use this whenever someone asks to see, review, shorten or optimize meta titles or descriptions, asks whether everything is indexed or set up for Google, pastes Google's snippet or special-tags docs, wants a 404 page, or is preparing a site for launch, even if they only say "SEO titles" or "is Google seeing all my pages".
---

# Search snippets: titles, descriptions, indexing, 404

What a page looks like in Google comes from three things the site controls: the `<title>`, the
meta description, and whether robots rules let the page be indexed and quoted. This skill
reviews all three across the whole site, fixes them at the source, and makes sure missing URLs
land on a helpful 404 page.

Google's own rules (developers.google.com/search/docs/appearance/snippet and
…/crawling-indexing/special-tags): no meta tag is strictly required, pages are indexed by default,
snippets are usually written by Google from the page text, and the meta description is used when
it describes the page better. Google gives no length limit, but results cut off around 60
characters for titles and about 155–160 for descriptions, so those are the working targets.

## Script

| Script | What it does |
|---|---|
| `scripts/snippet-audit.mjs <dist> [--all] [--json] [--exclude <text>]` | Every built page's title and description with lengths (entities decoded, whitespace collapsed), duplicates, short or long ones, noindex pages, snippet blockers (`nosnippet`, `max-snippet:0`, `data-nosnippet`), meta refresh, missing canonical, viewport or charset. Site checks: robots.txt blocking pages, sitemap vs indexable pages both ways, 404 page present and noindex. Exits 1 on errors. No dependencies. |

Targets in the script: title 30–60 (error over 65), description 120–160 (error over 170).

## Workflow

### 1. Baseline
- Build the site with the repo's own command; it must pass.
- Run `snippet-audit.mjs` on the build output with `--all`, and `--exclude` any section the user
  leaves out (e.g. `--exclude /heat-pump-equipment/`). Read the titles from the build, not the
  source: dynamic routes (blog posts, locations) only show their real title there.
- Show the user the list grouped by section (main pages, services, locations, blog), with
  lengths, and point out patterns: brand suffix added on some pages but not others, titles cut
  off, descriptions copied from the first line of the post.

### 2. Find where each title and description comes from
- Page files: `title=` / `description=` props on the layout.
- Content collections: frontmatter `title`, `description`, and often an optional `seoTitle`.
  Check the route: a common pattern is `seoTitle ?? \`${title} | Brand\``, so a long post title
  plus the brand suffix runs to 90–120 characters.
- Data files (YAML/JSON) for locations, services, products.
- Check where else each field is used before changing it: `og:title`/`og:description`, JSON-LD
  `name`/`description`, card excerpts on index pages, the page's own H1.

### 3. Titles (about 60 characters)
- One per page, unique, front-loaded with what the page is about.
- Brand suffix ` | Brand` costs its length (e.g. 24 characters for "West Coast Geothermal"): keep it
  where it fits; drop it on long blog and location titles rather than cutting the topic.
  Google often shows the site name separately anyway.
- Home page: lead with the brand when the old wording plus brand won't fit.
- For posts, set a short `seoTitle` instead of shortening `title`, so the on-page headline stays.
  When `seoTitle` exists it is usually used verbatim, with no suffix added.
- Cut repeated words first ("Vancouver & BC" on two neighbouring service pages, "Diagnostics &",
  "Inspection"), then secondary keywords. Keep the main search term and the place.
- Leave titles of 61–62 characters alone unless the user wants every one under 60; say which.
- Count with a script, not by eye; curly quotes and entities fool byte counts.

### 4. Descriptions (about 140–160 characters)
- Unique per page; say what this page covers and who it is for, in a sentence or two that ends
  with a full stop. Home and hub pages describe the site or section; inner pages the page.
- **Read the page before writing.** Use only facts the page itself states (numbers, products,
  places, years in business). Never invent offers or claims.
- Replace: headings copied as descriptions, the post's first sentence, vague "Learn about our
  eco-friendly solutions", keyword lists, unfinished sentences, descriptions over 170 characters.
- Keep good ones: specific, the right length and true. Don't rewrite for the sake of it.
- Include the search terms people use (service, equipment type, place) naturally.
- Descriptions are often reused as card excerpts on blog or index pages: check they read well
  there too.
- Wording is the owner's call: when the user asked for the change ("trim them", "optimize
  them"), apply and show before → after; otherwise draft the table and ask first.

### 5. Indexing (everything indexed except what should not be)
Check each item and fix plain mistakes; ask before changing what is indexed.

| Item | Want |
|---|---|
| `robots` meta | `index, follow` (optionally `max-snippet:-1, max-image-preview:large`) on every public page; absent is fine too (default is index) |
| `noindex` | Only on thank-you, form-error and similar utility pages. Ask whether form-error pages should stay out (usually yes) |
| Conditional noindex | Look for `noindex={…}` driven by data (placeholder or "to be confirmed" content). Report it: a page can drop out of Google silently when someone adds unconfirmed copy |
| Snippet blockers | No `nosnippet`, `max-snippet:0` or `data-nosnippet` unless deliberate |
| robots.txt | Doesn't disallow indexable pages (blocked pages' tags are never read); names the sitemap |
| sitemap.xml | Lists every indexable page and no noindex page |

For a full check of robots.txt, every sitemap file (indexes, leftovers from an old site, origin,
redirected URLs) and the HTML sitemap page, and how to fix each, use the `sitemap-robots` skill.
| Canonical | Each page points to its own absolute production URL (right host, trailing slash style) |
| Redirects | Server 301s, not `<meta http-equiv="refresh">` |
| Basics | `charset` and `viewport` present |
| `google-site-verification` | Only needed if Search Console isn't verified another way (DNS, Analytics, Tag Manager); ask |
| Ignored by Google | `meta keywords`, `rel=next/prev`, `nositelinkssearchbox`, `noarchive`: don't add them |

### 6. Custom 404 page
- The build needs a 404 page (`src/pages/404.astro` in Astro, written as `404.html`), set to
  `noindex` and left out of the sitemap.
- Content: a plain heading ("We couldn't find that page."), one line on why (moved or mistyped),
  buttons to the home page and contact, the phone number if the business takes calls, a short
  list of the main sections with one-line descriptions, and a link to the HTML sitemap if there
  is one. Reuse the site's inner-page hero and classes so it looks like the rest of the site.
- Check the host serves it with a 404 status: Cloudflare Workers assets need
  `"not_found_handling": "404-page"` in `wrangler.jsonc`; Netlify and Cloudflare Pages pick up
  `404.html` on their own; Vercel needs `404.html` at the output root. After deploy:
  `curl -sI https://<site>/no-such-page/` should say `404`, and the body should be the custom page.

### 7. Prove it
- Rebuild and rerun `snippet-audit.mjs`: 0 errors, every title and description in range or
  listed as left on purpose, sitemap count equals indexable pages, 404 page present.
- Open the 404 page and one changed page in the browser or dev server.

### 8. Report
Tables of before → after for titles and descriptions (with lengths), grouped by section; what
was left alone and why; the indexing table with ✅ or what's open; the 404 page summary; and
judgement calls for the owner (brand placement, dropped keywords, pages kept noindex). Commit,
merge or push only when the owner asks.
