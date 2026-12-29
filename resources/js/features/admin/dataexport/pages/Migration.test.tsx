import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  renderWithApi,
  serverError,
  type ApiRoutes,
} from '../../../../shared/testing/renderWithApi';
import Migration from './Migration';

const { logout } = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock('../../../../shared/auth/auth-context', () => ({ useAuth: () => ({ logout }) }));

const EXPORT = 'POST /api/v1/admin/migration/export';
const IMPORT = 'POST /api/v1/admin/migration/import';
const PASSWORD = 'a long enough password';

const imported = {
  body: {
    success: true,
    data: {
      summary: {
        users_imported: 4,
        roles_imported: 3,
        servers_imported: 2,
        permissions_imported: 9,
        totp_secrets_imported: 1,
        registry_credentials_imported: 5,
        s3_buckets_imported: 6,
        api_keys_imported: 7,
        monitoring_tokens_imported: 8,
        notification_destinations_imported: 10,
        scheduled_jobs_imported: 11,
      },
    },
  },
};

const downloads: string[] = [];

const input = (type: string) =>
  document.querySelector<HTMLInputElement>(`form input[type="${type}"]`)!;
const enterPassword = (value: string) => fireEvent.change(input('password'), { target: { value } });
const submit = () => fireEvent.submit(document.querySelector('form')!);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const openImport = (routes: ApiRoutes) => {
  const page = renderWithApi(<Migration />, routes);
  click('Import Data');
  const file = new File(['{}'], 'berth-backup.json', { type: 'application/json' });
  fireEvent.change(input('file'), { target: { files: [file] } });
  enterPassword(PASSWORD);
  submit();
  return page;
};

beforeEach(() => {
  downloads.length = 0;
  logout.mockClear();
  window.URL.createObjectURL = vi.fn().mockReturnValue('blob:backup');
  window.URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    downloads.push(this.download);
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Migration export', () => {
  it('downloads the encrypted file and forgets the password', async () => {
    const page = renderWithApi(<Migration />, { [EXPORT]: {} });

    enterPassword(PASSWORD);
    submit();

    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0]).toMatch(/^berth-backup-\d+\.json$/);
    expect(page.sent('POST')[0].body).toEqual({ password: PASSWORD });
    await waitFor(() => expect(input('password').value).toBe(''));
  });

  it('requires a password of at least 12 characters', () => {
    renderWithApi(<Migration />, {});

    expect(input('password').required).toBe(true);
    expect(input('password').minLength).toBe(12);
  });

  it('shows why the export was refused', async () => {
    renderWithApi(<Migration />, {
      [EXPORT]: serverError(422, 'Password must be at least 12 characters long'),
    });

    enterPassword(PASSWORD);
    submit();

    expect(await screen.findByText('Password must be at least 12 characters long')).toBeTruthy();
    expect(downloads).toHaveLength(0);
  });
});

describe('Migration import', () => {
  it('replaces the data only after a confirmation', async () => {
    const page = openImport({ [IMPORT]: imported });

    expect(await screen.findByRole('dialog', { name: 'Replace All Data' })).toBeTruthy();
    expect(page.sent('POST')).toHaveLength(0);
    click('Replace all data');

    await waitFor(() => expect(page.sent('POST')).toHaveLength(1));
    const body = page.sent('POST')[0].body as { password: string; backup_file: File };
    expect(body.password).toBe(PASSWORD);
    expect(body.backup_file.name).toBe('berth-backup.json');
  });

  it('shows what was imported until the user goes to sign in', async () => {
    openImport({ [IMPORT]: imported });
    click('Replace all data');

    expect(await screen.findByText('Servers: 2')).toBeTruthy();
    expect(screen.getByText('Schedules: 11')).toBeTruthy();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.getByText('Servers: 2')).toBeTruthy();
    expect(logout).not.toHaveBeenCalled();

    click('Go to sign in');
    expect(logout).toHaveBeenCalledOnce();
  });

  it('shows why the import failed and keeps the password', async () => {
    openImport({ [IMPORT]: serverError(500, 'Import failed: wrong password') });
    const confirm = screen.queryByRole('button', { name: 'Replace all data' });
    if (confirm) fireEvent.click(confirm);

    expect(await screen.findByText('Import failed: wrong password')).toBeTruthy();
    expect(input('password').value).toBe(PASSWORD);
  });

  it('labels both fields', () => {
    renderWithApi(<Migration />, {});
    expect(screen.getByLabelText('Export Password')).toBe(input('password'));
    click('Import Data');
    expect(screen.getByLabelText('Decryption Password')).toBe(input('password'));
    expect(screen.getByLabelText('Backup File')).toBe(input('file'));
  });
});
