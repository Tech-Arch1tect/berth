import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  Link,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Stack } from '../../api/generated/models';
import { Route as ServerRoute } from '../../routes/_app/servers.$serverid.stacks';
import { Route as AllRoute } from '../../routes/_app/stacks';
import {
  renderWithApi,
  serverError,
  type ApiReply,
  type ApiRoutes,
} from '../../shared/testing/renderWithApi';

const reply = (data: object): ApiReply => ({ body: { success: true, data } });
const server = (id: number, name: string, is_active = true) => ({
  id,
  name,
  is_active,
  host: `${name}.test`,
  port: 8081,
});
const stack = (name: string, status = 'healthy', more: Partial<Stack> = {}) => ({
  name,
  status,
  path: `/stacks/${name}`,
  compose_file: 'compose.yml',
  is_healthy: status === 'healthy',
  running_containers: 1,
  total_containers: 1,
  ...more,
});
const list = (id: number) => `/api/v1/servers/${id}/stacks`;
const on = (id: number, ...stacks: ReturnType<typeof stack>[]) => ({
  [`GET ${list(id)}`]: reply({
    stacks: stacks.map((entry) => ({
      ...entry,
      server_id: id,
      server_name: id === 1 ? 'one' : 'two',
    })),
  }),
});

async function open(path: string, routes: ApiRoutes) {
  const root = createRootRoute({
    component: () => (
      <>
        <Link to="/stacks">Menu</Link>
        <Outlet />
      </>
    ),
  });
  const app = createRoute({ getParentRoute: () => root, id: '_app' });
  const all = AllRoute.update({
    id: '/stacks',
    path: '/stacks',
    getParentRoute: () => app,
  } as never);
  const single = ServerRoute.update({
    id: '/servers/$serverid/stacks',
    path: '/servers/$serverid/stacks',
    getParentRoute: () => app,
  } as never);
  const details = createRoute({
    getParentRoute: () => app,
    path: '/servers/$serverid/stacks/$stackname',
    component: () => <p>Stack page</p>,
  });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([all as never, single as never, details])]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const known: ApiRoutes = {
    'GET /api/v1/servers': reply({ servers: [server(1, 'one'), server(2, 'two')] }),
    'GET /api/v1/servers/1': reply({ server: server(1, 'one') }),
    [`GET ${list(1)}`]: reply({ stacks: [] }),
    [`GET ${list(2)}`]: reply({ stacks: [] }),
    [`GET ${list(1)}/can-create`]: reply({ canCreate: true }),
    ...routes,
  };
  const api = renderWithApi(
    <RouterProvider router={router as never} />,
    new Proxy(known, { get: (every, key: string) => every[key] ?? reply({}) })
  );
  await act(() => vi.advanceTimersByTimeAsync(50));
  return { ...api, router };
}

const cards = () =>
  screen
    .queryAllByRole('link')
    .map((link) => link.getAttribute('href')?.match(/^\/servers\/\d+\/stacks\/([^/?]+)$/)?.[1])
    .filter(Boolean);
const settle = () => act(() => vi.advanceTimersByTimeAsync(50));
const change = async (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  await settle();
};
const exclude = async (word: string) => {
  fireEvent.change(screen.getByLabelText('Exclude'), { target: { value: word } });
  fireEvent.keyDown(screen.getByLabelText('Exclude'), { key: 'Enter' });
  await settle();
};
const click = async (role: string, name: string | RegExp) => {
  fireEvent.click(screen.getByRole(role, { name }));
  await settle();
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
  window.scrollTo = vi.fn();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('filters', () => {
  const both = {
    ...on(1, stack('web'), stack('shop', 'unhealthy')),
    ...on(2, stack('db', 'starting'), stack('123')),
  };

  it('narrow the list by search, health, server and excluded words', async () => {
    await open('/stacks', both);
    expect(cards()).toEqual(['123', 'db', 'shop', 'web']);
    await change('Search', 'WEB');
    expect(cards()).toEqual(['web']);
    await change('Search', '');
    await change('Health', 'unhealthy');
    expect(cards()).toEqual(['shop']);
    await change('Health', 'all');
    await click('button', /^two/);
    expect(cards()).toEqual(['123', 'db']);
    await exclude('DB');
    expect(cards()).toEqual(['123']);
    expect(screen.getByText('2 filters active')).toBeTruthy();
    await click('button', 'Stop excluding db');
    await click('button', /^All Servers/);
    expect(cards()).toHaveLength(4);
  });

  it('are back after opening a stack and going back', async () => {
    const { router } = await open('/stacks', both);
    await change('Search', '1');
    await change('Search', '12');
    await exclude('web');
    await click('button', /^two/);
    await click('link', /123/);
    expect(screen.getByText('Stack page')).toBeTruthy();
    act(() => router.history.back());
    await settle();
    expect((screen.getByLabelText('Search') as HTMLInputElement).value).toBe('12');
    expect(cards()).toEqual(['123']);
    expect(screen.getByText('3 filters active')).toBeTruthy();
    expect(router.history.length).toBe(2);
  });

  it('are gone when the page is opened again from the menu', async () => {
    await open('/stacks?health=starting&q=d', both);
    expect(cards()).toEqual(['db']);
    await click('link', 'Menu');
    expect((screen.getByLabelText('Search') as HTMLInputElement).value).toBe('');
    expect(cards()).toHaveLength(4);
  });

  it('from a mistyped address are ignored', async () => {
    await open('/stacks?health=purple&server=x&exclude=5&q=123', both);
    expect(cards()).toEqual(['123']);
    expect(screen.getByText('1 filter active')).toBeTruthy();
  });

  it('sort the stacks and remember it', async () => {
    const counts = on(
      1,
      stack('a', 'unhealthy', { running_containers: 3 }),
      stack('b', 'healthy', { running_containers: 1 }),
      stack('c', 'starting', { running_containers: 2 })
    );
    await open('/servers/1/stacks', counts);
    for (const [order, expected] of [
      ['name-desc', 'cba'],
      ['health-asc', 'bca'],
      ['health-desc', 'acb'],
      ['containers-asc', 'bca'],
      ['containers-desc', 'acb'],
      ['name-asc', 'abc'],
      ['name-desc', 'cba'],
    ]) {
      await change('Sort by', order);
      expect(cards().join('')).toBe(expected);
    }
    cleanup();
    await open('/stacks', counts);
    expect(cards().join('')).toBe('cba');
  });
});

describe('what the page says', () => {
  it('when excluded words hide every stack', async () => {
    await open('/servers/1/stacks', on(1, stack('web')));
    await exclude('web');
    expect(screen.getByText(/adjusting your search or filter/)).toBeTruthy();
    expect(screen.queryByText(/There are no Docker Compose stacks/)).toBeNull();
  });

  it('when nothing exists', async () => {
    await open('/servers/1/stacks', {});
    expect(screen.getByText('There are no Docker Compose stacks on one.')).toBeTruthy();
    cleanup();
    await open('/stacks', {});
    expect(screen.getByText('There are no Docker Compose stacks on any server.')).toBeTruthy();
  });

  it('when a server does not answer', async () => {
    let works = false;
    await open('/stacks', {
      ...on(1, stack('web')),
      [`GET ${list(2)}`]: () =>
        works
          ? (on(2, stack('db'))[`GET ${list(2)}`] as ApiReply)
          : serverError(500, 'agent is away'),
    });
    expect(screen.getByText('The stacks of two could not be loaded')).toBeTruthy();
    expect(screen.getByText('agent is away')).toBeTruthy();
    expect(cards()).toEqual(['web']);
    works = true;
    await click('button', 'Try Again');
    expect(cards()).toEqual(['db', 'web']);
  });

  it('when the only server does not answer', async () => {
    await open('/servers/1/stacks', { [`GET ${list(1)}`]: serverError(500, 'agent is away') });
    expect(screen.getByText('The stacks of one could not be loaded')).toBeTruthy();
    expect(screen.queryByText('No stacks found')).toBeNull();
  });

  it('when the servers cannot be loaded', async () => {
    await open('/stacks', { 'GET /api/v1/servers': serverError(500, 'database is locked') });
    expect(screen.getByText('The servers could not be loaded')).toBeTruthy();
    expect(screen.queryByText('No stacks found')).toBeNull();
  });

  it('while some servers are still answering', async () => {
    let answer: (value: ApiReply) => void = () => undefined;
    const slow = () => new Promise<ApiReply>((resolve) => (answer = resolve));
    await open('/stacks', { ...on(1, stack('web')), [`GET ${list(2)}`]: slow });
    expect(cards()).toEqual(['web']);
    expect(screen.getByText(/Loading stacks from 1 more server/)).toBeTruthy();
    await act(async () => answer(reply({ stacks: [] })));
    await settle();
    expect(screen.queryByText(/more server/)).toBeNull();
  });

  it('counts the age from the server whose data is oldest', async () => {
    let works = true;
    await open('/stacks', {
      ...on(1, stack('web')),
      [`GET ${list(2)}`]: () => (works ? reply({ stacks: [] }) : serverError(500, 'away')),
    });
    works = false;
    await act(() => vi.advanceTimersByTimeAsync(200_000));
    expect(screen.getByText('Updated 3 minutes ago')).toBeTruthy();
  });
});

describe('cards', () => {
  it('name the server, the services and what is wrong in both sizes', async () => {
    const health = {
      ready_services: 1,
      required_services: 2,
      percentage: 50,
      reasons: ['worker is stopped'],
    } as Stack['health_details'];
    await open('/servers/1/stacks', on(1, stack('web', 'unhealthy', { health_details: health })));
    const card = () => screen.getByRole('link', { name: /web/ });
    expect(within(card()).getByText('worker is stopped')).toBeTruthy();
    expect(within(card()).getByText('1/2')).toBeTruthy();
    await click('button', /compact/i);
    expect(card().getAttribute('title')).toBe('worker is stopped');
    const title = within(card()).getByRole('heading', { name: 'web' }).parentElement?.parentElement;
    expect(title?.textContent).not.toContain('1/2');
    expect(card().textContent).toContain('one1/2');
    cleanup();
    await open('/stacks', on(1, stack('web')));
    expect(screen.getByRole('button', { name: /normal/i })).toBeTruthy();
  });
});

describe('creating a stack', () => {
  const openDialog = async (routes: ApiRoutes = {}) => {
    const api = await open('/servers/1/stacks', routes);
    await click('button', 'Create Stack');
    return { ...api, dialog: within(screen.getByRole('dialog')) };
  };
  const name = () => screen.getByLabelText('Stack name');
  const type = (value: string) => fireEvent.change(name(), { target: { value } });

  it('opens the new stack', async () => {
    const { sent, dialog, router } = await openDialog();
    type('My-App.2');
    fireEvent.click(dialog.getByRole('button', { name: 'Create Stack' }));
    await waitFor(() => expect(screen.getByText('Stack page')).toBeTruthy());
    expect(sent('POST')[0]).toMatchObject({ url: list(1), body: { name: 'My-App.2' } });
    expect(router.state.location.pathname).toBe('/servers/1/stacks/My-App.2');
  });

  it('refuses names the server would refuse', async () => {
    const { sent, dialog } = await openDialog();
    const submit = dialog.getByRole('button', { name: 'Create Stack' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    for (const bad of ['-bad', 'a b', 'a..b', 'a'.repeat(65)]) {
      type(bad);
      expect(name().getAttribute('aria-invalid')).toBe('true');
      expect(submit.disabled).toBe(true);
    }
    expect(dialog.queryByText(/lowercase/)).toBeNull();
    expect(sent('POST')).toEqual([]);
  });

  it('shows why it failed and starts clean next time', async () => {
    const { dialog } = await openDialog({
      [`POST ${list(1)}`]: serverError(409, 'stack already exists'),
    });
    type('web');
    fireEvent.click(dialog.getByRole('button', { name: 'Create Stack' }));
    expect(await screen.findByText('stack already exists')).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    await click('button', 'Create Stack');
    expect(screen.queryByText('stack already exists')).toBeNull();
    expect((name() as HTMLInputElement).value).toBe('');
  });

  it('is not offered without permission', async () => {
    await open('/servers/1/stacks', { [`GET ${list(1)}/can-create`]: reply({ canCreate: false }) });
    expect(screen.queryByRole('button', { name: 'Create Stack' })).toBeNull();
  });
});
