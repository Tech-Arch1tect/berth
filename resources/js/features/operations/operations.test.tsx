import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  renderWithApi,
  serverError,
  type ApiReply,
  type ApiRoutes,
} from '../../shared/testing/renderWithApi';
import { useStackDetailsPage } from '../stacks/hooks/useStackDetailsPage';
import { RunningOperationsPanel } from './components/RunningOperationsPanel';
import { OperationsProvider } from './contexts/OperationsContext';
import type { OperationRequest } from './types';

const { toasts } = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock('react-hot-toast', () => {
  const show = (message: string) => toasts.push(message);
  return { default: Object.assign(show, { success: show, error: show }), Toaster: () => null };
});
vi.mock('../../shared/auth/auth-context', () => ({
  useAuth: () => ({ isAuthenticated: true }),
  getAccessToken: () => 'token',
}));

class FakeSocket {
  static all: FakeSocket[] = [];
  onopen?: () => void;
  onclose?: (event: object) => void;
  onmessage?: (event: { data: string }) => void;
  readyState = 1;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  close() {}
}

const START = 'POST /api/v1/servers/1/stacks/web/operations';
const RUNNING = 'GET /api/v1/running-operations';
const RECORD = 'GET /api/v1/operation-logs/by-operation-id/op-1';

const log = (change: object = {}) => ({
  operation_id: 'op-1',
  server_id: 1,
  stack_name: 'web',
  command: 'up',
  start_time: new Date().toISOString(),
  is_incomplete: true,
  ...change,
});
const ended = (change: object = {}) =>
  log({
    is_incomplete: false,
    success: true,
    exit_code: 0,
    duration_ms: 2000,
    summary: 'Started web-a-1',
    ...change,
  });
const listed = (...operations: object[]): ApiReply => ({
  body: { success: true, data: { operations } },
});
const record = (entry: object, ...lines: string[]): ApiReply => ({
  body: {
    success: true,
    data: {
      log: entry,
      messages: lines.map((message_data) => ({ message_type: 'stdout', message_data })),
    },
  },
});

function StackPage({ command }: { command: OperationRequest['command'] }) {
  const { quickOperationState, handleQuickOperation } = useStackDetailsPage({
    serverid: 1,
    stackname: 'web',
  });
  return (
    <>
      <button
        disabled={quickOperationState.isRunning}
        onClick={() => handleQuickOperation({ command, options: [], services: [] })}
      >
        Run
      </button>
      <RunningOperationsPanel />
    </>
  );
}

const open = (routes: ApiRoutes = {}, command: OperationRequest['command'] = 'up') => {
  const empty = { body: { success: true, data: {} } };
  const known: ApiRoutes = {
    [START]: { body: { success: true, data: { operationId: 'op-1' } } },
    [RUNNING]: listed(log()),
    [RECORD]: record(ended()),
    ...routes,
  };
  return renderWithApi(
    <OperationsProvider>
      <StackPage command={command} />
    </OperationsProvider>,
    new Proxy(known, { get: (all, key: string) => all[key] ?? empty })
  );
};

const run = () => screen.getByRole('button', { name: 'Run' }) as HTMLButtonElement;
const outputStreams = () => FakeSocket.all.filter(({ url }) => url.endsWith('/operations/op-1'));
const lastStream = () => outputStreams().slice(-1)[0];
const lastToast = () => toasts.slice(-1)[0];
const send = (type: string, data = '', change: object = {}) =>
  act(async () =>
    lastStream()?.onmessage?.({
      data: JSON.stringify({ type, data, timestamp: new Date().toISOString(), ...change }),
    })
  );
const drop = () => act(async () => lastStream()?.onclose?.({ code: 1006 }));
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function start(routes?: ApiRoutes, command?: OperationRequest['command']) {
  const api = open(routes, command);
  await pass(10);
  fireEvent.click(run());
  await pass(10);
  return api;
}

beforeEach(() => {
  toasts.length = 0;
  FakeSocket.all = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('messages', () => {
  it('are one at the start and one with the result', async () => {
    await start();
    expect(run().disabled).toBe(true);
    await send('complete', '', { success: true, exitCode: 0 });
    await waitFor(() => expect(run().disabled).toBe(false));
    await pass(1000);
    expect(toasts).toEqual(['Bringing up stack web...', 'Started web-a-1']);
  });

  it.each([
    ['stop', 'Stopping stack web...'],
    ['down', 'Taking down stack web...'],
  ] as const)('name what %s does', async (command, message) => {
    await start({}, command);
    expect(toasts).toEqual([message]);
  });

  it('say why docker failed', async () => {
    await start({ [RECORD]: record(ended({ success: false, exit_code: 1, summary: 'x' })) });
    await send('stderr', 'Container web-a-1  Creating');
    await send('stderr', 'Error response from daemon: port is already allocated');
    await send('complete', '', { success: false, exitCode: 1 });
    await waitFor(() => expect(run().disabled).toBe(false));
    expect(toasts[1]).toBe('Up failed: Error response from daemon: port is already allocated');
  });

  it('say why a start was refused', async () => {
    await start({ [START]: serverError(409, 'another operation is running') });
    await waitFor(() => expect(run().disabled).toBe(false));
    expect(lastToast()).toBe('another operation is running');
  });
});

describe('a lost connection', () => {
  it('does not keep the buttons locked once the operation is over', async () => {
    let over = false;
    await start({
      [RUNNING]: () => (over ? listed() : listed(log())),
      [RECORD]: record(ended(), 'first', 'last'),
    });
    await send('stdout', 'first');
    await drop();
    over = true;
    await pass(6000);
    expect(run().disabled).toBe(false);
    expect(lastToast()).toBe('Started web-a-1');
    expect(screen.getAllByText('first')).toHaveLength(1);
    expect(screen.getByText('last')).toBeTruthy();
  });

  it('is picked up again while the operation still runs', async () => {
    await start();
    await send('stdout', 'first');
    await drop();
    await pass(6000);
    expect(outputStreams()).toHaveLength(2);
    expect(run().disabled).toBe(true);
    await send('stdout', 'first');
    await send('stdout', 'second');
    expect(screen.getAllByText('first')).toHaveLength(1);
    await send('complete', '', { success: true, exitCode: 0 });
    await waitFor(() => expect(run().disabled).toBe(false));
  });
});

it('unlocks and says so when berth no longer hears from an operation', async () => {
  let silent = false;
  await start({
    [RUNNING]: () => (silent ? listed() : listed(log())),
    [RECORD]: record(log()),
  });
  silent = true;
  await pass(6000);
  expect(run().disabled).toBe(false);
  expect(lastToast()).toMatch(/may still be running/);
});

it('does not take a new operation for finished when an older list arrives', async () => {
  let answer: (reply: ApiReply) => void = () => undefined;
  let calls = 0;
  open({
    [RUNNING]: () =>
      calls++ === 0 ? new Promise<ApiReply>((resolve) => (answer = resolve)) : listed(log()),
  });
  await pass(10);
  fireEvent.click(run());
  await pass(10);
  await act(async () => answer(listed()));
  await pass(10);
  expect(run().disabled).toBe(true);
  expect(screen.getByText(/1 running/)).toBeTruthy();
});

describe('the list', () => {
  it('shows how long an operation took, not how long ago it started', async () => {
    await start();
    await send('complete', '', { success: true, exitCode: 0 });
    await waitFor(() => expect(screen.getByText('2.0s')).toBeTruthy());
    await pass(30_000);
    expect(screen.getByText('2.0s')).toBeTruthy();
  });

  it('keeps error colours for errors', async () => {
    await start();
    await send('stderr', 'Container web-a-1 Started');
    await send('error', 'broken');
    const colour = (text: string) => screen.getByText(text).className;
    expect(colour('broken')).toContain('rose');
    expect(colour('Container web-a-1 Started')).not.toContain('rose');
  });

  it('offers to remove finished operations only', async () => {
    await start();
    expect(screen.queryByRole('button', { name: /dismiss|remove/i })).toBeNull();
    await send('complete', '', { success: true, exitCode: 0 });
    fireEvent.click(await screen.findByRole('button', { name: /dismiss/i }));
    expect(screen.queryByText('up')).toBeNull();
  });
});

it('leaves no output behind in the browser', async () => {
  localStorage.setItem('berth_operations_state', JSON.stringify([{ logs: ['secret'] }]));
  await start();
  await send('stdout', 'secret');
  await send('complete', '', { success: true, exitCode: 0 });
  await waitFor(() => expect(run().disabled).toBe(false));
  expect(JSON.stringify({ ...localStorage })).not.toContain('secret');
});
