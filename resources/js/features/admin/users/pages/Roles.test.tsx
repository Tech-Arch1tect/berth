import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RoleInfo } from '../../../../api/generated/models';
import {
  renderWithApi,
  serverError,
  type ApiRoutes,
} from '../../../../shared/testing/renderWithApi';
import Roles from './Roles';

const navigate = vi.fn();
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));

const LIST = 'GET /api/v1/admin/roles';

const role = (id: number, name: string, is_admin = false): RoleInfo => ({
  id,
  name,
  description: `${name} description`,
  is_admin,
});

const listing = (...roles: RoleInfo[]) => ({ body: { success: true, data: { roles } } });

const open = async (routes: ApiRoutes = {}) => {
  const page = renderWithApi(<Roles />, {
    [LIST]: listing(role(1, 'admin', true), role(5, 'deployer')),
    ...routes,
  });
  await screen.findByText('deployer');
  return page;
};

const submitForm = () => fireEvent.submit(document.querySelector('form')!);
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(cleanup);

describe('Roles', () => {
  it('adds a role and refreshes the list', async () => {
    const page = await open({ 'POST /api/v1/admin/roles': {} });

    fireEvent.click(screen.getByRole('button', { name: 'Add Role' }));
    type('Name', 'viewer');
    type('Description', 'looks only');
    submitForm();

    await waitFor(() => expect(screen.queryByLabelText('Name')).toBeNull());
    expect(page.sent('POST')[0].body).toEqual({ name: 'viewer', description: 'looks only' });
    await waitFor(() => expect(page.sent('GET')).toHaveLength(2));
  });

  it('prefills an edit and saves to the same role', async () => {
    const page = await open({ 'PUT /api/v1/admin/roles/5': {} });

    fireEvent.click(screen.getByRole('button', { name: 'Edit role deployer' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>('Description').value).toBe(
      'deployer description'
    );
    type('Name', 'releaser');
    submitForm();

    await waitFor(() => expect(page.sent('PUT')).toHaveLength(1));
    expect(page.sent('PUT')[0].body).toEqual({
      name: 'releaser',
      description: 'deployer description',
    });
  });

  it('offers no actions on the built-in admin role', async () => {
    await open();
    expect(screen.getByText('System role')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /role admin$/ })).toBeNull();
  });

  it('opens the stack permissions of the chosen role', async () => {
    await open();
    fireEvent.click(
      screen.getByRole('button', { name: 'Manage stack permissions for role deployer' })
    );
    expect(navigate).toHaveBeenCalledWith({
      to: '/admin/roles/$roleid/stack-permissions',
      params: { roleid: '5' },
    });
  });

  it('deletes only after confirmation', async () => {
    const page = await open({ 'DELETE /api/v1/admin/roles/5': {} });

    fireEvent.click(screen.getByRole('button', { name: 'Delete role deployer' }));
    expect(page.sent('DELETE')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(page.sent('DELETE')).toHaveLength(1));
    await waitFor(() => expect(page.sent('GET')).toHaveLength(2));
  });

  it('shows why the server refused a save', async () => {
    await open({ 'POST /api/v1/admin/roles': serverError(400, 'role name already exists') });
    fireEvent.click(screen.getByRole('button', { name: 'Add Role' }));
    type('Name', 'deployer');
    submitForm();
    expect(await screen.findByText('role name already exists')).toBeTruthy();
  });

  it('shows why the server refused a delete', async () => {
    await open({ 'DELETE /api/v1/admin/roles/5': serverError(409, 'role is still assigned') });
    fireEvent.click(screen.getByRole('button', { name: 'Delete role deployer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('role is still assigned')).toBeTruthy();
  });

  it('says the list failed to load', async () => {
    renderWithApi(<Roles />, { [LIST]: serverError(500, 'database is locked') });
    expect(await screen.findByText('database is locked')).toBeTruthy();
    expect(screen.queryByText('No roles defined yet')).toBeNull();
  });
});
