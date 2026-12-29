import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderWithApi, serverError, type ApiRoutes } from '../../../shared/testing/renderWithApi';
import { SecretsPanel } from './SecretsPanel';

const BASE = '/api/v1/servers/1/stacks/zabbix/secrets';
const LIST = `GET ${BASE}`;
const PATH = '/var/lib/berth/secrets/zabbix/db_password';

const listing = {
  body: {
    success: true,
    data: { secrets: [{ name: 'db_password', updated_at: '2026-11-30T20:00:00Z', path: PATH }] },
  },
};
const defaults = {
  length: 32,
  lowercase: true,
  uppercase: true,
  digits: true,
  symbols: false,
  exclude_ambiguous: false,
};

const open = async (routes: ApiRoutes = {}) => {
  const page = renderWithApi(<SecretsPanel serverid={1} stackname="zabbix" />, {
    [LIST]: listing,
    ...routes,
  });
  await screen.findByRole('button', { name: 'Delete db_password' });
  return page;
};

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });

afterEach(cleanup);

describe('SecretsPanel', () => {
  it('lists names and paths but never a value', async () => {
    await open();
    expect(screen.getAllByText('db_password').length).toBeGreaterThan(0);
    expect(screen.getAllByText(PATH).length).toBeGreaterThan(0);
    click('Set value of db_password');
    expect(field('New value').value).toBe('');
    expect(field('New value').type).toBe('password');
  });

  it('adds a secret with a generated value by default and refreshes the list', async () => {
    const page = await open({ [`POST ${BASE}/api_token/generate`]: {} });

    click('Add Secret');
    type('Name', 'api_token');
    click('Save');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(page.sent('POST')[0].body).toEqual(defaults);
    expect(page.sent('PUT')).toHaveLength(0);
    await waitFor(() => expect(page.sent('GET')).toHaveLength(2));
  });

  it('regenerates with the chosen settings and blocks settings that cannot work', async () => {
    const page = await open({ [`POST ${BASE}/db_password/generate`]: {} });

    click('Generate a new value for db_password');
    expect(screen.getByText(/The current value is lost/)).toBeTruthy();
    for (const label of ['Lowercase letters (a-z)', 'Uppercase letters (A-Z)', 'Digits (0-9)']) {
      fireEvent.click(field(label));
    }
    const generate = screen.getByRole<HTMLButtonElement>('button', { name: 'Generate' });
    expect(generate.disabled).toBe(true);
    expect(screen.getByText(/Choose at least one of/)).toBeTruthy();
    fireEvent.click(field('Digits (0-9)'));
    expect(generate.disabled).toBe(false);
    type('Length', '3');
    expect(generate.disabled).toBe(true);
    expect(screen.getByText('Length must be between 4 and 256')).toBeTruthy();
    type('Length', '');
    expect(generate.disabled).toBe(true);
    type('Length', '12');
    fireEvent.click(generate);

    await waitFor(() => expect(page.sent('POST')).toHaveLength(1));
    expect(page.sent('POST')[0].body).toEqual({
      ...defaults,
      length: 12,
      lowercase: false,
      uppercase: false,
    });
  });

  it('refuses an invalid name without calling the server', async () => {
    const page = await open();

    click('Add Secret');
    type('Name', '.hidden');
    click('Save');

    expect(await screen.findByText(/not starting with a dot/)).toBeTruthy();
    expect(page.sent('POST')).toHaveLength(0);
  });

  it('does not replace a stored secret through Add Secret', async () => {
    const page = await open({ [`POST ${BASE}/db_password/generate`]: {} });

    click('Add Secret');
    type('Name', 'db_password');
    click('Save');

    expect(await screen.findByText(/already exists/)).toBeTruthy();
    expect(page.sent('POST')).toHaveLength(0);
  });

  it('stores an entered value', async () => {
    const page = await open({ [`PUT ${BASE}/smtp_password`]: {} });

    click('Add Secret');
    type('Name', 'smtp_password');
    fireEvent.click(field('Enter a value'));
    type('Secret value', 'hunter2');
    click('Save');

    await waitFor(() => expect(page.sent('PUT')).toHaveLength(1));
    expect(page.sent('PUT')[0].body).toEqual({ value: 'hunter2' });
  });

  it('shows why a value was refused and keeps the dialog open', async () => {
    await open({ [`PUT ${BASE}/db_password`]: serverError(400, 'value is too large') });

    click('Set value of db_password');
    type('New value', 'x');
    click('Save');

    expect(await screen.findByText('value is too large')).toBeTruthy();
    expect(field('New value').value).toBe('x');
  });

  it('deletes only after a named confirmation, and says why it could not', async () => {
    const page = await open({
      [`DELETE ${BASE}/db_password`]: serverError(500, 'permission denied'),
    });

    click('Delete db_password');
    expect(screen.getByText(/Delete the secret "db_password"/)).toBeTruthy();
    expect(page.sent('DELETE')).toHaveLength(0);
    click('Delete');

    expect(await screen.findByText('permission denied')).toBeTruthy();
    expect(page.sent('DELETE')).toHaveLength(1);
  });

  it('gives the reason when the list cannot be loaded', async () => {
    renderWithApi(<SecretsPanel serverid={1} stackname="zabbix" />, {
      [LIST]: serverError(503, 'agent is unreachable'),
    });

    expect(await screen.findByText('agent is unreachable')).toBeTruthy();
    expect(screen.queryByText('No secrets for this stack')).toBeNull();
  });
});
