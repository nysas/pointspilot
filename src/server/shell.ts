/**
 * The production HTML shell, with per-route resource hints. The SPA's index.html is the same for
 * every page, so without hints a page's own code chunk is only discovered after the main bundle
 * has downloaded and run. Here the shell names it up front (modulepreload for the route's chunks,
 * preload for their CSS), so it downloads alongside the main bundle.
 *
 * The catalogue's first image is deliberately not preloaded: its tile enters with a clip-path
 * reveal, and an image that is already decoded when the tile first paints (fully clipped) is not
 * counted as a contentful paint, which would make the LCP worse, not better.
 *
 * Each variant is built and compressed once, then served from memory.
 */
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

interface ManifestChunk {
  file: string;
  isEntry?: boolean;
  imports?: string[];
  css?: string[];
}
export type Manifest = Record<string, ManifestChunk>;

const ROUTES: readonly [RegExp, string][] = [
  [/^\/$/, 'src/routes/Home.tsx'],
  [/^\/catalog\/?$/, 'src/routes/Catalog.tsx'],
  [/^\/rewards\/[^/]+\/?$/, 'src/routes/RewardDetail.tsx'],
  [/^\/concierge\/?$/, 'src/routes/Concierge.tsx'],
  [/^\/wallet\/?$/, 'src/routes/Wallet.tsx'],
];

const attr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The route's chunk, every chunk it imports (the entry is already in the page), and their CSS. */
function chunkHints(manifest: Manifest, key: string): string[] {
  const js = new Set<string>();
  const css = new Set<string>();
  const visit = (k: string) => {
    const chunk = manifest[k];
    if (!chunk || chunk.isEntry || js.has(chunk.file)) return;
    js.add(chunk.file);
    chunk.css?.forEach((f) => css.add(f));
    chunk.imports?.forEach(visit);
  };
  visit(key);
  return [
    ...[...css].map((f) => `<link rel="preload" as="style" crossorigin href="/${attr(f)}" />`),
    ...[...js].map((f) => `<link rel="modulepreload" crossorigin href="/${attr(f)}" />`),
  ];
}

interface Variant {
  html: string;
  br: Uint8Array<ArrayBuffer>;
  gzip: Uint8Array<ArrayBuffer>;
}

export function createShell(html: string, manifest: Manifest | undefined) {
  const cache = new Map<string, Variant>();

  function build(route: string | undefined): string {
    if (!route || !manifest) return html;
    const hints = chunkHints(manifest, route);
    return hints.length ? html.replace('</head>', `    ${hints.join('\n    ')}\n  </head>`) : html;
  }

  /** The shell for a request path, and the encoding to send it in (br, gzip or none). */
  return function shellFor(path: string, acceptEncoding = '') {
    const route = ROUTES.find(([re]) => re.test(path))?.[1];
    const key = route ?? '';
    let v = cache.get(key);
    if (!v) {
      const body = build(route);
      const buf = Buffer.from(body);
      v = {
        html: body,
        br: Uint8Array.from(brotliCompressSync(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })),
        gzip: Uint8Array.from(gzipSync(buf, { level: 9 })),
      };
      cache.set(key, v);
    }
    const accepts = acceptEncoding.split(',').map((e) => e.trim().split(';')[0]);
    if (accepts.includes('br')) return { body: v.br, encoding: 'br' as const };
    if (accepts.includes('gzip')) return { body: v.gzip, encoding: 'gzip' as const };
    return { body: v.html, encoding: undefined };
  };
}
