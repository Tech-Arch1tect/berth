import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderWithApi, serverError, type ApiReply } from '../../shared/testing/renderWithApi';
import type { Server } from '../../shared/types/server';
import { StacksStatusBar } from './components/statusbar/StacksStatusBar';
import { useAllStacks } from './hooks/useAllStacks';

const servers = [
  { id: 1, name: 'one', is_active: true },
  { id: 2, name: 'two', is_active: true },
] as Server[];
const url = (id: number) => `GET /api/v1/servers/${id}/stacks`;
const stacks = (...names: string[]): ApiReply => ({
  body: { success: true, data: { stacks: names.map((name) => ({ name })) } },
});

function List() {
  const { stacks: found, updatedAt, errors } = useAllStacks({ servers });
  return (
    <>
      <p>{found.map(({ name, server }) => `${server.name}/${name}`).join(' ')}</p>
      <p>{errors.map(({ server, error }) => `${server.name}: ${error.message}`).join(' ')}</p>
      <StacksStatusBar
        filteredCount={0}
        totalCount={0}
        activeFilterCount={0}
        updatedAt={updatedAt}
      />
    </>
  );
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('lists the stacks of all servers by name and shows a new answer as new', async () => {
  renderWithApi(<List />, { [url(1)]: stacks('web', 'app'), [url(2)]: stacks('db') });
  await pass(10);
  expect(screen.getByText('one/app one/web two/db')).toBeTruthy();
  await pass(200_000);
  expect(screen.getByText('Updated just now')).toBeTruthy();
});

it('counts from the server whose data is oldest', async () => {
  let works = true;
  renderWithApi(<List />, {
    [url(1)]: stacks('web'),
    [url(2)]: () => (works ? stacks('db') : serverError(500, 'agent is away')),
  });
  await pass(10);
  works = false;
  await pass(200_000);
  expect(screen.getByText('Updated 3 minutes ago')).toBeTruthy();
  expect(screen.getByText('two: agent is away')).toBeTruthy();
  expect(screen.getByText('one/web two/db')).toBeTruthy();
});

it('claims no update before anything arrived', async () => {
  renderWithApi(<List />, {
    [url(1)]: serverError(403, 'Insufficient permissions'),
    [url(2)]: serverError(403, 'Insufficient permissions'),
  });
  await pass(5000);
  expect(screen.queryByText(/Updated/)).toBeNull();
});
