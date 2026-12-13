import { test, expect } from '../fixtures/test';

test.describe('schedules', () => {
  test('an admin creates a schedule with the servers in the chosen rollout order', async ({
    page,
    api,
    auth,
  }) => {
    const admin = await api.seedAdmin();
    const first = await api.seedServerWithAgent('alpha');
    const second = await api.seedServerWithAgent('bravo');

    await auth.loginDirectly(admin);
    await page.goto('/schedules');
    await expect(page.getByText('No scheduled jobs you can see')).toBeVisible();
    await page.getByRole('button', { name: 'Create Schedule' }).click();

    await page.getByLabel('Name').fill('patch core');
    await page.getByLabel('Stack').fill('core');
    const addServer = page.getByLabel('Servers, in rollout order');
    await expect(addServer.locator('option', { hasText: 'alpha' })).toBeEnabled();
    await addServer.selectOption(String(first.serverId));
    await addServer.selectOption(String(second.serverId));
    await page.getByRole('button', { name: 'Move bravo up' }).click();
    await expect(page.getByRole('listitem').first()).toContainText('bravo');
    await expect(page.getByRole('listitem').first()).toContainText('Canary');

    await page.getByLabel('Steps, run on each server in order').selectOption('command');
    await page.getByRole('button', { name: 'Move step 4, Run a command up' }).click();
    await page.getByRole('button', { name: 'Move step 3, Run a command up' }).click();
    await page.getByRole('button', { name: 'Move step 2, Run a command up' }).click();
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByText('Enter the service the command runs in')).toBeVisible();
    await page.getByLabel('Service').fill('app');
    await page.getByLabel('Argument 1', { exact: true }).fill('pg_dump');
    await page.getByRole('button', { name: 'Add argument' }).click();
    await page.getByLabel('Argument 2', { exact: true }).fill('app > /backups/app.sql');
    await expect(
      page.getByText("docker compose exec -T app pg_dump 'app > /backups/app.sql'")
    ).toBeVisible();
    await page.getByRole('button', { name: 'Wrap in sh -c' }).click();
    await expect(page.getByLabel('Argument 3', { exact: true })).toHaveValue(
      'pg_dump app > /backups/app.sql'
    );
    await page.getByRole('radio', { name: 'Only these servers' }).first().check();
    await page.getByRole('checkbox', { name: 'alpha' }).check();

    await page.getByLabel('Schedule (cron)').fill('0 0 31 2 *');
    await expect(page.getByText('cron expression never matches a date')).toBeVisible();
    await page.getByLabel('Schedule (cron)').fill('30 2 * * 0');
    await page.getByLabel('Timezone').selectOption('Europe/London');
    await expect(page.getByText(/Sunday, .* at 2:30/).first()).toBeVisible();

    const created = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith('/api/v1/schedules')
    );
    await page.locator('form button[type="submit"]').click();
    expect((await created).postDataJSON()).toEqual({
      name: 'patch core',
      stack_name: 'core',
      server_ids: [second.serverId, first.serverId],
      cron_expression: '30 2 * * 0',
      timezone: 'Europe/London',
      window_end: '',
      notify_on: 'failures',
      destination_ids: [],
      steps: [
        {
          type: 'command',
          run_after_failure: false,
          service: 'app',
          arguments: ['sh', '-c', 'pg_dump app > /backups/app.sql'],
          timeout_seconds: 300,
          server_ids: [first.serverId],
        },
        { type: 'pull', run_after_failure: false },
        { type: 'up', run_after_failure: false },
        {
          type: 'wait_healthy',
          run_after_failure: false,
          timeout_seconds: 180,
          settle_seconds: 10,
        },
      ],
    });

    await expect(page.getByRole('button', { name: 'Close modal' })).toHaveCount(0);
    await expect(page.getByText('patch core')).toBeVisible();
    await expect(page.getByText('bravo, then 1 more')).toBeVisible();
    await page.getByRole('button', { name: 'Pause patch core' }).click();
    await expect(page.getByText(`Paused by ${admin.username}`)).toBeVisible();
  });
});
