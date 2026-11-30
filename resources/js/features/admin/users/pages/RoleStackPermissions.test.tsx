import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import RoleStackPermissions from './RoleStackPermissions';

const mutateAsync = vi.fn().mockResolvedValue(undefined);

vi.mock('@tanstack/react-router', () => ({
  useParams: () => ({ roleid: '7' }),
  useBlocker: () => ({ status: 'idle' }),
}));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('../../../../shared/components/Breadcrumb', () => ({ Breadcrumb: () => null }));
vi.mock('../../../../api/generated/admin/admin', () => ({
  getGetApiV1AdminRolesRoleIdStackPermissionsQueryKey: () => ['role', 7],
  usePutApiV1AdminRolesRoleIdStackPermissions: () => ({ mutateAsync }),
  useGetApiV1AdminRolesRoleIdStackPermissions: () => ({
    isLoading: false,
    data: {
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
  }),
}));

afterEach(cleanup);

describe('RoleStackPermissions', () => {
  it('offers only role permissions and saves rules by permission ID', async () => {
    render(<RoleStackPermissions />);
    expect(screen.queryByRole('button', { name: /^servers\.read/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^stacks\.manage/ }));
    fireEvent.click(screen.getByText('Save'));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync.mock.calls[0][0]).toEqual({
      roleId: 7,
      data: {
        rules: [
          { server_id: 3, permission_id: 11, stack_pattern: 'web-*' },
          { server_id: 3, permission_id: 12, stack_pattern: 'web-*' },
        ],
      },
    });
  });

  it('does not offer all servers for a role', () => {
    render(<RoleStackPermissions />);
    const options = [...(screen.getByLabelText('Server') as HTMLSelectElement).options];
    expect(options.map((option) => option.text)).toEqual(['alpha']);
  });
});
