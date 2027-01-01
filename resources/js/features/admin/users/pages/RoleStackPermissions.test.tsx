import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithApi, serverError } from '../../../../shared/testing/renderWithApi';
import RoleStackPermissions from './RoleStackPermissions';

vi.mock('@tanstack/react-router', () => ({
  useParams: () => ({ roleid: '7' }),
  useBlocker: () => ({ status: 'idle' }),
}));
vi.mock('../../../../shared/components/Breadcrumb', () => ({ Breadcrumb: () => null }));

const URL = '/api/v1/admin/roles/7/stack-permissions';
const loaded = {
  body: {
    success: true,
    data: {
      role: { id: 7, name: 'developer' },
      servers: [{ id: 3, name: 'alpha' }],
      permissions: [
        { id: 11, name: 'stacks.read', description: 'View stacks', is_api_key_only: false },
        { id: 12, name: 'stacks.manage', description: 'Run operations', is_api_key_only: false },
        { id: 13, name: 'servers.read', description: 'View servers', is_api_key_only: true },
      ],
      permissionRules: [{ id: 1, server_id: 3, permission_id: 11, stack_pattern: 'web-*' }],
    },
  },
};
const open = async () => {
  const page = renderWithApi(<RoleStackPermissions />, {
    [`GET ${URL}`]: loaded,
    [`PUT ${URL}`]: {},
  });
  await screen.findByRole('button', { name: /^stacks\.read/ });
  return page;
};

afterEach(cleanup);

describe('RoleStackPermissions', () => {
  it('offers only role permissions and saves rules by permission ID', async () => {
    const page = await open();
    expect(screen.queryByRole('button', { name: /^servers\.read/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^stacks\.manage/ }));
    fireEvent.click(screen.getByText('Save'));

    await waitFor(() => expect(page.sent('PUT')).toHaveLength(1));
    expect(page.sent('PUT')[0]).toMatchObject({
      url: URL,
      body: {
        rules: [
          { server_id: 3, permission_id: 11, stack_pattern: 'web-*' },
          { server_id: 3, permission_id: 12, stack_pattern: 'web-*' },
        ],
      },
    });
  });

  it('shows why the role could not be loaded and tries again', async () => {
    let failed = false;
    renderWithApi(<RoleStackPermissions />, {
      [`GET ${URL}`]: () => {
        if (failed) return loaded;
        failed = true;
        return serverError(500, 'database is locked');
      },
    });
    expect(await screen.findByText('database is locked')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByRole('button', { name: /^stacks\.read/ })).toBeTruthy();
  });

  it('does not offer all servers for a role', async () => {
    await open();
    const options = [...(screen.getByLabelText('Server') as HTMLSelectElement).options];
    expect(options.map((option) => option.text)).toEqual(['alpha']);
  });
});
