/**
 * Layout guards: no page may scroll sideways at any width, and the concierge keeps its fixed-height
 * layout (the message list scrolls inside its pane) even after wide rich parts land.
 * These catch the class of bug a person notices first on a phone.
 */
import type { Page } from '@playwright/test';
import { ask, expect, test, waitForReply } from './fixtures';

const ROUTES = [
  '/',
  '/catalog',
  '/rewards/rw_1042',
  '/rewards/rw_1017',
  '/wallet',
  '/observability',
  '/concierge',
];
const WIDTHS = [320, 360, 390, 768, 1024, 1440];

async function horizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

for (const width of WIDTHS) {
  test(`no sideways scroll on any page at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 700 ? 740 : 900 });
    for (const route of ROUTES) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      // Scroll through the page so pinned and lazily revealed sections are laid out too.
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < height; y += 900) {
        await page.evaluate((top) => window.scrollTo(0, top), y);
        expect(
          await horizontalOverflow(page),
          `${route} at ${width}px, scrolled to ${y}`,
        ).toBeLessThanOrEqual(0);
      }
    }
  });
}

test('the concierge stays one screen tall and never widens after cards and a comparison', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/concierge');
  await ask(page, 'About 20k points, a gift for my mother. She loves cooking');
  await waitForReply(page);
  await ask(page, 'Compare the first two');
  await waitForReply(page);
  await expect(page.getByRole('table').last()).toBeVisible();
  const size = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    height: document.documentElement.scrollHeight - window.innerHeight,
  }));
  expect(size.width, 'page must not scroll sideways').toBeLessThanOrEqual(0);
  expect(size.height, 'page must not grow past the viewport').toBeLessThanOrEqual(1);
  // The composer is still on screen without scrolling the page.
  const composer = page.getByRole('textbox', { name: /message|ask/i });
  const box = await composer.boundingBox();
  expect(box && box.y + box.height).toBeLessThanOrEqual(740);
});
