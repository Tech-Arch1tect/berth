import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithApi, serverError, type ApiRoutes } from '../../../shared/testing/renderWithApi';
import APIKeys from './Index';

const navigate = vi.fn();
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));

const LIST = 'GET /api/v1/api-keys';
const CREATE = 'POST /api/v1/api-keys';

const apiKey = {
  id: 3,
  name: 'ci runner',
  key_prefix: 'brth_ab12',
  is_active: true,
  scope_count: 2,
  last_used_at: null,
  expires_at: null,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};
const listing = { body: { success: true, data: [apiKey] } };
const created = {
  body: {
    success: true,
    data: { plain_key: 'brth_plainsecret', api_key: { ...apiKey, id: 8, name: 'laptop' } },
  },
};
const grantable = {
  body: {
    success: true,
    data: {
      permissions: [
        { id: 1, name: 'stacks.read', resource: 'stacks', action: 'read', description: '' },
        { id: 2, name: 'files.read', resource: 'files', action: 'read', description: '' },
      ],
      all_servers: ['stacks.read', 'files.read'],
      servers: [{ server_id: 4, server_name: 'edge', permissions: ['stacks.read', 'files.read'] }],
    },
  },
};

const open = async (routes: ApiRoutes = {}) => {
  const page = renderWithApi(<APIKeys />, { [LIST]: listing, ...routes });
  await screen.findByText('ci runner');
  return page;
};

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const submitForm = () => fireEvent.submit(document.querySelector('form')!);
const startCreate = (name = 'laptop') => {
  click('Create API Key');
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: name } });
};

const submitWithPreset = async () => {
  startCreate();
  const preset = screen.getByLabelText<HTMLSelectElement>('Permissions');
  fireEvent.change(preset, { target: { value: preset.options[1].value } });
  await waitFor(() => {
    submitForm();
    expect(screen.queryByText(/still loading/)).toBeNull();
  });
};

afterEach(() => {
  cleanup();
  navigate.mockReset();
});

describe('API keys', () => {
  it('lists a key by name, prefix, state and use', async () => {
    await open();
    expect(screen.getByText('brth_ab12...')).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getAllByText(/never/i).length).toBeGreaterThan(0);
  });

  it('opens the scopes of the chosen key', async () => {
    await open();
    click(/Manage Scopes/);
    expect(navigate).toHaveBeenCalledWith({
      to: '/api-keys/$keyid/scopes',
      params: { keyid: '3' },
    });
  });

  it('creates a plain key without asking for permissions, and shows it once', async () => {
    const page = await open({ [CREATE]: created });

    startCreate();
    fireEvent.change(screen.getByLabelText('Expires At (Optional)'), {
      target: { value: '2027-01-31T12:00' },
    });
    submitForm();

    expect(await screen.findByDisplayValue('brth_plainsecret')).toBeTruthy();
    expect(page.sent('POST')[0].body).toEqual({
      name: 'laptop',
      expires_at: new Date('2027-01-31T12:00').toISOString(),
    });
    expect(page.sent('PUT')).toHaveLength(0);
    expect(page.requests.some((request) => request.url.includes('grantable'))).toBe(false);

    click('Done');
    expect(screen.queryByDisplayValue('brth_plainsecret')).toBeNull();
  });

  it('applies a preset after the key exists, then refreshes its scope count', async () => {
    const page = await open({
      [CREATE]: created,
      'GET /api/v1/api-keys/grantable-permissions': grantable,
      'PUT /api/v1/api-keys/8/scopes': { body: { success: true, data: [{ id: 1 }, { id: 2 }] } },
    });

    await submitWithPreset();

    expect(await screen.findByText(/Permissions applied: the key has 2 scopes/)).toBeTruthy();
    const put = page.requests.findIndex((request) => request.method === 'PUT');
    await waitFor(() =>
      expect(
        page.requests.slice(put).filter((request) => request.url === '/api/v1/api-keys')
      ).toHaveLength(1)
    );
  });

  it('says so when the key exists but its permissions were refused', async () => {
    await open({
      [CREATE]: created,
      'GET /api/v1/api-keys/grantable-permissions': grantable,
      'PUT /api/v1/api-keys/8/scopes': serverError(403, 'scope exceeds your permissions'),
    });

    await submitWithPreset();

    expect(await screen.findByText(/scope exceeds your permissions/)).toBeTruthy();
    expect(screen.getByDisplayValue('brth_plainsecret')).toBeTruthy();
  });

  it('shows why a key was refused, beside the field it names', async () => {
    await open({
      [CREATE]: serverError(400, 'validation failed', { name: 'name is already used' }),
    });
    startCreate('ci runner');
    submitForm();
    expect(await screen.findByText('validation failed')).toBeTruthy();
    expect(screen.getByText('name is already used')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('ci runner');
  });

  it('revokes only after confirmation', async () => {
    const page = await open({ 'DELETE /api/v1/api-keys/3': {} });
    click(/^Revoke/);
    expect(page.sent('DELETE')).toHaveLength(0);
    const buttons = screen.getAllByRole('button', { name: 'Revoke' });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(page.sent('DELETE')).toHaveLength(1));
  });

  it('shows why a revoke was refused', async () => {
    await open({ 'DELETE /api/v1/api-keys/3': serverError(500, 'database is locked') });
    click(/^Revoke/);
    const buttons = screen.getAllByRole('button', { name: 'Revoke' });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(await screen.findByText('database is locked')).toBeTruthy();
  });

  it('says the list failed to load', async () => {
    renderWithApi(<APIKeys />, { [LIST]: serverError(500, 'database is locked') });
    expect(await screen.findByText('database is locked')).toBeTruthy();
    expect(screen.queryByText('No API keys')).toBeNull();
  });
});
