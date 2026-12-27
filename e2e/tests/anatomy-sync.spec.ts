import { test, expect } from '@playwright/test';
import { anatomyData, answerRight, openAnatomy, startGame } from '../fixtures/anatomy';
import { closeDevices, connect, LAPTOP, openDevice, PHONE, saveProgress } from '../fixtures/syncDevices';

/** Learn Anatomy on a laptop and a phone of one player (ANATOMY_PLAN.md §7). */

test.describe.configure({ timeout: 90_000 });
test.afterEach(closeDevices);

test('what the laptop learned counts on the phone too, and the Save progress page shows it', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP);
  await laptop.goto('/anatomy');
  await startGame(laptop, 'Learn');
  await answerRight(laptop);
  await answerRight(laptop);
  const account = await saveProgress(laptop);
  await expect(laptop.getByText('Learn Anatomy: 2 right answers')).toBeVisible();

  const phone = await openDevice(browser, PHONE);
  await connect(phone, account, null);
  await expect(phone.getByText('Learn Anatomy: 2 right answers')).toBeVisible();
  await openAnatomy(phone);
  await expect(phone.getByText(/^[12] of \d+ practiced$/).first()).toBeVisible();
  // They stay the laptop's: this device keeps only its own answers under its own name
  expect(await anatomyData(phone, 'counts')).toEqual({});

  await startGame(phone, 'Learn');
  await answerRight(phone);
  await phone.getByRole('button', { name: /^End/ }).click();
  await expect(phone.getByRole('heading', { name: 'Nice session!' })).toBeVisible();
  // The phone sends it when the session ends, and the laptop asks when the page opens
  await expect(async () => {
    await laptop.reload();
    await expect(laptop.getByText('Learn Anatomy: 3 right answers')).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 30_000 });
});
