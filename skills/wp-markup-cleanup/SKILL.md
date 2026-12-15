---
name: wp-markup-cleanup
description: Strip leftover WordPress and page-builder presentation (Bricks, Elementor, Divi, Oxygen, Gutenberg, Frames, Automatic.css, Font Awesome) from a site that was ported to static HTML, Astro, Eleventy or similar, and replace it with a small class vocabulary and two or three hand-written stylesheets, while proving the text, links and images did not change. Also folds duplicated per-page header/footer files and identical layout wrappers into shared ones. Use this whenever someone says a migrated or converted WordPress site has "too many classes", "old WP styles", brxe-/elementor-/wp-block- classes, a pile of legacy stylesheets, inline style blocks, per-page header and footer files, or asks to simplify, clean up, modernize or rewrite the CSS of a ported site, even if they do not name the builder.
---

# WordPress markup clean-up

A site ported from WordPress usually keeps the old page builder's markup (hundreds of
`brxe-1a2b3c` / `elementor-element-…` ids and utility classes), loads the builder's CSS and JS
on every page, and often has one header/footer file per page. The goal is a site whose content
markup uses about twenty meaningful classes, styled by two or three small stylesheets, with
every word, link and image exactly where it was.

The whole job rests on one rule: **change presentation, never content.** Text, link targets,
image sources and alt text, headings, and head tags must come out identical. Everything below
is arranged so you can prove that, page by page, before and after.

## Scripts (in this skill's `scripts/` folder; run them from the project root)

| Script | What it does |
|---|---|
| `inventory.mjs <dir> [--root dist]` | Class frequency, `<style>` blocks, and which stylesheets/scripts each page loads with sizes. Run on the built site before you start. |
| `simplify-markup.mjs --config <json> [--dry-run]` | Maps builder classes to your vocabulary, drops builder ids and `data-*`, removes decorative/empty elements, in place. Needs `parse5`. Prints the classes it dropped so you can spot one that should have been mapped. |
| `shoot.mjs <dist> <out> [--widths 1280,390]` | Full-page screenshots of every page in a build, external requests blocked. Needs Playwright. |
| `text-diff.mjs <before-dist> <after-dist>` | Compares visible text, links and media of every page in two builds. Exit 0 means content is untouched. Use it when the repo has no content gates of its own. |

`references/pitfalls.md` has an example config, the CSS vocabulary, and the traps found on a
real migration. Read it before step 4.

## Workflow

### 1. Baseline
- Find how the repo builds and what it checks (`package.json` scripts, a CLAUDE.md/AGENTS.md,
  verify or test commands). Run the build and every check; they must pass before you change
  anything, otherwise you can't tell your breakage from theirs.
- If content is generated from a capture or export by a script, run it again and diff against
  the committed files. If it reproduces exactly, your clean-up should become a step in that
  pipeline (so a re-extract can't bring the old markup back); if not, clean the files directly.
- Copy the build to a safe place (`cp -R dist <scratch>/dist-before`) and take before screenshots
  with `shoot.mjs`. Look at a few of them so you know what "right" looks like.

### 2. Inventory
- Run `inventory.mjs` on the build. Note the legacy stylesheets and scripts, their total size,
  and the most common classes.
- Read the content markup of each page type (a post, a landing page, a listing, a legal page,
  the 404). You need to understand the structures before naming them.
- Look at what sits in per-page header/footer files besides the old header and footer: tracking
  `<noscript>`, skip links, and sometimes real content such as an archive title. Anything that
  isn't the old chrome needs a new home.
- Check whether the media/asset checks expect the legacy CSS/JS files to stay served. If so,
  stop linking them but leave the files in place.

### 3. Choose the vocabulary
Map structures, not builder names. Twenty-odd classes cover most brochure sites:
`band` (full-width section), `tint` (tinted band), `wrap` (centred column), `intro`, `lede`,
`prose` (running text), `cards` / `card` / `card-body` / `meta`, a sidebar layout, `cta`,
`btn`, a post hero, `sr-only`. Everything else is dropped; element selectors and `.prose`
descendants do the rest. If the redesigned home page already has class names, reuse them,
and check that a name you pick doesn't already mean something else there.

### 4. Simplify the markup
- Write the config (`files`, `classMap`, `dropElements`, `skip`; see `references/pitfalls.md`)
  and run `simplify-markup.mjs --dry-run` first. Read the "dropped" list: every class in it
  disappears, so map any that carried layout meaning.
- Run it for real, read two or three output files, and rerun the content pipeline if there is
  one, so you know the result is reproducible.
- Rewrite reusable block components (cards, call to action) with the new classes. If a tool
  finds blocks by matching a component's markup, change it to match on something stable
  (an id plus a text check), or the blocks silently stop being found.

### 5. Fold the duplicates
- Replace per-page header/footer files with shared components: one for what opens `<body>`
  (tracking `<noscript>`, skip links), the shared header and footer. Generate the shared
  tracking snippet from the capture by script rather than retyping it.
- Collapse layouts that differ only in name into one template.
- Drop data that only existed for the old CSS (body classes, per-page CSS lists).

### 6. Write the CSS
Split by scope, keep each file short and readable:
- `base.css`: tokens (colours, font stack, radius), a small reset, type scale, buttons, header,
  footer, shared helpers.
- `home.css`: the home page's own sections (if it was redesigned separately).
- `pages.css`: the vocabulary from step 3. Start it with a comment listing every class and
  what it means; that comment is the documentation.

Stop loading the builder's stylesheets, inline `<style>` blocks and scripts. Bundlers often ship
every stylesheet a route imports to every page that route builds, so treat all files as one
namespace and avoid two meanings for the same class.

### 7. Prove it, look at it, fix it
- Build, run the repo's checks, and run `text-diff.mjs <before> <after>`. Fix the cause of every
  difference; don't paper over one. In-page anchor changes (skip links) are reported as notes.
- If a check is a measurement artefact (for example skip-link text counted on a page that had
  no `<main>`), prefer keeping the original structure so the numbers match over adding an
  exception, and never record an exception or approval in someone's name without asking.
- Take after screenshots at desktop and phone widths and compare with the before set. Expect
  to fix a few things: nested paragraphs losing spacing, grids not centred, double padding
  between sections, footer floating on short pages.

### 8. Record it
Update the repo's decision log and any docs or agent instructions that named the old files, so
the next person (or agent) edits the new structure. Report the before/after numbers: legacy CSS
and JS removed (KB), classes before → after, files deleted, checks passed.
