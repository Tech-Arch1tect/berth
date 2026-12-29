import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithApi, serverError, type ApiRoutes } from '../../../shared/testing/renderWithApi';
import Registries from './Registries';

vi.mock('@tanstack/react-router', () => ({
  useParams: () => ({ serverid: '4' }),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock('../../../shared/layout/ServerNavigation', () => ({ ServerNavigation: () => null }));

const SERVER = 'GET /api/v1/servers/4';
const BASE = '/api/v1/servers/4/registries';

const credential = {
  id: 9,
  server_id: 4,
  stack_pattern: 'shop-*',
  registry_url: 'ghcr.io',
  image_pattern: 'ghcr.io/acme/*',
  username: 'deployer',
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const open = async (routes: ApiRoutes = {}) => {
  const page = renderWithApi(<Registries />, {
    [SERVER]: { body: { success: true, data: { server: { id: 4, name: 'edge' } } } },
    [`GET ${BASE}`]: { body: { success: true, data: { credentials: [credential] } } },
    ...routes,
  });
  await screen.findByText('ghcr.io');
  return page;
};

const field = (label: RegExp) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: RegExp, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const submitForm = () => fireEvent.submit(document.querySelector('form')!);

afterEach(cleanup);

describe('Registries', () => {
  it('lists a credential with its patterns and user', async () => {
    await open();
    expect(screen.getByText('shop-*')).toBeTruthy();
    expect(screen.getByText('ghcr.io/acme/*')).toBeTruthy();
    expect(screen.getByText('deployer', { exact: false })).toBeTruthy();
  });

  it('adds a credential for every stack by default and refreshes the list', async () => {
    const page = await open({ [`POST ${BASE}`]: {} });

    click(/^Add credential$/i);
    expect(field(/Stack Pattern/).value).toBe('*');
    type(/Registry URL/, 'docker.io');
    type(/Username/, 'bot');
    type(/Password/, 'hunter2');
    submitForm();

    await waitFor(() => expect(screen.queryByLabelText(/Registry URL/)).toBeNull());
    expect(page.sent('POST')[0].body).toEqual({
      stack_pattern: '*',
      registry_url: 'docker.io',
      image_pattern: '',
      username: 'bot',
      password: 'hunter2',
    });
    const lists = () => page.sent('GET').filter((request) => request.url === BASE);
    await waitFor(() => expect(lists()).toHaveLength(2));
  });

  it('prefills an edit without the password, which may stay blank', async () => {
    const page = await open({ [`PUT ${BASE}/9`]: {} });

    click('Edit credential for ghcr.io');
    expect(field(/Image Pattern/).value).toBe('ghcr.io/acme/*');
    expect(field(/Password/).value).toBe('');
    expect(field(/Password/).required).toBe(false);
    type(/Username/, 'releaser');
    submitForm();

    await waitFor(() => expect(page.sent('PUT')).toHaveLength(1));
    expect(page.sent('PUT')[0].body).toEqual({
      stack_pattern: 'shop-*',
      registry_url: 'ghcr.io',
      image_pattern: 'ghcr.io/acme/*',
      username: 'releaser',
      password: '',
    });
    await waitFor(() => expect(screen.queryByLabelText(/Registry URL/)).toBeNull());
  });

  it('deletes only after confirmation', async () => {
    const page = await open({ [`DELETE ${BASE}/9`]: {} });
    click('Delete credential for ghcr.io');
    expect(page.sent('DELETE')).toHaveLength(0);
    click('Delete');
    await waitFor(() => expect(page.sent('DELETE')).toHaveLength(1));
  });

  it('refreshes on request', async () => {
    const page = await open();
    const lists = () => page.sent('GET').filter((request) => request.url === BASE);
    expect(lists()).toHaveLength(1);
    click(/^Refresh/);
    await waitFor(() => expect(lists()).toHaveLength(2));
  });

  it('shows why the server refused a save and keeps the form', async () => {
    await open({ [`POST ${BASE}`]: serverError(409, 'a credential for this pattern exists') });
    click(/^Add credential$/i);
    type(/Registry URL/, 'ghcr.io');
    submitForm();
    expect(await screen.findByText('a credential for this pattern exists')).toBeTruthy();
    expect(field(/Registry URL/).value).toBe('ghcr.io');
  });

  it('still manages credentials when the server details fail to load', async () => {
    await open({ [SERVER]: serverError(500, 'server lookup failed') });
    expect(screen.getByRole('button', { name: 'Edit credential for ghcr.io' })).toBeTruthy();
  });

  it('says the list failed to load', async () => {
    renderWithApi(<Registries />, {
      [SERVER]: { body: { success: true, data: { server: { id: 4, name: 'edge' } } } },
      [`GET ${BASE}`]: serverError(500, 'database is locked'),
    });
    expect(await screen.findByText('database is locked')).toBeTruthy();
    expect(screen.queryByText('No credentials configured')).toBeNull();
  });
});
