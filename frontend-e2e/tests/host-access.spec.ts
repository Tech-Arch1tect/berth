import { test, expect } from '../fixtures/test';

const REFUSED = 'media';

const noGrants = {
  networks: [],
  volumes: [],
  container_names: [],
  external_links: [],
  capabilities: [],
  devices: [],
  host_paths: [],
  host_namespaces: [],
  docker_socket: false,
  privileged: false,
  build: [],
};

const overview = {
  ceiling: ['networks', 'capabilities'],
  stacks: [
    {
      name: REFUSED,
      ceiling: ['networks', 'capabilities'],
      grants: noGrants,
      violations: [{ service: 'web', key: 'networks', value: 'shared-db', grant: 'networks' }],
    },
    {
      name: 'proxy',
      ceiling: ['networks', 'capabilities'],
      grants: { ...noGrants, networks: ['edge'] },
      violations: [],
    },
  ],
};

test.describe('host access', () => {
  test('an admin goes from a refused stack to its grants and saves one', async ({
    page,
    api,
    auth,
  }) => {
    const admin = await api.seedAdmin();
    const server = await api.seedServerWithAgent('atlas-prod');
    await api.registerAgentHandler(server.agentId, `/stacks/${REFUSED}`, 422, {
      error:
        'the compose policy refuses this stack: service web: networks "shared-db" is not allowed',
    });
    await api.registerAgentHandler(server.agentId, '/compose-grants', 200, overview);
    await api.registerAgentHandler(
      server.agentId,
      `/stacks/${REFUSED}/compose-grants`,
      200,
      overview.stacks[0]
    );

    await auth.loginDirectly(admin);
    await page.goto(`/servers/${server.serverId}/stacks/${REFUSED}`);
    await expect(page.getByText('Error loading stack details')).toBeVisible();
    await page.getByRole('button', { name: 'Review host access' }).click();

    await expect(page).toHaveURL(new RegExp(`/admin/servers/${server.serverId}/host-access$`));
    await expect(page.getByRole('heading', { name: 'Host Access' })).toBeVisible();
    await expect(page.getByText('Refused (1)').first()).toBeVisible();
    await expect(page.getByText('Allowed').first()).toBeVisible();

    await page
      .getByRole('button', { name: `Edit host access for ${REFUSED}` })
      .first()
      .click();
    await page.getByRole('button', { name: 'Grant shared-db' }).click();
    await expect(page.getByLabel('External networks')).toHaveValue('shared-db');
    await expect(page.getByLabel('Volumes')).toBeDisabled();

    const saved = page.waitForRequest(
      (request) =>
        request.method() === 'PUT' &&
        request
          .url()
          .endsWith(`/api/v1/admin/servers/${server.serverId}/stacks/${REFUSED}/compose-grants`)
    );
    await page.getByRole('button', { name: 'Save' }).click();
    expect((await saved).postDataJSON()).toEqual({ ...noGrants, networks: ['shared-db'] });
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('a user who is not an admin gets no route to host access', async ({ page, api, auth }) => {
    const admin = await api.seedAdmin();
    const user = await api.seedUser();
    const server = await api.seedServerWithAgent('atlas-prod');
    await api.registerAgentHandler(server.agentId, `/stacks/${REFUSED}`, 422, {
      error: 'the compose policy refuses this stack',
    });

    const headers = { Authorization: `Bearer ${await auth.loginDirectly(admin)}` };
    const roleResponse = await page.request.post('/api/v1/admin/roles', {
      headers,
      data: { name: 'stack-readers', description: 'reads stacks' },
    });
    const role: { data: { id: number } } = await roleResponse.json();
    const permissionsResponse = await page.request.get('/api/v1/admin/permissions', { headers });
    const permissions: { data: { permissions: { id: number; name: string }[] } } =
      await permissionsResponse.json();
    const stacksRead = permissions.data.permissions.find(
      (permission) => permission.name === 'stacks.read'
    );
    const granted = await page.request.post(
      `/api/v1/admin/roles/${role.data.id}/stack-permissions`,
      {
        headers,
        data: { server_id: server.serverId, permission_id: stacksRead?.id, stack_pattern: '*' },
      }
    );
    expect(granted.status()).toBe(201);
    const assigned = await page.request.post('/api/v1/admin/users/assign-role', {
      headers,
      data: { user_id: user.id, role_id: role.data.id },
    });
    expect(assigned.ok()).toBe(true);

    await auth.loginDirectly(user);
    await page.goto(`/servers/${server.serverId}/stacks/${REFUSED}`);
    await expect(page.getByText('Error loading stack details')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Review host access' })).toHaveCount(0);
  });
});
