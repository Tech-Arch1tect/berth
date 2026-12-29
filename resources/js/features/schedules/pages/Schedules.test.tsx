import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithApi, serverError, type ApiRoutes } from '../../../shared/testing/renderWithApi';
import Schedules from './Schedules';

const navigate = vi.fn();

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  useNavigate: () => navigate,
}));

const BASE = '/api/v1/schedules';
const TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const ALL_PERMISSIONS = ['schedules.manage', 'stacks.read', 'stacks.manage', 'backups.manage'];

const commandStep = {
  type: 'command',
  operation: '',
  services: ['app'],
  arguments: ['php', 'artisan', 'down'],
  timeout_seconds: 60,
  settle_seconds: 0,
  run_after_failure: false,
};

const target = (serverId: number, serverName: string) => ({
  server_id: serverId,
  server_name: serverName,
  server_deleted: false,
  stack_name: 'core',
  continue_on_failure: false,
  steps: [commandStep],
});

const job = {
  id: 1,
  name: 'patch core',
  targets: [target(1, 'alpha'), target(2, 'bravo')],
  cron_expression: '0 3 * * 0',
  timezone: 'UTC',
  window_end: '',
  notify_on: 'failures',
  destinations: [{ id: 6, name: 'ops hook', kind: 'webhook' }],
  owner: { id: 2, username: 'owner' },
  paused_at: null,
  paused_by: null,
  paused_reason: '',
  next_runs: [],
  last_run: null,
  can_edit: true,
  can_operate: true,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const watched = {
  ...job,
  id: 2,
  name: 'patch edge',
  can_edit: false,
  can_operate: false,
  paused_at: '2026-12-10T10:00:00Z',
  paused_by: { id: 3, username: 'watcher' },
};

const ok = (data: unknown) => ({ body: { success: true, data } });

const nextRuns = (cron: string, timezone: string) =>
  `GET ${BASE}/next-runs?${new URLSearchParams({ cron_expression: cron, timezone })}`;

const stackRoutes = (serverId: number, stack = 'core'): ApiRoutes => ({
  [`GET /api/v1/servers/${serverId}/stacks/${stack}`]: ok({ services: [{ name: 'app' }] }),
  [`GET /api/v1/servers/${serverId}/stacks/${stack}/permissions`]: ok({
    permissions: ALL_PERMISSIONS,
  }),
});

const open = async (routes: ApiRoutes = {}) => {
  const page = renderWithApi(<Schedules />, {
    [`GET ${BASE}`]: ok([job, watched]),
    'GET /api/v1/servers': ok({
      servers: [
        { id: 1, name: 'alpha' },
        { id: 2, name: 'bravo' },
      ],
    }),
    'GET /api/v1/notification-destinations': ok([
      { id: 5, name: 'ops mail', kind: 'email' },
      { id: 6, name: 'ops hook', kind: 'webhook' },
    ]),
    [nextRuns('0 3 * * 0', TIMEZONE)]: ok({ next_runs: ['2027-01-03T03:00:00Z'] }),
    [nextRuns('0 3 * * 0', 'UTC')]: ok({ next_runs: ['2027-01-03T03:00:00Z'] }),
    ...stackRoutes(1),
    ...stackRoutes(2),
    ...routes,
  });
  await screen.findByText('patch core');
  return page;
};

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => navigate.mockReset());
afterEach(cleanup);

describe('Schedules', () => {
  it('offers only the actions the user may use on each job', async () => {
    await open();

    for (const name of ['Run patch core now', 'Pause patch core', 'Edit patch core']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    for (const name of ['Run patch edge now', 'Resume patch edge', 'Edit patch edge']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.getByText('Paused by watcher')).toBeTruthy();
    expect(screen.getAllByText('alpha / core, then 1 more')).toHaveLength(2);
  });

  it('starts a run only after confirmation and opens it', async () => {
    const { sent } = await open({ [`POST ${BASE}/1/runs`]: ok({ id: 41 }) });
    press('Run patch core now');
    expect(sent('POST')).toHaveLength(0);
    expect(screen.getByText(/alpha \/ core, then bravo \/ core now, using your/)).toBeTruthy();

    press('Run now');

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(
        expect.objectContaining({ params: { jobid: '1' }, search: { run: 41 } })
      )
    );
    expect(sent('POST')).toHaveLength(1);
  });

  it('shows why a run was refused', async () => {
    await open({ [`POST ${BASE}/1/runs`]: serverError(409, 'The job is already running') });
    press('Run patch core now');
    press('Run now');

    expect(await screen.findByText('The job is already running')).toBeTruthy();
    expect(screen.queryByText('Run Schedule Now')).toBeNull();
  });

  it('pauses a job, refreshes the list and shows a refusal', async () => {
    let refused = false;
    const { requests } = await open({
      [`POST ${BASE}/1/pause`]: () => (refused ? serverError(403, 'Not your job') : ok(job)),
    });
    const loads = () => requests.filter(({ url }) => url === BASE).length;
    expect(loads()).toBe(1);

    press('Pause patch core');
    await waitFor(() => expect(loads()).toBe(2));

    refused = true;
    press('Pause patch core');
    expect(await screen.findByText('Not your job')).toBeTruthy();
  });

  it('deletes only after confirmation and shows a refusal', async () => {
    const { sent } = await open({ [`DELETE ${BASE}/1`]: serverError(409, 'A run is active') });
    press('Delete patch core');
    expect(sent('DELETE')).toHaveLength(0);

    press('Delete');

    expect(await screen.findByText('A run is active')).toBeTruthy();
    expect(sent('DELETE')).toHaveLength(1);
  });

  it('says so when the list cannot be loaded', async () => {
    renderWithApi(<Schedules />, { [`GET ${BASE}`]: serverError(500, 'The database is locked') });

    expect(await screen.findByText('The database is locked')).toBeTruthy();
    expect(screen.queryByText('No scheduled jobs you can see')).toBeNull();
  });

  it('creates a job from the form', async () => {
    const { sent } = await open({ [`POST ${BASE}`]: ok(job), ...stackRoutes(2, 'shop') });
    press('Create Schedule');
    const dialog = screen.getByRole('dialog');
    await within(dialog).findByRole('option', { name: 'bravo' });
    type('Name', ' nightly ');
    type('Targets, run in order', '2');
    type('Stack', 'shop');
    type('Window end (optional)', '05:30');
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /ops mail/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'After every run' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create Schedule' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent('POST')[0]).toEqual({
      method: 'POST',
      url: BASE,
      body: {
        name: 'nightly',
        cron_expression: '0 3 * * 0',
        timezone: TIMEZONE,
        window_end: '05:30',
        notify_on: 'every_run',
        destination_ids: [5],
        targets: [
          {
            server_id: 2,
            stack_name: 'shop',
            continue_on_failure: false,
            steps: [
              { type: 'pull', run_after_failure: false },
              { type: 'up', run_after_failure: false },
              {
                type: 'wait_healthy',
                run_after_failure: false,
                timeout_seconds: 180,
                settle_seconds: 10,
              },
            ],
          },
        ],
      },
    });
  });

  it('edits a job and keeps the form open with the reason when saving is refused', async () => {
    let refused = true;
    const { sent } = await open({
      [`PUT ${BASE}/1`]: () => (refused ? serverError(409, 'That name is taken') : ok(job)),
    });
    press('Edit patch core');
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('patch core');
    const failuresOnly = await screen.findByRole<HTMLInputElement>('radio', {
      name: /not succeed/,
    });
    expect(failuresOnly.checked).toBe(true);
    type('Name', 'patch everything');
    press('Save');

    expect(await screen.findByText('That name is taken')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('patch everything');

    refused = false;
    press('Save');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const body = sent('PUT')[1].body as { targets: unknown[] };
    expect(body).toMatchObject({ name: 'patch everything', destination_ids: [6] });
    expect(body.targets).toHaveLength(2);
  });

  it('refuses to save a target the user may not schedule', async () => {
    const { sent } = await open({
      'GET /api/v1/servers/2/stacks/core/permissions': ok({
        permissions: ['schedules.manage', 'stacks.read'],
      }),
    });
    press('Edit patch core');
    expect(await screen.findByText('Needs stacks.manage')).toBeTruthy();
    press('Save');

    expect(screen.getByText('Fix or remove the targets marked above')).toBeTruthy();
    expect(sent('PUT')).toHaveLength(0);
  });

  it('points at a closed target when one of its steps needs correcting', async () => {
    const { sent } = await open();
    press('Edit patch core');
    await screen.findByRole('button', { name: 'alpha / core' });
    type('Service', '');
    press('alpha / core');
    expect(screen.queryByLabelText('Service')).toBeNull();
    press('Save');

    expect(screen.getByRole('alert').textContent).toContain('The schedule was not saved');
    expect(screen.getByText('Correct the steps marked in this target')).toBeTruthy();
    expect(sent('PUT')).toHaveLength(0);

    press('alpha / core');
    expect(screen.getByText('Enter the service the command runs in')).toBeTruthy();
  });

  it('does not throw away the form on Escape', async () => {
    await open();
    press('Edit patch core');
    type('Name', 'half typed');
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('half typed');
    press('Cancel');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
