// Images in src/assets/images/, by file name, and the HTML rewrite that turns every
// /src/assets/images/<name> reference in rendered HTML (captured page bodies, data fields, head tags)
// into optimized files. Copied from the sbo image-assets-move skill; adjust FULL_WIDTH and WIDTHS to the design.
import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';

export const PREFIX = '/src/assets/images/';
const FULL_WIDTH = 2048; // links to an image, CSS backgrounds, og:image, and the redirect target of an old URL
const WIDTHS = [480, 800, 1200, 1600]; // srcset steps, besides the image's own display width and 2x

const modules = import.meta.glob<{ default: ImageMetadata }>('/src/assets/images/*.{jpg,jpeg,png,gif,webp,avif,svg}', { eager: true });
export const images: Record<string, ImageMetadata> = Object.fromEntries(
  Object.entries(modules).map(([path, mod]) => [path.slice(PREFIX.length), mod.default]),
);

export function image(name: string): ImageMetadata {
  const meta = images[name];
  if (!meta) throw new Error(`No image ${PREFIX}${name}`);
  return meta;
}

const passThrough = (meta: ImageMetadata) => meta.format === 'svg' || meta.format === 'gif';

// One large copy in the original's format: what a link to the image, a CSS background, og:image
// and an old image URL's redirect point at.
type Full = { src: string; width: number; height: number };
const full = new Map<string, Promise<Full>>();
export function fullCopy(name: string): Promise<Full> {
  if (!full.has(name)) {
    full.set(name, (async () => {
      const meta = image(name);
      if (passThrough(meta)) return { src: meta.src, width: meta.width, height: meta.height };
      const width = Math.min(meta.width, FULL_WIDTH);
      const format = meta.format === 'png' ? 'png' : 'jpg';
      const { src } = await getImage({ src: meta, width, format });
      return { src, width, height: Math.round((width * meta.height) / meta.width) };
    })());
  }
  return full.get(name)!;
}
export const fullSize = async (name: string) => (await fullCopy(name)).src;

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'))?.slice(1).find((v) => v !== undefined);
const drop = (tag: string, names: string[]) => names.reduce((t, n) => t.replace(new RegExp(`\\s${n}\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+)`, 'gi'), ''), tag);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// An <img> whose src is /src/assets/images/<name>: webp srcset at the widths it can use, its display
// size kept from width/height (or the file's own), lazy unless it says otherwise.
async function imgTag(tag: string, name: string): Promise<string> {
  const meta = image(name);
  const shownW = Number(attr(tag, 'width')) || meta.width;
  const shownH = Number(attr(tag, 'height')) || Math.round((shownW * meta.height) / meta.width);
  let rest = drop(tag, ['src', 'srcset', 'sizes', 'width', 'height']).replace(/^<img\b/i, '').replace(/\/?>$/, '').trim();
  if (!/\sloading=/i.test(` ${rest}`) && !/\sfetchpriority=/i.test(` ${rest}`)) rest += ' loading="lazy"';
  if (!/\sdecoding=/i.test(` ${rest}`)) rest += ' decoding="async"';
  if (passThrough(meta)) return `<img src="${meta.src}" width="${shownW}" height="${shownH}" ${rest.trim()}>`;

  const max = Math.min(meta.width, shownW * 2);
  const widths = [...new Set([...WIDTHS, shownW, shownW * 2].filter((w) => w <= max).concat(Math.min(shownW, meta.width)))].sort((x, y) => x - y);
  const copies = await Promise.all(widths.map((width) => getImage({ src: meta, width, format: 'webp' })));
  const src = copies[widths.indexOf(Math.min(shownW, meta.width))].src;
  const srcset = copies.map((c, i) => `${c.src} ${widths[i]}w`).join(', ');
  const sizes = attr(tag, 'sizes') ?? `(max-width: ${shownW}px) 100vw, ${shownW}px`;
  return `<img src="${src}" srcset="${srcset}" sizes="${sizes}" width="${shownW}" height="${shownH}" ${rest.trim()}>`;
}

// Rewrite one page. `site` makes head-tag and JSON-LD URLs absolute (og:image needs that).
export async function rewriteImages(html: string, site?: URL): Promise<string> {
  if (!html.includes(PREFIX)) return html;
  const IMG = new RegExp(`<img\\b[^>]*?\\ssrc\\s*=\\s*["']${esc(PREFIX)}([^"']+)["'][^>]*>`, 'gi');
  const tags = [...new Set([...html.matchAll(IMG)].map((m) => m[0]))];
  const nameIn = (t: string) => attr(t, 'src')!.slice(PREFIX.length);
  const done = new Map(await Promise.all(tags.map(async (t) => [t, await imgTag(t, nameIn(t))] as const)));
  html = html.replace(IMG, (t) => done.get(t) ?? t);

  // Every other reference (links, srcset leftovers, inline styles, <meta>, JSON-LD): the full-size copy.
  const ANY = new RegExp(`${esc(PREFIX)}([a-z0-9-]+\\.[a-z]+)`, 'g');
  const names = [...new Set([...html.matchAll(ANY)].map((m) => m[1]))];
  const copies = new Map(await Promise.all(names.map(async (n) => [n, await fullCopy(n)] as const)));
  const urls = new Map([...copies].map(([n, c]) => [n, c.src]));
  const absolute = (u: string) => (site ? new URL(u, site).href : u);
  // og:image:width / og:image:height after a moved og:image describe the old file: give them the copy's size.
  const OG = new RegExp(`(<meta\\b[^>]*og:image(?::url)?["'][^>]*${esc(PREFIX)}([a-z0-9-]+\\.[a-z]+)[^>]*>)([\\s\\S]*?)(?=<meta\\b[^>]*og:image(?::url)?["']|</head>)`, 'gi');
  html = html.replace(OG, (_, tag, n, after) => {
    const c = copies.get(n)!;
    return tag + after
      .replace(/(<meta\b[^>]*og:image:width["'][^>]*content=["'])\d+/i, `$1${c.width}`)
      .replace(/(<meta\b[^>]*og:image:height["'][^>]*content=["'])\d+/i, `$1${c.height}`);
  });
  html = html
    .replace(/<meta\b[^>]*>|<link\b[^>]*>|<script\b[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi, (block) =>
      block.replace(ANY, (_, n) => absolute(urls.get(n)!)))
    .replace(ANY, (_, n) => urls.get(n)!);
  return html;
}
