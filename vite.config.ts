import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const API_PORT = Number(process.env.API_PORT ?? 8787);
const OUT_DIR = 'dist';

const br = promisify(brotliCompress);
const gz = promisify(gzip);
const COMPRESSIBLE = /\.(?:js|mjs|css|html|svg|json|txt|xml|webmanifest)$/;

async function* walk(dir: string): AsyncGenerator<string> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

/**
 * Writes .br and .gz next to every text file in the build, so the production server sends
 * precompressed bytes (serveStatic `precompressed`) without compressing on each request.
 */
function precompress(): Plugin {
  let outDir = resolve(OUT_DIR);
  return {
    name: 'pp:precompress',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const jobs: Promise<void>[] = [];
      for await (const file of walk(outDir)) {
        if (!COMPRESSIBLE.test(file) || (await stat(file)).size < 1024) continue;
        jobs.push(
          readFile(file).then(async (buf) => {
            const [b, g] = await Promise.all([
              br(buf, {
                params: {
                  [constants.BROTLI_PARAM_QUALITY]: 11,
                  [constants.BROTLI_PARAM_SIZE_HINT]: buf.length,
                },
              }),
              gz(buf, { level: 9 }),
            ]);
            await Promise.all([writeFile(`${file}.br`, b), writeFile(`${file}.gz`, g)]);
          }),
        );
      }
      await Promise.all(jobs);
    },
  };
}

/**
 * Preloads the one font file every page paints with first (Archivo, latin, variable width), so
 * text swaps from the fallback early instead of after the CSS is parsed.
 */
function preloadCriticalFonts(): Plugin {
  const CRITICAL = [/archivo-latin-wdth-normal-[\w-]+\.woff2$/];
  return {
    name: 'pp:preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const files = Object.keys(ctx.bundle ?? {}).filter((f) => CRITICAL.some((re) => re.test(f)));
        return files.map((f) => ({
          tag: 'link',
          attrs: { rel: 'preload', href: `/${f}`, as: 'font', type: 'font/woff2', crossorigin: '' },
          injectTo: 'head' as const,
        }));
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), preloadCriticalFonts(), precompress()],
  server: {
    port: 5173,
    proxy: { '/api': { target: `http://localhost:${API_PORT}`, changeOrigin: true } },
  },
  preview: {
    port: 4173,
    proxy: { '/api': { target: `http://localhost:${API_PORT}`, changeOrigin: true } },
  },
  build: {
    outDir: OUT_DIR,
    // Maps are written for error tooling but not referenced from the bundles; the server never serves them.
    sourcemap: 'hidden',
    // Read by the production server to add per-route preload hints to the HTML shell.
    manifest: true,
    target: 'es2022',
    // Long-lived vendor code in its own files, so a deploy that only changes the app keeps them
    // cached; they also download in parallel with the app code instead of as one 500 kB file.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30 },
            { name: 'router', test: /node_modules[\\/](react-router|react-router-dom)[\\/]/, priority: 20 },
            { name: 'zod', test: /node_modules[\\/]zod[\\/]/, priority: 20 },
            { name: 'query', test: /node_modules[\\/]@tanstack[\\/]/, priority: 20 },
          ],
        },
      },
    },
    // Fonts stay files (never data: URIs): CSP font-src is 'self', and they cache on their own.
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
  },
});
