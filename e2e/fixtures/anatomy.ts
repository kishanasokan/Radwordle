import { expect, type Page } from '@playwright/test';
import { inventedLibrary } from '../../__tests__/fixtures/anatomy/inventedLibrary';

/** Plays Learn Anatomy on the invented library. */

export const box = (page: Page) => page.getByLabel('Your answer');

/** The structure on screen. The page saves which marks came up, the newest last. */
export async function structureOnScreen(page: Page) {
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem('radiordle_anatomy_settings') ?? '{}').shown?.at(-1));
  const mark = inventedLibrary.marks.find((entry) => entry.id === id)!;
  return inventedLibrary.structures.find((entry) => entry.id === mark.structure)!;
}

/** Types the right answer and waits for the next question. */
export async function answerRight(page: Page) {
  const { name } = await structureOnScreen(page);
  await box(page).fill(name);
  await box(page).press('Enter');
  await expect(page.getByRole('status').getByText(name, { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^What’s (all of )?this/ })).toBeVisible();
}

export async function openAnatomy(page: Page) {
  await page.goto('/anatomy');
  await expect(page.getByRole('heading', { name: /^Learn Anatomy/ })).toBeVisible();
}

export async function startGame(page: Page, game: 'Learn' | 'Streak' | 'Blitz') {
  await page.getByRole('main').getByRole('button', { name: new RegExp(`^${game}`) }).click();
}

/** Learn with a set from All structures. */
export async function startSet(page: Page, name: string) {
  await page.getByRole('main').getByRole('button', { name: new RegExp(`^${name}`) }).click();
}

export const anatomyData = (page: Page, key: 'counts' | 'bests' | 'settings') =>
  page.evaluate((name) => JSON.parse(localStorage.getItem(name) ?? '{}'), `radiordle_anatomy_${key}`);
