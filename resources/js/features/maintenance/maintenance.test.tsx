import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContainerInfo, MaintenanceInfo, VolumeInfo } from '../../api/generated/models';
import {
  renderWithApi,
  serverError,
  type ApiReply,
  type ApiRoutes,
} from '../../shared/testing/renderWithApi';
import Maintenance from './pages/Maintenance';

vi.mock('../../shared/auth/auth-context', () => ({
  useAuth: () => ({ isAuthenticated: true, user: { roles: [] } }),
  getAccessToken: () => 'token',
}));

const BASE = '/api/v1/servers/1';
const INFO = `GET ${BASE}/maintenance/info`;
const PRUNE = `POST ${BASE}/maintenance/prune`;
const DELETE = `DELETE ${BASE}/maintenance/resource`;
const CREATED = '2026-11-01T10:00:00Z';
const reply = (data: unknown): ApiReply => ({ body: { success: true, data } });

const compose = (project: string, service = 'web') => ({
  'com.docker.compose.project': project,
  'com.docker.compose.service': service,
});
const container = (name: string, change: Partial<ContainerInfo> = {}): ContainerInfo => ({
  id: `${name}-0123456789abcdef`,
  name,
  image: 'nginx:1',
  image_id: 'aaaaaaaaaaaaaaaa',
  volumes: [],
  networks: [],
  state: 'running',
  status: 'Up 2 hours',
  created: CREATED,
  size: 0,
  labels: {},
  removal: 'never',
  ...change,
});
const volume = (name: string, change: Partial<VolumeInfo> = {}): VolumeInfo => ({
  name,
  driver: 'local',
  mountpoint: `/var/lib/docker/volumes/${name}/_data`,
  created: CREATED,
  size: 1024,
  labels: {},
  anonymous: false,
  unused: false,
  removal: 'never',
  ...change,
});

const info = (
  containers = [
    container('app-web', { labels: { ...compose('app'), 'traefik.enable': 'true' } }),
    container('old-job', {
      state: 'exited',
      status: 'Exited (1) 3 days ago',
      removal: 'always',
      labels: compose('gone'),
    }),
  ],
  volumes = [
    volume('app_data', { size: 4096, labels: compose('app') }),
    volume('gone_data', {
      size: 2048,
      unused: true,
      removal: 'with_all',
      labels: compose('gone'),
    }),
  ]
): MaintenanceInfo => {
  const size = (items: { size: number }[]) => items.reduce((sum, item) => sum + item.size, 0);
  const unused = volumes.filter((item) => item.unused);
  return {
    system_info: {
      version: '29.1.0',
      api_version: '1.52',
      architecture: 'x86_64',
      os: 'Debian 13',
      kernel_version: '7.0.14',
      total_memory: 8 * 1024 ** 3,
      ncpu: 4,
      storage_driver: 'overlay2',
      docker_root_dir: '/var/lib/docker',
    },
    image_summary: {
      total: { count: 2, size: 10 * 1024 ** 2 },
      unused_count: 1,
      images: [
        {
          id: 'aaaaaaaaaaaaaaaa',
          tags: ['nginx:1'],
          size: 8 * 1024 ** 2,
          shared_size: -1,
          created: CREATED,
          containers: 1,
          dangling: false,
          unused: false,
          removal: 'never',
        },
        {
          id: 'bbbbbbbbbbbbbbbb',
          tags: [],
          size: 2 * 1024 ** 2,
          shared_size: 1024 ** 2,
          created: CREATED,
          containers: 0,
          dangling: true,
          unused: true,
          removal: 'always',
        },
      ],
    },
    container_summary: {
      total: { count: containers.length, size: size(containers) },
      running_count: containers.filter(({ state }) => state === 'running').length,
      containers,
    },
    volume_summary: {
      total: { count: volumes.length, size: size(volumes) },
      unused: { count: unused.length, size: size(unused) },
      volumes,
    },
    network_summary: {
      total_count: 1,
      unused_count: 0,
      networks: [
        {
          id: 'cccccccccccccccc',
          name: 'bridge',
          driver: 'bridge',
          scope: 'local',
          created: CREATED,
          internal: false,
          labels: {},
          unused: false,
          subnet: '172.17.0.0/16',
          removal: 'never',
        },
      ],
    },
    build_cache_summary: {
      total: { count: 1, size: 3 * 1024 ** 2 },
      cache: [
        {
          id: 'cache-1',
          type: 'regular',
          description: 'RUN npm ci',
          size: 3 * 1024 ** 2,
          created: CREATED,
          last_used: null,
          usage_count: 2,
          in_use: false,
          shared: false,
          removal: 'always',
        },
      ],
    },
    system_cleanup_covers: ['images', 'containers', 'networks', 'build_cache'],
    last_updated: new Date().toISOString(),
  };
};

async function open(search = '', change: ApiRoutes = {}, write = true) {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/servers/$serverid/maintenance',
        component: Maintenance,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [`/servers/1/maintenance${search}`] }),
  });
  const api = renderWithApi(<RouterProvider router={router as never} />, {
    [`GET ${BASE}`]: reply({ server: { id: 1, name: 'local' } }),
    [`GET ${BASE}/maintenance/permissions`]: reply({ maintenance: { read: true, write } }),
    [`GET ${BASE}/registries/permissions`]: reply({}),
    [`GET ${BASE}/stacks`]: reply({ stacks: [{ name: 'app' }] }),
    [INFO]: reply(info()),
    ...change,
  });
  await waitFor(() => expect(api.sent('GET').length).toBeGreaterThan(2));
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  return { ...api, router };
}
const click = async (role: string, name: string | RegExp) => {
  fireEvent.click(screen.getAllByRole(role, { name })[0]);
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
};
const selected = (name: string | RegExp) =>
  screen.getByRole('tab', { name }).getAttribute('aria-selected') === 'true';
const names = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent);
const details = () => within(screen.getByRole('region', { name: /details$/i }));

beforeEach(() => {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1400);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('reading the Docker state', () => {
  it('gives the reason when it cannot be read', async () => {
    await open('', { [INFO]: serverError(500, 'agent said: disk usage timed out') });
    expect(screen.getByText('agent said: disk usage timed out')).toBeTruthy();
  });

  it('says that a refresh failed and keeps the figures on screen', async () => {
    let answers = 0;
    await open('', {
      [INFO]: () => (answers++ === 0 ? reply(info()) : serverError(500, 'agent is gone')),
    });
    await click('button', /refresh/i);
    expect(screen.getByRole('alert').textContent).toContain('agent is gone');
    expect(screen.getByText('Debian 13')).toBeTruthy();
  });
});

describe('sections in the address', () => {
  it('opens the section and filter named in the address', async () => {
    await open('?tab=volumes&show=unused');
    expect(selected(/volumes/i)).toBe(true);
    expect(names()).toEqual(['gone_data']);
  });

  it('goes back to the section before', async () => {
    const { router } = await open();
    await click('tab', /containers/i);
    expect(router.state.location.search).toEqual({ tab: 'containers' });
    await act(async () => {
      router.history.back();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(selected('Overview')).toBe(true);
  });

  it.each(['?tab=nonsense', '?tab=cleanup'])(
    'opens the overview for %s without write access',
    async (search) => {
      await open(search, {}, false);
      expect(selected('Overview')).toBe(true);
      expect(screen.queryByRole('tab', { name: 'Cleanup' })).toBeNull();
    }
  );
});

describe('the overview', () => {
  it('opens a list already filtered from its figure', async () => {
    await open();
    await click('link', '1 unused · 2 KiB');
    expect(names()).toEqual(['gone_data']);
  });

  it('names containers that are not running and unhealthy ones only when there are any', async () => {
    await open();
    expect(screen.getByRole('link', { name: '1 not running' })).toBeTruthy();
    expect(screen.queryByText(/unhealthy/)).toBeNull();
    cleanup();
    await open('', {
      [INFO]: reply(info([container('sick', { status: 'Up 2 hours (unhealthy)' })])),
    });
    await click('link', '1 unhealthy');
    expect(names()).toEqual(['sick']);
  });
});

describe('the lists', () => {
  it('shows the stack and links it only when Berth knows it', async () => {
    await open('?tab=volumes');
    expect(screen.getByRole('link', { name: 'app' }).getAttribute('href')).toBe(
      '/servers/1/stacks/app'
    );
    expect(screen.getByText('gone')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'gone' })).toBeNull();
  });

  it('finds entries by their stack and labels', async () => {
    await open('?tab=containers');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'traefik' } });
    expect(names()).toEqual(['app-web']);
  });

  it('shows labels from Compose apart from the others and says why deletion is blocked', async () => {
    await open('?tab=containers');
    await click('button', 'app-web');
    expect(details().getByText('traefik.enable')).toBeTruthy();
    expect(details().getByText('2 labels from Compose')).toBeTruthy();
    expect(
      details().getByText('This container is running. Stop it before removing it.')
    ).toBeTruthy();
    expect(details().queryByRole('button', { name: /^delete/i })).toBeNull();
  });

  it('spells out the exit code and shortens the ID of an untagged image', async () => {
    const image = `sha256:785cd187a48c${'0'.repeat(52)}`;
    await open('?tab=containers', {
      [INFO]: reply(
        info([container('job', { image, state: 'exited', status: 'Exited (137) 2 days ago' })])
      ),
    });
    const row = within(screen.getByRole('row', { name: /job/ }));
    expect(row.getByText('<untagged> 785cd187a48c')).toBeTruthy();
    expect(row.getByText('code 137, 2 days ago')).toBeTruthy();
  });

  it('lists the build cache', async () => {
    await open('?tab=build-cache');
    expect(names()).toEqual(['RUN npm ci']);
    await click('button', 'RUN npm ci');
    expect(details().getByText('never')).toBeTruthy();
  });

  it('does not invent a size Docker did not measure', async () => {
    await open('?tab=images');
    expect(within(screen.getByRole('row', { name: /nginx:1/ })).getByText('unknown')).toBeTruthy();
  });

  it('offers no deletion without write access', async () => {
    await open('?tab=volumes', {}, false);
    expect(names()).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /^delete/i })).toBeNull();
  });
});

describe('what uses what', () => {
  const connected = {
    [INFO]: reply(
      info([
        container('app-web', { volumes: ['app_data'], networks: ['bridge'] }),
        container('job'),
      ])
    ),
  };

  it.each([
    ['volumes', 'app_data', ['app', 'app-web']],
    ['networks', 'bridge', ['app-web']],
    ['images', 'nginx:1', ['app-web', 'job']],
    ['containers', 'app-web', ['nginx:1', 'app_data', 'bridge']],
    ['containers', 'job', ['nginx:1']],
  ])('of %s names for %s: %s', async (tab, name, expected) => {
    await open(`?tab=${tab}`, connected);
    await click('button', name);
    expect(
      details()
        .getAllByRole('link')
        .map((link) => link.textContent)
    ).toEqual(expected);
  });

  it('leads from a volume to the container that uses it', async () => {
    const { router } = await open('?tab=volumes&item=app_data', connected);
    fireEvent.click(details().getByRole('link', { name: 'app-web' }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    expect(screen.getByRole('region', { name: 'Container details' })).toBeTruthy();
    expect(router.state.location.search).toEqual({
      tab: 'containers',
      item: 'app-web-0123456789abcdef',
    });
  });

  it('claims nothing when the agent does not send it yet', async () => {
    const old = { volumes: null, networks: null, image_id: '' } as unknown as ContainerInfo;
    await open('?tab=volumes&item=app_data', {
      [INFO]: reply(info([container('app-web', old)])),
    });
    expect(details().queryByText('Used by')).toBeNull();
    expect(details().getByText(/A container still mounts this volume/)).toBeTruthy();
  });
});

describe('volumes Docker cannot measure', () => {
  const share = {
    [INFO]: reply(info(undefined, [volume('data', { size: 2048 }), volume('share', { size: -1 })])),
  };

  it('are listed with an unknown size after the others', async () => {
    await open('?tab=volumes', share);
    expect(names()).toEqual(['data', 'share']);
    expect(within(screen.getByRole('row', { name: /share/ })).getByText('unknown')).toBeTruthy();
  });

  it('are named beside the total, which cannot include them', async () => {
    await open('', share);
    expect(screen.getByText(/without 1 volume Docker cannot measure/)).toBeTruthy();
    cleanup();
    await open();
    expect(screen.queryByText(/cannot measure/)).toBeNull();
  });
});

describe('deleting', () => {
  it('asks first, without opening the details, and names the stack', async () => {
    const { sent } = await open('?tab=volumes', { [DELETE]: reply({ success: true }) });
    await click('button', 'Delete volume gone_data');
    expect(screen.queryByRole('region', { name: /details$/i })).toBeNull();
    expect(screen.getByRole('dialog').textContent).toContain('stack gone');
    expect(sent('DELETE')).toHaveLength(0);
    await click('button', 'Delete');
    expect(sent('DELETE')[0].body).toEqual({ type: 'volume', id: 'gone_data' });
  });

  it.each([
    ['refused by the server', serverError(500, 'volume is in use by x')],
    ['refused by Docker', reply({ success: false, error: 'volume is in use by x' })],
  ])('gives the reason when %s', async (_, answer) => {
    await open('?tab=volumes', { [DELETE]: answer });
    await click('button', 'Delete volume gone_data');
    await click('button', 'Delete');
    expect(screen.getByRole('alert').textContent).toContain('volume is in use by x');
  });

  it('closes the details once the entry is gone', async () => {
    let gone = false;
    await open('?tab=volumes', {
      [INFO]: () => reply(gone ? info(undefined, [volume('app_data')]) : info()),
      [DELETE]: () => {
        gone = true;
        return reply({ success: true });
      },
    });
    await click('button', 'gone_data');
    fireEvent.click(details().getByRole('button', { name: /^delete/i }));
    await click('button', 'Delete');
    expect(names()).toEqual(['app_data']);
    expect(screen.queryByRole('region', { name: /details$/i })).toBeNull();
  });
});

describe('cleaning up', () => {
  const start = async () => {
    await click('button', /^containers/i);
    await click('button', 'Remove 1 item');
  };

  it('reads the state again and says when the number changed', async () => {
    let answers = 0;
    const stopped = (name: string) =>
      container(name, { state: 'exited', status: 'Exited (0)', removal: 'always' });
    const { sent } = await open('?tab=cleanup', {
      [INFO]: () => reply(answers++ === 0 ? info() : info([stopped('a'), stopped('b')])),
      [PRUNE]: reply({ type: 'containers', items_deleted: ['a', 'b'], space_reclaimed: 0 }),
    });
    await start();
    expect(screen.getByRole('dialog').textContent).toContain('2 will now be removed, not 1');
    expect(sent('POST')).toHaveLength(0);
    await click('button', 'Confirm');
    expect(sent('POST')[0].body).toEqual({ type: 'containers', all: false });
  });

  it('does not ask when the state cannot be read again, and gives the reason', async () => {
    let answers = 0;
    await open('?tab=cleanup', {
      [INFO]: () => (answers++ === 0 ? reply(info()) : serverError(500, 'agent is gone')),
    });
    await start();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getAllByRole('alert')[0].textContent).toContain('agent is gone');
  });

  it.each([
    ['refused by the server', serverError(500, 'a prune is already running')],
    ['refused by Docker', reply({ items_deleted: [], error: 'a prune is already running' })],
  ])('gives the reason when %s', async (_, answer) => {
    await open('?tab=cleanup', { [PRUNE]: answer });
    await start();
    await click('button', 'Confirm');
    expect(screen.getByRole('alert').textContent).toContain('a prune is already running');
  });

  it('removes named volumes only when asked to', async () => {
    await open('?tab=cleanup');
    await click('button', /^volumes/i);
    expect(screen.getByText('Nothing would be removed')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByText('1 item will be removed')).toBeTruthy();
    expect(screen.getByText('gone_data')).toBeTruthy();
  });
});
