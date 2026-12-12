import { expect, test as base, type Page } from '@playwright/test';

/** Every test starts from the seeded wallet (48,250 points, three past redemptions) and an empty chat. */
export const test = base.extend<{ reset: undefined }>({
  reset: [
    async ({ request, page }, use) => {
      const res = await request.post('/api/dev/reset', { data: {} });
      expect(res.ok()).toBe(true);
      await page.addInitScript(() => {
        // Clear persisted chat once per test, not on every navigation inside it.
        if (!sessionStorage.getItem('e2e-cleared')) {
          localStorage.clear();
          sessionStorage.setItem('e2e-cleared', '1');
        }
      });
      await use(undefined);
    },
    { auto: true },
  ],
});

export { expect };

/** Types into the concierge composer and sends. */
export async function ask(page: Page, text: string) {
  const box = page.getByRole('textbox', { name: /message|ask/i });
  await box.fill(text);
  await box.press('Enter');
}

/** Waits until the latest assistant reply has finished streaming. */
export async function waitForReply(page: Page) {
  await expect(page.getByRole('button', { name: /^stop/i })).toHaveCount(0, { timeout: 20_000 });
}
