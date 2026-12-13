import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Schedules from './Schedules';

const runMutate = vi.fn();
const navigate = vi.fn();
const invalidateQueries = vi.fn();

const job = (id: number, name: string, canOperate: boolean, paused: boolean) => ({
  id,
  name,
  targets: [
    {
      server_id: 1,
      server_name: 'edge-1',
      server_deleted: false,
      stack_name: 'core',
      continue_on_failure: false,
      steps: [],
    },
  ],
  cron_expression: '0 3 * * 0',
  timezone: 'UTC',
  window_end: '',
  owner: { id: 2, username: 'owner' },
  paused_at: paused ? '2026-12-10T10:00:00Z' : null,
  paused_by: paused ? { id: 3, username: 'watcher' } : null,
  paused_reason: '',
  next_runs: [],
  last_run: null,
  can_edit: false,
  can_operate: canOperate,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
});

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
  useNavigate: () => navigate,
}));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries }),
}));
vi.mock('../../../api/generated/schedules/schedules', () => ({
  getGetApiV1SchedulesQueryKey: () => ['schedules'],
  getGetApiV1SchedulesIdQueryKey: (id: number) => ['schedules', id],
  getGetApiV1SchedulesIdRunsQueryKey: (id: number) => ['schedule runs', id],
  useGetApiV1Schedules: () => ({
    isLoading: false,
    data: {
      data: [job(1, 'patch core', true, true), job(2, 'patch edge', false, true)],
    },
  }),
  usePostApiV1SchedulesIdPause: () => ({ mutate: vi.fn(), isPending: false }),
  usePostApiV1SchedulesIdResume: () => ({ mutate: vi.fn(), isPending: false }),
  usePostApiV1SchedulesIdRuns: () => ({ mutate: runMutate, isPending: false }),
  useDeleteApiV1SchedulesId: () => ({ mutate: vi.fn(), isPending: false }),
}));

beforeEach(() => {
  runMutate.mockReset();
  navigate.mockReset();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(cleanup);

describe('Schedules', () => {
  it('offers Run now and Resume only on jobs the user can operate', () => {
    render(<Schedules />);
    expect(screen.getByRole('button', { name: 'Run patch core now' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resume patch core' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Run patch edge now' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Resume patch edge' })).toBeNull();
  });

  it('starts a run after confirmation and opens it', () => {
    runMutate.mockImplementation((_vars, options) => options.onSuccess({ data: { id: 41 } }));
    render(<Schedules />);
    fireEvent.click(screen.getByRole('button', { name: 'Run patch core now' }));
    expect(runMutate).not.toHaveBeenCalled();

    expect(screen.getByText(/the job stays paused/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Run now' }));

    expect(runMutate).toHaveBeenCalledWith({ id: 1 }, expect.anything());
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['schedule runs', 1] });
    expect(navigate).toHaveBeenCalledWith(
      expect.objectContaining({ params: { jobid: '1' }, search: { run: 41 } })
    );
  });
});
