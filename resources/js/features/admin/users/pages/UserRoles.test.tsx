import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RoleInfo } from '../../../../api/generated/models';
import {
  renderWithApi,
  serverError,
  type ApiRoutes,
} from '../../../../shared/testing/renderWithApi';
import UserRoles from './UserRoles';

vi.mock('@tanstack/react-router', () => ({
  useParams: () => ({ userid: '2' }),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));

const LOAD = 'GET /api/v1/admin/users/2/roles';

const deployer: RoleInfo = { id: 5, name: 'deployer', description: 'ships', is_admin: false };
const viewer: RoleInfo = { id: 6, name: 'viewer', description: '', is_admin: false };

const withRoles = (...roles: RoleInfo[]) => ({
  body: {
    success: true,
    data: {
      user: { id: 2, username: 'alice', email: 'alice@berth.test', roles },
      all_roles: [deployer, viewer],
    },
  },
});

const open = async (routes: ApiRoutes = {}) => {
  const page = renderWithApi(<UserRoles />, { [LOAD]: withRoles(deployer), ...routes });
  await screen.findByText('viewer');
  return page;
};

const assignViewer = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Assign role viewer to alice' }));
const removeDeployer = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Remove role deployer from alice' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
};

afterEach(cleanup);

describe('UserRoles', () => {
  it('assigns a role and shows it as assigned', async () => {
    let roles = [deployer];
    const page = await open({
      [LOAD]: () => withRoles(...roles),
      'POST /api/v1/admin/users/assign-role': () => {
        roles = [deployer, viewer];
        return {};
      },
    });

    assignViewer();

    expect(
      await screen.findByRole('button', { name: 'Remove role viewer from alice' })
    ).toBeTruthy();
    expect(page.sent('POST')[0].body).toEqual({ user_id: 2, role_id: 6 });
  });

  it('removes a role only after confirmation', async () => {
    const page = await open({ 'POST /api/v1/admin/users/revoke-role': {} });

    fireEvent.click(screen.getByRole('button', { name: 'Remove role deployer from alice' }));
    expect(screen.getByText(/Remove the role "deployer" from alice\?/)).toBeTruthy();
    expect(page.sent('POST')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(page.sent('POST')).toHaveLength(1));
    expect(page.sent('POST')[0].body).toEqual({ user_id: 2, role_id: 5 });
  });

  it('shows why an assignment was refused', async () => {
    await open({
      'POST /api/v1/admin/users/assign-role': serverError(400, 'role was deleted'),
    });
    assignViewer();
    expect(await screen.findByText('role was deleted')).toBeTruthy();
  });

  it('shows why a removal was refused', async () => {
    await open({
      'POST /api/v1/admin/users/revoke-role': serverError(400, 'cannot remove the last admin'),
    });
    removeDeployer();
    expect(await screen.findByText('cannot remove the last admin')).toBeTruthy();
  });

  it('says when the user could not be loaded', async () => {
    renderWithApi(<UserRoles />, { [LOAD]: serverError(404, 'user not found') });
    expect(await screen.findByText('user not found')).toBeTruthy();
  });
});
