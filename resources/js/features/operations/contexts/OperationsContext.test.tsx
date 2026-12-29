import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithApi } from '../../../shared/testing/renderWithApi';
import { OperationsProvider } from './OperationsContext';

const { auth } = vi.hoisted(() => ({ auth: { isAuthenticated: false } }));
vi.mock('../../../shared/auth/auth-context', () => ({ useAuth: () => auth }));

const render = (isAuthenticated: boolean) => {
  auth.isAuthenticated = isAuthenticated;
  return renderWithApi(
    <OperationsProvider>
      <p>page</p>
    </OperationsProvider>,
    { 'GET /api/v1/running-operations': { body: { success: true, data: { operations: [] } } } }
  );
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('running operations', () => {
  it('are loaded for a signed-in user', async () => {
    const { requests } = render(true);
    await waitFor(() => expect(requests).toHaveLength(1));
  });

  it('are not requested while nobody is signed in', async () => {
    vi.useFakeTimers();
    const { requests } = render(false);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(requests).toHaveLength(0);
  });
});
