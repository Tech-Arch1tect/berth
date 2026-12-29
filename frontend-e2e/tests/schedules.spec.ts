import { test, expect } from '../fixtures/test';

test.describe('schedules', () => {
  test('an admin creates a schedule with its own steps on each target, in the chosen order', async ({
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

    const save = page
      .getByRole('dialog', { name: 'Create Schedule' })
      .getByRole('button', { name: 'Create Schedule' });
    await page.getByLabel('Name').fill('patch core');
    await page.getByLabel('Targets, run in order').selectOption(String(first.serverId));
    await save.click();
    await expect(page.getByText('Enter a stack name of letters, numbers')).toBeVisible();
    await page.getByRole('textbox', { name: 'Stack' }).fill('core');

    await page.getByLabel('Steps, run in order').selectOption('compose');
    await page.getByRole('button', { name: /^restart/ }).click();
    await page.getByRole('button', { name: "--no-deps: Don't restart dependent services" }).click();
    await expect(page.getByRole('button', { name: /--volumes/ })).toHaveCount(0);
    await page.getByRole('checkbox', { name: 'Stop the run if this target fails' }).uncheck();

    await page.getByRole('button', { name: 'bravo', exact: true }).click();
    await page.getByRole('button', { name: 'Add 1 target' }).click();
    await page.getByRole('button', { name: 'Move target 2, bravo / core up' }).click();
    await expect(
      page.getByRole('button', { name: 'Move target 1, bravo / core down' })
    ).toBeVisible();

    await page.getByLabel('Schedule (cron)').fill('0 0 31 2 *');
    await expect(page.getByText('cron expression never matches a date')).toBeVisible();
    await page.getByLabel('Schedule (cron)').fill('30 2 * * 0');
    await page.getByLabel('Timezone').selectOption('Europe/London');
    await expect(page.getByText(/Sunday, .* at 2:30/).first()).toBeVisible();

    const steps = [
      { type: 'pull', run_after_failure: false },
      { type: 'up', run_after_failure: false },
      { type: 'wait_healthy', run_after_failure: false, timeout_seconds: 180, settle_seconds: 10 },
      { type: 'compose', run_after_failure: false, operation: 'restart', arguments: ['--no-deps'] },
    ];
    const created = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith('/api/v1/schedules')
    );
    await save.click();
    expect((await created).postDataJSON()).toEqual({
      name: 'patch core',
      cron_expression: '30 2 * * 0',
      timezone: 'Europe/London',
      window_end: '',
      notify_on: 'failures',
      destination_ids: [],
      targets: [
        { server_id: second.serverId, stack_name: 'core', continue_on_failure: true, steps },
        { server_id: first.serverId, stack_name: 'core', continue_on_failure: true, steps },
      ],
    });

    await expect(page.getByRole('button', { name: 'Close modal' })).toHaveCount(0);
    await expect(page.getByText('patch core')).toBeVisible();
    await expect(page.getByText('bravo / core, then 1 more')).toBeVisible();
    await page.getByRole('button', { name: 'Pause patch core' }).click();
    await expect(page.getByText(`Paused by ${admin.username}`)).toBeVisible();
  });
});
