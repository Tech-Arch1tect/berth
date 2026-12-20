import { test, expect } from '../fixtures/test';

test.describe('server stacks list', () => {
  test('shows empty state when the agent returns no stacks', async ({ page, api, auth }) => {
    const admin = await api.seedAdmin();
    const server = await api.seedServerWithAgent('atlas-prod');
    await api.registerAgentHandler(server.agentId, '/stacks', 200, []);

    await auth.loginDirectly(admin);
    await page.goto(`/servers/${server.serverId}/stacks`);

    await expect(page.getByRole('heading', { name: /atlas-prod.*Docker Stacks/i })).toBeVisible();
    await expect(page.getByText(/no stacks found/i)).toBeVisible();
    await expect(
      page.getByText(/no docker compose stacks configured on any server/i)
    ).toBeVisible();
  });

  test('renders stacks returned by the agent', async ({ page, api, auth }) => {
    const admin = await api.seedAdmin();
    const server = await api.seedServerWithAgent('atlas-prod');
    await api.registerAgentHandler(server.agentId, '/stacks', 200, [
      {
        name: 'web-frontend',
        path: '/stacks/web-frontend',
        compose_file: 'docker-compose.yml',
        status: 'healthy',
        is_healthy: true,
        total_containers: 4,
        running_containers: 3,
        health_details: {
          percentage: 100,
          ready_services: 3,
          required_services: 3,
          healthy_count: 3,
          unhealthy_count: 0,
          stopped_count: 1,
          reasons: [],
        },
      },
      {
        name: 'data-pipeline',
        path: '/stacks/data-pipeline',
        compose_file: 'docker-compose.yml',
        status: 'unhealthy',
        is_healthy: false,
        total_containers: 2,
        running_containers: 1,
        health_details: {
          percentage: 50,
          ready_services: 1,
          required_services: 2,
          healthy_count: 1,
          unhealthy_count: 0,
          stopped_count: 1,
          reasons: ['worker is stopped'],
        },
      },
    ]);

    await auth.loginDirectly(admin);
    await page.goto(`/servers/${server.serverId}/stacks`);

    await expect(page.getByText('web-frontend')).toBeVisible();
    await expect(page.getByText('data-pipeline')).toBeVisible();
    await expect(page.getByText('3/3').first()).toBeVisible();
    await expect(page.getByText('1/2').first()).toBeVisible();
    await expect(page.getByText('worker is stopped').first()).toBeVisible();
  });

  test('search filter narrows the visible stacks', async ({ page, api, auth }) => {
    const admin = await api.seedAdmin();
    const server = await api.seedServerWithAgent('atlas-prod');
    await api.registerAgentHandler(server.agentId, '/stacks', 200, [
      {
        name: 'web-frontend',
        path: '/s/w',
        compose_file: 'c.yml',
        is_healthy: true,
        total_containers: 1,
        running_containers: 1,
      },
      {
        name: 'data-pipeline',
        path: '/s/d',
        compose_file: 'c.yml',
        is_healthy: true,
        total_containers: 1,
        running_containers: 1,
      },
    ]);

    await auth.loginDirectly(admin);
    await page.goto(`/servers/${server.serverId}/stacks`);
    await expect(page.getByText('data-pipeline')).toBeVisible();

    await page.getByPlaceholder(/search/i).fill('web');

    await expect(page.getByText('web-frontend')).toBeVisible();
    await expect(page.getByText('data-pipeline')).not.toBeVisible();
  });

  test('health filter separates starting stacks from unhealthy ones', async ({
    page,
    api,
    auth,
  }) => {
    const admin = await api.seedAdmin();
    const server = await api.seedServerWithAgent('atlas-prod');
    const stack = (name: string, status: string) => ({
      name,
      path: `/s/${name}`,
      compose_file: 'c.yml',
      status,
      is_healthy: status === 'healthy',
      total_containers: 1,
      running_containers: 1,
    });
    await api.registerAgentHandler(server.agentId, '/stacks', 200, [
      stack('web-frontend', 'healthy'),
      stack('migrating-app', 'starting'),
      stack('broken-worker', 'down'),
    ]);

    await auth.loginDirectly(admin);
    await page.goto(`/servers/${server.serverId}/stacks`);
    await expect(page.getByText('broken-worker')).toBeVisible();

    const statistic = (label: string) =>
      page.getByText(label, { exact: true }).first().locator('xpath=following-sibling::div');
    await expect(statistic('Healthy')).toHaveText('1');
    await expect(statistic('Starting')).toHaveText('1');
    await expect(statistic('Unhealthy')).toHaveText('1');

    const healthFilter = page.locator('select', { has: page.locator('option[value="starting"]') });
    await healthFilter.selectOption('starting');
    await expect(page.getByText('migrating-app')).toBeVisible();
    await expect(page.getByText('broken-worker')).not.toBeVisible();
    await expect(page.getByText('web-frontend')).not.toBeVisible();

    await healthFilter.selectOption('unhealthy');
    await expect(page.getByText('broken-worker')).toBeVisible();
    await expect(page.getByText('migrating-app')).not.toBeVisible();
  });
});

test.describe('global stacks page', () => {
  test('renders for an authenticated user with no servers', async ({ page, api, auth }) => {
    const admin = await api.seedAdmin();
    await auth.loginDirectly(admin);

    await page.goto('/stacks');
    await expect(page).toHaveTitle(/All Stacks/i);
  });
});
