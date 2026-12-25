import { test, expect, type Page } from '@playwright/test';
import { extractCorrectAnswer, getInput, submitGuess, waitForGameLoad } from '../fixtures/helpers';
import { PRODUCTION_URL, startProductionSite } from '../fixtures/productionSite';

/** What a visit downloads, checked on a production build. */

// One worker for the whole file, so the site is built once.
test.describe.configure({ mode: 'default' });
test.use({ baseURL: PRODUCTION_URL });

let stopSite: (() => void) | undefined;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  stopSite = await startProductionSite();
});

test.afterAll(() => stopSite?.());

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted'));
});

const isAnnotated = (url: string) => url.endsWith('?annotated');
const annotatedImage = (page: Page) => page.getByAltText(/^Puzzle \d+ annotated$/);

async function expectAnnotatedImageShown(page: Page) {
  await expect(annotatedImage(page).locator('..')).toHaveCSS('opacity', '1');
  await expect
    .poll(() => annotatedImage(page).evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
    .toBe(true);
}

// This build is as the live site is until sync is turned on
test('while sync is off there is no Save progress page, and nothing leads to it', async ({ page }) => {
  expect((await page.goto('/sync'))!.status()).toBe(404);
  await page.goto('/');
  await waitForGameLoad(page);
  await expect(page.locator('header').getByRole('link', { name: 'Archive' }).locator('visible=true')).toBeVisible();
  await expect(page.locator('a[href="/sync"]')).toHaveCount(0);
});

for (const { device, viewport } of [
  { device: 'desktop', viewport: { width: 1280, height: 720 } },
  { device: 'phone', viewport: { width: 390, height: 844 } },
]) {
  test.describe(`Page speed, ${device}`, () => {
    test.use({ viewport });

    test('a fresh load downloads only what it needs', async ({ page }) => {
      const urls: string[] = [];
      page.on('request', (request) => urls.push(request.url()));
      const logo = page.waitForResponse('**/logo.webp');

      await page.goto('/', { waitUntil: 'networkidle' });
      await waitForGameLoad(page);

      // Next.js adds "_rsc" to the address when it downloads a page's data.
      const prefetched = () => urls.filter((url) => url.includes('_rsc=')).map((url) => new URL(url).pathname);
      // On phones the Archive link is in the menu, so it is only prefetched once that opens.
      if (device === 'phone') await page.getByRole('button', { name: 'Menu' }).click();
      await expect.poll(prefetched).toContain('/archive'); // proof that this site prefetches links at all
      expect(prefetched()).not.toContain('/');
      // Few players open About. The phone's menu, open by now, does fetch it
      if (device === 'desktop') expect(prefetched()).not.toContain('/about');

      // The Featured Case is only downloaded by those who are about to open it
      await page.locator('header').getByRole('button', { name: /^Mode/ }).click();
      const featured = page.locator('header').getByRole('link', { name: /^Featured Case/ });
      await expect(featured).toBeVisible();
      expect(prefetched()).not.toContain('/featured');
      expect(prefetched()).not.toContain('/anatomy');
      await featured.hover();
      await expect.poll(prefetched).toContain('/featured');

      expect((await (await logo).body()).length).toBeLessThan(10_000);
      expect(urls.filter((url) => url.includes('radle_icon'))).toEqual([]);
      // Chrome downloads the tab icon without telling Playwright, so check the link instead.
      await expect(page.locator('link[rel="icon"][href*="radle_icon"]')).toHaveCount(0);

      expect(urls.filter(isAnnotated)).toEqual([]);
    });

    test('the annotated image is requested at the guess box and shown after the first guess', async ({ page }) => {
      const urls: string[] = [];
      page.on('request', (request) => urls.push(request.url()));
      await page.goto('/', { waitUntil: 'networkidle' });
      expect(urls.filter(isAnnotated)).toEqual([]);

      await getInput(page).focus();
      await expect.poll(() => urls.filter(isAnnotated).length).toBe(1);
      await expect(annotatedImage(page).locator('..')).toHaveCSS('opacity', '0');

      await submitGuess(page, 'Femoral fracture');
      await expectAnnotatedImageShown(page);
      expect(urls.filter(isAnnotated)).toHaveLength(1);
    });

    test('a finished game that is reopened still shows the annotated image', async ({ page }) => {
      await page.goto('/');
      await waitForGameLoad(page);
      await submitGuess(page, await extractCorrectAnswer(page));
      const results = page.getByRole('dialog', { name: 'Game results' });
      await expect(results).toBeVisible();

      await page.reload();
      await results.getByRole('button', { name: 'Close' }).click();
      await expectAnnotatedImageShown(page);
    });
  });
}
