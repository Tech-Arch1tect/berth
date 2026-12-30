import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, setAccessTokenForTests } from '../../../shared/auth/auth-context';
import { renderWithApi, serverError, type ApiRoutes } from '../../../shared/testing/renderWithApi';
import Login from './Login';
import TOTPVerify from './TOTPVerify';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

const LOGIN = 'POST /api/v1/auth/login';
const REFRESH = 'POST /api/v1/auth/refresh';
const VERIFY = 'POST /api/v1/auth/totp/verify';
const RESEND = 'POST /api/v1/auth/resend-verification';

const user = { id: 1, username: 'alice', email: 'alice@example.com', created_at: '2026-01-01' };
const signedIn = { body: { success: true, data: { access_token: 'access', user } } };
const codeNeeded = {
  body: { success: true, data: { totp_required: true, temporary_token: 'pending' } },
};

const render = (routes: ApiRoutes) =>
  renderWithApi(
    <AuthProvider onAuthFailed={vi.fn()}>
      <Login />
      <TOTPVerify />
    </AuthProvider>,
    {
      [REFRESH]: serverError(401, 'Refresh token is required'),
      'GET /api/v1/profile': { body: { success: true, data: user } },
      ...routes,
    }
  );

const field = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
const type = (name: string, value: string) => fireEvent.change(field(name)!, { target: { value } });
const submit = (name: string) => fireEvent.submit(field(name)!.closest('form')!);
const signIn = () => {
  type('username', 'alice');
  type('password', 'secret-password');
  submit('password');
};

beforeEach(() => {
  navigate.mockReset();
  setAccessTokenForTests(null);
});
afterEach(cleanup);

describe('sign-in', () => {
  it('sends the credentials and opens the dashboard', async () => {
    const { requests } = render({ [LOGIN]: signedIn });
    signIn();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: '/' }));
    expect(requests.find((request) => request.url.endsWith('/login'))?.body).toEqual({
      username: 'alice',
      password: 'secret-password',
    });
  });

  it('shows why sign-in was refused and offers no resend', async () => {
    render({ [LOGIN]: serverError(401, 'Invalid username or password') });
    signIn();
    expect((await screen.findByRole('alert')).textContent).toBe('Invalid username or password');
    expect(field('email')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    ['nothing answers', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a proxy answers for it', () => ({ status: 502, body: 'Bad Gateway' })],
  ])('does not blame the password when %s', async (_, answer) => {
    render({ [LOGIN]: answer });
    signIn();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The server could not be reached. Please try again.'
    );
    expect(field('password')!.value).toBe('secret-password');
  });
  it('offers a new verification email when the address is not verified', async () => {
    const { requests } = render({
      [LOGIN]: {
        status: 403,
        body: {
          success: false,
          error: { code: 'email_not_verified', message: 'Please verify your email' },
        },
      },
      [RESEND]: { body: { success: true, data: { message: 'sent' } } },
    });
    expect(field('email')).toBeNull();
    signIn();
    await waitFor(() => expect(field('email')).not.toBeNull());
    expect(field('email')!.closest('form')).not.toBe(field('username')!.closest('form'));
    type('email', 'alice@example.com');
    submit('email');
    expect((await screen.findByRole('status')).textContent).toMatch(/if that account exists/i);
    expect(requests.slice(-1)[0].body).toEqual({ email: 'alice@example.com' });
  });
});

describe('two-factor code', () => {
  const askForCode = async () => {
    signIn();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: '/auth/totp/verify' }));
    await waitFor(() => expect(field('code')).not.toBeNull());
  };

  it('completes the sign-in', async () => {
    const { requests } = render({ [LOGIN]: codeNeeded, [VERIFY]: signedIn });
    await askForCode();
    type('code', '123456');
    submit('code');
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: '/' }));
    expect(requests.find((request) => request.url.endsWith('/verify'))?.body).toEqual({
      code: '123456',
    });
  });

  it('shows why a code was refused and sends it once', async () => {
    const { requests } = render({
      [LOGIN]: codeNeeded,
      [VERIFY]: serverError(401, 'Invalid TOTP code'),
    });
    await askForCode();
    const before = requests.length;
    type('code', '000000');
    submit('code');
    await waitFor(() => expect(screen.getAllByText('Invalid TOTP code')).toHaveLength(1));
    expect(requests.slice(before).map((request) => request.url)).toEqual([
      '/api/v1/auth/totp/verify',
    ]);
  });

  it('points back to sign-in when no sign-in is waiting', async () => {
    render({});
    expect(await screen.findByRole('link', { name: 'Back to sign in' })).toBeTruthy();
    expect(field('code')).toBeNull();
  });
});
