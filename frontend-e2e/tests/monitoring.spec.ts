import { test, expect } from '../fixtures/test';

test.describe('monitoring', () => {
  test('an admin creates a token, sees it once, and revoking it shuts the endpoint', async ({
    page,
    api,
    auth,
  }) => {
    const admin = await api.seedAdmin();
    await auth.loginDirectly(admin);
    await page.goto('/admin/monitoring');
    await expect(page.getByText('No monitoring tokens')).toBeVisible();

    await page.getByRole('button', { name: 'Create Token' }).click();
    await page.getByLabel('Name').fill('uptime kuma');
    await page.getByRole('dialog').getByRole('button', { name: 'Create Token' }).click();

    const request = await page.getByRole('textbox', { name: 'Example request' }).inputValue();
    const token = request.match(/Bearer (brthmon_\S+)"/)?.[1];
    expect(token).toBeTruthy();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('textbox', { name: 'Example request' })).toHaveCount(0);
    await expect(page.getByText('uptime kuma')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(token!);

    const report = await page.request.get('/api/v1/monitoring', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(report.status()).toBe(200);

    await page.getByRole('button', { name: 'Revoke uptime kuma' }).first().click();
    await page.getByRole('button', { name: 'Revoke', exact: true }).click();
    await expect(page.getByText('No monitoring tokens')).toBeVisible();

    const refused = await page.request.get('/api/v1/monitoring', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(refused.status()).toBe(401);
  });
});
