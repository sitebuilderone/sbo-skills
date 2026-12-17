# Other generators

The scripts don't depend on the generator: they move files, rewrite references to
`/src/assets/images/<name>` (or relative paths in markdown and CSS) and write `image-map.json`. What
changes is the piece that turns those references into optimized files and redirects.

## Eleventy
- Use `@11ty/eleventy-img`'s `eleventyImageTransformPlugin`. It rewrites every `<img>` in the output
  HTML whose `src` is a local file into `<picture>` with WebP/AVIF and widths. Point the moved files
  where it resolves them: pass `image-move.mjs` a plan whose `target` is the folder the plugin reads
  (for example `src/assets/images`), and make references relative to the input folder if the plugin
  needs that (check one page).
- Non-`<img>` references (links, og:image, CSS): write a small transform (`addTransform`) that swaps
  `/src/assets/images/<name>` for a full-size copy made with `Image(src, { widths: [2048], formats: ['jpeg'] })`,
  absolute inside `<meta>`.
- Redirects: in `eleventy.after`, read `image-map.json`, look up each name's full-size output URL, and append `from to 301` lines to `_site/_redirects`.

## Next.js, SvelteKit, Hugo, others
- Next.js: move to `src/assets/images` and import into `next/image`; captured HTML needs a rehype or
  string transform at build. Redirects go in `next.config.js` `redirects()`, read from the map.
- Hugo: page resources or `assets/` with `resources.Get` and `.Resize`/`.Process`; a render hook for markdown images.
- Plain static HTML with no build step: there's nothing to optimize at build time, so `src/assets/` adds nothing.
  Tell the owner, and offer a one-off resize into `public/images/` with clean names and the same redirects instead.

In every case `image-check.mjs` checks the output the same way.
