import { test, expect } from '../fixtures/test';
import type { AuthHelpers, ApiHelpers } from '../fixtures/test';
import type { Page } from '@playwright/test';

const MESSAGE = 'Configuration complete; ready for start up and serving requests';

async function openLogs(page: Page, api: ApiHelpers, auth: AuthHelpers) {
  const admin = await api.seedAdmin();
  const server = await api.seedServerWithAgent('atlas-prod');
  const container = (name: string) => ({ name, image: 'nginx', state: 'running' });
  await api.registerAgentHandler(server.agentId, '/stacks/web', 200, {
    name: 'web',
    path: '/stacks/web',
    compose_file: 'compose.yml',
    server_name: 'atlas-prod',
    status: 'healthy',
    services: [
      { name: 'nginx', image: 'nginx', containers: [container('web-nginx-1')] },
      { name: 'worker', image: 'nginx', containers: [container('web-worker-1')] },
    ],
  });
  await page.route(/\/stacks\/web\/logs/, (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          logs: [
            {
              timestamp: '2026-12-30T18:07:27Z',
              level: 'info',
              source: 'web-nginx-1',
              message: MESSAGE,
            },
          ],
        },
      },
    })
  );
  await auth.loginDirectly(admin);
  await page.goto(`/servers/${server.serverId}/stacks/web?tab=logs`);
  await expect(page.getByText(MESSAGE)).toBeVisible();
}

test.describe('logs on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('give the message the full width', async ({ page, api, auth }) => {
    await openLogs(page, api, auth);
    const message = await page.getByText(MESSAGE).boundingBox();
    const source = await page.getByTestId('log-line').getByText('web-nginx-1').boundingBox();
    expect(message!.width).toBeGreaterThan(340);
    expect(message!.y).toBeGreaterThanOrEqual(source!.y + source!.height);
    expect(await page.locator('main').evaluate((main) => main.scrollWidth)).toBe(390);
  });

  test('keep the choices behind Options', async ({ page, api, auth }) => {
    await openLogs(page, api, auth);
    const lines = page.getByLabel('Lines', { exact: true });
    await expect(lines).toBeHidden();
    await expect(page.getByLabel('Search logs')).toBeVisible();

    await page.getByRole('button', { name: 'Options' }).click();
    await lines.selectOption('500');
    await page.getByRole('button', { name: 'Timestamps' }).click();
    await page.getByRole('button', { name: 'Options (2)' }).click();
    await expect(lines).toBeHidden();
  });
});

test('logs on a wide screen keep one row per line and every choice', async ({
  page,
  api,
  auth,
}) => {
  await openLogs(page, api, auth);
  await expect(page.getByLabel('Lines', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Options' })).toBeHidden();
  const message = await page.getByText(MESSAGE).boundingBox();
  const source = await page.getByTestId('log-line').getByText('web-nginx-1').boundingBox();
  expect(message!.x).toBeGreaterThan(source!.x + source!.width);
});
