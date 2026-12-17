// Every old image URL (src/assets/images/image-map.json, written by image-move.mjs) with the URL of its
// full-size copy, one "from to 301" line each. Built to dist/image-redirects.txt; the imageRedirects
// integration (astro.config) moves the lines into dist/_redirects and deletes this file.
// Copy to src/pages/image-redirects.txt.ts. Copied from the sbo image-assets-move skill.
import map from '../assets/images/image-map.json';
import { fullSize } from '../lib/images';

export async function GET() {
  const lines = await Promise.all(
    Object.entries(map as Record<string, string>).map(async ([from, name]) => `${encodeURI(from)} ${await fullSize(name)} 301`),
  );
  return new Response(`${lines.join('\n')}\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
