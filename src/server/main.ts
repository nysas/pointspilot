import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApp } from './app';
import { loadEnvFile, readConfig } from './config';
import { createShell, type Manifest } from './shell';

loadEnvFile();
const config = readConfig();
const dist = new URL('../../dist/', import.meta.url);
const root = relative(process.cwd(), fileURLToPath(dist));

/** Hashed build output never changes under its name; images may be re-rendered; the shell must revalidate. */
const IMMUTABLE = 'public, max-age=31536000, immutable';
const SHORT = 'public, max-age=86400, stale-while-revalidate=604800';
function cacheControl(path: string): string {
  if (path.startsWith('/assets/')) return IMMUTABLE;
  if (path.startsWith('/images/') || path === '/favicon.svg') return SHORT;
  return 'no-cache';
}

function readDist(name: string): string | undefined {
  try {
    return readFileSync(new URL(name, dist), 'utf8');
  } catch {
    return undefined;
  }
}

/**
 * CSP hashes for the inline scripts in the built index.html (the pre-paint theme script), so
 * script-src can stay 'self' without 'unsafe-inline'. The build is read once at start-up:
 * restart the server after a build.
 */
function inlineScriptHashes(html: string): string[] {
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
    ([, body]) =>
      `'sha256-${createHash('sha256')
        .update(body ?? '')
        .digest('base64')}'`,
  );
}

const indexHtml = config.production ? readDist('index.html') : undefined;
const manifestJson = config.production ? readDist('.vite/manifest.json') : undefined;
const shellFor = indexHtml
  ? createShell(indexHtml, manifestJson ? (JSON.parse(manifestJson) as Manifest) : undefined)
  : undefined;
// `precompressed` serves the .br / .gz siblings written at build time (see vite.config.ts).
const assets = config.production ? serveStatic({ root, precompressed: true }) : undefined;

const app = createApp({
  config,
  scriptHashes: indexHtml ? inlineScriptHashes(indexHtml) : [],
  staticFiles: async (c, next) => {
    if (!assets || !shellFor || (c.req.method !== 'GET' && c.req.method !== 'HEAD')) return next();
    const path = c.req.path;
    // Source maps are built (hidden) for error tooling, and the build manifest feeds the shell's
    // hints; neither is served.
    if (path.endsWith('.map') || path.startsWith('/.')) return c.text('Not found', 404);
    c.header('Cache-Control', cacheControl(path));
    return assets(c, async () => {
      // A missing hashed file is a real 404 (an old chunk after a deploy), never the HTML shell:
      // the router's error screen then offers a reload.
      if (path.startsWith('/assets/')) {
        c.header('Cache-Control', 'no-store');
        c.res = c.text('Not found', 404);
        return;
      }
      const { body, encoding } = shellFor(path, c.req.header('Accept-Encoding'));
      c.header('Cache-Control', 'no-cache');
      c.header('Content-Type', 'text/html; charset=UTF-8');
      c.header('Vary', 'Accept-Encoding');
      if (encoding) c.header('Content-Encoding', encoding);
      c.res = c.req.method === 'HEAD' ? c.body(null) : c.body(body);
    });
  },
});
serve({ fetch: app.fetch, port: config.API_PORT }, ({ port }) => {
  if (config.LOG_LEVEL !== 'silent')
    console.log(JSON.stringify({ event: 'api_listening', port, provider: config.provider }));
});
