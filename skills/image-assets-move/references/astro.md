# Astro: optimizing moved images

The move rewrites references into one of three forms. Each needs a matching piece in the build:

| Reference after the move | Where | What optimizes it |
|---|---|---|
| `/src/assets/images/<name>` in HTML strings | captured page bodies in JSON or JS data, `set:html`, head tags, JSON-LD, data fields rendered as `<img src={…}>` | the middleware (`rewriteImages()`) |
| relative path `../../assets/images/<name>` | markdown and MDX | Astro itself (markdown images are optimized natively) |
| relative `url(../assets/images/<name>)` | CSS under `src/` | Vite (hashed and emitted, not resized) |
| import or `image('<name>')` | components, after your hand edit | `<Image>` / `<Picture>` / `getImage()` |

## Files to add

1. `assets/astro/images.ts` → `src/lib/images.ts` (or the repo's helper folder; fix the import paths).
   - `images` / `image(name)`: every file in `src/assets/images/`, eagerly imported by `import.meta.glob`.
   - `rewriteImages(html, site)`: every `<img src="/src/assets/images/x">` gets a WebP `srcset` at the
     widths it can use (its display width, 2×, and the steps in `WIDTHS` up to the original), `sizes`,
     `width`/`height` (kept from the tag, else the file's own), `loading="lazy"` unless the tag sets
     `loading` or `fetchpriority`, and `decoding="async"`. Other attributes (alt, class) stay. All other
     references become the `fullSize()` copy (original format, at most `FULL_WIDTH` px), absolute
     inside `<meta>`, `<link>` and JSON-LD.
   - Make the above-the-fold hero `loading="eager" fetchpriority="high"` in its source; the rewrite keeps it.
2. `assets/astro/middleware.ts` → `src/middleware.ts`. If one exists, export `imageRewrite` from the
   new file under another name or paste it in, and combine: `export const onRequest = sequence(existing, imageRewrite)`.
   Order: anything that edits `<img>` attributes by matching their `src` (alt fixes, proposals) must
   run **before** the image rewrite, because the rewrite replaces `src`. In `sequence(a, b)`, the response passes through `b` first and then `a`, so put the image rewrite *first*: `sequence(imageRewrite, existing)` makes `existing` see the original `src`. Check this by building and grepping one page.
3. `assets/astro/image-redirects.txt.ts` → `src/pages/image-redirects.txt.ts` (fix the import paths).
4. `assets/astro/image-redirects-integration.mjs` → next to `astro.config.*`; add
   `imageRedirects()` to `integrations`. It appends to `dist/_redirects`, which Cloudflare (Workers
   static assets and Pages) and Netlify read. If the repo already builds `public/_redirects` from a
   source file, that file is copied first and the image rules come after it, so both apply. Record
   in the repo's docs that image redirects come from `image-map.json` at build time.
5. Set `site` in `astro.config` if it isn't set, so og:image becomes absolute.
6. Add `img { height: auto; }` (and `max-width: 100%`) to the base stylesheet if it's missing.
   With width and height attributes now set, images otherwise keep their attribute height when CSS narrows them.

## Components
```astro
---
import { Image } from 'astro:assets';
import willow from '../assets/images/willow-removal-bucket-truck.jpg';
---
<Image src={willow} alt="…" widths={[480, 800, 1200]} sizes="(max-width: 800px) 100vw, 800px" />
```
For a data-driven list, keep the file name in the data and call `image(name)` from the helper. With
content collections, the schema's `image()` helper and a relative path does the same and fails the build on a missing file.

## Content collections
Fields that hold an image path (`hero: /wp-content/uploads/…`) become `/src/assets/images/<name>`.
The middleware handles them wherever they render as `<img>`. Switching the schema to `image()` with
relative paths is better but optional. Do it when the collection is small or already uses a schema.

## Hosts
- Cloudflare, Netlify: `dist/_redirects` (the integration). Cloudflare allows 2,000 static rules.
- Vercel: `_redirects` is not read. Write the same pairs to `vercel.json` `redirects` from the endpoint's
  output in a post-build step, or use the Vercel adapter's redirects config. Pick one and record it.
- Other static hosts: generate their format (nginx `map`, Apache `Redirect 301`) from the same endpoint.

## Check it worked
- `grep -r "/src/assets/" dist` is empty (image-check.mjs does this).
- One rewritten `<img>` has `srcset` with `/_astro/` (or the configured `build.assets`) WebP files.
- `dist/_redirects` ends with the image rules, and `dist/image-redirects.txt` is gone.
- `astro dev`: images show (the middleware runs in dev too; old URLs don't redirect in dev).
