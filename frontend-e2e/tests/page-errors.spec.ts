import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/test';

test.use({ serviceWorkers: 'block' });

const answerNotFound = (page: Page, files: RegExp, times = Infinity) => {
  let answered = 0;
  return page.route(files, (route) =>
    answered++ < times ? route.fulfill({ status: 404, body: 'Not Found' }) : route.fallback()
  );
};

test.describe('a page that cannot be shown', () => {
  test('loads the new version by itself when its file is gone', async ({ page, api, auth }) => {
    await auth.loginDirectly(await api.seedAdmin());
    await page.goto('/profile');
    await answerNotFound(page, /assets\/schedules-/, 2);

    await page.getByRole('link', { name: 'Schedules' }).click();
    await expect(page.getByRole('heading', { name: 'Schedules' })).toBeVisible();
  });

  test('loads the new version by itself when a stylesheet is gone', async ({ page, api, auth }) => {
    const admin = await api.seedAdmin();
    const server = await api.seedServerWithAgent('atlas-prod');
    await auth.loginDirectly(admin);
    await answerNotFound(page, /assets\/editor-.*\.css/, 1);

    const gone = page.waitForResponse(
      (response) => /editor-.*\.css/.test(response.url()) && response.status() === 404
    );
    const loadedAgain = page.waitForResponse(
      (response) => /editor-.*\.css/.test(response.url()) && response.ok()
    );
    await page.goto(`/servers/${server.serverId}/stacks/web`);
    await gone;
    await loadedAgain;
    await expect(page.getByText('This page could not be loaded')).toHaveCount(0);
  });

  for (const [what, files, target] of [
    ['script', /assets\/schedules-/, '/schedules'],
    ['stylesheet', /assets\/editor-.*\.css/, null],
  ] as const) {
    test(`says why when a ${what} stays missing and keeps the menu`, async ({
      page,
      api,
      auth,
    }) => {
      const admin = await api.seedAdmin();
      const server = await api.seedServerWithAgent('atlas-prod');
      await auth.loginDirectly(admin);
      await answerNotFound(page, files);

      await page.goto(target ?? `/servers/${server.serverId}/stacks/web?tab=files`);
      await expect(
        page.getByRole('heading', { name: 'This page could not be loaded' })
      ).toBeVisible();
      await expect(page.getByText('Something went wrong!')).toHaveCount(0);

      await page.unroute(files);
      await page.getByRole('button', { name: 'Reload' }).click();
      await expect(page.getByText('This page could not be loaded')).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Profile' })).toBeVisible();
    });
  }

  test('says that an address does not exist', async ({ page, api, auth }) => {
    await auth.loginDirectly(await api.seedAdmin());
    await page.goto('/no-such-page');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Profile' })).toBeVisible();
    await page.getByRole('button', { name: 'Dashboard' }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});
