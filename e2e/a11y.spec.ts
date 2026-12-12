/**
 * Accessibility audit: axe-core (WCAG 2.0/2.1 A and AA rules, including colour contrast) on every
 * route, in light and dark themes, at phone and desktop widths, plus the open redeem dialog and a
 * concierge conversation with rich parts. Any violation fails the run.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';
import { ask, expect, test, waitForReply } from './fixtures';

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const ROUTES = [
  '/',
  '/catalog',
  '/rewards/rw_1042',
  '/rewards/rw_1017',
  '/wallet',
  '/observability',
  '/concierge',
];

interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodes: { target: string[] }[];
}

async function audit(page: Page, label: string) {
  await page.addScriptTag({ content: AXE_SOURCE });
  const violations = await page.evaluate(async () => {
    const axe = (
      window as unknown as {
        axe: { run: (ctx: Document, opts: object) => Promise<{ violations: AxeViolation[] }> };
      }
    ).axe;
    const result = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      resultTypes: ['violations'],
    });
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.slice(0, 3).map((n) => ({ target: n.target })),
    }));
  });
  expect(violations, `${label}: ${JSON.stringify(violations, null, 2)}`).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) {
  test(`axe WCAG A/AA on every route, ${theme} theme`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('pp.theme', t), theme);
    for (const route of ROUTES) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      await audit(page, `${route} (${theme})`);
    }
  });

  test(`axe on the redeem dialog and a rich concierge reply, ${theme} theme`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('pp.theme', t), theme);
    await page.goto('/concierge');
    await ask(page, 'About 20k points, a gift for my mother. She loves cooking');
    await waitForReply(page);
    await ask(page, 'Compare the first two');
    await waitForReply(page);
    await audit(page, `concierge with cards and comparison (${theme})`);
    await page.goto('/rewards/rw_1042');
    await page.getByRole('button', { name: /^redeem for/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await audit(page, `redeem dialog (${theme})`);
  });
}
