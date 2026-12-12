/**
 * Pre-renders every reward's mosaic to public/images/<id>.webp, so catalogue cards load a small
 * static image instead of running canvas code on first paint (Lighthouse, NFR performance).
 * The live <MosaicArt> canvas only mounts on hover. Run: npm run images
 */
import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import type * as ArtModule from '../src/components/mosaic/art';
import { REWARDS } from '../src/server/data/rewards';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = fileURLToPath(new URL('../public/images/', import.meta.url));

const bundle = await build({
  entryPoints: [`${root}src/components/mosaic/art.ts`],
  bundle: true,
  format: 'iife',
  globalName: 'Art',
  write: false,
  platform: 'browser',
});
const code = bundle.outputFiles[0]?.text;
if (!code) throw new Error('esbuild produced no output');

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent('<!doctype html><canvas id="c"></canvas>');
  await page.addScriptTag({ content: code });
  await mkdir(out, { recursive: true });
  for (const r of REWARDS) {
    const dataUrl = await page.evaluate(
      ({ name, id, category }) => {
        const art = (window as unknown as { Art: typeof ArtModule }).Art;
        const cv = document.getElementById('c') as HTMLCanvasElement;
        art.renderArt(cv, { name, id, scheme: category, cols: 16, rows: 12, width: 480, height: 360 });
        return cv.toDataURL('image/webp', 0.86);
      },
      { name: r.name, id: r.id, category: r.category },
    );
    await writeFile(`${out}${r.id}.webp`, Buffer.from(dataUrl.split(',')[1] ?? '', 'base64'));
  }
  console.log(`Rendered ${REWARDS.length} images to public/images/`);
} finally {
  await browser.close();
}
