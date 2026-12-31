import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ServerStackProvider } from '../../shared/contexts/ServerStackContext';
import {
  renderWithApi,
  serverError,
  type ApiReply,
  type ApiRequest,
} from '../../shared/testing/renderWithApi';
import LogViewer from './components/LogViewer';

const { toasts } = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock('react-hot-toast', () => {
  const show = (message: string) => toasts.push(message);
  return { default: Object.assign(show, { success: show, error: show }) };
});

const STACK = '/api/v1/servers/1/stacks/web';
const A = `${STACK}/containers/web-a-1/logs`;
const B = `${STACK}/containers/web-a-2/logs`;
const entry = (second: string, message: string, source = 'web-a-1', level?: string) => ({
  timestamp: `2026-12-30T18:07:${second}Z`,
  message,
  source,
  level,
});
const logs = (...entries: ReturnType<typeof entry>[]): ApiReply => ({
  body: { success: true, data: { logs: entries } },
});
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function open(
  answer: (path: string, params: URLSearchParams) => ApiReply | Promise<ApiReply>,
  { service = undefined as string | undefined, containers = ['web-a-1', 'web-a-2'] } = {}
) {
  const routes = new Proxy(
    {},
    {
      get: (_, key: string) => () => {
        const [path, params] = key.replace('GET ', '').split('?');
        return answer(path, new URLSearchParams(params));
      },
    }
  );
  return renderWithApi(
    <ServerStackProvider serverId={1} stackName="web" serverName="local">
      <LogViewer service={service} containers={containers.map((name) => ({ name }))} />
    </ServerStackProvider>,
    routes
  );
}
const paths = (requests: ApiRequest[]) => requests.map(({ url }) => url.split('?')[0]);
const params = ({ url }: ApiRequest) => new URLSearchParams(url.split('?')[1]);
const shown = () => screen.queryAllByTestId('log-line').map((line) => line.textContent);
const messages = () => screen.queryAllByTestId('log-message').map((line) => line.textContent);

beforeEach(() => {
  toasts.length = 0;
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shows every container of a service, by time', async () => {
  const { requests } = open(
    (path) =>
      path === A
        ? logs(entry('27.5', 'a one'), entry('29', 'a two'))
        : logs(entry('27.58', 'b one', 'web-a-2')),
    { service: 'a' }
  );
  await pass(10);
  expect(paths(requests)).toEqual([A, B]);
  expect(messages()).toEqual(['a one', 'b one', 'a two']);

  fireEvent.change(screen.getByLabelText('Container'), { target: { value: 'web-a-2' } });
  await pass(10);
  expect(messages()).toEqual(['b one']);
});

it('asks for the whole stack at once and explains a refusal', async () => {
  let works = false;
  const { requests } = open(() =>
    works ? logs(entry('27', 'up')) : serverError(422, 'more than one compose file found')
  );
  await pass(10);
  expect(paths(requests)).toEqual([`${STACK}/logs`]);
  expect(screen.getByText('more than one compose file found')).toBeTruthy();
  expect(screen.queryByText('No logs to display')).toBeNull();
  works = true;
  fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
  await pass(10);
  expect(messages()).toEqual(['up']);
});

it('names the container only where lines of several are mixed, but always copies it', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  open(() => logs(entry('27', 'up')), { service: 'a' });
  await pass(10);
  expect(shown()[0]).toContain('web-a-1');
  fireEvent.change(screen.getByLabelText('Container'), { target: { value: 'web-a-1' } });
  await pass(10);
  expect(shown()[0]).not.toContain('web-a-1');
  cleanup();

  open(() => logs(entry('27', 'up')), { containers: ['web-a-1'] });
  await pass(10);
  expect(shown()[0]).not.toContain('web-a-1');
  fireEvent.click(screen.getByRole('button', { name: 'Timestamps' }));
  expect(shown()).toEqual(['up']);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy logs' })));
  expect(writeText.mock.calls[0][0]).toMatch(/\[LOG\] \[web-a-1\] up$/);
});

it('hides timestamps without asking again', async () => {
  const { requests } = open(() => logs(entry('27.25', 'up')), { containers: ['web-a-1'] });
  await pass(10);
  expect(shown()[0]).toContain('.250');
  fireEvent.click(screen.getByRole('button', { name: 'Timestamps' }));
  await pass(10);
  expect(shown()[0]).not.toContain('.250');
  expect(requests).toHaveLength(1);
  expect(params(requests[0]).get('timestamps')).toBe('true');
});

it('adds new lines while live, without losing or repeating any', async () => {
  const all = [entry('27.1', 'one'), entry('28.123456789', 'two')];
  let broken = false;
  const { requests } = open((_, query) => {
    if (broken) return serverError(500, 'agent is away');
    const since = query.get('since');
    return logs(...all.filter(({ timestamp }) => !since || timestamp >= since));
  });
  await pass(10);
  await pass(20_000);
  expect(requests).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: 'Live' }));
  all.push(entry('28.123456789', 'same moment'), entry('30', 'three'));
  await pass(5_100);
  expect(messages()).toEqual(['one', 'two', 'same moment', 'three']);
  await pass(5_100);
  expect(messages()).toHaveLength(4);
  broken = true;
  await pass(5_100);
  expect(messages()).toHaveLength(4);

  fireEvent.click(screen.getByRole('button', { name: 'Live' }));
  const before = requests.length;
  await pass(20_000);
  expect(requests).toHaveLength(before);
});

it('never shows the answer for a container that is no longer chosen', async () => {
  let late: (reply: ApiReply) => void = () => undefined;
  open(
    (path) =>
      path === A
        ? new Promise<ApiReply>((resolve) => (late = resolve))
        : logs(entry('27', 'from b', 'web-a-2')),
    { service: 'a' }
  );
  fireEvent.change(screen.getByLabelText('Container'), { target: { value: 'web-a-1' } });
  await pass(10);
  fireEvent.change(screen.getByLabelText('Container'), { target: { value: 'web-a-2' } });
  await pass(10);
  await act(async () => late(logs(entry('28', 'from a'))));
  await pass(10);
  expect(messages()).toEqual(['from b']);
});

it('filters by level, text, amount and period, and copies what is shown', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  const { requests } = open(() =>
    logs(
      entry('27', 'error: disk', 'web-a-1', 'error'),
      entry('28', 'warn: disk', 'web-a-1', 'warn'),
      entry('29', 'error: net', 'web-a-1', 'error')
    )
  );
  await pass(10);
  fireEvent.click(screen.getByRole('button', { name: '2 err' }));
  fireEvent.change(screen.getByLabelText('Search logs'), { target: { value: 'DISK' } });
  expect(messages()).toEqual(['error: disk']);
  expect(screen.getByText('Showing 1 of 3')).toBeTruthy();

  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy logs' })));
  expect(writeText.mock.calls[0][0]).toMatch(/\[ERROR\] \[web-a-1\] error: disk$/);
  expect(toasts).toEqual(['Logs copied to clipboard']);
  writeText.mockRejectedValue(new Error('denied'));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy logs' })));
  expect(toasts[1]).toMatch(/refused to copy/);

  fireEvent.change(screen.getByLabelText('Lines'), { target: { value: '500' } });
  await pass(10);
  fireEvent.change(screen.getByLabelText('Period'), { target: { value: '1h' } });
  await pass(10);
  expect(params(requests[1]).get('tail')).toBe('500');
  expect(params(requests[2]).get('since')).toBe('1h');
});
