import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  AgentAuthorityStatus,
  HistoryState,
  ServerInfo,
} from '../../../../api/generated/models';
import {
  renderWithApi,
  serverError,
  type ApiRoutes,
} from '../../../../shared/testing/renderWithApi';
import Servers from './Servers';

const navigate = vi.fn();

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));

const BASE = '/api/v1/admin/servers';
const LIST = `GET ${BASE}`;
const STORAGE = `GET ${BASE}/3/backup-storage`;
const AUTHORITY = 'GET /api/v1/admin/agent-authority';
const ROTATE = 'POST /api/v1/admin/agent-authority/rotate';

const atlas: ServerInfo = {
  id: 3,
  name: 'atlas',
  description: 'main host',
  host: 'atlas.example',
  port: 9000,
  skip_ssl_verification: false,
  is_active: true,
  backups_enabled: true,
  s3_bucket_id: 7,
  agent_cert_fingerprint: 'abcdef0123456789ffff',
  agent_cert_authority_fingerprint: 'authority-1',
  agent_cert_issued_at: '2026-01-02T00:00:00Z',
  agent_cert_expires_at: '2099-01-02T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const authority: AgentAuthorityStatus = {
  exists: true,
  authority_fingerprint: 'authority-1',
  authority_expires_at: '2099-01-02T00:00:00Z',
  client_expires_at: '2099-01-02T00:00:00Z',
  agents_needing_reissue: 0,
};

const buckets = [
  { id: 7, label: 'garage', bucket_name: 'backups', endpoint: 'https://s3.example' },
  { id: 8, label: 'offsite', bucket_name: 'cold', endpoint: 'https://cold.example' },
];

const history = (record_count: number, stack_count: number): HistoryState => ({
  empty: record_count === 0,
  record_count,
  stack_count,
  unreadable_record_count: 0,
});
const ok = (data: unknown) => ({ body: { success: true, data } });
const listing = (...servers: ServerInfo[]) => ok({ servers });

const open = async (routes: ApiRoutes = {}, server = atlas) => {
  const page = renderWithApi(<Servers />, {
    [LIST]: listing(server),
    [STORAGE]: ok(history(0, 0)),
    [AUTHORITY]: ok({ authority }),
    'GET /api/v1/admin/s3-buckets': ok(buckets),
    ...routes,
  });
  await screen.findByRole('button', { name: `Edit server ${server.name}` });
  return page;
};

const field = (label: string | RegExp) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const submitForm = () => fireEvent.submit(document.querySelector('form')!);
const storage = () => screen.getByLabelText<HTMLSelectElement>('Backup storage for atlas');

afterEach(() => {
  cleanup();
  navigate.mockReset();
});

describe('Servers', () => {
  it('creates a server that verifies TLS unless told otherwise', async () => {
    const page = await open({ [`POST ${BASE}`]: {} });

    click('Add Server');
    expect(field(/^Access Token/).required).toBe(true);
    expect(screen.queryByLabelText(/^Backup encryption password/)).toBeNull();
    type('Name', 'staging');
    type('Host', '10.0.0.5');
    type('Port', '9999');
    type(/^Access Token/, 's3cret');
    submitForm();

    await waitFor(() => expect(screen.queryByLabelText('Name')).toBeNull());
    expect(page.sent('POST')[0].body).toEqual({
      name: 'staging',
      description: '',
      host: '10.0.0.5',
      port: 9999,
      skip_ssl_verification: false,
      access_token: 's3cret',
      is_active: true,
      backups_enabled: false,
      backup_password: '',
    });
    await waitFor(() => expect(page.requests.filter((r) => r.url === BASE)).toHaveLength(3));
  });

  it('asks for a backup password once backups are enabled, and warns about unverified TLS', async () => {
    await open();

    click('Add Server');
    fireEvent.click(field('Enable stack backups'));
    expect(field(/^Backup encryption password/).required).toBe(true);
    expect(screen.getByText(/Keep the old password safe/)).toBeTruthy();
    fireEvent.click(field('Skip SSL certificate verification'));
    expect(screen.getByText(/will not verify its TLS certificate/)).toBeTruthy();
  });

  it('prefills an edit without the stored secrets and keeps the assigned bucket', async () => {
    const page = await open({ [`PUT ${BASE}/3`]: {} });

    click('Edit server atlas');
    expect(field(/^Access Token/).value).toBe('');
    expect(field(/^Access Token/).required).toBe(false);
    expect(field(/^Backup encryption password/).required).toBe(false);
    type('Description', 'renamed');
    submitForm();

    await waitFor(() => expect(page.sent('PUT')).toHaveLength(1));
    expect(page.sent('PUT')[0].body).toEqual({
      name: 'atlas',
      description: 'renamed',
      host: 'atlas.example',
      port: 9000,
      skip_ssl_verification: false,
      access_token: '',
      is_active: true,
      backups_enabled: true,
      backup_password: '',
      s3_bucket_id: 7,
    });
  });

  it('shows why a save was refused and keeps what was typed', async () => {
    await open({ [`PUT ${BASE}/3`]: serverError(409, 'server name already exists') });

    click('Edit server atlas');
    type('Name', 'borealis');
    submitForm();

    expect(await screen.findByText('server name already exists')).toBeTruthy();
    expect(field('Name').value).toBe('borealis');
  });

  it('says what a delete loses, once', async () => {
    const page = await open({ [`DELETE ${BASE}/3`]: {} });

    click('Delete server atlas');
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toMatch(/backup encryption password stored for this server/);
    expect(dialog.textContent!.match(/This action cannot be undone/g)).toHaveLength(1);
    click('Delete');

    await waitFor(() => expect(page.sent('DELETE')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('does not mention a backup password for a server without backups', async () => {
    await open({}, { ...atlas, backups_enabled: false });

    click('Delete server atlas');
    expect(screen.getByRole('dialog').textContent).not.toMatch(/password/);
  });

  it('offers force only when backup history could not be checked, and only once', async () => {
    const page = await open({
      [`DELETE ${BASE}/3`]: serverError(503, 'agent is unreachable'),
      [`DELETE ${BASE}/3?force=true`]: serverError(503, 'a backup is running'),
    });

    click('Delete server atlas');
    click('Delete');
    expect(await screen.findByText('Force Delete Server')).toBeTruthy();
    expect(screen.getByRole('dialog').textContent).toMatch(/encryption password will be lost/);
    click('Force delete');

    expect(await screen.findByText(/a backup is running/)).toBeTruthy();
    expect(screen.queryByText('Force Delete Server')).toBeNull();
    expect(page.sent('DELETE').map((request) => request.url)).toEqual([
      `${BASE}/3`,
      `${BASE}/3?force=true`,
    ]);
  });

  it('never offers force when the server refuses the delete', async () => {
    const page = await open({
      [`DELETE ${BASE}/3`]: serverError(409, 'backup history is not empty'),
    });

    click('Delete server atlas');
    click('Delete');

    expect(await screen.findByText(/backup history is not empty/)).toBeTruthy();
    expect(screen.queryByText('Force Delete Server')).toBeNull();
    expect(page.sent('DELETE')).toHaveLength(1);
  });

  it('reports a connection test and the reason when it fails', async () => {
    let reachable = true;
    await open({
      [`POST ${BASE}/3/test`]: () =>
        reachable ? {} : serverError(503, 'Connection test failed: no route to host'),
    });

    click('Test connection to atlas');
    expect(
      await screen.findByText('Connected to atlas (https://atlas.example:9000).')
    ).toBeTruthy();

    reachable = false;
    click('Test connection to atlas');
    expect(await screen.findByText(/no route to host/)).toBeTruthy();
    expect(screen.queryByText(/^Connected to atlas/)).toBeNull();
  });

  it('deactivates after a confirmation without touching the stored secrets or bucket', async () => {
    const page = await open({ [`PUT ${BASE}/3`]: {} });

    click('Deactivate server atlas');
    expect(page.sent('PUT')).toHaveLength(0);
    expect(screen.getByRole('dialog').textContent).toMatch(/stacks become unavailable/);
    click('Deactivate');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(page.sent('PUT')[0].body).toEqual({
      name: 'atlas',
      description: 'main host',
      host: 'atlas.example',
      port: 9000,
      skip_ssl_verification: false,
      is_active: false,
      access_token: '',
      backups_enabled: true,
      backup_password: '',
    });
  });

  it('activates without asking and shows why it could not', async () => {
    const page = await open(
      { [`PUT ${BASE}/3`]: serverError(500, 'database is locked') },
      { ...atlas, is_active: false }
    );

    click('Activate server atlas');

    expect(await screen.findByText(/database is locked/)).toBeTruthy();
    expect(page.sent('PUT')[0].body).toMatchObject({ is_active: true });
  });

  it('opens the host access page of the server', async () => {
    await open();

    click('Manage host access for stacks on atlas');
    expect(navigate).toHaveBeenCalledWith({
      to: '/admin/servers/$serverid/host-access',
      params: { serverid: '3' },
    });
  });

  it('says the list failed to load instead of claiming there are no servers', async () => {
    renderWithApi(<Servers />, {
      [LIST]: serverError(500, 'database is locked'),
      [AUTHORITY]: ok({ authority }),
      'GET /api/v1/admin/s3-buckets': ok(buckets),
    });

    expect(await screen.findByText('database is locked')).toBeTruthy();
    expect(screen.queryByText('No servers configured yet.')).toBeNull();
  });
});

describe('Backup storage of a server', () => {
  it('can move to another bucket once the history is known to be empty', async () => {
    const page = await open({ [`PUT ${BASE}/3`]: {} });

    click('Edit server atlas');
    expect(storage().disabled).toBe(true);
    await waitFor(() => expect(storage().disabled).toBe(false));
    expect(storage().value).toBe('7');
    fireEvent.change(storage(), { target: { value: '' } });
    submitForm();

    await waitFor(() => expect(page.sent('PUT')).toHaveLength(1));
    expect(page.sent('PUT')[0].body).toMatchObject({ s3_bucket_id: null });
  });

  it('stays locked while backups remain', async () => {
    await open({ [STORAGE]: ok(history(12, 2)) });

    click('Edit server atlas');
    expect(await screen.findByText(/while 12 backup records remain across 2 stacks/)).toBeTruthy();
    expect(storage().disabled).toBe(true);
  });

  it('stays locked and gives the reason when the history cannot be read', async () => {
    await open({ [STORAGE]: serverError(503, 'agent is unreachable') });

    click('Edit server atlas');
    expect(await screen.findByText('agent is unreachable')).toBeTruthy();
    expect(storage().disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /Delete all backups/ })).toBeNull();
  });

  it('stays locked and keeps the assigned bucket when the buckets cannot be listed', async () => {
    await open({ 'GET /api/v1/admin/s3-buckets': serverError(500, 'buckets are unavailable') });

    click('Edit server atlas');
    expect(await screen.findByText('buckets are unavailable')).toBeTruthy();
    expect(storage().disabled).toBe(true);
    expect(storage().value).toBe('7');
  });

  it('deletes all backups using counts read just before, and reports each stack', async () => {
    let records = 12;
    const page = await open({
      [STORAGE]: () => ok(history(records, records === 0 ? 0 : 2)),
      [`POST ${BASE}/3/backup-storage/delete-all`]: () => {
        records = 1;
        return ok({
          before: history(15, 2),
          after: history(1, 1),
          complete: false,
          errors: ['one stack failed'],
          stacks: [
            {
              stack_name: 'media',
              attempted: true,
              records_before: 15,
              records_deleted: 14,
              records_remaining: 1,
              snapshots_forgotten: 14,
              prune_status: 'failed',
              errors: ['repository is locked'],
            },
          ],
        });
      },
    });

    click('Edit server atlas');
    const deleteAll = await screen.findByRole('button', { name: 'Delete all backups for atlas' });
    await waitFor(() => expect((deleteAll as HTMLButtonElement).disabled).toBe(false));
    records = 15;
    fireEvent.click(deleteAll);
    expect(await screen.findByText(/contains 15 backup records across 2 stacks/)).toBeTruthy();
    expect(page.sent('POST')).toHaveLength(0);
    click('Delete all backups');

    const result = await screen.findByRole('dialog', { name: 'Delete all backups result' });
    for (const text of [
      'Partial completion',
      '15 before',
      '14 cleared',
      '1 remaining',
      'one stack failed',
      'media',
      'repository is locked',
    ]) {
      expect(within(result).getByText(text)).toBeTruthy();
    }
    fireEvent.click(within(result).getByRole('button', { name: 'Close' }));
    expect(await screen.findByText(/while 1 backup record remain/)).toBeTruthy();
  });

  it('does not ask to confirm when the check just before finds nothing left', async () => {
    let records = 3;
    await open({ [STORAGE]: () => ok(history(records, records === 0 ? 0 : 1)) });

    click('Edit server atlas');
    const abandon = await screen.findByRole('button', {
      name: 'Abandon backup storage for atlas',
    });
    await waitFor(() => expect((abandon as HTMLButtonElement).disabled).toBe(false));
    records = 0;
    fireEvent.click(abandon);

    await waitFor(() => expect(storage().disabled).toBe(false));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('abandons storage, then lets the bucket change', async () => {
    let records = 3;
    await open({
      [STORAGE]: () => ok(history(records, records === 0 ? 0 : 1)),
      [`POST ${BASE}/3/backup-storage/abandon`]: () => {
        records = 0;
        return ok({ before: history(3, 1), after: history(0, 0), complete: true, errors: [] });
      },
    });

    click('Edit server atlas');
    const abandon = await screen.findByRole('button', {
      name: 'Abandon backup storage for atlas',
    });
    await waitFor(() => expect((abandon as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(abandon);
    expect(await screen.findByText(/Repository data is not deleted/)).toBeTruthy();
    click('Abandon backup storage');

    const result = await screen.findByRole('dialog', { name: 'Abandon backup storage result' });
    expect(within(result).getByText('Complete')).toBeTruthy();
    fireEvent.click(within(result).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(storage().disabled).toBe(false));
  });

  it('gives the reason when an action fails and does not unlock the bucket', async () => {
    await open({
      [STORAGE]: ok(history(3, 1)),
      [`POST ${BASE}/3/backup-storage/abandon`]: serverError(409, 'a backup is running'),
    });

    click('Edit server atlas');
    const abandon = await screen.findByRole('button', {
      name: 'Abandon backup storage for atlas',
    });
    await waitFor(() => expect((abandon as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(abandon);
    await screen.findByText(/Repository data is not deleted/);
    click('Abandon backup storage');

    expect(await screen.findByText('a backup is running')).toBeTruthy();
    expect(screen.queryByText(/Repository data is not deleted/)).toBeNull();
    expect(storage().disabled).toBe(true);
  });
});

describe('Agent certificates', () => {
  it('marks servers whose certificate comes from a replaced authority', async () => {
    await open({}, { ...atlas, agent_cert_authority_fingerprint: 'authority-0' });
    expect(await screen.findByText('Reissue required')).toBeTruthy();
  });

  it('downloads a bundle named after the server and refreshes the list', async () => {
    window.URL.createObjectURL = vi.fn().mockReturnValue('blob:bundle');
    window.URL.revokeObjectURL = vi.fn();
    const names: string[] = [];
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      names.push(this.download);
    });
    const page = await open({ [`POST ${BASE}/3/agent-bundle`]: {} }, { ...atlas, name: 'At las!' });

    click('Edit server At las!');
    expect(screen.getByText(/Issued 2 Jan 2026, expires 2 Jan 2099/)).toBeTruthy();
    click('Reissue bundle');

    await waitFor(() => expect(names).toEqual(['berth-agent-at-las-3-certificates.tar.gz']));
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:bundle');
    await waitFor(() => expect(page.requests.filter((r) => r.url === BASE)).toHaveLength(2));
    clicked.mockRestore();
  });

  it('shows why a bundle could not be issued', async () => {
    await open({ [`POST ${BASE}/3/agent-bundle`]: serverError(500, 'authority key is missing') });

    click('Edit server atlas');
    click('Reissue bundle');
    expect(await screen.findByText(/authority key is missing/)).toBeTruthy();
  });

  it('replaces the authority only after a confirmation', async () => {
    const page = await open({ [ROTATE]: {} });

    fireEvent.click(await screen.findByRole('button', { name: 'Rotate authority' }));
    expect(page.sent('POST')).toHaveLength(0);
    click('Rotate');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(page.sent('POST')).toHaveLength(1);
    await waitFor(() => expect(page.requests.filter((r) => r.url === BASE)).toHaveLength(2));
  });

  it('shows why the authority or its certificate could not be replaced', async () => {
    await open({
      [ROTATE]: serverError(500, 'cannot write the key'),
      'POST /api/v1/admin/agent-authority/client-certificate': serverError(500, 'disk is full'),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Reissue berth certificate' }));
    expect(await screen.findByText(/disk is full/)).toBeTruthy();
    click('Rotate authority');
    click('Rotate');
    expect(await screen.findByText(/cannot write the key/)).toBeTruthy();
  });
});
