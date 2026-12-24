import { test, expect, type Page } from '@playwright/test';

/** Real Web Audio, with a counter for the notes that are started. No game calls it yet (D05, D06). */
const notes = (page: Page) => page.evaluate(() => (window as unknown as { notes: number }).notes);

test('sound waits for the first tap, mutes with one tap and stays muted', async ({ page }) => {
  await page.addInitScript(() => {
    const counter = window as unknown as { notes: number };
    counter.notes = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when) {
      counter.notes += 1;
      start.call(this, when);
    };
  });
  const saved = () => page.evaluate(() => localStorage.getItem('radiordle_sound'));

  await page.goto('/dev/ui');
  await expect(page.getByRole('button', { name: 'Turn sound off' })).toHaveCount(2);
  expect(await notes(page)).toBe(0);

  await page.getByRole('button', { name: 'Correct', exact: true }).first().click();
  await expect.poll(() => notes(page)).toBe(4);
  expect(await saved()).toBeNull();

  await page.getByRole('button', { name: 'Turn sound off' }).first().click();
  await expect(page.getByRole('button', { name: 'Turn sound on' })).toHaveCount(2);
  expect(await saved()).toBe('off');

  await page.reload();
  await expect(page.getByRole('button', { name: 'Turn sound on' })).toHaveCount(2);
  await page.getByRole('button', { name: 'Correct', exact: true }).first().click();
  await page.waitForTimeout(300);
  expect(await notes(page)).toBe(0);

  await page.getByRole('button', { name: 'Turn sound on' }).first().click();
  await expect.poll(() => notes(page)).toBe(1);
  expect(await saved()).toBe('on');
});
