import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../../api/client';
import { renderWithApi, serverError, type ApiReply } from '../testing/renderWithApi';
import { AuthProvider, getAccessToken, setAccessTokenForTests, useAuth } from './auth-context';

const ok = (data: unknown): ApiReply => ({ body: { success: true, data } });
const missingCookie: ApiReply = {
  status: 400,
  body: {
    success: false,
    error: { code: 'missing_refresh_token', message: 'Refresh token is required' },
  },
};

const Who = () => {
  const { user, isLoading } = useAuth();
  return <p>{isLoading ? 'loading' : (user?.username ?? 'nobody')}</p>;
};

const render = (first: ApiReply, later: () => ApiReply = () => first) => {
  const onAuthFailed = vi.fn();
  let refreshes = 0;
  renderWithApi(
    <AuthProvider onAuthFailed={onAuthFailed}>
      <Who />
    </AuthProvider>,
    {
      'POST /api/v1/auth/refresh': () => (refreshes++ === 0 ? first : later()),
      'GET /api/v1/profile': ok({ id: 1, username: 'alice', email: 'alice@example.com' }),
      'GET /api/v1/servers': serverError(401, 'Token expired'),
    }
  );
  return onAuthFailed;
};

beforeEach(() => setAccessTokenForTests(null));
afterEach(cleanup);

describe('a refused token refresh', () => {
  it.each([
    ['the session was revoked or expired', serverError(401, 'Invalid refresh token')],
    ['the session cookie is gone', missingCookie],
  ])('signs the user out when %s', async (_, refusal) => {
    const onAuthFailed = render(ok({ access_token: 'access' }), () => refusal);
    await screen.findByText('alice');
    await expect(apiClient('/api/v1/servers')).rejects.toThrow();
    await screen.findByText('nobody');
    expect(onAuthFailed).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
  });

  it.each([
    ['the server has a fault', () => serverError(500, 'Failed to refresh token')],
    ['the server is limiting requests', () => serverError(429, 'Too many requests')],
    [
      'the network is down',
      () => {
        throw new TypeError('Failed to fetch');
      },
    ],
  ])('keeps the user signed in when %s', async (_, failure) => {
    const onAuthFailed = render(ok({ access_token: 'access' }), failure);
    await screen.findByText('alice');
    await expect(apiClient('/api/v1/servers')).rejects.toThrow();
    expect(onAuthFailed).not.toHaveBeenCalled();
    expect(screen.getByText('alice')).toBeTruthy();
    expect(getAccessToken()).toBe('access');
  });

  it('does not redirect a visitor who was never signed in', async () => {
    const onAuthFailed = render(missingCookie);
    await waitFor(() => expect(screen.getByText('nobody')).toBeTruthy());
    await expect(apiClient('/api/v1/servers')).rejects.toThrow();
    expect(onAuthFailed).not.toHaveBeenCalled();
  });
});
