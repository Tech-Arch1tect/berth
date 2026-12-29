import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithApi, serverError } from '../../../shared/testing/renderWithApi';
import Profile from './Profile';
import TOTPSetup from './TOTPSetup';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock('../../../shared/auth/auth-context', () => ({
  useAuth: () => ({
    user: { username: 'alice', email: 'alice@example.com', created_at: '2026-01-02T00:00:00Z' },
  }),
}));

const STATUS = 'GET /api/v1/totp/status';
const DISABLE = 'POST /api/v1/totp/disable';
const SETUP = 'GET /api/v1/totp/setup';
const ENABLE = 'POST /api/v1/totp/enable';
const done = { body: { success: true, data: { message: 'done' } } };
const status = (enabled: boolean) => ({ body: { success: true, data: { enabled } } });
const setup = {
  body: { success: true, data: { secret: 'SECRETKEY', qr_code_uri: 'otpauth://x' } },
};

const type = (selector: string, value: string) =>
  fireEvent.change(document.querySelector(selector)!, { target: { value } });
const submit = () => fireEvent.submit(document.querySelector('form')!);

beforeEach(() => navigate.mockReset());
afterEach(cleanup);

describe('profile', () => {
  it('shows the account and offers to enable two-factor when it is off', async () => {
    renderWithApi(<Profile />, { [STATUS]: status(false) });
    const enable = await screen.findByRole('link', { name: 'Enable 2FA' });
    expect(enable.getAttribute('href')).toBe('/auth/totp/setup');
    expect(screen.getByText('alice@example.com')).toBeTruthy();
    expect(screen.getAllByText('2 January 2026')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Disable 2FA' })).toBeNull();
  });

  it('does not claim two-factor is off when its status cannot load', async () => {
    renderWithApi(<Profile />, { [STATUS]: serverError(500, 'Two-factor status is unavailable') });
    expect(await screen.findByText('Two-factor status is unavailable')).toBeTruthy();
    expect(screen.queryByText(/disabled/i)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Enable 2FA' })).toBeNull();
    expect(screen.getByText('alice@example.com')).toBeTruthy();
  });

  const openDisable = async () =>
    fireEvent.click(await screen.findByRole('button', { name: 'Disable 2FA' }));
  const fillDisable = () => {
    type('[role="dialog"] input[type="password"]', 'secret-password');
    type('[role="dialog"] input[type="text"]', '123456');
    submit();
  };

  it('disables two-factor with the password and a code', async () => {
    let enabled = true;
    const { sent } = renderWithApi(<Profile />, {
      [STATUS]: () => status(enabled),
      [DISABLE]: () => {
        enabled = false;
        return done;
      },
    });
    await openDisable();
    fillDisable();
    expect(await screen.findByRole('link', { name: 'Enable 2FA' })).toBeTruthy();
    expect(sent('POST')[0].body).toEqual({ password: 'secret-password', code: '123456' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows why disabling was refused and keeps the dialog open', async () => {
    renderWithApi(<Profile />, {
      [STATUS]: status(true),
      [DISABLE]: serverError(401, 'Invalid password'),
    });
    await openDisable();
    fillDisable();
    expect(await screen.findByText('Invalid password')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('two-factor setup', () => {
  it('shows the secret, sends the code and returns to the profile', async () => {
    const { sent } = renderWithApi(<TOTPSetup />, { [SETUP]: setup, [ENABLE]: done });
    expect(await screen.findByText('SECRETKEY')).toBeTruthy();
    type('form input', '123456');
    submit();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: '/profile' }));
    expect(sent('POST')[0].body).toEqual({ code: '123456' });
  });

  it('shows why a code was refused', async () => {
    renderWithApi(<TOTPSetup />, {
      [SETUP]: setup,
      [ENABLE]: serverError(400, 'Invalid TOTP code. Please try again.'),
    });
    await screen.findByText('SECRETKEY');
    type('form input', '000000');
    submit();
    expect(await screen.findByText('Invalid TOTP code. Please try again.')).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows why setup could not load', async () => {
    renderWithApi(<TOTPSetup />, {
      [SETUP]: serverError(409, 'TOTP is already enabled for your account'),
    });
    expect(await screen.findByText('TOTP is already enabled for your account')).toBeTruthy();
  });
});
