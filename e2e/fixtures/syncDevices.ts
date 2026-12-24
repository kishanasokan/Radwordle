import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { savePlayerData } from '../../__tests__/fixtures/playerData';
import { countAsOwnVisitor } from './helpers';

/** The devices of one player, each a browser of its own, connected on the real Save progress page. */

export const LAPTOP = { width: 1440, height: 900 };
export const PHONE = { width: 390, height: 844 };

const contexts: BrowserContext[] = [];
export async function closeDevices() {
  for (const context of contexts.splice(0)) await context.close();
}

/** A browser with what an earlier visit saved. */
export async function openDevice(browser: Browser, viewport: typeof LAPTOP, saved: Record<string, string> = {}): Promise<Page> {
  const context = await browser.newContext({ viewport });
  contexts.push(context);
  const page = await context.newPage();
  await countAsOwnVisitor(page);
  await page.goto('/favicon.png'); // same address as the site, without running its code
  await page.evaluate(savePlayerData, {
    localStorage: {
      radiordle_cookie_consent: 'accepted',
      // The popups about the Featured Case have tests of their own
      radiordle_featured_prompts: JSON.stringify({ featureSeen: true, remindersOff: true }),
      ...saved,
    },
    sessionStorage: {},
    cookie: null,
    indexedDB: {},
  });
  return page;
}

const isConnected = (page: Page) => expect(page.getByRole('heading', { name: 'Your progress is saved' })).toBeVisible();

export async function createCode(page: Page): Promise<string> {
  await page.goto('/sync');
  await page.getByRole('button', { name: 'Create a code' }).click();
  await page.getByLabel('First part of your code').fill('test');
  await page.getByRole('button', { name: 'Create my code' }).click();
  const code = (await page.getByTestId('sync-code').textContent())!;
  await page.getByRole('button', { name: 'I’ve saved my code' }).click();
  await isConnected(page);
  return code;
}

/** Types the code. Both sides are shown then, and nothing is connected yet. */
export async function enterCode(page: Page, code: string) {
  await page.goto('/sync');
  await page.getByLabel('I have a code').fill(code);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
}

export async function connect(page: Page, code: string, choice: 'Combine them' | 'Use only my saved progress' = 'Combine them') {
  await enterCode(page, code);
  await page.getByRole('button', { name: choice }).click();
  await isConnected(page);
}

/** The site asks for news at most once a minute. This makes the last time longer ago. */
export const waitAMinute = (page: Page) =>
  page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('radiordle_sync_state')!);
    localStorage.setItem('radiordle_sync_state', JSON.stringify({ ...state, syncedAt: state.syncedAt - 61_000 }));
  });
