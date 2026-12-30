import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  renderWithApi,
  serverError,
  type ApiReply,
  type ApiRequest,
} from '../../shared/testing/renderWithApi';
import Dashboard from './pages/Dashboard';

vi.mock('../../shared/auth/auth-context', () => ({
  useAuth: () => ({ isAuthenticated: true, user: { roles: [] } }),
  getAccessToken: () => 'token',
}));

const reply = (data: unknown, meta?: object): ApiReply => ({ body: { success: true, data, meta } });
const server = (id: number, name: string) => ({
  id,
  name,
  host: name,
  port: 8080,
  is_active: true,
});
const statistics = (healthy: number, unhealthy: number) =>
  reply({
    statistics: {
      total_stacks: healthy + unhealthy,
      healthy_stacks: healthy,
      starting_stacks: 0,
      unhealthy_stacks: unhealthy,
    },
  });
const operation = (id: number, change: object = {}) => ({
  id,
  operation_id: `operation-${id}`,
  command: 'up',
  server_id: 1,
  server_name: 'atlas',
  stack_name: `stack-${id}`,
  formatted_date: '2026-12-30 18:00',
  is_incomplete: false,
  success: true,
  duration_ms: 1500,
  ...change,
});

interface Answers {
  servers?: ApiReply;
  statistics?: (url: string) => ApiReply;
  recent?: ApiReply;
  failed?: ApiReply;
}

async function open(answers: Answers = {}) {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/', component: Dashboard }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const answer = (url: string) => {
    if (url.endsWith('/statistics')) return (answers.statistics ?? (() => statistics(2, 0)))(url);
    if (/operation-logs\?/.test(url)) {
      return /status=failed/.test(url)
        ? (answers.failed ?? reply([], { totalCount: 0 }))
        : (answers.recent ?? reply([], { totalCount: 0 }));
    }
    return answers.servers ?? reply({ servers: [server(1, 'atlas')] });
  };
  const api = renderWithApi(
    <RouterProvider router={router as never} />,
    new Proxy({}, { get: (_, key: string) => () => answer(key.replace('GET ', '')) })
  );
  await pass(300);
  return api;
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const tab = (name: RegExp) => screen.getByRole('tab', { name });
const linkTo = (text: string) => screen.getByText(text).closest('a')?.getAttribute('href');
const loads = (requests: ApiRequest[], part: RegExp) =>
  requests.filter(({ url }) => part.test(url)).length;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  window.scrollTo = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(2000);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('counts what needs attention the same way in the tab and the heading', async () => {
  await open({
    servers: reply({ servers: [server(1, 'atlas'), server(2, 'gone')] }),
    statistics: (url) => (/servers\/2\//.test(url) ? serverError(500, 'away') : statistics(1, 3)),
    failed: reply([operation(7, { success: false })], { totalCount: 40 }),
  });
  expect(tab(/Needs attention/).textContent).toContain('44');
  expect(screen.getByRole('heading', { name: /Needs attention/ }).textContent).toContain('44');
  expect(screen.getByText('3 of 4 stacks unhealthy')).toBeTruthy();
  expect(screen.getByText('unreachable')).toBeTruthy();
});

it('says how many operations failed and links to all of them', async () => {
  await open({
    failed: reply(
      [1, 2, 3, 4, 5].map((id) => operation(id, { success: false })),
      { totalCount: 40 }
    ),
  });
  expect(linkTo('All 40 failed operations of the last 7 days')).toBe(
    '/operation-logs?status=failed&days=7'
  );
  const attention = screen.getByRole('heading', { name: /Needs attention/ }).closest('section');
  expect(within(attention as HTMLElement).getByText(/stack-3/)).toBeTruthy();
});

it('says when the servers cannot be loaded', async () => {
  await open({ servers: serverError(500, 'database is locked') });
  expect(screen.getByText('database is locked')).toBeTruthy();
  expect(screen.queryByText('No servers configured')).toBeNull();
  expect(screen.queryByText('All systems healthy')).toBeNull();
});

it('does not call everything healthy when the operations cannot be loaded', async () => {
  await open({ recent: serverError(500, 'no logs'), failed: serverError(500, 'no logs') });
  expect(screen.getAllByText('no logs')).toHaveLength(2);
  expect(screen.queryByText('All systems healthy')).toBeNull();
  expect(screen.queryByText('No recent operations')).toBeNull();
});

it('calls everything healthy once all of it was checked', async () => {
  await open();
  expect(screen.getByText('All systems healthy')).toBeTruthy();
  expect(screen.getByText('No recent operations')).toBeTruthy();
});

it('refreshes itself every minute and does not claim to be live', async () => {
  const { requests } = await open();
  expect(screen.queryByText('Live')).toBeNull();
  const parts = [/servers$/, /statistics/, /status=failed/, /page_size=(?!5&).*/];
  const before = parts.map((part) => loads(requests, part));
  await pass(61_000);
  expect(parts.map((part) => loads(requests, part))).toEqual(before.map((count) => count + 1));
});

it('opens the stack of a recent operation', async () => {
  await open({ recent: reply([operation(3), operation(4, { stack_name: '' })]) });
  expect(linkTo('stack-3 · atlas')).toBe('/servers/1/stacks/stack-3');
  expect(linkTo('atlas:8080')).toBe('/servers/1/stacks');
  fireEvent.click(screen.getByRole('button', { name: 'Recent activity' }));
  expect(screen.queryByText('stack-3 · atlas')).toBeNull();
});
