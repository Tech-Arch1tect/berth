import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SecretsPanel } from './SecretsPanel';

const setSecret = vi.fn();
const generateSecret = vi.fn();
const deleteSecret = vi.fn();

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('../../../api/generated/secrets/secrets', () => ({
  getGetApiV1ServersServeridStacksStacknameSecretsQueryKey: () => ['secrets'],
  useGetApiV1ServersServeridStacksStacknameSecrets: () => ({
    isLoading: false,
    isError: false,
    data: {
      data: {
        secrets: [
          {
            name: 'db_password',
            updated_at: '2026-11-30T20:00:00Z',
            path: '/var/lib/berth/secrets/zabbix/db_password',
          },
        ],
      },
    },
  }),
  usePutApiV1ServersServeridStacksStacknameSecretsName: () => ({
    mutateAsync: setSecret,
    isPending: false,
  }),
  usePostApiV1ServersServeridStacksStacknameSecretsNameGenerate: () => ({
    mutateAsync: generateSecret,
    isPending: false,
  }),
  useDeleteApiV1ServersServeridStacksStacknameSecretsName: () => ({
    mutateAsync: deleteSecret,
    isPending: false,
  }),
}));

beforeEach(() => {
  setSecret.mockReset().mockResolvedValue(undefined);
  generateSecret.mockReset().mockResolvedValue(undefined);
  deleteSecret.mockReset().mockResolvedValue(undefined);
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(cleanup);

const renderPanel = () => render(<SecretsPanel serverid={1} stackname="zabbix" />);

describe('SecretsPanel', () => {
  it('lists names and paths but never a value', () => {
    renderPanel();
    expect(screen.getAllByText('db_password').length).toBeGreaterThan(0);
    expect(screen.getAllByText('/var/lib/berth/secrets/zabbix/db_password').length).toBeGreaterThan(
      0
    );
  });

  it('adds a secret with a generated value by default', async () => {
    renderPanel();
    fireEvent.click(screen.getByText('Add Secret'));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'api_token' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() =>
      expect(generateSecret).toHaveBeenCalledWith({
        serverid: 1,
        stackname: 'zabbix',
        name: 'api_token',
        data: {
          length: 32,
          lowercase: true,
          uppercase: true,
          digits: true,
          symbols: false,
          exclude_ambiguous: false,
        },
      })
    );
    expect(setSecret).not.toHaveBeenCalled();
  });

  it('regenerates with the chosen settings and blocks settings with no character set', async () => {
    renderPanel();
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Generate a new value for db_password' })[0]
    );
    expect(screen.getByText(/The current value is lost/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Length'), { target: { value: '12' } });
    fireEvent.click(screen.getByLabelText('Symbols (!#%&*+-=?@^_~)'));
    for (const label of ['Lowercase letters (a-z)', 'Uppercase letters (A-Z)', 'Digits (0-9)']) {
      fireEvent.click(screen.getByLabelText(label));
    }
    const generate = screen.getByRole('button', { name: 'Generate' }) as HTMLButtonElement;
    expect(generate.disabled).toBe(false);
    fireEvent.click(screen.getByLabelText('Symbols (!#%&*+-=?@^_~)'));
    expect(generate.disabled).toBe(true);
    expect(screen.getByText(/Choose at least one of/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Length'), { target: { value: '3' } });
    fireEvent.click(screen.getByLabelText('Digits (0-9)'));
    expect(generate.disabled).toBe(true);
    expect(screen.getByText('Length must be between 4 and 256')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Length'), { target: { value: '12' } });
    fireEvent.click(generate);
    await waitFor(() =>
      expect(generateSecret).toHaveBeenCalledWith({
        serverid: 1,
        stackname: 'zabbix',
        name: 'db_password',
        data: {
          length: 12,
          lowercase: false,
          uppercase: false,
          digits: true,
          symbols: false,
          exclude_ambiguous: false,
        },
      })
    );
  });

  it('sets an entered value and refuses an invalid name without calling the server', async () => {
    renderPanel();
    fireEvent.click(screen.getByText('Add Secret'));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '.hidden' } });
    fireEvent.click(screen.getByText('Save'));
    expect(await screen.findByText(/not starting with a dot/)).toBeTruthy();
    expect(generateSecret).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'smtp_password' } });
    fireEvent.click(screen.getByLabelText('Enter a value'));
    fireEvent.change(screen.getByLabelText('Secret value'), { target: { value: 'hunter2' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() =>
      expect(setSecret).toHaveBeenCalledWith({
        serverid: 1,
        stackname: 'zabbix',
        name: 'smtp_password',
        data: { value: 'hunter2' },
      })
    );
  });

  it('deletes only after a named confirmation', async () => {
    renderPanel();
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete db_password' })[0]);
    expect(screen.getByText(/Delete the secret "db_password"/)).toBeTruthy();
    expect(deleteSecret).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(deleteSecret).toHaveBeenCalledWith({
        serverid: 1,
        stackname: 'zabbix',
        name: 'db_password',
      })
    );
  });
});
