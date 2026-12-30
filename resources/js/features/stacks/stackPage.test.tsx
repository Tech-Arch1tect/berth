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
    [START]: reply({ operationId: 'op-1' }),
    ...routes,
  };
  const api = renderWithApi(
    <OperationsProvider>
      <RouterProvider router={router as never} />
    </OperationsProvider>,
    new Proxy(known, { get: (all, key: string) => all[key] ?? reply({}) })
  );
  await screen.findAllByText(ready, {}, { timeout: 4000 });
  await act(async () => undefined);
  return api;
}

const quick = (title: string) => screen.queryByTitle(title) as HTMLButtonElement | null;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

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
    fireEvent.click(quick('docker compose down db') as HTMLElement);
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
      expect(quick(`docker compose stop${target}`)).toBeTruthy();
      expect(quick(`docker compose restart${target}`)).toBeTruthy();
    }
    expect(quick('docker compose start app')).toBeTruthy();
    expect(quick('docker compose start loop')).toBeNull();
    fireEvent.click(quick('docker compose restart') as HTMLElement);
    await waitFor(() => expect(sent('POST')).toHaveLength(1));
    expect(quick('docker compose stop app')?.disabled).toBe(true);
  });

  it('offers only up and pull before anything exists', async () => {
    await openStack([service('app', 'missing', container('web-app-1', 'not created'))]);
    for (const command of ['up', 'pull']) expect(quick(`docker compose ${command}`)).toBeTruthy();
    for (const command of ['start', 'stop', 'restart', 'down']) {
      expect(quick(`docker compose ${command}`)).toBeNull();
      expect(quick(`docker compose ${command} app`)).toBeNull();
    }
  });

  it('are not shown without permission to manage', async () => {
    await openStack([service('app', 'running', container('web-app-1', 'running'))], {
      permissions: ['stacks.read'],
    });
    expect(quick('docker compose up')).toBeNull();
    expect(quick('docker compose up app')).toBeNull();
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

  it('show their state in the services section', async () => {
    await openStack(services, { tab: '?tab=services' });
    expect(screen.getByText('Stopped')).toBeTruthy();
    click(/^app/);
    expect(await screen.findByRole('heading', { name: 'app' })).toBeTruthy();
  });

  it('say when a container could not start', async () => {
    await openStack([
      service('app', 'failed', container('web-app-1', 'created', { exit_code: 127 })),
      service('db', 'starting', container('web-db-1', 'created', { exit_code: 0 })),
    ]);
    expect(screen.getByText('Could not start (code 127)')).toBeTruthy();
    click('app');
    expect(await screen.findByText('Could not start (127)')).toBeTruthy();
    click('Services');
    click('db');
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

describe('volumes', () => {
  const volumes = [
    { name: 'bind:/stacks/web/conf', exists: true, driver: 'bind' },
    { name: 'data', exists: true, driver: 'local' },
    { name: 'spare', exists: false, driver: 'local' },
  ];
  const routes = { [`GET ${STACK}/volumes`]: reply({ volumes }) };

  it('do not include mounted folders in their number', async () => {
    await openStack([], { routes });
    expect(screen.getByText(/volumes active/).parentElement?.textContent).toMatch(/^1\/2/);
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
  fireEvent.click(screen.getByTitle('Copy documentation to clipboard'));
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
