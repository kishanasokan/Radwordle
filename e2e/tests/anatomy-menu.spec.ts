import { expect, test, type Page } from '@playwright/test';
import { inventedLibrary } from '../../__tests__/fixtures/anatomy/inventedLibrary';
import { anatomyData, answerRight, box, openAnatomy, startGame, structureOnScreen } from '../fixtures/anatomy';

/** The Anatomy menu: filters, All structures and badges (ANATOMY_PLAN.md §3 and §4). */

const filter = (page: Page, group: string, name: string) => page.getByRole('group', { name: group }).getByRole('button', { name, exact: true });
const shelf = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted')));

test('filters choose the questions, gray out what is too small, and are remembered', async ({ page }) => {
  await openAnatomy(page);
  await expect(filter(page, 'Difficulty', 'Normal')).toHaveAttribute('aria-pressed', 'true');
  // The invented scans have two GU structures and no ultrasound
  await expect(filter(page, 'Body system', 'GU')).toBeDisabled();
  await expect(filter(page, 'Scan type', 'Ultrasound')).toBeDisabled();
  await expect(filter(page, 'Scan type', 'Fluoro')).toBeDisabled();

  await filter(page, 'Difficulty', 'Hard').click();
  await filter(page, 'Scan type', 'MRI').click();
  await expect(page.getByText(/of 13 practiced/)).toBeVisible();
  await page.reload();
  await expect(filter(page, 'Difficulty', 'Hard')).toHaveAttribute('aria-pressed', 'true');
  await expect(filter(page, 'Scan type', 'MRI')).toHaveAttribute('aria-pressed', 'true');

  await startGame(page, 'Learn');
  const inMri = inventedLibrary.marks.filter(({ scan }) => scan === 'inventmr').map(({ structure }) => structure);
  for (let i = 0; i < 4; i++) {
    expect(inMri).toContain((await structureOnScreen(page)).id);
    await answerRight(page);
  }
});

test('MSK opens into bones and muscles', async ({ page }) => {
  await openAnatomy(page);
  await expect(page.getByRole('button', { name: 'Bones' })).toHaveCount(0);
  await filter(page, 'Difficulty', 'Hard').click();
  await filter(page, 'Body system', 'MSK').click();
  await expect(filter(page, 'Body system', 'All MSK')).toHaveAttribute('aria-pressed', 'true');
  await expect(filter(page, 'Body system', 'Muscles')).toBeDisabled();
  // Sets first, single names when asked for
  await expect(shelf(page, 'MSK').getByRole('button', { name: /^Hip ?\d structures/ })).toBeVisible();
  await expect(shelf(page, 'MSK').getByRole('heading', { name: 'Joints', exact: true })).toHaveCount(0);
  await shelf(page, 'MSK').getByRole('button', { name: 'Single structures' }).click();
  await expect(shelf(page, 'MSK').getByRole('heading', { name: 'Joints', exact: true })).toBeVisible();
});

test('a name starts Learn with that structure, and its count and badge go up', async ({ page }) => {
  await openAnatomy(page);
  await shelf(page, 'GU').getByRole('button', { name: 'Kidney' }).click();
  expect((await structureOnScreen(page)).id).toBe('kidney');
  await answerRight(page);
  await page.getByRole('button', { name: /^End/ }).click();
  await page.getByRole('button', { name: 'Anatomy menu' }).click();
  await expect(shelf(page, 'GU').getByRole('button', { name: /Kidney.*right 1 times/ })).toBeVisible();
  await expect(shelf(page, 'GU').getByRole('img', { name: '1 of 5 to Bronze' })).toBeVisible();
});

test('a new badge shows over the scan the moment it is earned', async ({ page }) => {
  await page.goto('/favicon.png');
  await page.evaluate(() => localStorage.setItem('radiordle_anatomy_counts', '{"kidney":[9,4]}'));
  await openAnatomy(page);
  await shelf(page, 'GU').getByRole('button', { name: /Kidney/ }).click();
  await box(page).fill('kidney');
  await box(page).press('Enter');
  await expect(page.getByText('Bronze in GU!')).toBeVisible();
  await expect(page.getByText('Bronze in GU!')).toBeHidden();
  await page.getByRole('button', { name: /^End/ }).click();
  await expect(page.getByText('Bronze', { exact: true })).toBeVisible();
  expect((await anatomyData(page, 'counts')).kidney).toEqual([10, 5]);
});

test('long lists open with one tap', async ({ page }) => {
  await openAnatomy(page);
  await filter(page, 'Difficulty', 'Hard').click();
  const neuro = shelf(page, 'Neuro');
  await expect(neuro.getByRole('button')).toHaveCount(2);
  await neuro.getByRole('button', { name: 'Single structures' }).click();
  await expect(neuro.getByRole('button')).toHaveCount(11);
  await neuro.getByRole('button', { name: /^5 more/ }).click();
  await expect(neuro.getByRole('button')).toHaveCount(15);
});

for (const width of [320, 390, 768, 1024, 1440, 1920]) {
  test(`the menu fits at ${width}px, with buttons large enough to tap`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await openAnatomy(page);
    const main = page.getByRole('main');
    expect(await main.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
    const heights = await main.getByRole('button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(43.5);
  });
}
