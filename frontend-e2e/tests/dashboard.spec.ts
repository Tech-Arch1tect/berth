import { test, expect } from '../fixtures/test';

test.describe('dashboard', () => {
  test('shows empty state when no servers are configured', async ({ page, api, auth }) => {
    const admin = await api.seedAdmin();
    await auth.loginDirectly(admin);
    await page.goto('/');

    await expect(page.getByText(/no servers configured/i).first()).toBeVisible();
  });

  test('renders seeded server with statistics from the agent', async ({ page, api, auth }) => {
    const admin = await api.seedAdmin();
    const server = await api.seedServerWithAgent('atlas-prod');
    await api.registerAgentHandler(server.agentId, '/stacks', 200, [
      { name: 'web', is_healthy: true },
      { name: 'api', is_healthy: true },
      { name: 'db', is_healthy: true },
      { name: 'queue', is_healthy: true },
      { name: 'cron', is_healthy: false },
    ]);

    await auth.loginDirectly(admin);
    await page.goto('/');

    await expect(page.getByText('atlas-prod').first()).toBeVisible();
    await expect(page.getByText('4/5', { exact: true }).first()).toBeVisible();

    await expect(page.getByText(/1 of 5 stacks unhealthy/i)).toBeVisible();
  });

  test('shows zero counts when the agent reports an empty stack list', async ({
    page,
    api,
    auth,
  }) => {
    const admin = await api.seedAdmin();
    const server = await api.seedServerWithAgent('atlas-staging');
    await api.registerAgentHandler(server.agentId, '/stacks', 200, []);

    await auth.loginDirectly(admin);
    await page.goto('/');

    await expect(page.getByText('atlas-staging').first()).toBeVisible();
    await expect(page.getByText(/all systems healthy/i).first()).toBeVisible();
  });
});
