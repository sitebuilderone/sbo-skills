---
name: inline-css-cleanup
description: Move the CSS a site generator inlines into every page (Astro's <Font /> @font-face rules, small component stylesheets Astro or Vite inline as <style> blocks, similar output from Eleventy or other static builds) into cached external stylesheets, drop font faces the site never uses, and prove the pages look and read the same afterwards. Measures first with a bundled script, so the change is made only where it pays. Use this whenever someone sees repeated <style> or @font-face blocks in a site's page source, asks why every page carries the same CSS, wants fonts or styles "in an external file", wants smaller or cleaner HTML, or asks about Astro's inlineStylesheets or <Font /> output, even if they only paste a chunk of the inline CSS and ask "can this go somewhere else?".
---

# Inline CSS clean-up

Static site generators inline some CSS into every page on purpose: Astro's `<Font />`
component always writes its `@font-face` rules into a `<style>` tag, and Astro inlines any
stylesheet under Vite's `assetsInlineLimit` (4 KB) by default. Inlining saves a request on the
first page, but every later page downloads the same bytes again, and the page source gets hard
to read. The job is to move what repeats into external files the browser caches, drop what is
never used, and leave the pages looking and reading exactly the same.

Rule: **change where the CSS lives, never what it does.** Rendering, text, links and images
must be identical before and after, and you prove it.

## Scripts

| Script | What it does |
|---|---|
| `scripts/inline-styles.mjs <dist> [--top 15] [--json]` | Every inline `<style>` block in a build, grouped by identical content, labelled (fonts, scoped component, variables, other), with bytes served across all pages. Also counts `style=""` attributes outside inline SVG. No dependencies. |
| `../wp-markup-cleanup/scripts/text-diff.mjs <before> <after>` | From the sibling skill in this plugin: compares visible text, links and media of every page in two builds. Exit 0 means content is untouched. |
| `../wp-markup-cleanup/scripts/shoot.mjs <dist> <out>` | Full-page screenshots of every page (needs Playwright). Without Playwright, see step 5 for a headless Chrome one-liner. |

## Workflow

### 1. Baseline
- Find the build command and any checks (`package.json`, AGENTS.md/CLAUDE.md). Build; it must
  pass before you change anything.
- Copy the build aside (`cp -R dist <scratch>/dist-before`) and keep it until the end.
- Work on a branch.

### 2. Measure
Run `inline-styles.mjs` on the build and read the "By kind" table:
- **fonts**: `@font-face` rules repeated on every page. Almost always worth moving: same bytes on
  every page, and font rules are the bulk of it.
- **component (scoped)**: per-component styles (`data-astro-cid-*`). Each page carries only the
  components it uses, so the repetition is lower. Move them only if the total served is large or
  the owner wants clean HTML; otherwise leave them and say why.
- **style="" attributes**: not this skill's job beyond reporting them (see wp-markup-cleanup).

Sizes are as served. A build formatted for readability (Prettier, `compressHTML: false`) looks
roughly twice as big as the minified CSS, and Astro's 4 KB inline limit applies to the minified
size. Compare like with like.

### 3. Choose the change
Explain the trade-off to the owner in one or two sentences before editing: inline CSS lets the
first page render a little sooner; external files are cached, so every later page is smaller.
For a brochure site the speed difference is small either way, so cleaner HTML is a fair reason
on its own. Then pick from:

**Unused font faces.** Check whether italics (or a weight) are used at all: search the source
CSS for `italic` and `font-weight`, and the build for `<em>`, `<i>`, `<cite>`. In Astro set
`styles: ['normal']` (and trim `weights`) on each font in `astro.config.*`. Unused faces cost
CSS on every page and font files if they ever match. A rare `<em>` falls back to a synthesized
slant, which is fine; say so.

**Fonts into an external file (Astro `<Font />`).** `<Font />` has no option to link instead of
inline, so self-host:
1. Build once with the trimmed config. Copy the generated CSS out of a built page (the `<style>`
   that `<Font />` wrote) and the `.woff2` files it points at (`dist/<assets>/fonts/`).
2. Put the files in `src/assets/fonts/` with readable names (`barlow-600.woff2`), and the rules
   in `src/styles/fonts.css` with relative `url("../assets/fonts/…")` so the bundler fingerprints
   them. Keep every generated fallback face (`src: local("Arial")` with `size-adjust` and the
   `*-override` values): they stop text jumping when the font loads. Rename the hashed family
   names to plain ones, and keep the `:root` CSS variables with the same names so nothing else
   changes. Identical fallback faces that differ only by weight can merge into one with a weight
   range (`font-weight: 400 600`).
3. In the layout, import `fonts.css` before the global stylesheet and remove `<Font />` and the
   `fonts` block (and `fontProviders` import) from the config.
4. If `<Font preload />` was used, keep the same preloads: import each file with `?url`
   (`import f from '../assets/fonts/x.woff2?url'`) and render
   `<link rel="preload" href={f} as="font" type="font/woff2" crossorigin />`. Check in the build
   that each preload href equals the URL in the CSS, or the font downloads twice.
5. Update comments or docs that said the fonts come from the config. Note for the owner that
   changing fonts is now a manual job (swap files, edit `fonts.css`).

**Component styles into external files (Astro).** Set `build: { inlineStylesheets: 'never' }`.
Every route then links its CSS. This adds one or more requests to every page; check the build
for how many stylesheets each page now links (wp-markup-cleanup's `inventory.mjs` lists them)
and report it. `'always'` is the opposite and is rarely what anyone wants.

**Other stacks.** Eleventy and plain HTML inline only what a template or plugin writes: find it
(a font or critical-CSS plugin, an `<style>` in a base layout), move the rules into the site's
stylesheet, and remove the plugin or block. Vite on its own follows `build.assetsInlineLimit`.
Next.js and Nuxt inline critical CSS by design; report it rather than fight it.

### 4. Make the change
Edit, rebuild, then rerun `inline-styles.mjs` on the new build. The blocks you targeted should
be gone; anything left should be something you chose to keep.

### 5. Prove it
- `text-diff.mjs <dist-before> <dist>`: must report 0 pages with differences.
- Check every font file and stylesheet referenced in the new build exists in it, and that no
  page still references the old font URLs.
- Screenshots before and after of a few page types (home, a content page, a listing). With
  Playwright, use `shoot.mjs`. Without it, serve each build (`python3 -m http.server <port>`
  from inside it) and use headless Chrome:
  `"<chrome>" --headless=new --hide-scrollbars --window-size=1280,1400 --virtual-time-budget=4000 --screenshot=<out>.png http://localhost:<port>/<path>`
  Then compare (`cmp` for identical files) and **open one after-image**: two identical
  screenshots can also mean the font failed in both. Confirm the real font is showing.
- Shoot at a phone width too (390): splitting CSS into several files changes the order rules
  load in, and a cascade change often shows only at one breakpoint.
- When a pair differs, first shoot the before build twice; if it matches itself, open both
  images. Lazy-loaded images (`loading="lazy"`) that finished loading in one capture and not
  the other are a timing difference, not a CSS one; a shifted or restyled element is real.
- Stop the servers you started.

### 6. Report
Give the numbers: inline CSS served before → after (from the script), bytes per page saved on
a typical page, font files before → after, what you left inline and why, and the checks that
passed. Commit, merge or push only when the owner asks; once deployed, the live page source
should show no `@font-face` inline and the new font and CSS URLs should return 200.
