---
name: image-assets-move
description: Move a ported or migrated site's images out of the public folder (WordPress /wp-content/uploads/ with its year/month folders and -300x200 size copies, Squarespace, Wix or Webflow exports, a flat /images/ or /media/ folder) into src/assets/ so the build optimizes them (Astro astro:assets, Eleventy Image), give each file a clean descriptive name after looking at it, drop the size copies the build now makes, rewrite every reference (components, captured HTML in content files, markdown, CSS, og:image, JSON-LD), and keep every old image URL working with 301 redirects to the new files. Includes scripts that inventory images and references, apply a reviewed move plan, and check the built site, plus Astro helper templates. Use this whenever someone wants images or media moved, reorganized, renamed or tidied, asks for an assets or media folder, wants images out of public/ or wp-content, asks for image optimization, WebP or srcset on a migrated site, or complains about heavy or oddly named images, even if they don't say "assets".
---

# Move images into src/assets

A ported site usually serves its images as plain files from `public/`: WordPress uploads in
year/month folders, the original plus five resized copies of each, names like
`IMG_4471-1024x768.jpg`, and a 7 MB original wherever a page links the full size. Moving them
into `src/assets/` lets the build resize and convert them, so each page gets WebP at the sizes it
needs, with width and height set. The move changes every image URL, so it has to be done
together with rewriting the references and adding redirects. Otherwise image search results,
backlinks and old social shares break.

The job has four parts that must all land: **name** each image after looking at it, **move** it
and drop its copies, **rewrite** every reference so the build optimizes it, and **redirect** every
old URL. The scripts do the mechanical parts. Naming and the component edits need your judgement.

## Scripts and templates

| File | What it does |
|---|---|
| `scripts/image-inventory.mjs [root] [--from /wp-content/uploads/] [--scan dir] [--out plan.json]` | Lists every image in `public/` (favicons and other fixed-URL files excepted), groups each original with its CMS size copies, finds every reference in `src/` (file, line, kind: component, markdown, css, data, data-html, meta, code) with its alt text, and writes a draft plan with a suggested name per image. Reports old paths in folders it won't touch (captures, baselines, docs) and remote builder-CDN URLs. Writes only the plan. |
| `scripts/image-move.mjs <plan.json> [--apply]` | Dry run by default. With `--apply`: `git mv` each original to `src/assets/images/<name>`, `git rm` its copies, rewrite every reference in the scanned folders, delete emptied folders, and write `src/assets/images/image-map.json` (every old URL → new name). Refuses a plan with missing, clashing or format-changing names. |
| `scripts/image-check.mjs <dist> [--site host] [--limit 2000]` | After the build: no `/src/assets/` path or old URL left in the output, every image a page uses exists, every old URL has a 301 to a file that exists, redirect count under the host's limit. Warns about `<img>` without width/height, relative og:image and large files still served to `<img>`. Exit 1 on failure. |
| `assets/astro/*` | `images.ts` (image map, `fullSize()`, `rewriteImages()`), `middleware.ts`, `image-redirects.txt.ts` (endpoint) and `image-redirects-integration.mjs`. See `references/astro.md`. |

Run the scripts with `node <skill-dir>/scripts/<name>.mjs` from the site's root. They have no dependencies.

## Workflow

### 1. Baseline
- Read the repo's own rules first (CLAUDE.md, CONTRIBUTING, docs/). Some repos have gates,
  baselines, redirect pipelines or change logs that this work must go through, and their rules
  win over this skill's defaults. Never edit a baseline to make a check pass.
- Work on a branch. Build, run the repo's own checks, and note the total image size in the output.
  Take screenshots of a few image-heavy pages at mobile and desktop widths for the comparison in step 7.
- Find out the generator (Astro, Eleventy, other) and the host (Cloudflare, Netlify, Vercel,
  other), since the helper and the redirect format depend on them. Astro: `references/astro.md`. Others: `references/other-generators.md`.

### 2. Inventory
Run `image-inventory.mjs`. Put the plan file outside the repo (or delete it after the move), since it's a working file.
Read the summary. It tells you:
- **originals and copies**: only originals move. The build makes the sizes now, and every copy's old URL redirects to its original.
- **unreferenced originals**: move them too (they keep their URL via redirect, and may be in
  image search or linked from elsewhere). Delete one only when the owner says so (`"name": "delete"`).
- **kinds of reference**: which of the patterns in step 4 you'll need.
- **untouched old paths** (capture, baseline, docs folders): correct to leave alone. Mention them in the report.
- **remote builder-CDN URLs** (Squarespace, Wix, Webflow, wp.com): those images aren't in the repo
  yet. Ask the owner before downloading anything, and follow the repo's rules about fetching from the live site.
- **fixed-URL files** (favicon.ico, apple-touch-icon, manifest icons) stay in `public/`. Browsers ask for them by name.

### 3. Name every image
Names become public URLs and stay visible in image search, so write them deliberately:
- Describe what the picture shows, in 2–6 lowercase words with hyphens: `willow-removal-bucket-truck.jpg`,
  `crew-chipping-branches-driveway.jpg`. Add the town or service only where it's true and natural
  (a local business's own job photos), never as a keyword list.
- **Look at the picture** (open the file) whenever the plan marks it `"look": true` (camera names,
  numbered duplicates, short names), or when the current name and alt text don't agree. Don't name
  a photo from its file name alone: `abbotsford-tree-removal-2.jpg` may be a stump grinder.
  When the current name and alt already describe it, you can use them.
- Drop CMS noise: `cropped-`, `-scaled`, `-1`, `IMG_`, dates, sizes, `final`, `copy`, `(45)`.
- Keep the extension (the build converts). Make names unique: add a distinguishing word, not a number,
  when you can (`oak-pruning-before.jpg`, `oak-pruning-after.jpg`).
- A logo is `<business>-logo.png`, and a partner or certification badge is `<organization>-logo.png`.

Fill in `"name"` for every entry (or `"keep"` / `"delete"`). Then show the owner the full
old → new table before applying, since these become the site's image URLs. Proceed when they
agree, or apply their changes. A short table in the chat is fine, and with more than about
40 images, write it to a file and summarize.

### 4. Set up the build side
Before applying, add the helper that turns the rewritten references into optimized images, so the
site never builds with half-moved images. For Astro, copy the templates as `references/astro.md`
describes: the image map, the middleware rewrite (it covers captured HTML, data fields and head tags
in one place) and the redirect endpoint and integration. Fit them into what the repo already has: an
existing middleware joins through `sequence()`, an existing redirect pipeline gets the image rules
through its own source if it has one, and the repo's own conventions for where helpers live apply.

### 5. Apply
Dry-run `image-move.mjs`, read it, then run it with `--apply`. Then handle what it lists as **Edit by hand**:
- **Components** (`.astro`, `.jsx`, …) with an `<img src="/src/assets/images/…">`: import the file and
  use the framework's image component (`<Image src={oak} alt="…" />` in Astro), or `image('oak.jpg')` from the helper.
  The middleware would also catch these, but the component is clearer and lets the build check the path.
- **CSS in `public/`**: move the rule into a stylesheet under `src/` so the relative `url()` resolves.
- **`delete` entries still referenced**: a deleted image nothing should use. Remove the reference or reconsider.
- **JSON-escaped URLs** (`https:\/\/site\/wp-content\/…`, common in captured JSON-LD) aren't matched by the
  script. Search for `\/wp-content` (or the old folder) in `src/` and fix any you find.

### 6. Build and check
Build, then run `image-check.mjs <dist> --site <host>` and the repo's own checks. Fix every
failure at the source:
- `/src/assets/` path in the output: a reference the helper didn't see, such as a tag in a component the
  middleware doesn't run on, an attribute it doesn't parse, or a CSS file in `public/`.
- old URL still used: a reference outside the scanned folders that the build includes (pass it with `--scan` and re-run the inventory for it).
- missing redirect or target: the endpoint or integration didn't run, or a name in the map has no file.
- over the redirect limit (Cloudflare: 2,000 static rules): with many WordPress copies, ask whether
  copies that nothing outside links to can go without a redirect. That's the owner's call, so record it.

If the repo's own gates compare image URLs or media against a baseline, record the move the way that
repo records accepted differences (an exceptions file, a decision log). The gates are right to flag it.

### 7. Compare
- Screenshots of the same pages at the same widths: images keep their size and position.
  A taller or squashed image usually means the CSS lacks `img { height: auto; }` now that width and height are set.
- Image bytes in the output before → after, and page weight of two or three typical pages.
- Open a few old image URLs against the preview build (or check `_redirects`): each 301s to an image.

### 8. Report
Give the owner: images moved, copies dropped, MB before → after, references rewritten (by kind),
redirects added, what was left where it is and why (fixed-URL icons, untouched folders), and any
naming calls they should confirm. Record the decision where the repo keeps decisions, and update its change log if it has one.
Commit, merge or push only when the owner asks.

## Pitfalls
- **Don't rewrite captures, baselines or exports.** They record what the old site was, so the inventory reports them and leaves them alone.
- **One map, append only.** A second move run merges into `image-map.json`, so earlier old URLs keep their redirects. Never drop entries.
- **Redirect targets are build outputs.** Their hashed names change only when the image changes, and the
  endpoint regenerates them every build, so never copy them into a hand-kept redirect list.
- **og:image** must stay an absolute URL. `rewriteImages()` makes head-tag and JSON-LD URLs absolute when the site URL is configured.
- **Lightbox and "full size" links** point at `fullSize()`, at most 2048 px wide, not the camera original. If the owner needs originals downloadable, keep those files in `public/` under a clear folder and say so.
- **Spaces and capitals in old names** (`Tree Removal (2).JPG`) are URL-encoded in the redirect rules. Test one on the preview host.
