import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  renderWithApi,
  serverError,
  type ApiRoutes,
} from '../../../../shared/testing/renderWithApi';
import Monitoring from './Monitoring';

const LIST = 'GET /api/v1/admin/monitoring-tokens';

const token = {
  id: 4,
  name: 'uptime kuma',
  token_prefix: 'brthmon_AbCdEfGh',
  created_at: '2026-12-01T10:00:00Z',
  created_by: 'test',
  last_used_at: null,
};

const listing = (enabled = true) => ({
  body: { success: true, data: { enabled, tokens: [token] } },
});

const open = async (routes: ApiRoutes = {}) => {
  const page = renderWithApi(<Monitoring />, { [LIST]: listing(), ...routes });
  await screen.findByText('uptime kuma');
  return page;
};

const createToken = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Create Token' }));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'grafana' } });
  fireEvent.submit(document.querySelector('form')!);
};

afterEach(cleanup);

describe('Monitoring', () => {
  it('explains the host setting and offers no token creation while disabled', async () => {
    await open({ [LIST]: listing(false) });
    expect(screen.getByText(/disabled by the server configuration/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create Token' })).toBeNull();
  });

  it('shows a new token once in an example request and refreshes the list', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const page = await open({
      'POST /api/v1/admin/monitoring-tokens': {
        body: {
          success: true,
          data: { value: 'brthmon_secretvalue', token: { ...token, id: 9, name: 'grafana' } },
        },
      },
    });
    expect(screen.queryByText(/disabled by the server configuration/)).toBeNull();

    createToken();

    const request = await screen.findByLabelText<HTMLTextAreaElement>('Example request');
    expect(request.value).toBe(
      `curl -H "Authorization: Bearer brthmon_secretvalue" ${window.location.origin}/api/v1/monitoring`
    );
    expect(page.sent('POST')[0].body).toEqual({ name: 'grafana' });
    await waitFor(() => expect(page.sent('GET')).toHaveLength(2));

    fireEvent.click(screen.getByRole('button', { name: 'Copy example request to clipboard' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(request.value);

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByLabelText('Example request')).toBeNull();
    expect(document.body.textContent).not.toContain('brthmon_secretvalue');
  });

  it('keeps an uncopied token on screen when Escape is pressed', async () => {
    await open({
      'POST /api/v1/admin/monitoring-tokens': {
        body: { success: true, data: { value: 'brthmon_secretvalue', token } },
      },
    });
    createToken();
    await screen.findByLabelText('Example request');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.getByLabelText('Example request')).toBeTruthy();
  });

  it('revokes the chosen token after confirmation', async () => {
    const page = await open({ 'DELETE /api/v1/admin/monitoring-tokens/4': {} });
    fireEvent.click(screen.getByRole('button', { name: 'Revoke uptime kuma' }));
    expect(page.sent('DELETE')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    await waitFor(() => expect(page.sent('DELETE')).toHaveLength(1));
  });

  it('shows why a token was refused', async () => {
    await open({
      'POST /api/v1/admin/monitoring-tokens': serverError(409, 'a token with this name exists'),
    });
    createToken();
    expect(await screen.findByText('a token with this name exists')).toBeTruthy();
  });

  it('says the list failed to load, not that monitoring is disabled', async () => {
    renderWithApi(<Monitoring />, { [LIST]: serverError(500, 'database is locked') });
    expect(await screen.findByText('database is locked')).toBeTruthy();
    expect(screen.queryByText(/disabled by the server configuration/)).toBeNull();
  });
});
