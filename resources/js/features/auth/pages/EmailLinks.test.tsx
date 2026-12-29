import type { ComponentType } from 'react';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithApi, serverError, type ApiRoutes } from '../../../shared/testing/renderWithApi';
import PasswordReset from './PasswordReset';
import PasswordResetConfirm from './PasswordResetConfirm';
import VerifyEmail from './VerifyEmail';

const { navigate, search } = vi.hoisted(() => ({
  navigate: vi.fn(),
  search: { current: {} as { token?: string } },
}));
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
  useSearch: () => search.current,
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

const RESET = 'POST /api/v1/auth/password-reset';
const CONFIRM = 'POST /api/v1/auth/password-reset/confirm';
const VERIFY = 'POST /api/v1/auth/verify-email';
const RESEND = 'POST /api/v1/auth/resend-verification';
const done = { body: { success: true, data: { message: 'done' } } };

const open = (Page: ComponentType, routes: ApiRoutes, token?: string) => {
  search.current = token ? { token } : {};
  return renderWithApi(<Page />, routes);
};
const field = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
const type = (name: string, value: string) => fireEvent.change(field(name)!, { target: { value } });
const submit = () => fireEvent.submit(document.querySelector('form')!);
const alert = async () => (await screen.findByRole('alert')).textContent;

beforeEach(() => navigate.mockReset());
afterEach(cleanup);

describe('password reset request', () => {
  it('sends the address and never says whether the account exists', async () => {
    const { requests } = open(PasswordReset, { [RESET]: done });
    type('email', 'alice@example.com');
    submit();
    expect((await screen.findByRole('status')).textContent).toMatch(/if that account exists/i);
    expect(requests[0].body).toEqual({ email: 'alice@example.com' });
    expect(field('email')!.value).toBe('');
  });

  it('shows why the request was refused and keeps the address', async () => {
    open(PasswordReset, { [RESET]: serverError(503, 'Password reset is currently disabled') });
    type('email', 'alice@example.com');
    submit();
    expect(await alert()).toBe('Password reset is currently disabled');
    expect(field('email')!.value).toBe('alice@example.com');
  });
});

describe('new password', () => {
  const choose = (password: string, confirmation: string) => {
    type('password', password);
    type('password_confirm', confirmation);
    submit();
  };

  it('sends the token with both passwords and returns to sign-in', async () => {
    const { requests } = open(PasswordResetConfirm, { [CONFIRM]: done }, 'reset-token');
    choose('new-password', 'new-password');
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: '/auth/login' }));
    expect(requests[0].body).toEqual({
      token: 'reset-token',
      password: 'new-password',
      password_confirmation: 'new-password',
    });
  });

  it('sends nothing when the passwords differ', async () => {
    const { requests } = open(PasswordResetConfirm, { [CONFIRM]: done }, 'reset-token');
    choose('new-password', 'other-password');
    expect(await screen.findByText('Passwords do not match')).toBeTruthy();
    expect(requests).toHaveLength(0);
  });

  it('shows why the reset was refused', async () => {
    open(PasswordResetConfirm, { [CONFIRM]: serverError(400, 'This link has expired') }, 'old');
    choose('new-password', 'new-password');
    expect(await alert()).toBe('This link has expired');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('offers a new link instead of a form when the token is missing', async () => {
    open(PasswordResetConfirm, {});
    expect(field('password')).toBeNull();
    expect(await alert()).toMatch(/incomplete/i);
    expect(screen.getByRole('link', { name: 'Request a new link' }).getAttribute('href')).toBe(
      '/auth/password-reset'
    );
  });
});

describe('email verification', () => {
  it('verifies only after the button is pressed', async () => {
    const { requests } = open(VerifyEmail, { [VERIFY]: done }, 'verify-token');
    expect(requests).toHaveLength(0);
    expect(field('email')).toBeNull();
    submit();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /verify email address/i })).toBeNull()
    );
    expect(requests.map((request) => request.body)).toEqual([{ token: 'verify-token' }]);
    expect(field('email')).toBeNull();
  });

  it('offers no new link when another link would not help', async () => {
    open(
      VerifyEmail,
      { [VERIFY]: serverError(503, 'Email verification is currently disabled') },
      'token'
    );
    submit();
    expect(await alert()).toBe('Email verification is currently disabled');
    expect(field('email')).toBeNull();
  });

  it('shows why the link was refused and offers a new one', async () => {
    const expired = {
      status: 400,
      body: {
        success: false,
        error: { code: 'expired_token', message: 'This verification link has expired' },
      },
    };
    const { requests } = open(VerifyEmail, { [VERIFY]: expired, [RESEND]: done }, 'old');
    submit();
    expect(await alert()).toBe('This verification link has expired');
    type('email', 'alice@example.com');
    fireEvent.submit(field('email')!.closest('form')!);
    expect((await screen.findByRole('status')).textContent).toMatch(/if that account exists/i);
    expect(requests.slice(-1)[0].body).toEqual({ email: 'alice@example.com' });
  });

  it('offers a new link when the token is missing', async () => {
    open(VerifyEmail, {});
    expect(await alert()).toMatch(/incomplete/i);
    expect(field('email')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /verify email address/i })).toBeNull();
  });
});
