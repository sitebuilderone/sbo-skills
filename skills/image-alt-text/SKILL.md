---
name: image-alt-text
description: Find and fix images with missing, empty or poor alt text across a whole site, writing alt that describes what each image actually shows, at the source (components, content files, markdown) so it can't come back, without making screen readers read the same text twice. Includes a script that scans the built HTML and groups every <img> by image with its alt status and context. Use this whenever an SEO checker, browser extension, Lighthouse or Bing Webmaster Tools reports images "without ALT" or "without TITLE", someone asks to add or fix alt tags or image descriptions, or a site is being prepared for launch, even if they only paste a screenshot of the report.
---

# Image alt text

SEO checkers and Bing Webmaster Tools count an image as missing alt when the `alt` attribute
is absent, empty (`alt=""`) or bare (`alt` with no value, which is how Astro writes `alt=""`
after a build). Code often leaves alt empty on purpose, to mark an image as decorative, so the
report is "wrong" by accessibility rules but still costs the image any search value and shows
up as a failure. The fix is real alt text on every image, written so screen-reader users don't
hear the same thing twice.

Rule: **describe what the image shows, after looking at it.** Never write alt from the file
name or the surrounding copy alone.

## Script

| Script | What it does |
|---|---|
| `scripts/alt-audit.mjs <dist> [--all] [--json]` | Every `<img>` in the built HTML, grouped by image (build hashes stripped), with its alt status: `missing`, `bare`, `empty` (fix), `generic`, `filename`, `redundant-prefix`, `long` (review), `ok`. Shows the alt values in use, the pages, and whether the image sits inside a labelled link or button or an `aria-hidden` link. Counts `title` attributes. Exits 1 when anything needs fixing. No dependencies. |

The context hint is a simple backwards scan, not a full parser: confirm it in the source.

## Workflow

### 1. Baseline
- Build the site (the repo's own command); it must pass. Work on a branch.
- Run `alt-audit.mjs` on the build output. If the user pasted a checker report, match its list
  against the script's: the script covers every page, the checker usually one.

### 2. Find where each alt comes from
For each image in the fix and review lists, find the source that writes the `<img>`:
- a component with a hard-coded `alt=""` (logos, hero, cards, illustrations);
- a field in a content collection or data file (`alt`, `imageAlt`, `images[].alt`);
- markdown `![](…)` in a post or page;
- a CMS or third-party embed (report it; fix it there, not in the build).

Search the source for `alt=""`, `alt={''}`, `alt: ''` and `![](` as well, since the same pattern
often hides in places the current build doesn't render.

### 3. Decide what each image needs
Check the context first, because it decides whether alt can be read aloud twice:

| Where the image is | What to write |
|---|---|
| Inside a link or button that has an `aria-label` | Real alt. The label is the accessible name, so the alt is not read in its place. Usually the item's own alt field or name. |
| Inside a link with `aria-hidden="true"` (a duplicate card image link) | Real alt. Hidden from screen readers anyway. Use the item's image alt field if it has one. |
| Inside a link or button with no label | The alt *is* the link's name: write where the link goes ("Read: How we built…"), or add a label to the link and describe the image. |
| Next to text that says the same thing (illustration beside a card heading) | Describe the picture, not the message: who or what is shown, doing what. Don't repeat the heading. |
| Logo | "<Business> logo". If it's the home link, keep the link's own label. |
| Screenshot of a site or app | What it shows and for whom ("Home page of a geothermal contractor's website, with a quote button"). |
| Pure ornament (divider, background texture) | Better as a CSS background or inline SVG with `aria-hidden="true"`, so it isn't an `<img>` at all. Keep `alt=""` only if the owner prefers that and accepts the checker warning; record it. |

Write alt that is:
- specific: what a sighted visitor takes from it, in one sentence, usually under 125 characters;
- free of "image of" / "photo of" (screen readers already say "image");
- plain text, no keyword lists; the page topic may appear naturally if it fits what's shown;
- true: only client names, results and claims the site is allowed to publish.

Look at each image (open the file) before writing. When an image's meaning is a judgement call
(what a client's screenshot should say about them), draft it and ask the owner.

### 4. Fix at the source
- Hard-coded components: replace `alt=""` with the text, or with a prop or data field.
- Lists of items (cards, portfolios, posts): use the alt field the data already has. If the
  data has none, add one and make it required in the schema (for Astro content collections,
  `alt: z.string().min(1)`), so a new entry without alt fails the build.
- Markdown: `![description](path)`.
- Leave alt inside the same component consistent: a card cover and the same image in its
  gallery can share one alt.

### 5. Title attributes
Checkers also list images "without TITLE". Don't add them by default: search engines don't use
image `title` for ranking, it only shows a hover tooltip, and copying the alt into it makes some
screen readers read it twice. Tell the owner that this count can be ignored. Add titles only if
the owner still wants the counter at zero, and then make them short and different from the alt.

### 6. Prove it
- Rebuild and rerun `alt-audit.mjs`: the fix list must be empty (exit 0). Read the review list
  and either fix each item or say why it stays.
- Spot-check a few pages in the built HTML or browser: the alt reads well next to the image, and
  labelled links and buttons still have their labels.

### 7. Report
Give before → after counts from the script, a table of what changed (image, where, new alt or
its source field), what you left and why (titles, review items), and suggestions such as short
data-field alts worth improving. Commit, merge or push only when the owner asks.
