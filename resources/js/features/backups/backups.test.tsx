import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunSummary } from '../../api/generated/models';
import {
  renderWithApi,
  serverError,
  type ApiReply,
  type ApiRequest,
} from '../../shared/testing/renderWithApi';
import { OperationsProvider } from '../operations/contexts/OperationsContext';
import { BackupsPanel } from './components/BackupsPanel';
import BackupsOverview from './pages/BackupsOverview';

vi.mock('../../shared/auth/auth-context', () => ({
  useAuth: () => ({ isAuthenticated: true, user: { roles: [] } }),
  getAccessToken: () => 'token',
}));

const BASE = '/api/v1/servers/1/stacks/app/backups';
const reply = (data: unknown): ApiReply => ({ body: { success: true, data } });
const run = (id: string, change: Partial<RunSummary> = {}): RunSummary => ({
  id,
  status: 'completed',
  label: `label ${id}`,
  size_bytes: 1024,
  added_bytes: 0,
  component_count: 1,
  components_with_errors: 0,
  stack_name: 'app',
  started_at: '2026-11-01T10:00:00Z',
  ...change,
});
const listing = (runs: RunSummary[], total = runs.length) =>
  reply({ configured: true, enabled: true, runs, total });
const details = (id: string, change: object = {}) =>
  reply({
    id,
    status: 'completed',
    stack_name: 'app',
    started_at: '2026-11-01T10:00:00Z',
    components: [
      {
        id: 'c-data',
        kind: 'volume',
        volume_name: 'data',
        snapshot_id: 'snap-1234567',
        bytes_added: 2048,
        duration_secs: 1,
        files_changed: 0,
        files_new: 0,
        files_unmodified: 0,
      },
    ],
    ...change,
  });
const running = (command: string, stack_name = 'app') =>
  reply({
    operations: [
      {
        id: 1,
        operation_id: 'op-1',
        server_id: 1,
        stack_name,
        command,
        is_incomplete: true,
        created_at: '2026-11-01T10:00:00Z',
      },
    ],
  });

type Answer = (request: string) => ApiReply | Promise<ApiReply> | undefined;
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function show(page: React.ReactElement, answer: Answer) {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/', component: () => page }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const api = renderWithApi(
    <OperationsProvider>
      <RouterProvider router={router as never} />
    </OperationsProvider>,
    new Proxy(
      {},
      {
        get: (_, request: string) => () =>
          answer(request) ??
          (request.endsWith('running-operations') ? reply({ operations: [] }) : reply({})),
      }
    )
  );
  await pass(300);
  return api;
}
const openPanel = (answer: Answer) =>
  show(
    <BackupsPanel
      serverid={1}
      stackname="app"
      canManage
      canRestore
      canStopStack
      canWriteFiles
      canManageSecrets
      canBrowseFiles
    />,
    answer
  );
const isList = (request: string) => request.startsWith(`GET ${BASE}?`);
const isPage = (request: string, page: number) =>
  isList(request) && request.includes(`offset=${(page - 1) * 20}`);
const click = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await pass(300);
};
const choose = async (label: string) => {
  fireEvent.click(screen.getByText(label));
  await pass(300);
};
const figure = (label: string) =>
  screen.getByText(new RegExp(`^${label}`)).previousElementSibling?.textContent;
const count = (requests: ApiRequest[], part: string) =>
  requests.filter(({ url }) => url.includes(part)).length;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  window.scrollTo = vi.fn();
  vi.stubGlobal(
    'WebSocket',
    class {
      close() {}
    }
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('figures of the newest backup', () => {
  const pages: Answer = (request) => {
    if (isPage(request, 1)) {
      return listing(
        [run('new', { size_bytes: 3072, repo_size_bytes: 10 * 1024 * 1024 }), run('old')],
        25
      );
    }
    return isPage(request, 2)
      ? listing([run('ancient', { status: 'failed', size_bytes: 7168 })], 25)
      : undefined;
  };

  it('stay the same while older pages are browsed', async () => {
    await openPanel(pages);
    await click('Next');
    expect(screen.getByText('label ancient')).toBeTruthy();
    expect(screen.getByText('Last backup · completed')).toBeTruthy();
    expect(figure('Data size at last backup')).toBe('3 KiB');
    expect(figure('Total backup size on disk')).toBe('10 MiB');
  });

  it('do not claim that there is none while loading', async () => {
    await openPanel((request) => (isList(request) ? new Promise(() => {}) : undefined));
    expect(figure('Last backup')).toBe('n/a');
    expect(screen.queryByText('Never')).toBeNull();
  });

  it('say so when there is none', async () => {
    await openPanel((request) => (isList(request) ? listing([]) : undefined));
    expect(figure('Last backup')).toBe('Never');
    expect(screen.getByText('No backups yet')).toBeTruthy();
  });
});

it('follows a running backup to its end, whoever started it', async () => {
  let status = 'running';
  const { requests } = await openPanel((request) =>
    isList(request) ? listing([run('a', { status })]) : undefined
  );
  expect((screen.getByRole('button', { name: 'Working…' }) as HTMLButtonElement).disabled).toBe(
    true
  );
  status = 'completed';
  await pass(5_500);
  expect(screen.getByText('Completed')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Back up' })).toBeTruthy();
  const before = count(requests, `${BASE}?`);
  await pass(11_000);
  expect(count(requests, `${BASE}?`)).toBe(before);
});

it('locks the buttons while a restore of this stack runs, not of another', async () => {
  const answer =
    (stack: string): Answer =>
    (request) =>
      isList(request)
        ? listing([run('a')])
        : request.endsWith('running-operations')
          ? running('restore-backup', stack)
          : undefined;
  await openPanel(answer('app'));
  expect(screen.getByText(/A restore is running/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Back up' })).toBeNull();
  cleanup();
  await openPanel(answer('other'));
  expect(screen.getByRole('button', { name: 'Back up' })).toBeTruthy();
});

it('shows a backup soon after it started and once more when it is over', async () => {
  let busy = false;
  let known: RunSummary[] = [];
  await openPanel((request) => {
    if (isList(request)) return listing(known);
    if (request.endsWith('running-operations')) return busy ? running('create-backup') : undefined;
    return undefined;
  });
  busy = true;
  await pass(5_100);
  expect(screen.getByText(/A backup is running/)).toBeTruthy();
  known = [run('fresh', { status: 'running' })];
  await pass(5_100);
  expect(screen.getByText('label fresh')).toBeTruthy();
  busy = false;
  known = [run('fresh')];
  await pass(10_200);
  expect(screen.getByText('Completed')).toBeTruthy();
});

it('goes to the previous page when the last page becomes empty', async () => {
  let deleted = false;
  const { requests } = await openPanel((request) => {
    if (request.startsWith('DELETE')) deleted = true;
    if (isPage(request, 1)) return listing([run('new')], deleted ? 20 : 21);
    if (isPage(request, 2)) return deleted ? listing([], 20) : listing([run('last')], 21);
    return request === `GET ${BASE}/last` ? details('last') : undefined;
  });
  await click('Next');
  await choose('label last');
  await click(/^Delete/);
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete backup' }));
  await pass(600);
  expect(requests.some(({ method, url }) => method === 'DELETE' && url === `${BASE}/last`)).toBe(
    true
  );
  expect(screen.getByText('label new')).toBeTruthy();
  expect(screen.queryByText('No backups yet')).toBeNull();
});

it('says in the dialog why a backup did not start', async () => {
  const { sent } = await openPanel((request) => {
    if (isList(request)) return listing([run('a')]);
    return request.startsWith('POST')
      ? serverError(409, 'another operation is running')
      : undefined;
  });
  await click('Back up');
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('radio', { name: /Pause the stack first/ }));
  fireEvent.change(within(dialog).getByLabelText('Description (optional)'), {
    target: { value: 'before upgrade' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Back up' }));
  await pass(300);
  expect(within(dialog).getByText('another operation is running')).toBeTruthy();
  expect(sent('POST')[0].body).toMatchObject({
    command: 'create-backup',
    options: ['--pause', '--label', 'before upgrade'],
  });
});

it('says in the dialog why a restore did not start', async () => {
  const { sent } = await openPanel((request) => {
    if (isList(request)) return listing([run('a')]);
    if (request === `GET ${BASE}/a`) return details('a');
    return request.startsWith('POST')
      ? serverError(409, 'another operation is running')
      : undefined;
  });
  await choose('label a');
  await click(/^Restore…/);
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Restore 1 component' }));
  await pass(300);
  expect(within(dialog).getByText('another operation is running')).toBeTruthy();
  expect(sent('POST')[0].body).toMatchObject({
    command: 'restore-backup',
    options: ['--backup-id', 'a', '--component', 'c-data', '--stop', '--sparse'],
  });
});

it('says why the details of a backup cannot be shown', async () => {
  let works = false;
  await openPanel((request) => {
    if (isList(request)) return listing([run('a')]);
    if (request !== `GET ${BASE}/a`) return undefined;
    return works ? details('a') : serverError(502, 'agent is away');
  });
  await choose('label a');
  expect(screen.getByText('agent is away')).toBeTruthy();
  works = true;
  await click('Try Again');
  expect(screen.getByText('data')).toBeTruthy();
  await click('Close');
  expect(screen.queryByText('data')).toBeNull();
});

describe('backups overview', () => {
  const overview = (change: object = {}) =>
    reply({
      servers: [
        {
          server_id: 1,
          server_name: 'atlas',
          enabled: true,
          configured: true,
          stacks: [
            { stack_name: 'web', stack_exists: true, run_count: 2, latest_run: run('w') },
            { stack_name: 'app', stack_exists: false, run_count: 21, latest_run: run('a') },
          ],
          ...change,
        },
      ],
    });
  const open = (answer: Answer) =>
    show(<BackupsOverview />, (request) =>
      request === 'GET /api/v1/backups' ? (answer(request) ?? overview()) : answer(request)
    );

  it('opens the backups of a stack', async () => {
    await open(() => undefined);
    expect(screen.getByText('web').closest('a')?.getAttribute('href')).toBe(
      '/servers/1/stacks/web?tab=backups'
    );
  });

  it('gives the reason of the server when it cannot be loaded', async () => {
    await open((request) =>
      request === 'GET /api/v1/backups' ? serverError(500, 'database is locked') : undefined
    );
    expect(screen.getByText('database is locked')).toBeTruthy();
  });

  it('reaches every backup of a stack that is gone, without offering a restore', async () => {
    await open((request) => {
      if (isPage(request, 1)) return listing([run('new')], 21);
      if (isPage(request, 2)) return listing([run('last')], 21);
      return request === `GET ${BASE}/last` ? details('last') : undefined;
    });
    await click(/^app/);
    await click('Next');
    await choose('label last');
    expect(screen.getByText('data')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Restore|Browse|Back up/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Delete/ })).toBeTruthy();
  });

  it('counts again after a deletion there', async () => {
    let deleted = false;
    await open((request) => {
      if (request.startsWith('DELETE')) deleted = true;
      if (request === 'GET /api/v1/backups' && deleted) return overview({ stacks: [] });
      if (isList(request)) return listing([run('a')]);
      return request === `GET ${BASE}/a` ? details('a') : undefined;
    });
    expect(screen.getByText('1 stack no longer exists, but its backups remain')).toBeTruthy();
    await click(/^app/);
    await choose('label a');
    await click(/^Delete/);
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete backup' })
    );
    await pass(600);
    expect(screen.getByText('No stacks you can read backups for.')).toBeTruthy();
  });

  it('gives the reason when a backup there cannot be deleted', async () => {
    await open((request) => {
      if (request.startsWith('DELETE')) return serverError(403, 'backups.manage is needed');
      if (isList(request)) return listing([run('a')]);
      return request === `GET ${BASE}/a` ? details('a') : undefined;
    });
    await click(/^app/);
    await choose('label a');
    await click(/^Delete/);
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete backup' })
    );
    await pass(300);
    expect(screen.getByText('backups.manage is needed')).toBeTruthy();
  });

  it('gives the reason when the backups of a gone stack cannot be read', async () => {
    await open((request) => (isList(request) ? serverError(502, 'agent is away') : undefined));
    await click(/^app/);
    expect(screen.getByText('agent is away')).toBeTruthy();
  });
});
