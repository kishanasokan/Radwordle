import fs from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { longTimePlayer } from '../../__tests__/fixtures/playerData';
import { getDayNumber } from '../../lib/gameLogic';
import { closeDevices, connect, createCode, enterCode, LAPTOP, openDevice, PHONE, waitAMinute } from '../fixtures/syncDevices';

/**
 * The Save progress page (FEATURED_PLAN.md S04, §9.7), against the real routes and a real Postgres.
 * What happens to the games themselves is in sync.spec.ts.
 */

// Two browsers each, and the pages are only built when they are first opened
test.describe.configure({ timeout: 90_000 });
test.afterEach(closeDevices);

const player = () => longTimePlayer(getDayNumber()).localStorage;
/** 5 dailies, all won, on days that the other player doesn't have. */
const otherPlayer = () => ({
  radiordle_player_hash: 'other-player',
  radiordle_statistics: '{"gamesPlayed":5,"gamesWon":5,"currentStreak":5,"maxStreak":5,"guessDistribution":{"1":5},"lastPlayedDay":200}',
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const title = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });
/** The numbers in the box with this heading. */
const numbers = (page: Page, heading: string) =>
  page.getByRole('heading', { name: heading, exact: true }).locator('xpath=..').locator('p.font-extrabold').allTextContents();
/** Everything that was on the device before. The two left out are worked out again on every visit. */
const readOwn = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(Object.entries(localStorage).filter(([key]) => !/sync|play_log|featured_(statistics|looked_up)/.test(key)))
  );
const isBackToItself = async (page: Page, own: string[]) => {
  await expect(title(page, 'Save your progress')).toBeVisible();
  expect(await numbers(page, 'This device')).toEqual(own);
};
const OWN = ['40', '98', '17'];

test('a code is shown once, copied and downloaded, and then hidden', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP, player());
  await laptop.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await laptop.goto('/');
  await laptop.getByRole('link', { name: 'Save progress' }).locator('visible=true').click();
  await expect(laptop).toHaveURL('/sync');
  expect(await numbers(laptop, 'This device')).toEqual(OWN);

  await button(laptop, 'Create a code').click();
  await expect(title(laptop, 'Create a code')).toBeFocused();
  await laptop.getByLabel('First part of your code').fill('night shift');
  await expect(laptop.getByText('NIGHT-SHIFT-••••-••••-••••')).toBeVisible();
  await button(laptop, 'Create my code').click();
  await expect(title(laptop, 'Your sync code')).toBeFocused();
  const code = (await laptop.getByTestId('sync-code').textContent())!;
  expect(code).toMatch(/^NIGHT-SHIFT(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);

  await button(laptop, 'Copy').click();
  await expect(laptop.getByText('Copied')).toBeVisible();
  expect(await laptop.evaluate(() => navigator.clipboard.readText())).toBe(code);
  const download = laptop.waitForEvent('download');
  await button(laptop, 'Download').click();
  expect((await download).suggestedFilename()).toBe('radiordle-sync-code.txt');
  expect(fs.readFileSync(await (await download).path(), 'utf8')).toContain(`\n${code}\n`);

  await button(laptop, 'I’ve saved my code').click();
  await expect(laptop.getByText('Synced just now')).toBeVisible();
  await laptop.reload();
  await expect(title(laptop, 'Your progress is saved')).toBeVisible();
  // It is in no address, and nowhere in the browser or the page
  const secret = code.slice(-14);
  expect(laptop.url()).not.toContain(secret);
  expect(await laptop.evaluate(() => document.documentElement.outerHTML + JSON.stringify(localStorage) + document.cookie)).not.toContain(secret);
  await laptop.goto('/');
  await expect(laptop.getByRole('link', { name: 'Synced' }).locator('visible=true')).toBeVisible();
});

test('both sides are shown first, and then the two are combined', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP, player());
  const code = await createCode(laptop);
  const phone = await openDevice(browser, PHONE, otherPlayer());
  const before = await readOwn(phone);

  // A wrong code first. Then the right one, as people type it
  await enterCode(phone, 'test-0000-0000-0000');
  await expect(phone.getByRole('status').getByText('That code didn’t work. Check it and try again.')).toBeVisible();
  await phone.getByLabel('I have a code').fill(code.toLowerCase().replaceAll('-', ' '));
  await phone.keyboard.press('Enter');
  await expect(title(phone, 'Combine your progress?')).toBeFocused();
  expect(await numbers(phone, 'This device')).toEqual(['5', '5']);
  expect(await numbers(phone, 'Your saved progress')).toEqual(['40', '17']);
  await expect(phone.getByText('Also 2 archive games')).toBeVisible();
  expect(await readOwn(phone)).toEqual(before);
  await waitAMinute(laptop);
  await laptop.reload();
  await expect(laptop.getByRole('listitem')).toHaveCount(1);

  await button(phone, 'Combine them').click();
  await expect(title(phone, 'Your progress is saved')).toBeFocused();
  expect(await numbers(phone, 'All your devices together')).toEqual(['45', '98', '17', '22']);
  await expect(phone.getByRole('listitem')).toHaveCount(2);
  await phone.goto('/');
  await phone.getByRole('button', { name: 'Menu' }).click();
  await expect(phone.getByRole('link', { name: 'Synced' })).toBeVisible();
  await phone.getByRole('button', { name: 'Stats' }).locator('visible=true').click();
  await expect(phone.getByRole('dialog', { name: 'Your statistics' })).toContainText('45Played');
  await expect(phone.getByText('Playing on another device?')).toHaveCount(0);
});

test('a shared computer uses only the saved progress, and its own numbers return', async ({ browser }) => {
  const phone = await openDevice(browser, PHONE, player());
  const code = await createCode(phone);
  const shared = await openDevice(browser, LAPTOP, otherPlayer());
  const before = await readOwn(shared);
  await connect(shared, code, 'Use only my saved progress');
  expect(await numbers(shared, 'All your devices together')).toEqual(['40', '98', '17', '22']);
  await waitAMinute(phone);
  await phone.reload();
  await expect(phone.getByRole('listitem')).toHaveCount(2);
  expect(await numbers(phone, 'All your devices together')).toEqual(['40', '98', '17', '22']);

  await button(shared, 'Disconnect this device').click();
  await expect(title(shared, 'Disconnect this device?')).toBeFocused();
  await expect(shared.getByText('This device goes back to its own stats: 5 played, streak 5. Your saved progress stays.')).toBeVisible();
  await button(shared, 'Disconnect').click();
  await isBackToItself(shared, ['5', '100', '5']);
  expect(await readOwn(shared)).toMatchObject(before);
  await shared.reload();
  await isBackToItself(shared, ['5', '100', '5']);
});

test('the code can change: its first part, and then all of it', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP, player());
  const code = await createCode(laptop);
  await button(laptop, 'Change').click();
  await laptop.getByLabel('First part of your code').fill('new-name');
  await button(laptop, 'Save').click();
  await expect(laptop.getByText('NEW-NAME-••••-••••-••••')).toBeVisible();

  // The code as it was written down still works
  const phone = await openDevice(browser, PHONE);
  await connect(phone, code);
  await expect(phone.getByText('NEW-NAME-••••-••••-••••')).toBeVisible();

  await button(laptop, 'Make a new code').click();
  await expect(title(laptop, 'Make a new code?')).toBeFocused();
  await button(laptop, 'Make a new code').click();
  await expect(title(laptop, 'Your new sync code')).toBeFocused();
  const made = (await laptop.getByTestId('sync-code').textContent())!;
  expect(made).toMatch(/^NEW-NAME-/);

  const tablet = await openDevice(browser, PHONE);
  await enterCode(tablet, code);
  await expect(tablet.getByText('That code didn’t work. Check it and try again.')).toBeVisible();
  await connect(tablet, made);
  // The phone never noticed
  await waitAMinute(phone);
  await phone.reload();
  await expect(phone.getByRole('listitem')).toHaveCount(3);
});

test('a device that is removed goes back to its own numbers', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP, player());
  const phone = await openDevice(browser, PHONE, otherPlayer());
  await connect(phone, await createCode(laptop));
  await waitAMinute(laptop);
  await laptop.reload();
  await laptop.getByRole('button', { name: /^Remove / }).click();
  await button(laptop, 'Remove').click();
  await expect(laptop.getByText(/ was removed\.$/)).toBeVisible();
  await expect(laptop.getByRole('listitem')).toHaveCount(1);
  expect(await numbers(laptop, 'All your devices together')).toEqual(['45', '98', '17', '22']);

  await waitAMinute(phone);
  await phone.reload();
  await expect(phone.getByText('Sync is off on this device')).toBeVisible();
  await isBackToItself(phone, ['5', '100', '5']);
});

test('deleted progress is gone from every device, and the code brings it back', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP, player());
  const phone = await openDevice(browser, PHONE, otherPlayer());
  const code = await createCode(laptop);
  await connect(phone, code);

  await button(phone, 'Delete saved progress').click();
  await expect(title(phone, 'Delete saved progress?')).toBeFocused();
  const download = phone.waitForEvent('download');
  await button(phone, 'Download a copy').click();
  const copy = fs.readFileSync(await (await download).path(), 'utf8');
  expect(JSON.parse(copy)).toMatchObject({ codeName: 'TEST', stats: { daily: { gamesPlayed: 45 } }, devices: { length: 2 } });
  expect(copy).not.toContain('other-player');
  await button(phone, 'Delete saved progress').click();
  await expect(phone.getByText(/^Your saved progress is deleted\. Until \w+ \d+, your code can bring it back\.$/)).toBeVisible();
  await isBackToItself(phone, ['5', '100', '5']);
  await waitAMinute(laptop);
  await laptop.reload();
  await isBackToItself(laptop, OWN);

  await enterCode(laptop, code);
  await expect(title(laptop, 'Bring your progress back?')).toBeFocused();
  await expect(laptop.getByText(/^You deleted this progress on /)).toBeVisible();
  await button(laptop, 'Combine them').click();
  await expect(title(laptop, 'Your progress is saved')).toBeVisible();
  expect(await numbers(laptop, 'All your devices together')).toEqual(['45', '98', '17', '22']);
});

test('without the server it says that the games are safe, and “Try again” works', async ({ browser }) => {
  const phone = await openDevice(browser, PHONE, player());
  await phone.route('**/api/sync/**', (route) => route.abort());
  await phone.goto('/sync');
  await button(phone, 'Create a code').click();
  await phone.getByLabel('First part of your code').fill('test');
  await button(phone, 'Create my code').click();
  await expect(phone.getByText('Can’t reach the server. Your games are safe on this device. Try again later.')).toBeVisible();
  await phone.unroute('**/api/sync/**');
  await button(phone, 'Create my code').click();
  await expect(title(phone, 'Your sync code')).toBeVisible();
  await button(phone, 'I’ve saved my code').click();

  await phone.route('**/api/sync/**', (route) => route.abort());
  await waitAMinute(phone);
  await phone.reload();
  await expect(phone.getByText('Can’t reach the server. Your games are safe on this device and will sync later.')).toBeVisible();
  expect(await numbers(phone, 'All your devices together')).toEqual(['40', '98', '17', '22']);
  await button(phone, 'Try again').click();
  await expect(button(phone, 'Try again')).toBeVisible();
  await phone.unroute('**/api/sync/**');
  await button(phone, 'Try again').click();
  await expect(phone.getByText('Synced just now')).toBeVisible();
});

test('it fits every width, works by keyboard, and is not for search engines', async ({ browser }) => {
  const page = await openDevice(browser, LAPTOP, player());
  const checkLayout = async (step: string) => {
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const problems = await page.evaluate(() => {
        const main = document.querySelector('main')!;
        const box = main.getBoundingClientRect();
        const small = [...main.querySelectorAll('button, input')].filter((control) => control.getBoundingClientRect().height < 43.5);
        const wide = [...main.querySelectorAll('*')].filter((part) => part.getClientRects().length > 0 && !part.closest('.sr-only') && (part.getBoundingClientRect().right > box.right + 1 || part.scrollWidth > part.clientWidth + 1 && part.clientWidth > 0));
        return [
          ...(document.documentElement.scrollWidth > innerWidth ? ['the page scrolls sideways'] : []),
          ...(box.width > 561 ? [`the column is ${box.width}px`] : []),
          ...small.map((control) => `${control.textContent} is too low`),
          ...wide.map((part) => `${part.tagName} is too wide: ${part.textContent}`),
        ];
      });
      expect(problems, `${step} at ${width}px`).toEqual([]);
    }
  };
  await page.goto('/sync');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await expect(page.locator('meta[name="googlebot"]')).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/sync$/);
  await expect(title(page, 'Save your progress')).toBeVisible();
  await checkLayout('start');

  // From here on only with the keyboard
  const press = async (name: string | RegExp) => {
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab');
      if (await page.getByRole('button', { name }).evaluateAll((all) => all.includes(document.activeElement as HTMLElement))) break;
    }
    await expect(page.getByRole('button', { name })).toBeFocused();
    await page.keyboard.press('Enter');
  };
  await press('Create a code');
  await page.keyboard.press('Tab');
  await page.keyboard.type('A-very-long-name-123');
  await checkLayout('create');
  await page.keyboard.press('Enter');
  await expect(title(page, 'Your sync code')).toBeFocused();
  await checkLayout('code');
  await press(/saved my code/);
  await expect(title(page, 'Your progress is saved')).toBeFocused();
  await checkLayout('connected');
  for (const name of ['Change', 'Make a new code', 'Disconnect this device', 'Delete saved progress']) {
    await press(name);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Your progress is saved');
    await checkLayout(name);
    await press(/^(Back|Cancel)$/);
    await expect(title(page, 'Your progress is saved')).toBeFocused();
  }
});
