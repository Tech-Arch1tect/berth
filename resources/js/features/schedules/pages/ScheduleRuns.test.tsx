import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ApiError } from '../../../api/client';
import ScheduleRuns from './ScheduleRuns';

const runsParams = vi.fn();
const outputRequests = vi.fn();

const job = {
  id: 7,
  name: 'patch core',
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
  paused_at: null,
  paused_by: null,
  paused_reason: '',
  next_runs: [],
  last_run: null,
  can_edit: false,
  can_operate: false,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const run = {
  id: 3,
  scheduled_for: '2026-12-10T03:00:00Z',
  started_at: '2026-12-10T03:00:00Z',
  finished_at: '2026-12-10T03:01:00Z',
  outcome: 'failed',
  reason: '',
  triggered_by: null,
};

const step = (id: number, type: string, operationLogId: number | null) => ({
  id,
  type,
  operation: '',
  services: type === 'command' ? ['app'] : [],
  arguments: type === 'command' ? ['env'] : [],
  run_after_failure: false,
  state: 'succeeded',
  reason: '',
  exit_code: operationLogId === null ? null : 0,
  operation_log_id: operationLogId,
  started_at: null,
  finished_at: null,
});

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
  useParams: () => ({ jobid: '7' }),
  useSearch: () => ({ run: 3 }),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('../../../shared/hooks/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }));
vi.mock('../../../api/generated/schedules/schedules', () => ({
  getGetApiV1SchedulesIdQueryKey: (id: number) => ['schedules', id],
  getGetApiV1SchedulesIdRunsQueryKey: (id: number) => ['schedule runs', id],
  useGetApiV1SchedulesId: () => ({ isLoading: false, data: { data: job } }),
  useGetApiV1SchedulesIdRuns: (_id: number, params: { page: number }) => {
    runsParams(params);
    return { isLoading: false, data: { data: [run], meta: { totalCount: 45 } } };
  },
  useGetApiV1SchedulesIdRunsRunid: () => ({
    isLoading: false,
    data: {
      data: {
        ...run,
        targets: [
          {
            server_id: 1,
            server_name: 'edge-1',
            stack_name: 'core',
            position: 0,
            state: 'failed',
            reason: '',
            steps: [step(11, 'pull', 5), step(12, 'command', 6), step(13, 'wait_healthy', null)],
          },
        ],
        notifications: [
          {
            destination_name: 'ops hook',
            state: 'failed',
            reason: 'the webhook answered with status 500',
            sent_at: '2026-12-10T03:01:01Z',
          },
          {
            destination_name: 'ops mail',
            state: 'sent',
            reason: '',
            sent_at: '2026-12-10T03:01:01Z',
          },
        ],
      },
    },
  }),
  useGetApiV1SchedulesIdRunsRunidStepsStepidOutput: (
    jobId: number,
    runId: number,
    stepId: number
  ) => {
    outputRequests(jobId, runId, stepId);
    if (stepId === 12) {
      return {
        isLoading: false,
        data: undefined,
        error: new ApiError(403, {
          error: {
            message:
              'you need stacks.read on the stack on this server to see the output of a command',
          },
        }),
      };
    }
    return {
      isLoading: false,
      error: null,
      data: {
        data: { messages: [{ id: 1, message_type: 'stdout', message_data: 'pulled core images' }] },
      },
    };
  },
}));

beforeEach(() => {
  runsParams.mockReset();
  outputRequests.mockReset();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(cleanup);

describe('ScheduleRuns', () => {
  it('shows the output of a step through the job, not through Activity', () => {
    render(<ScheduleRuns />);
    expect(screen.getAllByRole('button', { name: 'Show output' })).toHaveLength(2);
    expect(outputRequests).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole('button', { name: 'Show output' })[0]);

    expect(outputRequests).toHaveBeenCalledWith(7, 3, 11);
    expect(screen.getByText('pulled core images')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hide output' })).toBeTruthy();
  });

  it('explains why command output is refused', () => {
    render(<ScheduleRuns />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Show output' })[1]);

    expect(outputRequests).toHaveBeenCalledWith(7, 3, 12);
    expect(
      screen.getByText(
        'you need stacks.read on the stack on this server to see the output of a command'
      )
    ).toBeTruthy();
  });

  it('shows whether each notification of the run was sent', () => {
    render(<ScheduleRuns />);
    expect(screen.getByText(/not sent, the webhook answered with status 500/)).toBeTruthy();
    expect(screen.getByText('sent')).toBeTruthy();
  });

  it('pages through runs older than the first page', () => {
    render(<ScheduleRuns />);
    expect(runsParams).toHaveBeenLastCalledWith({ page: 1, per_page: 20 });
    expect(screen.getByText('Page 1 of 3')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(runsParams).toHaveBeenLastCalledWith({ page: 2, per_page: 20 });
  });
});
