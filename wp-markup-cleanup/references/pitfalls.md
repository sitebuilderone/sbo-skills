# Example config, vocabulary and pitfalls

## Example `cleanup.config.json` (Bricks + Frames + Automatic.css)

```json
{
  "files": "src/content/pages",
  "match": "\\.main\\.html$",
  "skip": ["home.main.html"],
  "dropIds": "^brxe-",
  "dropAttrs": ["pubdate"],
  "boxClass": "wrap prose",
  "dropElements": ["bricks-shape-divider", "brx-query-trail", "bricks-isotope-sizer", "bricks-pagination"],
  "classMap": {
    "brxe-section": "band",
    "brxe-container": "wrap",
    "bg--primary-light-trans-10": "tint",
    "fr-post-content": "prose",
    "fr-intro": "intro",
    "fr-lede": "lede",
    "fr-article-grid-echo": "cards",
    "bricks-layout-wrapper": "cards",
    "bricks-layout-item": "card",
    "content-wrapper": "card-body",
    "fr-testimonial-card-echo": "card review",
    "fr-content-section-charlie__inner": "two-col",
    "fr-content-section-charlie__sidebar": "two-col-side",
    "fr-content-section-charlie__main": "two-col-main prose",
    "fr-cta-alpha__inner": "cta",
    "brxe-button": "btn",
    "screen-reader-text": "sr-only"
  }
}
```

Common prefixes in other builders: Elementor `elementor-section`, `elementor-container`,
`elementor-widget-*`, ids `elementor-element-*`; Divi `et_pb_section`, `et_pb_row`,
`et_pb_column`, `et_pb_text_inner`; Gutenberg `wp-block-group`, `wp-block-columns`,
`wp-block-image`, `has-*-color`; Oxygen `ct-section`, `ct-div-block`, ids `section-12-34`.

A site-specific rule the config can't express (say, a section that is both `band` and
`post-hero` should keep only `post-hero`, or a `data-field-id="1"` that marks a date) belongs in
a copy of the script inside the repo's own tools folder. Copy the script, don't stretch the config.

## Starter `pages.css` vocabulary

```
.band / .tint      full-width section, optionally on a tinted background
.wrap              centred column (max-width + side padding)
.intro / .lede     a section's heading block and its larger lead paragraph
.prose             running text: spacing between blocks, list padding, heading sizes
.cards > .card     auto-fill grid of cards; .card-body, .meta inside
.two-col           sidebar + main column, stacks under ~900px
.cta               text with a button beside it, wraps on small screens
.post-hero         a post's photo header: image absolutely positioned under a dark overlay
.btn               the one button; variants as .btn-red etc.
.sr-only / .skip   accessible hiding and the skip link
```

Useful rules learned the hard way:
- Spacing inside `.prose` must reach nested blocks: `.prose * + :is(p, div, ul, ol, img, figure, blockquote) { margin-top: 1em }`,
  not only `> * + *`. Builders wrap paragraphs in extra `<div>`s.
- `.cards` resetting `margin: 0` kills the `margin-inline: auto` of `.wrap` on the same element:
  reset only `margin-block`.
- Two adjacent bands on the same background double the gap: `.band:not(.tint) + .band:not(.tint), .tint + .tint { padding-top: 0 }`.
- Short pages: `body { display: flex; flex-direction: column; min-height: 100vh }` and the main
  element `flex: 1 0 auto` keep the footer at the bottom.
- Star ratings drawn as empty `<i class="fa-star">` icons can be replaced by
  `.stars:empty::before { content: "★★★★★" }` (generated content adds no DOM text, so text
  checks still match). Give the element `role="img" aria-label="5 stars"`.
- Hidden leftovers like `<p><iframe style="display:none"></iframe></p>` stay in the markup
  (content checks may count them); hide the paragraph with `p:has(> iframe:only-child)`.

## Pitfalls seen on a real migration

1. **Content hiding in the header slice.** An archive page printed its `<h1>` between the old
   header and the content element. Deleting the per-page header file deleted the page's only
   heading; the SEO check caught it. Before deleting those files, strip the known parts
   (old header, tracking noscript, skip links) and print whatever is left for every page.
2. **Text checks that read the whole body.** On pages whose content was an `<article>` with no
   `<main>`, the baseline text included the skip-link words. Wrapping those pages in `<main>`
   made the measured text "change". Keeping the original element (`<article id="main">`) and
   the same skip links fixed it without an exception.
3. **Tools that match blocks by markup.** A block extractor found the post call to action by
   comparing captured markup with the component file's text. Rewriting the component made the
   match fail silently: the block JSON files disappeared and the posts kept an inline copy.
   After re-extracting, compare block counts with the previous run.
4. **Class collisions across stylesheets.** Home and inner pages were built by one catch-all
   route, so both stylesheets loaded everywhere; `.split` and `.prose` meant different things in
   each. Pick names that are unique site-wide or share one definition in `base.css`.
5. **Legacy files the asset checks still expect.** The theme CSS and JS were listed in the media
   baseline, so they had to stay in `public/`; only the links to them go.
6. **Entity differences are not content changes.** `&hellip;` before and a literal `…` after is
   the same text; decode both sides before comparing (`text-diff.mjs` does).
