// Rewrite /src/assets/images/<name> references in every rendered page into optimized images
// (src/lib/images.ts). Runs for each page during a static build and in dev.
// If the site already has src/middleware.*, add imageRewrite to it with sequence() instead of replacing it:
//   import { sequence } from 'astro:middleware';
//   export const onRequest = sequence(existing, imageRewrite);
// From the sbo image-assets-move skill.
import { defineMiddleware } from 'astro:middleware';
import { rewriteImages, PREFIX } from './lib/images';

export const imageRewrite = defineMiddleware(async (context, next) => {
  const response = await next();
  if (!response.headers.get('content-type')?.includes('text/html')) return response;
  const html = await response.text();
  const body = html.includes(PREFIX) ? await rewriteImages(html, context.site) : html;
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
});

export const onRequest = imageRewrite;
