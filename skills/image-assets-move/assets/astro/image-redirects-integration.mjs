// Astro integration: after the build, move dist/image-redirects.txt (src/pages/image-redirects.txt.ts)
// into dist/_redirects (Cloudflare and Netlify read it) and delete the .txt, so the page never ships.
// Copy next to astro.config and add imageRedirects() to integrations. From the sbo image-assets-move skill.
import { readFile, appendFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export default function imageRedirects({ file = 'image-redirects.txt', out = '_redirects' } = {}) {
  return {
    name: 'image-redirects',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const list = join(root, file);
        let rules;
        try { rules = await readFile(list, 'utf8'); } catch { logger.warn(`no ${file}: old image URLs get no redirects`); return; }
        await rm(list);
        await appendFile(join(root, out), `\n# Old image URLs -> src/assets/images (src/assets/images/image-map.json)\n${rules}`);
        logger.info(`${rules.trim().split('\n').length} image redirects added to ${out}`);
      },
    },
  };
}
