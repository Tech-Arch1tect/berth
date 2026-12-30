import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import {
  Link,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Route as AdminRoute } from '../../routes/_app/admin/operation-logs';
import { Route as OwnRoute } from '../../routes/_app/operation-logs';
import {
  renderWithApi,
  serverError,
  type ApiReply,
  type ApiRequest,
} from '../../shared/testing/renderWithApi';

vi.mock('../operations/components/RunningOperationsPanel', () => ({
  RunningOperationsPanel: () => <p>Live operations</p>,
}));

const log = (id: number, change: object = {}) => ({
  id,
  operation_id: `operation-${id}`,
  command: 'up',
  stack_name: `stack-${id}`,
  server_name: 'local',
  user_name: 'maria',
  trigger_source: 'manual',
  formatted_date: '2026-12-30 18:00',
  is_incomplete: false,
  success: true,
  exit_code: 0,
  duration_ms: 1500,
  ...change,
});
const reply = (data: unknown, meta?: object): ApiReply => ({ body: { success: true, data, meta } });
const list = (...logs: object[]) => reply(logs, { totalCount: logs.length });
const stats = reply({
  total_operations: 9,
  successful_operations: 6,
  failed_operations: 3,
  incomplete_operations: 0,
});

async function open(
  path: string,
  answer: (url: string) => ApiReply | Promise<ApiReply> | undefined = () => undefined
) {
  const root = createRootRoute({
    component: () => (
      <>
        <Link to={'/stack' as string}>Elsewhere</Link>
        <Outlet />
      </>
    ),
  });
  const app = createRoute({ getParentRoute: () => root, id: '_app' });
  const admin = createRoute({ getParentRoute: () => app, path: '/admin' });
  const own = OwnRoute.update({
    id: '/operation-logs',
    path: '/operation-logs',
    getParentRoute: () => app,
  } as never);
  const all = AdminRoute.update({
    id: '/operation-logs',
    path: '/operation-logs',
    getParentRoute: () => admin,
  } as never);
  const elsewhere = createRoute({ getParentRoute: () => app, path: '/stack' });
  const router = createRouter({
    routeTree: root.addChildren([
      app.addChildren([own as never, admin.addChildren([all as never]), elsewhere]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const known = (url: string) => {
    if (/\/stats$/.test(url)) return stats;
    return /\/\d+$/.test(url) ? reply({ log: log(1), messages: [] }) : list(log(1));
  };
  const api = renderWithApi(
    <RouterProvider router={router as never} />,
    new Proxy(
      {},
      {
        get: (_, key: string) => () => {
          const url = key.replace('GET ', '');
          return answer(url) ?? known(url);
        },
      }
    )
  );
  await pass(400);
  return { ...api, router };
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const click = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await pass(400);
};
const listRequests = (requests: ApiRequest[]) =>
  requests.filter(({ url }) => /operation-logs\?/.test(url));
const lastParams = (requests: ApiRequest[]) =>
  Object.fromEntries(new URLSearchParams(listRequests(requests).slice(-1)[0].url.split('?')[1]));

beforeEach(() => {
  window.scrollTo = vi.fn();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('opens with the filter of the address', async () => {
  const { requests } = await open('/operation-logs?status=failed');
  expect(lastParams(requests)).toEqual({ page: '1', page_size: '25', status: 'failed' });
  expect(screen.getByRole('button', { name: '3 failed' }).getAttribute('aria-pressed')).toBe(
    'true'
  );
  expect(screen.getByText('1 filter active')).toBeTruthy();
});

it('ignores filters it does not know', async () => {
  const { requests } = await open('/operation-logs?status=purple&command=rm&days=x');
  expect(lastParams(requests)).toEqual({ page: '1', page_size: '25' });
});

it('filters by command, time and text, and keeps that when coming back', async () => {
  const { requests, router } = await open('/operation-logs');
  await click('Stop');
  await click('Last 7 days');
  const before = listRequests(requests).length;
  for (const value of ['w', 'we', 'web']) {
    fireEvent.change(screen.getByLabelText('Search operations'), { target: { value } });
  }
  await pass(400);
  expect(listRequests(requests)).toHaveLength(before + 1);
  const wanted = { page: '1', page_size: '25', command: 'stop', days_back: '7', search: 'web' };
  expect(lastParams(requests)).toEqual(wanted);

  fireEvent.click(screen.getByRole('link', { name: 'Elsewhere' }));
  await pass(100);
  act(() => router.history.back());
  await pass(400);
  expect(lastParams(requests)).toEqual(wanted);
  await click('Clear all filters');
  expect(lastParams(requests)).toEqual({ page: '1', page_size: '25' });
});

it('says when the history cannot be loaded', async () => {
  let works = false;
  await open('/operation-logs', (url) =>
    /operation-logs\?/.test(url) && !works ? serverError(500, 'database is locked') : undefined
  );
  expect(screen.getByText('database is locked')).toBeTruthy();
  expect(screen.queryByText('No operations found')).toBeNull();
  works = true;
  await click('Try Again');
  expect(screen.getAllByText('stack-1').length).toBeGreaterThan(0);
  expect(screen.getByText(/Updated/)).toBeTruthy();
});

it('shows the details of the chosen operation, or why it cannot', async () => {
  const details: Record<string, ApiReply> = {
    1: reply({
      log: log(1, { exit_code: 3, success: false, services: '["app"]' }),
      messages: [{ id: 1, message_data: 'pulling' }],
    }),
    2: serverError(404, 'Log not found'),
  };
  const { requests } = await open('/operation-logs', (url) => {
    const id = url.match(/operation-logs\/(\d+)$/)?.[1];
    if (id) return details[id];
    return /operation-logs\?/.test(url) ? list(log(1), log(2)) : undefined;
  });
  fireEvent.click(screen.getAllByText('stack-1')[0]);
  await pass(50);
  expect(requests.slice(-1)[0].url).toBe('/api/v1/operation-logs/1');
  expect(screen.getByText('pulling')).toBeTruthy();
  expect(screen.getByText('Exit code').nextElementSibling?.textContent).toBe('3');
  expect(screen.getByText(/"app"/)).toBeTruthy();
  fireEvent.click(screen.getAllByText('stack-2')[0]);
  await pass(50);
  expect(screen.getByText('Log not found')).toBeTruthy();
  expect(screen.queryByText('pulling')).toBeNull();
});

it('shows who ran it to admins only, and live operations to the user only', async () => {
  await open('/operation-logs');
  expect(screen.queryByText('maria')).toBeNull();
  expect(screen.getByText('Live operations')).toBeTruthy();
  cleanup();
  const { requests } = await open('/admin/operation-logs?status=success');
  expect(listRequests(requests)[0].url).toMatch(/^\/api\/v1\/admin\/operation-logs\?/);
  expect(lastParams(requests).status).toBe('success');
  expect(screen.getAllByText('maria').length).toBeGreaterThan(0);
  expect(screen.queryByText('Live operations')).toBeNull();
  fireEvent.click(screen.getAllByText('stack-1')[0]);
  await pass(50);
  expect(requests.slice(-1)[0].url).toBe('/api/v1/admin/operation-logs/1');
});
