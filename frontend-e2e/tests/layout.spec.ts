import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/test';
import type { ApiHelpers } from '../fixtures/test';

const PHONE = { width: 390, height: 844 };

async function seedStack(api: ApiHelpers) {
  const admin = await api.seedAdmin();
  const server = await api.seedServerWithAgent('atlas-prod');
  const stack = {
    name: 'web',
    path: '/stacks/web',
    compose_file: 'compose.yml',
    server_name: 'atlas-prod',
    status: 'healthy',
    is_healthy: true,
    total_containers: 0,
    running_containers: 0,
    services: [],
  };
  const reply = (path: string, body: unknown) =>
    api.registerAgentHandler(server.agentId, path, 200, body);
  await reply('/stacks', [stack, { ...stack, name: 'shop', path: '/stacks/shop' }]);
  await reply('/stacks/web', stack);
  await reply('/stacks/web/networks', []);
  await reply('/stacks/web/volumes', []);
  return { admin, server };
}

const back = (page: Page, name: string) => page.getByRole('link', { name, exact: true });

test.describe('the sheets on a phone', () => {
  test.use({ viewport: PHONE });

  test('are dialogs that Escape closes and that keep the focus', async ({ page, api, auth }) => {
    const { admin } = await seedStack(api);
    await auth.loginDirectly(admin);
    await page.goto('/stacks');

    for (const name of ['More', 'Filters']) {
      const opener = page.getByRole('button', { name, exact: true });
      await opener.click();
      const sheet = page.getByRole('dialog', { name });
      await expect(sheet).toBeVisible();
      for (let step = 0; step < 40; step++) await page.keyboard.press('Tab');
      await expect(sheet.locator(':focus')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await expect(opener).toBeFocused();
    }
  });

  test('More leads to a page and closes', async ({ page, api, auth }) => {
    await auth.loginDirectly(await api.seedAdmin());
    await page.goto('/');
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('dialog', { name: 'More' }).getByRole('link', { name: 'Users' }).click();
    await expect(page).toHaveURL(/\/admin\/users$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('the back arrow returns to the list with its filters', async ({ page, api, auth }) => {
    const { admin, server } = await seedStack(api);
    await auth.loginDirectly(admin);

    await page.goto('/stacks?q=web');
    await page.getByRole('link', { name: /web/ }).click();
    await expect(back(page, 'Back to all stacks')).toBeVisible();
    await page.getByRole('tab', { name: 'Logs' }).click();
    await page.reload();
    await back(page, 'Back to all stacks').click();
    await expect(page).toHaveURL(/\/stacks\?q=web$/);

    await page.goto(`/servers/${server.serverId}/stacks/web`);
    await back(page, 'Back to atlas-prod stacks').click();
    await expect(page).toHaveURL(new RegExp(`/servers/${server.serverId}/stacks$`));
  });
});

test('the server name above a stack keeps the filters of its list', async ({ page, api, auth }) => {
  const { admin, server } = await seedStack(api);
  const list = `/servers/${server.serverId}/stacks`;
  await auth.loginDirectly(admin);

  await page.goto(`${list}?q=web`);
  await page.getByRole('link', { name: /web/ }).click();
  await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible();
  await back(page, 'atlas-prod').click();
  await expect(page).toHaveURL(new RegExp(`${list}\\?q=web$`));

  await page.goto('/stacks?q=web');
  await page.getByRole('link', { name: /web/ }).click();
  await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible();
  await back(page, 'atlas-prod').click();
  await expect(page).toHaveURL(new RegExp(`${list}$`));
});

test('the pages of a server are tabs with real links', async ({ page, api, auth }) => {
  const { admin, server } = await seedStack(api);
  await auth.loginDirectly(admin);
  await page.goto(`/servers/${server.serverId}/stacks`);

  const tab = page.getByRole('tab', { name: 'Maintenance' });
  await expect(tab).toHaveAttribute('href', `/servers/${server.serverId}/maintenance`);
  await tab.click();
  await expect(page).toHaveURL(new RegExp(`/servers/${server.serverId}/maintenance`));
  await expect(
    page.getByRole('tablist', { name: 'Server pages' }).getByRole('tab', { selected: true })
  ).toHaveText('Maintenance');
});

test('the theme button says what it does', async ({ page, api, auth }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await auth.loginDirectly(await api.seedAdmin());
  await page.goto('/');
  await page.getByRole('button', { name: 'Switch to dark' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await page.getByRole('button', { name: 'Switch to light' }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test('the lines in the sidebar are light', async ({ page, api, auth }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await auth.loginDirectly(await api.seedAdmin());
  await page.goto('/');
  const header = page.getByRole('heading', { name: 'Berth' }).locator('xpath=ancestor::*[3]');
  const colours = await header.evaluate((element) => {
    const probe = document.createElement('div');
    probe.className = 'border-zinc-200';
    document.body.append(probe);
    return [getComputedStyle(element).borderBottomColor, getComputedStyle(probe).borderTopColor];
  });
  expect(colours[0]).toBe(colours[1]);
});
