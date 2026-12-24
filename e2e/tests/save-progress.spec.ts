import fs from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { longTimePlayer } from '../../__tests__/fixtures/playerData';
import { getDayNumber } from '../../lib/gameLogic';
import {
  button, closeDevices, connect, devicesOf, goToGoogle, HINT, LAPTOP, newAccount, numbers, openDevice, otherGames, otherPlayer, PHONE, readOwn,
  saveProgress, signIn, title, waitAMinute,
} from '../fixtures/syncDevices';

/**
 * The Save progress page (FEATURED_PLAN.md S04, §9.7), against the real routes and a real Postgres.
 * What happens to the games themselves is in sync.spec.ts, and the rest of signing in with Google in
 * google-sign-in.spec.ts.
 */

// Two browsers each, and the pages are only built when they are first opened
test.describe.configure({ timeout: 90_000 });
test.afterEach(closeDevices);

const player = () => longTimePlayer(getDayNumber()).localStorage;
const isBackToItself = async (page: Page, own: string[]) => {
  await expect(title(page, 'Save your progress')).toBeVisible();
  expect(await numbers(page, 'This device')).toEqual(own);
};
const OWN = ['40', '98', '17'];

/** Five finished Featured Cases, the last from this week. */
function fiveCases() {
  const lastSunday = getDayNumber() - ((getDayNumber() + 1) % 7);
  const wins = [1, 2, 3, 4, 5].map((caseNumber) => {
    const releaseDay = lastSunday - 7 * (5 - caseNumber);
    const guesses = [{ name: 'Made-up condition', result: 'correct' }];
    return [`radiordle_featured_case_${caseNumber}`, JSON.stringify({ releaseDay, guesses, startedAt: Date.now(), startedDay: releaseDay, finished: true, won: true, slices: {} })];
  });
  const statistics = { played: 5, won: 5, distribution: [5, 0, 0, 0, 0, 0], weeklyStreak: 5, bestWeeklyStreak: 5, lastLiveSolvedRelease: lastSunday };
  return { ...Object.fromEntries(wins), radiordle_featured_statistics: JSON.stringify(statistics) };
}

test('the orange button is there until this device is synced, and then a small one and the stats lead to the page', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP, { ...player(), ...fiveCases() });
  await laptop.goto('/');
  await laptop.getByRole('link', { name: 'Save progress' }).locator('visible=true').click();
  await expect(laptop).toHaveURL('/sync');
  expect(await numbers(laptop, 'This device')).toEqual(OWN);
  await expect(otherGames(laptop, 'This device')).toHaveText('2Archive games5Featured Cases');
  await goToGoogle(laptop, newAccount());
  await button(laptop, 'Save this progress').click();
  await expect(laptop.getByText('Synced just now')).toBeVisible();
  await expect(otherGames(laptop, 'All your devices together')).toHaveText('2Archive games5Featured Cases');

  await laptop.goto('/');
  await button(laptop, 'Stats').locator('visible=true').click();
  await laptop.getByRole('link', { name: 'Manage sync' }).click();
  await expect(title(laptop, 'Your progress is saved')).toBeVisible();
  await laptop.goto('/');
  const small = laptop.getByRole('link', { name: 'Sync status' });
  await expect(small).toBeVisible();
  await expect(laptop.getByRole('link', { name: 'Save progress' })).toHaveCount(0);
  for (const width of [640, 768, 1180, 1181, 1440]) {
    await laptop.setViewportSize({ width, height: 800 });
    const [stats, box, home] = await Promise.all([button(laptop, 'Stats').locator('visible=true'), small, laptop.getByRole('link', { name: 'Radiordle home' })].map((one) => one.boundingBox()));
    expect([box!.width, box!.height].map(Math.round), `size at ${width}px`).toEqual([44, 44]);
    expect(box!.x, `Stats at ${width}px`).toBeGreaterThan(stats!.x + stats!.width);
    expect(box!.x + box!.width, `the name at ${width}px`).toBeLessThan(home!.x);
  }
  await small.click();
  await expect(title(laptop, 'Your progress is saved')).toBeVisible();
  await expect(button(laptop, 'Stop syncing this device')).toBeVisible();
});

test('both sides are shown first, and then the two are combined', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP, player());
  const account = await saveProgress(laptop);
  const phone = await openDevice(browser, PHONE, otherPlayer());
  const before = await readOwn(phone);
  await signIn(phone, account);
  await expect(title(phone, 'Combine your progress?')).toBeFocused();
  expect(await numbers(phone, 'This device')).toEqual(['5', '5']);
  expect(await numbers(phone, 'Your saved progress')).toEqual(['40', '17']);
  await expect(otherGames(phone, 'Your saved progress')).toHaveText('2Archive games');
  expect(await readOwn(phone)).toEqual(before);
  await waitAMinute(laptop);
  await laptop.reload();
  await expect(devicesOf(laptop)).toHaveCount(1);

  await button(phone, 'Combine them').click();
  await expect(title(phone, 'Your progress is saved')).toBeFocused();
  expect(await numbers(phone, 'All your devices together')).toEqual(['45', '98', '17', '22']);
  await expect(devicesOf(phone)).toHaveCount(2);
  await phone.goto('/');
  await phone.getByRole('button', { name: 'Menu' }).click();
  await expect(phone.getByRole('link', { name: 'Install' })).toBeVisible();
  await expect(phone.getByRole('link', { name: 'Save progress' })).toHaveCount(0);
  await expect(phone.locator('header .shadow-float').locator('a, button')).toHaveText(['Archive', 'Install', 'Stats', 'Sync status', 'About', 'Feedback']);
  await phone.getByRole('button', { name: 'Stats' }).locator('visible=true').click();
  await expect(phone.getByRole('dialog', { name: 'Your statistics' })).toContainText('45Played');
  await expect(phone.getByText('Playing on another device?')).toHaveCount(0);
});

test('a shared computer uses only the saved progress, and its own numbers return', async ({ browser }) => {
  const phone = await openDevice(browser, PHONE, player());
  const account = await saveProgress(phone);
  const shared = await openDevice(browser, LAPTOP, otherPlayer());
  const before = await readOwn(shared);
  await connect(shared, account, 'Use only my saved progress');
  expect(await numbers(shared, 'All your devices together')).toEqual(['40', '98', '17', '22']);
  await waitAMinute(phone);
  await phone.reload();
  await expect(devicesOf(phone)).toHaveCount(2);
  expect(await numbers(phone, 'All your devices together')).toEqual(['40', '98', '17', '22']);

  await button(shared, 'Stop syncing this device').click();
  await expect(title(shared, 'Stop syncing this device?')).toBeFocused();
  await expect(shared.getByText('This device goes back to its own stats: 5 played, streak 5. Your saved progress stays.')).toBeVisible();
  await button(shared, 'Stop syncing').click();
  await isBackToItself(shared, ['5', '100', '5']);
  expect(await readOwn(shared)).toMatchObject(before);
  await shared.reload();
  await isBackToItself(shared, ['5', '100', '5']);
});

test('a device that is removed goes back to its own numbers', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP, player());
  const phone = await openDevice(browser, PHONE, otherPlayer());
  await connect(phone, await saveProgress(laptop));
  await waitAMinute(laptop);
  await laptop.reload();
  await laptop.getByRole('button', { name: /^Remove / }).click();
  await button(laptop, 'Remove').click();
  await expect(laptop.getByText(/ was removed\.$/)).toBeVisible();
  await expect(devicesOf(laptop)).toHaveCount(1);
  expect(await numbers(laptop, 'All your devices together')).toEqual(['45', '98', '17', '22']);

  await waitAMinute(phone);
  await phone.reload();
  await expect(phone.getByText('Sync is off on this device')).toBeVisible();
  await isBackToItself(phone, ['5', '100', '5']);
});

test('deleted progress is gone from every device, and Google brings it back', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP, player());
  const phone = await openDevice(browser, PHONE, otherPlayer());
  const account = await saveProgress(laptop);
  await connect(phone, account);

  await button(phone, 'Delete saved progress').click();
  await expect(title(phone, 'Delete saved progress?')).toBeFocused();
  const download = phone.waitForEvent('download');
  await button(phone, 'Download a copy').click();
  const copy = fs.readFileSync(await (await download).path(), 'utf8');
  expect(JSON.parse(copy)).toMatchObject({ accounts: [HINT], stats: { daily: { gamesPlayed: 45 } }, devices: { length: 2 } });
  expect(copy).not.toContain('other-player');
  await button(phone, 'Delete saved progress').click();
  await expect(phone.getByText(/^Your saved progress is deleted\. Until \w+ \d+, your Google account can bring it back\.$/)).toBeVisible();
  await isBackToItself(phone, ['5', '100', '5']);
  await waitAMinute(laptop);
  await laptop.reload();
  await isBackToItself(laptop, OWN);

  await signIn(laptop, account);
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
  await button(phone, 'Continue with Google').click();
  await expect(phone.getByText('Can’t reach the server. Your games are safe on this device. Try again later.')).toBeVisible();
  await phone.unroute('**/api/sync/**');
  await goToGoogle(phone, newAccount());
  await button(phone, 'Save this progress').click();
  await expect(title(phone, 'Your progress is saved')).toBeVisible();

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

test('the page is not for search engines', async ({ page }) => {
  await page.goto('/sync');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await expect(page.locator('meta[name="googlebot"]')).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/sync$/);
});
