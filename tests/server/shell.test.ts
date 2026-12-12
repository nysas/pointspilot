import { brotliDecompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createShell, type Manifest } from '../../src/server/shell';

const html = '<!doctype html><html><head><title>t</title></head><body></body></html>';
const manifest: Manifest = {
  'index.html': { file: 'assets/index-a.js', isEntry: true, css: ['assets/index-a.css'] },
  'src/routes/Catalog.tsx': {
    file: 'assets/Catalog-b.js',
    imports: ['index.html', '_Skeleton.js'],
    css: ['assets/Catalog-b.css'],
  },
  '_Skeleton.js': { file: 'assets/Skeleton-c.js', css: ['assets/Skeleton-c.css'] },
};

describe('HTML shell hints', () => {
  it("preloads the route's chunks and CSS, but not the entry", () => {
    const shellFor = createShell(html, manifest);
    const { body, encoding } = shellFor('/catalog');
    expect(encoding).toBeUndefined();
    const text = String(body);
    expect(text).toContain('<link rel="modulepreload" crossorigin href="/assets/Catalog-b.js" />');
    expect(text).toContain('<link rel="modulepreload" crossorigin href="/assets/Skeleton-c.js" />');
    expect(text).toContain('<link rel="preload" as="style" crossorigin href="/assets/Catalog-b.css" />');
    expect(text).not.toContain('index-a.js');
  });

  it('leaves other paths untouched and compresses on request', () => {
    const shellFor = createShell(html, manifest);
    expect(String(shellFor('/nowhere').body)).toBe(html);
    const { body, encoding } = shellFor('/catalog', 'gzip, deflate, br');
    expect(encoding).toBe('br');
    expect(brotliDecompressSync(body as Uint8Array).toString()).toContain('Catalog-b.js');
  });
});
