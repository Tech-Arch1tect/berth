import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderWithApi, serverError, type ApiRoutes } from '../../../shared/testing/renderWithApi';
import Sessions from './Index';

const LIST = 'GET /api/v1/sessions';

const session = {
  id: 1,
  user_id: 1,
  browser: 'Firefox 140',
  os: 'Linux',
  device: 'Desktop',
  device_type: 'Desktop',
  type: 'jwt',
  ip_address: '10.0.0.5',
  location: 'Unknown location',
  current: true,
  bot: false,
  mobile: false,
  tablet: false,
  desktop: true,
  token: '',
  user_agent: '',
  created_at: '2026-12-01T10:00:00Z',
  last_used: '2026-12-02T10:00:00Z',
  expires_at: '2027-12-01T10:00:00Z',
};
const phone = {
  ...session,
  id: 2,
  browser: 'Safari 19',
  os: 'iOS',
  device_type: 'Mobile',
  ip_address: '10.0.0.9',
  location: 'Leeds',
  current: false,
  mobile: true,
};

const listing = (...sessions: (typeof session)[]) => ({
  body: { success: true, data: { sessions } },
});

const open = async (routes: ApiRoutes = {}) => {
  const page = renderWithApi(<Sessions />, { [LIST]: listing(session, phone), ...routes });
  await screen.findByText('Firefox 140');
  return page;
};

const confirm = () => {
  const dialog = screen.getByRole('dialog');
  const button = [...dialog.querySelectorAll('button')].find((candidate) =>
    /^(Confirm|Revoke)/.test(candidate.textContent ?? '')
  );
  fireEvent.click(button!);
};
const revokePhone = () => {
  fireEvent.click(screen.getByRole('button', { name: /^Revoke(?! All)/ }));
  confirm();
};
const revokeOthers = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Revoke All Others' }));
  confirm();
};

afterEach(cleanup);

describe('Sessions', () => {
  it('shows each session and never offers to revoke the current one', async () => {
    await open();
    expect(screen.getByText('Current Session')).toBeTruthy();
    expect(screen.getByText('10.0.0.9')).toBeTruthy();
    expect(screen.getByText(/Leeds/)).toBeTruthy();
    expect(screen.queryByText(/Unknown location/)).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Revoke(?! All)/ })).toHaveLength(1);
  });

  it('offers no bulk revoke when this is the only session', async () => {
    await open({ [LIST]: listing(session) });
    expect(screen.queryByRole('button', { name: 'Revoke All Others' })).toBeNull();
  });

  it('revokes one session after a confirmation that names it', async () => {
    const page = await open({ 'POST /api/v1/sessions/revoke': {} });
    fireEvent.click(screen.getByRole('button', { name: /^Revoke(?! All)/ }));
    expect(screen.getByText(/Safari 19 on iOS \(10\.0\.0\.9\)/)).toBeTruthy();
    expect(page.sent('POST')).toHaveLength(0);
    confirm();
    await waitFor(() => expect(page.sent('POST')).toHaveLength(1));
    expect(page.sent('POST')[0].body).toEqual({ session_id: 2 });
    await waitFor(() => expect(page.sent('GET')).toHaveLength(2));
  });

  it('revokes all others after confirmation', async () => {
    const page = await open({ 'POST /api/v1/sessions/revoke-all-others': {} });
    revokeOthers();
    await waitFor(() => expect(page.sent('POST')).toHaveLength(1));
    expect(page.sent('POST')[0].url).toBe('/api/v1/sessions/revoke-all-others');
  });

  it('shows why one revoke was refused', async () => {
    await open({ 'POST /api/v1/sessions/revoke': serverError(404, 'session not found') });
    revokePhone();
    expect(await screen.findByText('session not found')).toBeTruthy();
  });

  it('shows why the bulk revoke was refused', async () => {
    await open({
      'POST /api/v1/sessions/revoke-all-others': serverError(500, 'database is locked'),
    });
    revokeOthers();
    expect(await screen.findByText('database is locked')).toBeTruthy();
  });

  it('says the list failed to load', async () => {
    renderWithApi(<Sessions />, { [LIST]: serverError(500, 'database is locked') });
    expect(await screen.findByText('database is locked')).toBeTruthy();
    expect(screen.queryByText('No active sessions found')).toBeNull();
  });
});
