import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithApi, serverError, type ApiRoutes } from '../../../shared/testing/renderWithApi';
import ScheduleRuns from './ScheduleRuns';

let search: { run?: number } = {};

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
  useParams: () => ({ jobid: '7' }),
  useSearch: () => search,
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));

const JOB = '/api/v1/schedules/7';
const RUNS = `GET ${JOB}/runs?page=1&per_page=20`;

const job = {
  id: 7,
  name: 'patch core',
  targets: [
    {
      server_id: 1,
      server_name: 'edge-1',
      server_deleted: true,
      stack_name: 'core',
      continue_on_failure: true,
      steps: [
        { type: 'pull', operation: '', services: [], arguments: [], run_after_failure: false },
        {
          type: 'command',
          operation: '',
          services: ['web'],
          arguments: ['php', 'artisan', 'up'],
          run_after_failure: true,
        },
      ],
    },
  ],
  cron_expression: '0 3 * * 0',
  timezone: 'UTC',
  window_end: '05:00',
  owner: { id: 2, username: 'owner' },
  paused_at: '2026-12-10T10:00:00Z',
  paused_by: null,
  paused_reason: 'the owner was deleted',
  next_runs: [],
  last_run: null,
  can_edit: false,
  can_operate: true,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const run = {
  id: 3,
  scheduled_for: '2026-12-10T03:00:00Z',
  started_at: '2026-12-10T03:00:00Z',
  finished_at: '2026-12-10T03:01:00Z',
  outcome: 'failed',
  reason: '',
  triggered_by: null,
};

const step = (id: number, type: string, operationLogId: number | null) => ({
  id,
  type,
  operation: '',
  services: type === 'command' ? ['app'] : [],
  arguments: type === 'command' ? ['env'] : [],
  run_after_failure: false,
  state: 'succeeded',
  reason: '',
  exit_code: operationLogId === null ? null : 0,
  operation_log_id: operationLogId,
  started_at: null,
  finished_at: null,
});

const runDetail = {
  ...run,
  targets: [
    {
      server_id: 1,
      server_name: 'edge-1',
      stack_name: 'core',
      position: 0,
      state: 'failed',
      reason: '',
      steps: [step(11, 'pull', 5), step(12, 'command', 6), step(13, 'wait_healthy', null)],
    },
  ],
  notifications: [
    {
      destination_name: 'ops hook',
      state: 'failed',
      reason: 'the webhook answered with status 500',
      sent_at: '2026-12-10T03:01:01Z',
    },
    { destination_name: 'ops mail', state: 'sent', reason: '', sent_at: '2026-12-10T03:01:01Z' },
  ],
};

const COMMAND_REFUSAL =
  'you need stacks.read on the stack on this server to see the output of a command';
const NO_ACCESS =
  /may have been deleted, or you no longer hold schedules.manage on the stack of every target/;

const ok = (data: unknown, meta?: unknown) => ({ body: { success: true, data, meta } });

const show = (routes: ApiRoutes = {}) =>
  renderWithApi(<ScheduleRuns />, {
    [`GET ${JOB}`]: ok(job),
    [RUNS]: ok([run], { totalCount: 45 }),
    [`GET ${JOB}/runs?page=2&per_page=20`]: ok([{ ...run, reason: 'an older run' }], {
      totalCount: 45,
    }),
    [`GET ${JOB}/runs/3`]: ok(runDetail),
    [`GET ${JOB}/runs/3/steps/11/output`]: ok({
      messages: [{ id: 1, message_type: 'stdout', message_data: 'pulled core images' }],
    }),
    [`GET ${JOB}/runs/3/steps/12/output`]: serverError(403, COMMAND_REFUSAL),
    ...routes,
  });

beforeEach(() => {
  search = {};
});
afterEach(cleanup);

describe('ScheduleRuns', () => {
  it('describes the job, its targets and its steps', async () => {
    show();

    expect(await screen.findByRole('heading', { name: 'patch core' })).toBeTruthy();
    const page = document.body.textContent ?? '';
    for (const text of [
      'Runs at 0 3 * * 0 (UTC, no new target after 05:00). Owner owner.',
      '1. edge-1 (deleted) / core (carries on after a failure)',
      'Pull images',
      'In web: php artisan up (runs after a failure)',
      'Paused: the owner was deleted.',
    ]) {
      expect(page).toContain(text);
    }
    expect(screen.getByRole('button', { name: 'Run patch core now' })).toBeTruthy();
  });

  it('shows the output of a step through the job, not through Activity', async () => {
    search = { run: 3 };
    const { requests } = show();
    const outputs = () => requests.filter(({ url }) => url.endsWith('/output'));
    expect(await screen.findAllByRole('button', { name: 'Show output' })).toHaveLength(2);
    expect(outputs()).toHaveLength(0);

    fireEvent.click(screen.getAllByRole('button', { name: 'Show output' })[0]);

    expect(await screen.findByText('pulled core images')).toBeTruthy();
    expect(outputs().map(({ url }) => url)).toEqual([`${JOB}/runs/3/steps/11/output`]);
    expect(screen.getByRole('button', { name: 'Hide output' })).toBeTruthy();
  });

  it('explains why command output is refused', async () => {
    search = { run: 3 };
    show();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Show output' }))[1]);

    expect(await screen.findByText(COMMAND_REFUSAL)).toBeTruthy();
  });

  it('shows whether each notification of the run was sent', async () => {
    search = { run: 3 };
    show();

    expect(await screen.findByText(/not sent, the webhook answered with status 500/)).toBeTruthy();
    expect(screen.getByText('sent')).toBeTruthy();
  });

  it('pages through runs older than the first page', async () => {
    show();
    expect(await screen.findByText('Page 1 of 3')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect((await screen.findAllByText('an older run')).length).toBeGreaterThan(0);
  });

  it('explains a job that is gone or no longer visible', async () => {
    show({
      [`GET ${JOB}`]: serverError(404, 'Scheduled job not found'),
      [RUNS]: serverError(404, 'Scheduled job not found'),
    });

    expect(await screen.findByText(NO_ACCESS)).toBeTruthy();
  });

  it('does not call a job missing when it only failed to load', async () => {
    show({ [`GET ${JOB}`]: serverError(500, 'The database is locked') });

    expect(await screen.findByText('The database is locked')).toBeTruthy();
    expect(screen.queryByText(NO_ACCESS)).toBeNull();
  });

  it('does not say there are no runs when they could not be loaded', async () => {
    let broken = true;
    show({
      [RUNS]: () => (broken ? serverError(500, 'The runs are locked') : ok([], { totalCount: 0 })),
    });

    expect(await screen.findByText('The runs are locked')).toBeTruthy();
    expect(screen.queryByText('No runs yet')).toBeNull();

    broken = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    await waitFor(() => expect(screen.getByText('No runs yet')).toBeTruthy());
  });
});
