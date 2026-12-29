import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  renderWithApi,
  serverError,
  type ApiRoutes,
} from '../../../../shared/testing/renderWithApi';
import type { UserInfo } from '../../../../api/generated/models';
import Users from './Users';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, 'aria-label': label }: { children: string; 'aria-label': string }) => (
    <a href="/roles" aria-label={label}>
      {children}
    </a>
  ),
}));
vi.mock('../../../../shared/auth/auth-context', () => ({
  useAuth: () => ({ user: { id: 1 } }),
}));

const user = (id: number, username: string): UserInfo => ({
  id,
  username,
  email: `${username}@berth.test`,
  roles: [],
  totp_enabled: false,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
});

const listing = (...users: UserInfo[]) => ({
  body: { success: true, data: { users } },
});

const open = async (routes: ApiRoutes = {}) => {
  const page = renderWithApi(<Users />, {
    'GET /api/v1/admin/users': listing(user(1, 'root'), user(2, 'alice')),
    ...routes,
  });
  await screen.findByText('alice');
  return page;
};

const fillForm = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Create User' }));
  for (const [label, value] of [
    ['Username', 'bob'],
    ['Email', 'bob@berth.test'],
    ['Password', 'password123'],
    ['Confirm Password', 'password123'],
  ]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
};

const submitForm = () => fireEvent.submit(document.querySelector('form')!);

afterEach(cleanup);

describe('Users', () => {
  it('creates a user, closes the form and shows the new user', async () => {
    let users = [user(1, 'root'), user(2, 'alice')];
    const page = await open({
      'GET /api/v1/admin/users': () => listing(...users),
      'POST /api/v1/admin/users': () => {
        users = [...users, user(3, 'bob')];
        return {};
      },
    });

    fillForm();
    submitForm();

    expect(await screen.findByText('bob')).toBeTruthy();
    expect(screen.queryByLabelText('Username')).toBeNull();
    expect(page.sent('POST')[0].body).toEqual({
      username: 'bob',
      email: 'bob@berth.test',
      password: 'password123',
      password_confirm: 'password123',
    });
  });

  it('shows why the server refused a new user and keeps what was typed', async () => {
    await open({
      'POST /api/v1/admin/users': serverError(400, 'user with this username already exists'),
    });

    fillForm();
    submitForm();

    expect(await screen.findByText('user with this username already exists')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Username').value).toBe('bob');
  });

  it('forgets the form when it is cancelled', async () => {
    await open();

    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create User' }));

    expect(screen.getByLabelText<HTMLInputElement>('Password').value).toBe('');
  });

  it('deletes only after confirmation and drops the user from the list', async () => {
    let users = [user(1, 'root'), user(2, 'alice')];
    const page = await open({
      'GET /api/v1/admin/users': () => listing(...users),
      'DELETE /api/v1/admin/users/2': () => {
        users = [user(1, 'root')];
        return {};
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Delete alice' }));
    expect(page.sent('DELETE')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(screen.queryByText('alice')).toBeNull());
    expect(page.sent('DELETE')).toHaveLength(1);
  });

  it('shows why the server refused a delete', async () => {
    await open({
      'DELETE /api/v1/admin/users/2': serverError(409, 'alice owns running schedules'),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Delete alice' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('alice owns running schedules')).toBeTruthy();
    expect(within(screen.getByRole('table')).getByText('alice')).toBeTruthy();
  });

  it('does not let you delete your own account', async () => {
    await open();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Delete root' }).disabled).toBe(
      true
    );
  });

  it('says the list failed to load instead of claiming there are no users', async () => {
    let reply: ApiRoutes[string] = serverError(500, 'database is locked');
    renderWithApi(<Users />, { 'GET /api/v1/admin/users': () => reply as never });

    expect(await screen.findByText('database is locked')).toBeTruthy();
    expect(screen.queryByText('No users found')).toBeNull();

    reply = listing(user(2, 'alice'));
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByText('alice')).toBeTruthy();
  });
});
