import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  renderWithApi,
  serverError,
  type ApiRequest,
  type ApiRoutes,
} from '../../../../shared/testing/renderWithApi';
import type { OperationStreamHandlers } from '../../../operations/api/operationStream';
import AgentUpdate from './AgentUpdate';

const failingOperation = vi.hoisted(() => ({ server: 0 }));

vi.mock('../../../operations/api/operationStream', () => ({
  streamOperation: (
    serverId: number,
    _stack: string,
    _operation: string,
    handlers: OperationStreamHandlers
  ) => {
    queueMicrotask(() => handlers.onComplete?.(serverId !== failingOperation.server));
    return { close: () => undefined };
  },
}));

const SERVICES = ['berth-agent', 'berth-updater', 'berth-socket-proxy', 'berth-grype-scanner'];

const ok = (data?: unknown) => ({ body: { success: true, data } });
const server = (id: number, name: string, isActive = true) => ({
  id,
  name,
  host: `${name}.example`,
  is_active: isActive,
});

const agentRoutes = (id: number): ApiRoutes => ({
  [`GET /api/v1/servers/${id}/stacks`]: ok({ stacks: [{ name: 'web' }, { name: 'berth-agent' }] }),
  [`GET /api/v1/servers/${id}/stacks/berth-agent`]: ok({
    services: [{ name: 'berth-agent', image: `techarchitect/berth-agent:v0.5.${id}` }],
  }),
  [`PATCH /api/v1/servers/${id}/stacks/berth-agent/compose`]: ok({}),
  [`POST /api/v1/servers/${id}/stacks/berth-agent/operations`]: ok({ operationId: `op-${id}` }),
  [`POST /api/v1/admin/servers/${id}/test`]: ok(),
});

const open = async (routes: ApiRoutes = {}) => {
  const page = renderWithApi(<AgentUpdate />, {
    'GET /api/v1/admin/servers': ok({ servers: [server(1, 'alpha'), server(2, 'bravo')] }),
    ...agentRoutes(1),
    ...agentRoutes(2),
    ...routes,
  });
  await screen.findByText('alpha');
  return page;
};

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const pass = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
const start = (agents: string) => {
  press(`Start Update (${agents})`);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Start Update' }));
};
const operations = (requests: ApiRequest[], id: number) =>
  requests
    .filter(({ url }) => url === `/api/v1/servers/${id}/stacks/berth-agent/operations`)
    .map(({ body }) => {
      const { command, services } = body as { command: string; services: string[] };
      return `${command} ${services.join(',')}`;
    });

beforeEach(() => {
  failingOperation.server = 0;
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('AgentUpdate', () => {
  it('lists every server and tells an unreachable one from one without an agent', async () => {
    const { requests } = await open({
      'GET /api/v1/admin/servers': ok({
        servers: [
          server(1, 'alpha'),
          server(3, 'charlie'),
          server(4, 'delta', false),
          server(5, 'echo'),
          server(6, 'foxtrot'),
        ],
      }),
      'GET /api/v1/servers/3/stacks': ok({ stacks: [{ name: 'web' }] }),
      'GET /api/v1/servers/5/stacks': serverError(503, 'The agent did not answer'),
      'GET /api/v1/servers/6/stacks': ok({ stacks: null }),
    });

    expect(screen.getByText('techarchitect/berth-agent:v0.5.1')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start Update (1 agent)' })).toBeTruthy();
    expect(requests.some(({ url }) => url === '/api/v1/servers/4/stacks')).toBe(false);
    expect(screen.getByText('Could not be reached: The agent did not answer')).toBeTruthy();
    expect(screen.getByText('Inactive server')).toBeTruthy();
    expect(screen.getAllByText('No agent stack')).toHaveLength(2);
  });

  it('shows why the servers could not be listed', async () => {
    renderWithApi(<AgentUpdate />, {
      'GET /api/v1/admin/servers': serverError(500, 'The database is locked'),
    });

    expect(await screen.findByText('The database is locked')).toBeTruthy();
  });

  it('updates one server at a time in the fixed service order', async () => {
    const { requests } = await open();
    start('2 agents');
    await pass(100);

    expect(operations(requests, 1)).toEqual([
      ...SERVICES.map((name) => `pull ${name}`),
      ...SERVICES.map((name) => `up ${name}`),
    ]);
    const order = requests.map(({ url }) => url);
    const firstOnBravo = order.indexOf('/api/v1/servers/2/stacks/berth-agent/operations');
    expect(order.indexOf('/api/v1/admin/servers/1/test')).toBeLessThan(firstOnBravo);

    await pass(100);
    expect(operations(requests, 2)).toHaveLength(8);
    expect(screen.getByText('2 succeeded')).toBeTruthy();
    expect(requests.some(({ method }) => method === 'PATCH')).toBe(false);

    press('Start New Update');
    expect(await screen.findByRole('button', { name: 'Start Update (2 agents)' })).toBeTruthy();
  });

  it('changes the image tag first and can skip the pull', async () => {
    const { requests, sent } = await open();
    press('Deselect all');
    fireEvent.click(screen.getAllByRole('checkbox', { name: /alpha/ })[0]);
    fireEvent.click(screen.getByRole('checkbox', { name: /Change image tag/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Pull images/ }));
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Start Update (1 agent)' }).disabled
    ).toBe(true);
    fireEvent.change(screen.getByPlaceholderText(/v1\.2\.0/), { target: { value: ' v0.6.0 ' } });
    start('1 agent');
    await pass(100);

    expect(sent('PATCH')).toHaveLength(1);
    expect(sent('PATCH')[0].body).toEqual({
      changes: {
        service_changes: {
          'berth-agent': { image: 'techarchitect/berth-agent:v0.6.0' },
          'berth-updater': { image: 'techarchitect/berth-agent:v0.6.0' },
          'berth-socket-proxy': { image: 'techarchitect/berth-agent:v0.6.0' },
          'berth-grype-scanner': { image: 'techarchitect/berth-agent-grype:v0.6.0' },
        },
      },
    });
    expect(operations(requests, 1)).toEqual(SERVICES.map((name) => `up ${name}`));
    expect(operations(requests, 2)).toEqual([]);
  });

  it('stops at the first failure and skips the remaining servers', async () => {
    failingOperation.server = 1;
    const { requests } = await open();
    start('2 agents');
    await pass(200);

    expect(screen.getByText('1 failed')).toBeTruthy();
    expect(screen.getByText('1 skipped')).toBeTruthy();
    expect(screen.getByText('Pull failed for berth-agent')).toBeTruthy();
    expect(operations(requests, 1)).toEqual(['pull berth-agent']);
    expect(operations(requests, 2)).toEqual([]);
  });

  it("shows the server's reason when an operation is refused", async () => {
    await open({
      'POST /api/v1/servers/1/stacks/berth-agent/operations': serverError(
        409,
        'Another operation is running'
      ),
    });
    start('2 agents');
    await pass(5);

    expect(
      screen.getByText('Pull failed for berth-agent: Another operation is running')
    ).toBeTruthy();
  });

  it('fails a server whose agent does not answer after the update', async () => {
    await open({
      'POST /api/v1/admin/servers/1/test': serverError(503, 'connection refused'),
    });
    start('2 agents');
    await pass(100);

    expect(screen.getByText('1 failed')).toBeTruthy();
    expect(screen.getByText('1 skipped')).toBeTruthy();
    expect(
      screen.getByText('The agent did not answer after the update: connection refused')
    ).toBeTruthy();
  });

  it('finishes the current server on cancel and skips every later one', async () => {
    const { requests } = await open({
      'GET /api/v1/admin/servers': ok({
        servers: [server(1, 'alpha'), server(2, 'bravo'), server(3, 'charlie')],
      }),
      ...agentRoutes(3),
    });
    start('3 agents');
    await pass(3);
    press('Cancel Update');
    expect(screen.getByText('Stopping after this server')).toBeTruthy();
    await pass(200);

    expect(operations(requests, 1)).toHaveLength(8);
    expect(operations(requests, 2)).toEqual([]);
    expect(screen.getByText('1 succeeded')).toBeTruthy();
    expect(screen.getByText('2 skipped')).toBeTruthy();
  });
});
