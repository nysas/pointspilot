/**
 * Bonus items end to end: voice input (with a fake Web Speech recogniser, since headless browsers
 * have no microphone), and the observability page listing a real call with its prompt version,
 * latency, tokens and tool calls. RAG, memory and Playwright + CI are covered by evals and CI.
 */
import { ask, expect, test, waitForReply } from './fixtures';

test('voice input fills the composer from speech', async ({ page }) => {
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = '';
      interimResults = false;
      continuous = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => {
          this.onresult?.({
            resultIndex: 0,
            results: [{ isFinal: true, 0: { transcript: 'Something under 15k for a runner' } }],
          });
          this.onend?.();
        }, 150);
      }
      stop() {
        this.onend?.();
      }
      abort() {}
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRecognition;
  });
  await page.goto('/concierge');
  await page.getByRole('button', { name: 'Speak your message' }).click();
  await expect(page.getByRole('textbox', { name: /message|ask/i })).toHaveValue(
    'Something under 15k for a runner',
  );
});

test('the observability page lists the last call with prompt version, latency, tokens and tools', async ({
  page,
}) => {
  await page.goto('/concierge');
  await ask(page, 'About 20k points, a gift for my mother. She loves cooking');
  await waitForReply(page);
  await page.goto('/observability');
  const row = page.getByRole('table').getByRole('row').nth(1);
  await expect(row).toContainText(/concierge\.v\d+/);
  await expect(row).toContainText(/\d+ ms/);
  await expect(row).toContainText(/searchCatalog|presentRewards/);
  await expect(row).toContainText(/\d[\d,]* \/ \d[\d,]*/);
});
