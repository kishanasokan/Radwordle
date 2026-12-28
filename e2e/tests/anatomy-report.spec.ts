import { test, expect } from '@playwright/test';
import { box, openAnatomy, startGame } from '../fixtures/anatomy';

/** The flag on the scan (ANATOMY_PLAN.md §7). The route behind it has tests of its own. */

test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted')));

for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 500 }, { width: 320, height: 480 }]) {
  test(`a question can be reported at ${viewport.width} × ${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const reports: Record<string, string>[] = [];
    await page.route('**/api/anatomy/report', (route) => {
      reports.push(route.request().postDataJSON());
      return route.fulfill({ json: { status: 'ok' } });
    });
    await openAnatomy(page);
    await startGame(page, 'Learn');
    await box(page).fill('xqzw jjk');
    await box(page).press('Enter');

    await page.getByRole('button', { name: 'Report this question' }).click();
    const report = page.getByRole('group', { name: 'Report this question' });
    for (const button of await report.getByRole('button').all()) {
      await button.scrollIntoViewIfNeeded();
      const { width, height } = (await button.boundingBox())!;
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    }
    await report.getByRole('button', { name: 'My answer should count' }).click();
    await expect(report.getByText('Thanks! We’ll look at it.')).toBeVisible();
    expect(reports).toMatchObject([{ reason: 'answer', answer: 'xqzw jjk', mark: expect.any(String), device: expect.any(String) }]);

    await report.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByRole('heading', { name: /^What’s (all of )?this/ })).toBeVisible();
  });
}

test('without a wrong answer there are three reasons, and a failure says so', async ({ page }) => {
  await page.route('**/api/anatomy/report', (route) => route.fulfill({ status: 502, json: {} }));
  await openAnatomy(page);
  await startGame(page, 'Streak');
  await page.getByRole('button', { name: 'Report this question' }).click();
  const report = page.getByRole('group', { name: 'Report this question' });
  await expect(report.getByRole('button')).toHaveCount(4); // with Close
  await report.getByRole('button', { name: 'The arrow or highlight is wrong' }).click();
  await expect(report.getByText('It didn’t send. Try again later.')).toBeVisible();
});
