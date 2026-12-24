import { test, expect, type Page } from '@playwright/test';
import { acceptCookieConsent } from '../fixtures/helpers';

/** The frame of the Featured Case page (FEATURED_PLAN.md §6.2, §11.2). The invented case 3 is this week's. */

const NAME = 'Radiopaedia Featured Case · #3';
const PURPLE = 'rgb(20, 11, 40)';
const NAVY = 'rgb(11, 19, 40)';

const pageColor = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);

test('the header has the daily’s buttons, a way back and the purple bar, at every width', async ({ page }) => {
  await page.goto('/featured');
  const bar = page.getByRole('heading', { name: NAME });
  for (const width of [320, 360, 390, 640, 1024, 1181, 1440, 1700]) {
    await page.setViewportSize({ width, height: 800 });
    const phone = width < 640;
    const at = `at ${width}px`;
    const header = (await page.locator('header').boundingBox())!;
    const { x, y, width: barWidth, height } = (await bar.boundingBox())!;
    expect(Math.abs(header.height - (phone ? 64 : 72)), `header ${at}`).toBeLessThan(1.1);
    expect(Math.abs(height - (phone ? 32 : 36)), `bar ${at}`).toBeLessThan(1.1);
    expect(Math.abs(y - header.height), `gap ${at}`).toBeLessThan(1.1);
    expect([x, Math.round(barWidth)], `bar ${at}`).toEqual([0, width]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `sideways scroll ${at}`).toBe(true);
    await expect(page.getByRole('link', { name: 'Daily puzzle' }).locator('visible=true')).toHaveText(width < 768 ? 'Daily' : 'Daily puzzle', { useInnerText: true });
  }
});

test('Daily puzzle goes back to the daily, and only the Featured page is purple', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/featured');
  await acceptCookieConsent(page);
  expect(await pageColor(page)).toBe(PURPLE);
  await page.getByRole('link', { name: 'Daily puzzle' }).locator('visible=true').click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: "What's the Diagnosis?" })).toBeVisible();
  expect(await pageColor(page)).toBe(NAVY);
});

test('the scan layer shows from 1330px, below the purple bar', async ({ page }) => {
  await page.goto('/featured');
  const scan = page.getByTestId('scan-layer');
  await page.setViewportSize({ width: 1440, height: 900 });
  const label = (await scan.getByText('Case 3', { exact: true }).boundingBox())!;
  const bar = (await page.getByRole('heading', { name: NAME }).boundingBox())!;
  expect(label.y).toBeGreaterThan(bar.y + bar.height);
  await expect(scan.locator('svg')).toHaveCount(0);

  await page.setViewportSize({ width: 1330, height: 800 });
  await expect(scan).toBeVisible();
  for (const width of [1329, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(scan).toBeHidden();
  }
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`the purple over the page fades out and never blocks a tap (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/featured');
    const overlay = page.getByTestId('entry-overlay');
    await expect(overlay).toHaveCSS('animation-duration', reducedMotion === 'reduce' ? '0.12s' : '0.5s');
    await expect(overlay).toHaveCSS('pointer-events', 'none');
    await expect(overlay).toBeHidden();
  });
}

for (const { device, viewport } of [
  { device: 'desktop', viewport: { width: 1440, height: 900 } },
  { device: 'phone', viewport: { width: 390, height: 844 } },
]) {
  test(`${device}: Stats waits for the end of the case, and Feedback opens in purple`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/featured');
    await acceptCookieConsent(page);
    const open = async (name: string) => {
      if (device === 'phone') await page.getByRole('button', { name: 'Menu' }).click();
      await page.locator('header').getByRole('button', { name }).locator('visible=true').click();
    };

    await open('Stats');
    const notice = page.getByText('Your stats will appear once you finish the case');
    await expect(notice).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(notice).toBeHidden();

    await open('Feedback');
    const dialog = page.getByRole('dialog', { name: 'Send feedback' });
    await expect(dialog).toHaveCSS('background-color', device === 'phone' ? 'rgb(29, 18, 56)' : 'rgb(26, 18, 48)');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
  });
}
