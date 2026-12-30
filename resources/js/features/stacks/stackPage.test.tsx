import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Container } from '../../api/generated/models';
import { Route as StackRoute } from '../../routes/_app/servers.$serverid.stacks_.$stackname';
import { renderWithApi, serverError, type ApiRoutes } from '../../shared/testing/renderWithApi';
import { OperationsProvider } from '../operations/contexts/OperationsContext';

const { openTerminal } = vi.hoisted(() => ({ openTerminal: vi.fn() }));
vi.mock('../terminal/contexts/TerminalPanelContext', () => ({
  useTerminalPanel: () => ({ openTerminal }),
}));
vi.mock('../files/components/FileManager', () => ({ FileManager: () => null }));
vi.mock('../../shared/auth/auth-context', () => ({
  useAuth: () => ({ isAuthenticated: true, user: { roles: [] } }),
  getAccessToken: () => 'token',
}));

const STACK = '/api/v1/servers/1/stacks/web';
const START = `POST ${STACK}/operations`;
const LOGS = 'GET /api/v1/operation-logs?page_size=50&server_id=1&stack_name=web';
const ALL = ['stacks.read', 'stacks.manage', 'logs.read', 'files.read', 'files.write'];

const container = (name: string, state: string, more: Partial<Container> = {}): Container => ({
  name,
  image: 'nginx',
  state,
  ...more,
});
const service = (name: string, state: string, ...containers: Container[]) => ({
  name,
  image: 'nginx',
  state,
  one_shot: false,
  optional: false,
  containers,
});
const reply = (data: object) => ({ body: { success: true, data } });

async function openStack(
  services: object[],
  {
    tab = '',
    permissions = ALL,
    routes = {} as ApiRoutes,
    ready = /Overview/ as string | RegExp,
    phone = false,
  } = {}
) {
  const root = createRootRoute();
  const app = createRoute({ getParentRoute: () => root, id: '_app' });
  const page = StackRoute.update({
    id: '/servers/$serverid/stacks_/$stackname',
    path: '/servers/$serverid/stacks/$stackname',
    getParentRoute: () => app,
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([page as never])]),
    history: createMemoryHistory({ initialEntries: [`/servers/1/stacks/web${tab}`] }),
  });
  const known: ApiRoutes = {
    'GET /api/v1/servers/1': reply({ server: { id: 1, name: 'local' } }),
    [`GET ${STACK}`]: reply({
      name: 'web',
      path: '/stacks/web',
      compose_file: 'compose.yml',
      server_name: 'local',
      services,
    }),
    [`GET ${STACK}/permissions`]: reply({ permissions }),
    [`GET ${STACK}/networks`]: reply({ networks: [] }),
    [`GET ${STACK}/volumes`]: reply({ volumes: [] }),
    [`GET ${STACK}/vulnscan`]: serverError(404, 'no scan'),
    [LOGS]: { body: { success: true, data: [], meta: { totalCount: 0 } } },
    [START]: reply({ operationId: 'op-1' }),
    ...routes,
  };
  const api = renderWithApi(
    <OperationsProvider>
      <RouterProvider router={router as never} />
    </OperationsProvider>,
    new Proxy(known, { get: (all, key: string) => all[key] ?? reply({}) })
  );
  if (phone) {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  }
  await screen.findAllByText(ready, {}, { timeout: 4000 });
  await act(async () => undefined);
  return api;
}

const quick = (title: string) => screen.queryByTitle(title) as HTMLButtonElement | null;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const more = (service: string) => {
  click(`More actions for ${service}`);
  return screen.getAllByRole('menuitem').map(({ textContent }) => textContent);
};
const choose = (name: string) => fireEvent.click(screen.getByRole('menuitem', { name }));
const checked = (container_name: string, change: object = {}) => ({
  stack_name: 'web',
  container_name,
  update_available: false,
  check_error: '',
  last_checked_at: ago(4),
  ...change,
});
const row = (name: string) =>
  within(screen.getByRole('button', { name }).closest('li') as HTMLElement);
const ago = (hours: number) => new Date(Date.now() - hours * 3600 * 1000).toISOString();

beforeEach(() => {
  openTerminal.mockClear();
  vi.stubGlobal(
    'WebSocket',
    class {
      close() {}
    }
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(2000);
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('quick actions', () => {
  it('can take down a stopped stack, after asking', async () => {
    const { sent } = await openStack([service('app', 'stopped', container('web-app-1', 'exited'))]);
    fireEvent.click(quick('docker compose down') as HTMLElement);
    const question = within(screen.getByRole('dialog', { name: 'Take down web?' }));
    expect(question.getByText(/containers and networks.*volumes are kept/i)).toBeTruthy();
    fireEvent.click(question.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent('POST')).toEqual([]);

    fireEvent.click(quick('docker compose down') as HTMLElement);
    click('Take down');
    await waitFor(() => expect(sent('POST')).toHaveLength(1));
    expect(sent('POST')[0].body).toEqual({ command: 'down', options: [], services: [] });
  });

  it('names the service when only that is taken down', async () => {
    const { sent } = await openStack([
      service('app', 'running', container('web-app-1', 'running')),
      service('db', 'running', container('web-db-1', 'running')),
    ]);
    more('db');
    choose('Down');
    expect(screen.getByRole('dialog', { name: 'Take down db?' })).toBeTruthy();
    click('Take down');
    await waitFor(() => expect(sent('POST')).toHaveLength(1));
    expect(sent('POST')[0].body).toEqual({ command: 'down', options: [], services: ['db'] });
  });

  it('stops and restarts whatever runs, without asking', async () => {
    const { sent } = await openStack([
      service(
        'app',
        'partial',
        container('web-app-1', 'running'),
        container('web-app-2', 'exited')
      ),
      service('loop', 'starting', container('web-loop-1', 'restarting')),
    ]);
    for (const target of ['', ' app', ' loop']) {
      expect(quick(`docker compose restart${target}`)).toBeTruthy();
    }
    expect(quick('docker compose stop')).toBeTruthy();
    expect(more('app')).toEqual(['Up', 'Start', 'Stop', 'Pull', 'Down']);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(more('loop')).toEqual(['Up', 'Stop', 'Pull', 'Down']);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    fireEvent.click(quick('docker compose restart') as HTMLElement);
    await waitFor(() => expect(sent('POST')).toHaveLength(1));
    expect(quick('docker compose restart app')?.disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'More actions for app' }) as HTMLButtonElement).disabled
    ).toBe(true);
  });

  it('keep the most useful one of each service in reach', async () => {
    const { sent } = await openStack([
      service('app', 'stopped', container('web-app-1', 'exited')),
      service('db', 'missing', container('web-db-1', 'not created')),
    ]);
    expect(quick('docker compose up db')).toBeTruthy();
    fireEvent.click(quick('docker compose start app') as HTMLElement);
    await waitFor(() => expect(sent('POST')).toHaveLength(1));
    expect(sent('POST')[0].body).toEqual({ command: 'start', options: [], services: ['app'] });
  });

  it('offers only up and pull before anything exists', async () => {
    await openStack([service('app', 'missing', container('web-app-1', 'not created'))]);
    for (const command of ['up', 'pull']) expect(quick(`docker compose ${command}`)).toBeTruthy();
    for (const command of ['start', 'stop', 'restart', 'down']) {
      expect(quick(`docker compose ${command}`)).toBeNull();
    }
    expect(more('app')).toEqual(['Pull']);
  });

  it('are not shown without permission to manage', async () => {
    await openStack([service('app', 'running', container('web-app-1', 'running'))], {
      permissions: ['stacks.read'],
    });
    expect(quick('docker compose up')).toBeNull();
    expect(quick('docker compose restart app')).toBeNull();
    expect(screen.queryByRole('button', { name: /^More actions/ })).toBeNull();
  });

  it('open a terminal in a running container', async () => {
    await openStack([
      service(
        'app',
        'partial',
        container('web-app-1', 'exited'),
        container('web-app-2', 'running')
      ),
    ]);
    click('Open terminal for app');
    expect(openTerminal.mock.calls[0][0]).toMatchObject({ containerName: 'web-app-2' });
  });
});

describe('services', () => {
  const services = [service('app', 'stopped', container('web-app-1', 'exited'))];

  it('open from the overview with a real button', async () => {
    await openStack(services);
    click('app');
    expect(await screen.findByRole('heading', { name: 'app' })).toBeTruthy();
    expect(screen.getAllByText('web-app-1')).not.toHaveLength(0);
  });

  it('are on the overview, which old links to the services section open', async () => {
    await openStack(services, { tab: '?tab=services' });
    expect(screen.queryByRole('tab', { name: /services/i })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Overview' }).getAttribute('aria-selected')).toBe(
      'true'
    );
    expect(screen.getByText('Stopped')).toBeTruthy();
  });

  it('say when a container could not start', async () => {
    await openStack([
      service('app', 'failed', container('web-app-1', 'created', { exit_code: 127 })),
      service('db', 'starting', container('web-db-1', 'created', { exit_code: 0 })),
    ]);
    expect(screen.getByText('Could not start (code 127)')).toBeTruthy();
    click('app');
    expect(await screen.findByText('Could not start (127)')).toBeTruthy();
    click('Overview');
    fireEvent.click(await screen.findByRole('button', { name: 'db' }));
    expect(await screen.findByText('Created', { selector: 'span' })).toBeTruthy();
  });

  it('resize the log area by keyboard', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(1000);
    await openStack(services);
    click('app');
    const divider = await screen.findByRole('separator', { name: 'Resize the logs' });
    const height = () => Number(divider.getAttribute('aria-valuenow'));
    expect(height()).toBe(300);
    fireEvent.keyDown(divider, { key: 'ArrowUp' });
    expect(height()).toBeGreaterThan(300);
    fireEvent.keyDown(divider, { key: 'End' });
    expect(height()).toBe(700);
    fireEvent.pointerDown(divider, { clientY: 300, pointerId: 1 });
    fireEvent.pointerMove(divider, { clientY: 500, pointerId: 1 });
    expect(height()).toBe(500);
  });
});

describe('the overview of a service', () => {
  const statistics = (service_name: string, change: object = {}) => ({
    name: `web-${service_name}-1`,
    service_name,
    state: 'running',
    cpu_usage_cores: 0.002,
    memory_working_set_bytes: 20 * 1024 ** 2,
    memory_limit_bytes: null,
    memory_percent_of_limit: null,
    oom_kills: 0,
    ...change,
  });
  const measured = (...containers: object[]) => ({
    [`GET ${STACK}/stats`]: reply({ host: {}, containers }),
  });

  it('counts only labels someone wrote, and shows them on the service', async () => {
    const labels = { 'traefik.enable': 'true', owner: 'anna' };
    await openStack([
      { ...service('app', 'running', container('web-app-1', 'running')), labels },
      service(
        'db',
        'running',
        container('web-db-1', 'running', { labels: { 'com.docker.compose.project': 'web' } })
      ),
    ]);
    expect(row('db').queryByText(/label/)).toBeNull();
    fireEvent.click(row('app').getByRole('button', { name: '2 labels' }));
    expect(await screen.findByText('traefik.enable', {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByText('anna')).toBeTruthy();
  });

  it('shows published ports and says when only the server itself can reach one', async () => {
    const ports = [
      { private: 80, public: 8080, host_ip: '0.0.0.0', type: 'tcp' },
      { private: 80, public: 8080, host_ip: '::', type: 'tcp' },
      { private: 53, public: 5353, host_ip: '0.0.0.0', type: 'udp' },
      { private: 9000, public: 9000, host_ip: '127.0.0.1', type: 'tcp' },
      { private: 443, type: 'tcp' },
    ];
    await openStack([service('app', 'running', container('web-app-1', 'running', { ports }))]);
    expect(row('app').getByText('8080, 5353/udp')).toBeTruthy();
    expect(row('app').getByText('9000 only on this server')).toBeTruthy();
    expect(row('app').queryByText(/443/)).toBeNull();
  });

  it('shows usage, a full memory limit and containers killed for lack of memory', async () => {
    await openStack(
      [
        service('app', 'running', container('web-app-1', 'running')),
        service('db', 'running', container('web-db-1', 'running')),
      ],
      {
        routes: measured(
          statistics('app'),
          statistics('db', {
            cpu_usage_cores: 1.5,
            memory_working_set_bytes: 61 * 1024 ** 2,
            memory_limit_bytes: 64 * 1024 ** 2,
            memory_percent_of_limit: 95.3,
            oom_kills: 2,
          })
        ),
      }
    );
    expect(await row('app').findByText('20 MiB')).toBeTruthy();
    expect(row('app').getByText('0.2%')).toBeTruthy();
    expect(row('app').queryByText(/limit|killed/)).toBeNull();
    expect(row('db').getByText('150%')).toBeTruthy();
    expect(row('db').getByText('95% of its 64 MiB memory limit')).toBeTruthy();
    expect(row('db').getByText('killed 2 times for lack of memory')).toBeTruthy();
  });

  it('never shows a usage it could not read', async () => {
    await openStack([service('app', 'running', container('web-app-1', 'running'))], {
      routes: { [`GET ${STACK}/stats`]: serverError(500, 'no stats') },
    });
    expect(await row('app').findAllByText('unknown', {}, { timeout: 4000 })).toHaveLength(2);
  });
});

describe('the page of a service', () => {
  const PAGE = { tab: '?service=app', ready: 'web-app-1' };
  const running = (more: Partial<Container> = {}) =>
    service('app', 'running', container('web-app-1', 'running', more));
  const section = (title: string) =>
    within(screen.getByRole('heading', { name: title }).closest('section') as HTMLElement);

  it('opens from its address and leads back to the overview', async () => {
    await openStack([running()], PAGE);
    expect(screen.getByRole('heading', { name: 'app' })).toBeTruthy();
    click('Overview');
    expect(await screen.findByText('1 of 1 services ready')).toBeTruthy();
    click('app');
    expect(await screen.findByRole('heading', { name: 'app' })).toBeTruthy();
  });

  it('says when the service in the address does not exist', async () => {
    await openStack([running()], { tab: '?service=gone', ready: 'Service not found' });
  });

  it('shows its own variables, those from the compose file first', async () => {
    const variable = (key: string, value: string, source: string) => ({ key, value, source });
    await openStack([running()], {
      ...PAGE,
      routes: {
        [`GET ${STACK}/environment`]: reply({
          services: {
            app: [
              {
                variables: [
                  variable('MODE', 'production', 'compose'),
                  variable('DATABASE_URL', 'postgres://app:***@db', 'compose'),
                  variable('PATH', '/usr/bin', 'runtime'),
                ],
              },
            ],
            db: [{ variables: [variable('PGDATA', '/data', 'compose')] }],
          },
        }),
      },
    });
    const variables = section('Environment variables');
    expect(await variables.findByText('production')).toBeTruthy();
    expect(variables.getByText('postgres://app:***@db')).toBeTruthy();
    expect(variables.getByText('1 more in the container')).toBeTruthy();
    expect(variables.queryByText('PGDATA')).toBeNull();
  });

  it('says why the variables could not be read', async () => {
    await openStack([running()], {
      ...PAGE,
      routes: { [`GET ${STACK}/environment`]: serverError(500, 'docker is busy') },
    });
    expect(await screen.findByText('docker is busy', {}, { timeout: 4000 })).toBeTruthy();
  });

  it('separates labels by origin and names the version the image states', async () => {
    const labels = {
      owner: 'anna',
      'com.docker.compose.project': 'web',
      'org.opencontainers.image.version': '8.0.0',
    };
    await openStack([{ ...running({ labels }), labels: { owner: 'anna' } }], PAGE);
    const shown = section('Labels');
    expect(shown.getByText('anna')).toBeTruthy();
    expect(shown.getByText('1 in the container')).toBeTruthy();
    expect(shown.getByText('1 from Compose')).toBeTruthy();
    expect(screen.getByText('The image says').nextElementSibling?.textContent).toBe('8.0.0');
  });

  it('names volumes and networks and leads to them', async () => {
    const project = { 'com.docker.compose.project': 'web' };
    const more: Partial<Container> = {
      labels: project,
      networks: [{ name: 'web_default', ip_address: '172.20.0.2', aliases: ['app', 'api'] }],
      mounts: [
        {
          type: 'volume',
          source: '/var/lib/docker/volumes/web_data/_data',
          destination: '/data',
          rw: true,
        },
        { type: 'bind', source: '/srv/conf', destination: '/conf', rw: false },
      ],
    };
    await openStack([running(more)], {
      ...PAGE,
      routes: {
        [`GET ${STACK}/networks`]: reply({ networks: [{ name: 'default', exists: true }] }),
        [`GET ${STACK}/volumes`]: reply({
          volumes: [
            {
              name: 'data',
              exists: true,
              used_by: [
                { container_name: 'web-app-1', service_name: 'app', mounts: [{ target: '/data' }] },
              ],
            },
          ],
        }),
      },
    });
    expect(screen.queryByText(/_data/)).toBeNull();
    expect(screen.getByText('/srv/conf')).toBeTruthy();
    expect(screen.getByText(/reachable as app, api/)).toBeTruthy();
    click('data');
    expect(await screen.findByRole('heading', { name: 'data' })).toBeTruthy();
  });

  it('tells when a stopped container ended and does not invent a code for a running one', async () => {
    await openStack(
      [
        service(
          'app',
          'partial',
          container('web-app-1', 'exited', { exit_code: 1, finished: ago(2), restart_count: 4 }),
          container('web-app-2', 'running', { exit_code: 0, finished: ago(9) })
        ),
      ],
      PAGE
    );
    expect(screen.getByText('2 hours ago, with code 1')).toBeTruthy();
    expect(screen.getByText('4 times')).toBeTruthy();
    expect(screen.getByText('9 hours ago')).toBeTruthy();
  });

  it('shows the usage of each container', async () => {
    await openStack([running()], {
      ...PAGE,
      routes: {
        [`GET ${STACK}/stats`]: reply({
          host: {},
          containers: [
            {
              name: 'web-app-1',
              service_name: 'app',
              state: 'running',
              cpu_usage_cores: 0.5,
              cpu_user_seconds: 1,
              cpu_limit_cores: null,
              cpu_percent_of_host: 5,
              memory_working_set_bytes: 20 * 1024 ** 2,
              memory_limit_bytes: null,
              memory_percent_of_host: 1,
            },
          ],
        }),
      },
    });
    expect(await screen.findByText('20 MiB')).toBeTruthy();
  });

  it('opens the logs over the whole screen on a phone', async () => {
    await openStack([running()], { ...PAGE, phone: true });
    expect(screen.queryByRole('separator')).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    click('Logs');
    expect(screen.getByRole('region', { name: 'Logs of app' })).toBeTruthy();
    click('Close');
    expect(screen.queryByRole('region', { name: 'Logs of app' })).toBeNull();
  });
});

describe('problems on the overview', () => {
  const problems = () => within(screen.getByRole('region', { name: 'Problems' }));

  it('name the exit code and when it ended', async () => {
    await openStack([
      service(
        'app',
        'stopped',
        container('web-app-1', 'exited', { exit_code: 137, finished: ago(2) })
      ),
    ]);
    expect(problems().getByText('Stopped with code 137, 2 hours ago')).toBeTruthy();
  });

  it('show what the failed health check said', async () => {
    const log = [
      { start: ago(2), exit_code: 0, output: 'fine' },
      { start: ago(1), exit_code: 1, output: 'cannot connect to cache\n' },
    ];
    await openStack([
      service(
        'app',
        'unhealthy',
        container('web-app-1', 'running', { health: { status: 'unhealthy', log } })
      ),
    ]);
    expect(problems().getByText('cannot connect to cache')).toBeTruthy();
    expect(problems().queryByText('fine')).toBeNull();
  });

  it('include a container that keeps restarting', async () => {
    await openStack([
      service(
        'app',
        'starting',
        container('web-app-1', 'restarting', { restart_count: 12, exit_code: 3 })
      ),
    ]);
    expect(problems().getByText('Keeps restarting, last exit code 3')).toBeTruthy();
    expect(row('app').getByText('restarted 12 times')).toBeTruthy();
    expect(row('app').getByText('Restarting')).toBeTruthy();
    fireEvent.click(problems().getByRole('button', { name: 'Logs of app' }));
    expect(await screen.findByRole('heading', { name: 'app' })).toBeTruthy();
  });

  it('are absent when everything is fine', async () => {
    await openStack([service('app', 'running', container('web-app-1', 'running'))]);
    expect(screen.queryByRole('region', { name: 'Problems' })).toBeNull();
    expect(screen.queryByText(/restarted/)).toBeNull();
  });
});

describe('the cards on the overview', () => {
  const BACKUPS = `GET ${STACK}/backups?limit=1&offset=0`;
  const SCAN = `GET ${STACK}/vulnscan`;
  const card = (name: RegExp) =>
    screen.findByRole(/last/i.test(name.source) ? 'link' : 'button', { name });
  const operation = (stack_name: string, change: object = {}) => ({
    id: 1,
    stack_name,
    command: 'up',
    success: true,
    is_incomplete: false,
    start_time: ago(3),
    created_at: ago(3),
    ...change,
  });

  it('say what has never been done', async () => {
    await openStack([], {
      permissions: [...ALL, 'backups.read'],
      routes: {
        [SCAN]: serverError(404, 'no scan'),
        [BACKUPS]: reply({ configured: true, enabled: true, runs: [], total: 0 }),
        [LOGS]: { body: { success: true, data: [], meta: { totalCount: 0 } } },
      },
    });
    expect((await card(/^Security/)).textContent).toContain('Never scanned');
    expect((await card(/^Backup/)).textContent).toContain('None yet');
    expect((await card(/^Your last/)).textContent).toContain('None yet');
    expect((await card(/^Image updates/)).textContent).toContain('No containers');
  });

  it('show the newest results and open their section', async () => {
    const run = { id: 'b', status: 'failed', started_at: ago(5), size_bytes: 0 };
    await openStack([service('app', 'running', container('web-app-1', 'running'))], {
      permissions: [...ALL, 'backups.read'],
      routes: {
        [SCAN]: reply({
          scan: { status: 'completed', started_at: ago(1), full_coverage: true },
          summary: { critical: 2, high: 7, total: 40 },
        }),
        [BACKUPS]: reply({ configured: true, enabled: true, runs: [run], total: 1 }),
        [LOGS]: {
          body: {
            success: true,
            data: [
              operation('web-other', { command: 'down' }),
              operation('web', { success: false }),
            ],
            meta: { totalCount: 2 },
          },
        },
        'GET /api/v1/servers/1/image-updates': reply({
          checks_enabled: true,
          updates: [],
          up_to_date: [checked('app')],
        }),
      },
    });
    expect((await card(/^Security/)).textContent).toContain('2 critical, 7 high');
    expect((await card(/^Backup/)).textContent).toContain('Failed');
    expect((await card(/^Your last/)).textContent).toMatch(/Up.*failed, 3 hours ago/);
    expect((await card(/^Image updates/)).textContent).toMatch(/Up to date.*4 hours ago/);
    fireEvent.click(await card(/^Image updates/));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Images' }).getAttribute('aria-selected')).toBe('true')
    );
  });

  it('read unknown when a source fails', async () => {
    await openStack([], {
      permissions: [...ALL, 'backups.read'],
      routes: { [BACKUPS]: serverError(502, 'agent gone') },
    });
    await waitFor(
      () =>
        expect(screen.getByRole('button', { name: /^Backup/ }).textContent).toContain('agent gone'),
      { timeout: 4000 }
    );
    expect(screen.getByRole('button', { name: /^Backup/ }).textContent).toContain('unknown');
  });

  it('leave out backups without permission and do not ask for them', async () => {
    const { requests } = await openStack([]);
    expect(screen.queryByRole('button', { name: /^Backup/ })).toBeNull();
    expect(requests.some(({ url }) => url.includes('/backups'))).toBe(false);
  });
});

describe('image updates', () => {
  const UPDATES = 'GET /api/v1/servers/1/image-updates';
  const services = [
    {
      ...service(
        'app',
        'running',
        container('web-app-1', 'running', { image: 'ghcr.io/acme/app:1' })
      ),
    },
    { ...service('db', 'running', container('web-db-1', 'running', { image: 'postgres:17' })) },
  ];
  const card = () => screen.findByRole('button', { name: /^Image updates/ });

  it.each([
    ['off', { checks_enabled: false, updates: [] }, 'Checks are off'],
    ['waiting', { checks_enabled: true, updates: [] }, 'Not checked'],
    [
      'partly left out',
      {
        checks_enabled: true,
        updates: [],
        up_to_date: [checked('app')],
        skipped_registries: ['docker.io'],
      },
      '1 of 2 up to date',
    ],
    [
      'all current',
      { checks_enabled: true, updates: [], up_to_date: [checked('app'), checked('db')] },
      'Up to date',
    ],
    [
      'one new',
      {
        checks_enabled: true,
        updates: [checked('db', { update_available: true })],
        up_to_date: [checked('app')],
      },
      '1 available',
    ],
  ])('on the overview: %s', async (_, answer, expected) => {
    await openStack(services, { routes: { [UPDATES]: reply(answer) } });
    await waitFor(async () => expect((await card()).textContent).toContain(expected));
  });

  it('say for each image whether it is current or why it is not checked', async () => {
    const image = (container_name: string, image_name: string, image_id: string) => ({
      container_name,
      image_name,
      image_id,
      image_info: { size: 1024, created: ago(48), config: {}, rootfs: {} },
      image_history: [],
    });
    await openStack(
      [
        services[0],
        services[1],
        service(
          'worker',
          'running',
          container('web-worker-1', 'running', { image: 'ghcr.io/acme/app:1' })
        ),
      ],
      {
        tab: '?tab=images',
        ready: 'postgres:17',
        routes: {
          [UPDATES]: reply({
            checks_enabled: true,
            updates: [],
            up_to_date: [checked('app'), checked('worker')],
            skipped_registries: ['docker.io'],
          }),
          [`GET ${STACK}/images`]: reply({
            images: [
              image('web-app-1', 'ghcr.io/acme/app:1', 'sha256:a'),
              image('web-worker-1', 'ghcr.io/acme/app:1', 'sha256:a'),
              image('web-db-1', 'postgres:17', 'sha256:b'),
            ],
          }),
        },
      }
    );
    expect(screen.getAllByRole('article')).toHaveLength(2);
    const app = within(screen.getByRole('article', { name: 'ghcr.io/acme/app:1' }));
    expect(app.getByText('Up to date')).toBeTruthy();
    expect(app.getByText(/checked 4 hours ago/)).toBeTruthy();
    expect(
      within(screen.getByRole('article', { name: 'postgres:17' })).getByText(
        'Images from docker.io are not checked'
      )
    ).toBeTruthy();
    fireEvent.click(app.getByRole('button', { name: 'worker' }));
    expect(await screen.findByRole('heading', { name: 'worker' })).toBeTruthy();
  });
});

describe('the environment section', () => {
  it('has its own tab and lists the compose file first', async () => {
    const variable = (key: string, source: string) => ({ key, value: 'x', source });
    await openStack([], {
      tab: '?tab=environment',
      ready: 'MODE',
      routes: {
        [`GET ${STACK}/environment`]: reply({
          services: {
            app: [{ variables: [variable('A_PATH', 'runtime'), variable('MODE', 'compose')] }],
          },
        }),
      },
    });
    expect(screen.getByRole('tab', { name: 'Environment' }).getAttribute('aria-selected')).toBe(
      'true'
    );
    expect(screen.getAllByRole('term').map(({ textContent }) => textContent)).toEqual([
      'MODE',
      'A_PATH',
    ]);
  });
});

describe('volumes', () => {
  const unnamed = 'ab'.repeat(32);
  const resources = {
    [`GET ${STACK}/volumes`]: reply({
      volumes: [
        {
          name: unnamed,
          exists: true,
          driver: 'local',
          used_by: [
            { container_name: 'web-app-1', service_name: 'app', mounts: [{ target: '/export' }] },
          ],
        },
        { name: 'spare', exists: true, driver: 'local', used_by: [] },
      ],
    }),
    [`GET ${STACK}/networks`]: reply({
      networks: [
        {
          name: 'default',
          exists: true,
          ipam: { config: [{ subnet: '172.20.0.0/16' }] },
          containers: { a: { name: 'web-app-1' }, b: { name: 'web-db-1' } },
        },
      ],
    }),
  };

  it('without a name are told by their path and service', async () => {
    await openStack([], { tab: '?tab=resources', routes: resources, ready: 'Unnamed volume' });
    expect(screen.queryByText(unnamed)).toBeNull();
    expect(screen.getByRole('button', { name: /Unnamed volume.*\/export in app/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /spare.*not used/ })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /default.*172\.20\.0\.0\/16.*2 containers/ })
    ).toBeTruthy();
  });

  it.each([
    [`volume=${unnamed}`, 'Unnamed volume'],
    ['network=default', 'default'],
  ])('and networks open from the address: %s', async (search, title) => {
    await openStack([], { tab: `?tab=resources&${search}`, routes: resources, ready: title });
    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    click('Resources');
    expect(await screen.findByText('spare')).toBeTruthy();
  });
  const volumes = [
    { name: 'bind:/stacks/web/conf', exists: true, driver: 'bind' },
    { name: 'data', exists: true, driver: 'local' },
    { name: 'spare', exists: false, driver: 'local' },
  ];
  const routes = { [`GET ${STACK}/volumes`]: reply({ volumes }) };

  it('do not include mounted folders in their number', async () => {
    await openStack([], { routes });
    expect(screen.getByRole('button', { name: /1 of 2 volumes/ })).toBeTruthy();
  });

  it('are listed apart from mounted folders', async () => {
    await openStack([], { routes, tab: '?tab=resources' });
    expect(screen.getByText('Mounted folders')).toBeTruthy();
    expect(screen.queryByText(/bind:/)).toBeNull();
    click(/\/stacks\/web\/conf/);
    expect(await screen.findByRole('heading', { name: '/stacks/web/conf' })).toBeTruthy();
  });
});

it('documents ports without inventing a published one', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  const ports = [
    { private: 80, type: 'tcp' },
    { private: 443, public: 8443, type: 'tcp' },
    { private: 443, public: 8443, type: 'tcp' },
  ];
  await openStack([service('app', 'running', container('web-app-1', 'running', { ports }))]);
  click('Documentation');
  choose('Copy to clipboard');
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  expect(writeText.mock.calls[0][0]).toContain('**Ports**: 80/tcp, 8443:443/tcp\n');
});

it('stays open when a later refresh fails', async () => {
  let fail = false;
  const stack = reply({ name: 'web', services: [service('app', 'missing')] });
  await openStack([], {
    routes: {
      [`GET ${STACK}`]: () => (fail ? serverError(502, 'agent gone') : stack),
    },
  });
  fail = true;
  fireEvent.click(screen.getByTitle('Refresh all data'));
  expect(
    await screen.findByText('The stack could not be loaded', {}, { timeout: 4000 })
  ).toBeTruthy();
  expect(screen.getByText('agent gone')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'app' })).toBeTruthy();
});

it('says why the stack could not be read', async () => {
  await openStack([], {
    ready: 'Error loading stack details',
    routes: { [`GET ${STACK}`]: serverError(422, 'more than one compose file found') },
  });
  expect(screen.getByText('more than one compose file found')).toBeTruthy();
});

it.each([
  [['stacks.read', 'stacks.manage'], 'Advanced operations', 'Compose Editor'],
  [['stacks.read', 'files.read', 'files.write'], 'Compose Editor', 'Advanced operations'],
])('with %j offers %s but not %s', async (permissions, offered, hidden) => {
  await openStack([], { permissions });
  expect(screen.getByTitle(offered)).toBeTruthy();
  expect(screen.queryByTitle(hidden)).toBeNull();
});

it.each([
  ['logs', 'view logs'],
  ['files', 'view files'],
  ['secrets', 'manage secrets'],
  ['backups', 'view backups'],
])('refuses a direct link to %s without permission', async (tab, action) => {
  await openStack([], { tab: `?tab=${tab}`, permissions: ['stacks.read'] });
  expect(screen.getByText(new RegExp(`don't have permission to ${action}`, 'i'))).toBeTruthy();
});
