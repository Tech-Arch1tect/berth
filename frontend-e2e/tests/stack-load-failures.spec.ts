import { test, expect } from '../fixtures/test';
import type { ApiHelpers, SeededServer } from '../fixtures/test';

const STACK_NAME = 'web-frontend';
const MISSING_SERVER = 99999;

const network = (exists: boolean) => ({ name: 'web_backend', driver: 'bridge', exists });

async function mockStack(api: ApiHelpers, server: SeededServer): Promise<void> {
  const reply = (path: string, status: number, body: unknown) =>
    api.registerAgentHandler(server.agentId, `/stacks/${STACK_NAME}${path}`, status, body);
  await reply('', 200, {
    name: STACK_NAME,
    path: '/stacks/web-frontend',
    compose_file: 'docker-compose.yml',
    server_name: 'atlas-prod',
    status: 'healthy',
    services: [
      {
        name: 'nginx',
        image: 'nginx:alpine',
        state: 'running',
        containers: [{ name: 'nginx-1', image: 'nginx:alpine', state: 'running' }],
      },
    ],
  });
  await reply('/networks', 200, [network(false)]);
  await reply('/volumes', 200, []);
  await reply('/environment', 200, []);
  await reply('/images', 200, []);
}

test.describe('when something cannot be loaded', () => {
  for (const [name, path] of [
    ['stack page', `/stacks/${STACK_NAME}`],
    ['stack list', '/stacks'],
    ['maintenance page', '/maintenance'],
  ]) {
    test(`the ${name} of an unknown server says so`, async ({ page, api, auth }) => {
      await auth.loginDirectly(await api.seedAdmin());
      await page.goto(`/servers/${MISSING_SERVER}${path}`);

      await expect(page.getByText('The server could not be loaded')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Try Again' })).toBeVisible();
    });
  }

  test('networks are unknown instead of none, and load on request', async ({ page, api, auth }) => {
    const admin = await api.seedAdmin();
    const server = await api.seedServerWithAgent('atlas-prod');
    await mockStack(api, server);
    const networks = `/stacks/${STACK_NAME}/networks`;
    await api.registerAgentHandler(server.agentId, networks, 500, { error: 'docker is busy' });

    await auth.loginDirectly(admin);
    await page.goto(`/servers/${server.serverId}/stacks/${STACK_NAME}`);
    await expect(page.getByText(/^unknown\s*networks active$/)).toBeVisible();

    await page.getByRole('tab', { name: 'Resources' }).click();
    await expect(page.getByText('The networks could not be loaded')).toBeVisible();
    await expect(page.getByText('No networks defined.')).toHaveCount(0);

    await api.registerAgentHandler(server.agentId, networks, 200, [network(true)]);
    await page.getByRole('button', { name: 'Try Again' }).click();
    await expect(page.getByText('web_backend')).toBeVisible();
    await expect(page.getByText('The networks could not be loaded')).toHaveCount(0);
  });

  test('environment variables give the reason', async ({ page, api, auth }) => {
    const admin = await api.seedAdmin();
    const server = await api.seedServerWithAgent('atlas-prod');
    await mockStack(api, server);
    await api.registerAgentHandler(server.agentId, `/stacks/${STACK_NAME}/environment`, 500, {
      error: 'docker is busy',
    });

    await auth.loginDirectly(admin);
    await page.goto(`/servers/${server.serverId}/stacks/${STACK_NAME}?tab=resources`);
    await page.getByRole('button', { name: 'Environment Variables' }).click();
    await expect(page.getByText('The environment variables could not be loaded')).toBeVisible();
    await expect(page.getByText('No environment variables', { exact: true })).toHaveCount(0);
  });
});

test('a container event also refreshes the networks', async ({ page, api, auth }) => {
  const admin = await api.seedAdmin();
  const server = await api.seedServerWithAgent('atlas-prod');
  await mockStack(api, server);

  await auth.loginDirectly(admin);
  await page.goto(`/servers/${server.serverId}/stacks/${STACK_NAME}`);
  const count = page.locator('span', { hasText: /^\S+\s*networks active$/ }).first();
  await expect(count).toContainText('0/1');
  await expect(page.getByText('Connected').first()).toBeVisible();

  await api.registerAgentHandler(server.agentId, `/stacks/${STACK_NAME}/networks`, 200, [
    network(true),
  ]);
  await api.pushStackEvent({
    type: 'container_status',
    timestamp: new Date().toISOString(),
    server_id: server.serverId,
    stack_name: STACK_NAME,
    service_name: 'nginx',
    container_name: 'nginx-1',
    container_id: 'abc123',
    status: 'running',
    image: 'nginx:alpine',
  });
  await expect(count).toContainText('1/1', { timeout: 10_000 });
});

test('refreshing the dashboard also loads the activity', async ({ page, api, auth }) => {
  const admin = await api.seedAdmin();
  const server = await api.seedServerWithAgent('atlas-prod');
  await api.registerAgentHandler(server.agentId, '/stacks', 200, []);
  await auth.loginDirectly(admin);
  await page.goto('/');
  await expect(page.getByText(/all systems healthy/i).first()).toBeVisible();

  const activity = page.waitForRequest(/\/api\/v1\/operation-logs\?/, { timeout: 5_000 });
  await page.getByTitle('Refresh all data').click();
  await activity;
});
