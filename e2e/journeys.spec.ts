/**
 * The five core journeys from the brief, run end to end against mock-LLM mode.
 * J1 browse and filter · J2 ideas · J3 compare · J4 redeem (AI proposes, user confirms) · J5 wallet.
 */
import { ask, expect, test, waitForReply } from './fixtures';

test('J1: filters combine, live in the URL and update without a reload', async ({ page, request }) => {
  await page.goto('/catalog');
  await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));

  // Drive only the UI, back to back, with no waiting in between: a fast user must not lose a filter.
  await page
    .getByRole('group', { name: 'Category' })
    .getByRole('button', { name: /^Electronics/ })
    .click();
  // On phones the secondary filters live in a "Filters" sheet; on wider screens they sit in the bar.
  const sheetButton = page.getByRole('button', { name: /^filters/i });
  const phone = await sheetButton.isVisible();
  if (phone) await sheetButton.click();
  await page.getByLabel('Sort').selectOption('points-asc');
  const max = page.getByRole('textbox', { name: 'Maximum points, exact' });
  await max.fill('25000');
  await max.press('Enter');
  if (phone) await page.getByRole('button', { name: /^show (\d+ )?rewards?/i }).click();
  await page.getByRole('searchbox').fill('e');

  await expect(page).toHaveURL(/q=e/);
  await expect
    .poll(() => Object.fromEntries(new URL(page.url()).searchParams))
    .toMatchObject({ category: 'electronics', sort: 'points-asc', max: '25000', q: 'e' });
  expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
  await expect(
    page.getByRole('group', { name: 'Category' }).getByRole('button', { name: /^Electronics/ }),
  ).toHaveAttribute('aria-pressed', 'true');
  if (!phone) await expect(page.getByLabel('Sort')).toHaveValue('points-asc');

  const api = await request.get('/api/rewards?category=electronics&maxPoints=25000&sort=points-asc&query=e');
  const expected = ((await api.json()) as { items: { name: string; pointsCost: number }[] }).items;
  expect(expected.length).toBeGreaterThan(0);
  expect(expected.every((r) => r.pointsCost <= 25_000)).toBe(true);
  const shown = page.locator('main ul').first().getByRole('heading');
  await expect(shown).toHaveText(expected.map((r) => r.name));
});

test('J1: the URL restores the same filtered view on load', async ({ page }) => {
  await page.goto('/catalog?category=travel&max=20000');
  await expect(
    page.getByRole('group', { name: 'Category' }).getByRole('button', { name: /^Travel/ }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('J2–J5: ideas, compare, redeem with confirmation, then the wallet', async ({ page }) => {
  await page.goto('/concierge');
  await ask(page, 'About 20k points, a gift for my mother. She loves cooking');
  await waitForReply(page);

  // J2: 2–4 real catalogue items as rich cards, each with a reason, linking to the detail page.
  const picks = page
    .getByRole('list', { name: /suggest|pick|reward/i })
    .last()
    .getByRole('listitem');
  const n = await picks.count();
  expect(n).toBeGreaterThanOrEqual(2);
  expect(n).toBeLessThanOrEqual(4);
  await expect(picks.first().getByRole('link')).toHaveAttribute('href', /\/rewards\/rw_\d+/);

  // J3: a real table, not a paragraph.
  await ask(page, 'Compare the first two');
  await waitForReply(page);
  const table = page.getByRole('table').last();
  await expect(table).toBeVisible();
  expect(await table.getByRole('row').count()).toBeGreaterThan(2);

  // J4: the concierge proposes; nothing is debited until the user confirms in the modal.
  await ask(page, 'Redeem the air fryer');
  await waitForReply(page);
  const proposal = page
    .getByRole('region', { name: /proposal: redeem air fryer/i })
    .or(page.getByLabel(/proposal: redeem air fryer/i));
  await expect(proposal.first()).toBeVisible();
  const before = await (await page.request.get('/api/wallet')).json();
  expect(before.availablePoints).toBe(48_250);

  await proposal
    .first()
    .getByRole('button', { name: /review and confirm/i })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('−18,500');
  await expect(dialog).toContainText('29,750');
  // Keyboard confirm: focus the hold button and press Enter.
  await dialog.getByRole('button', { name: /hold to redeem/i }).press('Enter');
  await expect(dialog.getByRole('heading', { name: /is yours/i })).toBeVisible();
  const after = await (await page.request.get('/api/wallet')).json();
  expect(after.availablePoints).toBe(29_750);

  // The new balance shows everywhere: the header updates without a reload.
  await expect(page.getByRole('link', { name: /balance 29,750 pts/i })).toBeVisible();
  await dialog.getByRole('link', { name: /open the wallet/i }).click();

  // J5: balance, expiring points (spent first) and history are correct.
  await expect(page).toHaveURL(/\/wallet$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('29,750');
  const history = page.getByRole('region', { name: 'History' }).getByRole('row');
  await expect(history.nth(1)).toContainText('Air Fryer');
  await expect(history.nth(1)).toContainText('Confirmed');
  await expect(history.nth(1)).toContainText('18,500');
  await expect(page.getByText(/expire in/i)).toHaveCount(0); // the 6,000 expiring points were used first
});

test('J4: a reward detail page opens the concierge with that reward as context', async ({ page }) => {
  await page.goto('/rewards/rw_1042');
  await expect(page.getByRole('heading', { level: 1, name: 'Air Fryer, 4.1 L' })).toBeVisible();
  await page.getByRole('button', { name: /ask the concierge about/i }).click();
  await expect(page).toHaveURL(/\/concierge/);
  await expect(page.getByText('Air Fryer, 4.1 L').first()).toBeVisible();
});

test('J4: a receipt keeps the confirmed quantity and figures, even after later redemptions', async ({
  page,
}) => {
  await page.goto('/concierge');
  await ask(page, 'Redeem the air fryer');
  await waitForReply(page);
  const proposal = page.getByLabel(/proposal: redeem air fryer/i).first();
  await proposal.getByRole('button', { name: /review and confirm/i }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'More' }).click();
  await expect(dialog).toContainText('−37,000');
  await dialog.getByRole('button', { name: /hold to redeem/i }).press('Enter');
  await expect(dialog.getByRole('heading', { name: /is yours/i })).toBeVisible();
  await dialog.getByRole('button', { name: /keep browsing/i }).click();

  // The receipt shows what was actually confirmed: two fryers, 37,000 debited, 48,250 → 11,250.
  await expect(proposal).toContainText('37,000');
  await expect(proposal).toContainText('11,250');

  // A later redemption elsewhere must not rewrite this receipt's history.
  const res = await page.request.post('/api/redemptions', {
    data: { rewardId: 'rw_1021', quantity: 1 },
    headers: { 'idempotency-key': `e2e-later-redemption-${Date.now()}` },
  });
  expect(res.status()).toBe(201);
  await page.reload();
  const again = page.getByLabel(/proposal: redeem air fryer/i).first();
  await expect(again).toContainText('37,000');
  await expect(again).toContainText('11,250');
});
