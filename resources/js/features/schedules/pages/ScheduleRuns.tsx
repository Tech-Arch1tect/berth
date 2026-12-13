import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { Breadcrumb } from '../../../shared/components/Breadcrumb';
import { EmptyState } from '../../../shared/components/EmptyState';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { RecordList, type RecordListColumn } from '../../../shared/components/RecordList';
import { formatDate, formatRelativeTime } from '../../../shared/utils/formatters';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import {
  getGetApiV1SchedulesIdQueryKey,
  getGetApiV1SchedulesIdRunsQueryKey,
  useGetApiV1SchedulesId,
  useGetApiV1SchedulesIdRuns,
  useGetApiV1SchedulesIdRunsRunid,
  useGetApiV1SchedulesIdRunsRunidStepsStepidOutput,
} from '../../../api/generated/schedules/schedules';
import type { JobInfo, JobRunStepInfo, JobRunSummary } from '../../../api/generated/models';
import { RunOutcomeBadge } from '../components/RunOutcomeBadge';
import { RunNowAction } from '../components/RunNowAction';
import { stepTitle } from '../scheduleForm';
import { OperationOutput } from '../../operation-logs/components/OperationOutput';

const actionButton = 'inline-flex min-h-[44px] items-center px-4 text-sm';
const runPageSize = 20;

function startedBy(run: JobRunSummary) {
  return run.triggered_by ? `Manual, by ${run.triggered_by.username || 'unknown'}` : 'Scheduled';
}

function pausedText(job: JobInfo, pausedAt: string) {
  if (job.paused_reason) return `Paused: ${job.paused_reason}.`;
  return `Paused by ${job.paused_by?.username ?? 'unknown'} ${formatRelativeTime(pausedAt)}.`;
}

function StepOutput({ jobId, runId, stepId }: { jobId: number; runId: number; stepId: number }) {
  const { data, isLoading, error } = useGetApiV1SchedulesIdRunsRunidStepsStepidOutput(
    jobId,
    runId,
    stepId,
    { query: { retry: false } }
  );
  if (isLoading) return <LoadingSpinner text="Loading output..." />;
  if (error || !data) {
    return (
      <p className={cn('text-xs', theme.intent.danger.textStrong)}>
        {messageFromApiError(error, 'The output could not be loaded')}
      </p>
    );
  }
  return <OperationOutput messages={data.data.messages} />;
}

function RunStepList({
  jobId,
  runId,
  steps,
}: {
  jobId: number;
  runId: number;
  steps: JobRunStepInfo[];
}) {
  const [openStep, setOpenStep] = useState<number | null>(null);
  return (
    <ol className="mt-2 space-y-1">
      {steps.map((step, index) => (
        <li key={step.id} className="text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={cn('min-w-0 break-all', theme.text.standard)}>
              {index + 1}.{' '}
              <span
                className={
                  step.type === 'command' || step.type === 'compose'
                    ? 'font-mono text-xs'
                    : undefined
                }
              >
                {stepTitle(step)}
              </span>
              {step.run_after_failure && (
                <span className={cn('ml-2 text-xs', theme.text.subtle)}>
                  (runs after a failure)
                </span>
              )}
            </span>
            <RunOutcomeBadge outcome={step.state} />
          </div>
          {(step.reason || step.exit_code !== null || step.operation_log_id !== null) && (
            <p className={cn('text-xs', theme.text.muted)}>
              {step.reason || (step.exit_code !== null ? `exit code ${step.exit_code}` : '')}
              {step.operation_log_id !== null && (
                <>
                  {step.reason || step.exit_code !== null ? ' · ' : ''}
                  <button
                    type="button"
                    className={theme.link.primary}
                    aria-expanded={openStep === step.id}
                    onClick={() => setOpenStep(openStep === step.id ? null : step.id)}
                  >
                    {openStep === step.id ? 'Hide output' : 'Show output'}
                  </button>
                </>
              )}
            </p>
          )}
          {openStep === step.id && (
            <div className="mt-2">
              <StepOutput jobId={jobId} runId={runId} stepId={step.id} />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

const NOTIFICATION_WAIT_MS = 30_000;

function RunDetailPanel({ jobId, runId }: { jobId: number; runId: number }) {
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useGetApiV1SchedulesIdRunsRunid(jobId, runId, {
    query: {
      refetchInterval: (query) => {
        const current = query.state.data?.data;
        if (!current) return false;
        if (current.outcome === 'running') return 2_000;
        const justFinished =
          current.finished_at !== null &&
          Date.now() - Date.parse(current.finished_at) < NOTIFICATION_WAIT_MS;
        return justFinished ? 3_000 : false;
      },
    },
  });
  const outcome = data?.data.outcome;
  useEffect(() => {
    if (outcome && outcome !== 'running') {
      void queryClient.invalidateQueries({ queryKey: getGetApiV1SchedulesIdQueryKey(jobId) });
      void queryClient.invalidateQueries({ queryKey: getGetApiV1SchedulesIdRunsQueryKey(jobId) });
    }
  }, [outcome, jobId, queryClient]);
  if (isLoading) return <LoadingSpinner text="Loading run..." />;
  const run = data?.data;
  if (isError || !run) {
    return <EmptyState title="The run could not be loaded" variant="error" />;
  }
  return (
    <div className="space-y-4 p-4">
      <div className="space-y-1">
        <RunOutcomeBadge outcome={run.outcome} />
        {run.reason && <p className={cn('text-sm', theme.text.standard)}>{run.reason}</p>}
        <p className={cn('text-sm', theme.text.muted)}>
          {run.triggered_by
            ? `${startedBy(run)}, started ${formatDate(run.started_at)}`
            : `Scheduled for ${formatDate(run.scheduled_for)}, started ${formatDate(run.started_at)}`}
          {run.finished_at ? `, finished ${formatDate(run.finished_at)}` : ''}
        </p>
      </div>
      {run.targets.length > 0 && (
        <ol className="space-y-2">
          {run.targets.map((target) => (
            <li
              key={target.position}
              className={cn('rounded-md border p-3', theme.surface.panel, theme.text.standard)}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={cn('text-sm font-medium', theme.text.strong)}>
                  {target.position + 1}. {target.server_name || `Server #${target.server_id}`} /{' '}
                  <span className="font-mono">{target.stack_name}</span>
                </span>
                <RunOutcomeBadge outcome={target.state} />
              </div>
              {target.reason && <p className="mt-1 text-sm">{target.reason}</p>}
              {target.steps.length > 0 && (
                <RunStepList jobId={jobId} runId={run.id} steps={target.steps} />
              )}
            </li>
          ))}
        </ol>
      )}
      {run.notifications.length > 0 && (
        <div>
          <p className={cn('text-xs font-semibold', theme.text.standard)}>Notifications</p>
          <ul className="mt-1 space-y-1">
            {run.notifications.map((notification, index) => (
              <li key={index} className={cn('text-sm', theme.text.standard)}>
                {notification.destination_name}:{' '}
                {notification.state === 'sent' ? (
                  <span className={theme.text.success}>sent</span>
                ) : (
                  <span className={theme.text.danger}>not sent, {notification.reason}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className={cn('text-xs', theme.text.subtle)}>
        Its operations are recorded in Activity under{' '}
        {run.triggered_by
          ? run.triggered_by.username || 'the user who started it'
          : "the job's owner"}
        .
      </p>
    </div>
  );
}

export default function ScheduleRuns() {
  const params = useParams({ strict: false }) as { jobid?: string };
  const jobId = Number(params.jobid);
  const navigate = useNavigate();
  const selectedRun = (useSearch({ strict: false }) as { run?: number }).run ?? null;
  const setSelectedRun = (run: number | null) =>
    void navigate({
      to: '/schedules/$jobid',
      params: { jobid: String(jobId) },
      search: run ? { run } : {},
      replace: true,
    });
  const [actionError, setActionError] = useState<string | null>(null);
  const [runPage, setRunPage] = useState(1);
  const validJob = Number.isFinite(jobId) && jobId > 0;
  const { data, isLoading } = useGetApiV1SchedulesId(jobId, {
    query: { enabled: validJob, refetchInterval: 15_000 },
  });
  const runsQuery = useGetApiV1SchedulesIdRuns(
    jobId,
    { page: runPage, per_page: runPageSize },
    { query: { enabled: validJob, refetchInterval: 15_000 } }
  );
  const job = data?.data;
  const runs = runsQuery.data?.data ?? [];
  useDocumentTitle(job ? `${job.name} runs` : 'Schedule runs');

  if (isLoading) {
    return <LoadingSpinner size="lg" text="Loading schedule..." fullScreen />;
  }

  const columns: RecordListColumn<JobRunSummary>[] = [
    {
      key: 'outcome',
      header: 'Outcome',
      render: (run) => <RunOutcomeBadge outcome={run.outcome} />,
    },
    {
      key: 'scheduled',
      header: 'Started',
      render: (run) => (
        <div>
          <div className={cn('text-sm', theme.text.standard)} title={run.started_at}>
            {formatDate(run.started_at)}
          </div>
          <div className={cn('text-xs', theme.text.subtle)}>{startedBy(run)}</div>
        </div>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      className: 'max-w-[24rem]',
      render: (run) => (
        <span className={cn('block truncate text-sm', theme.text.muted)} title={run.reason}>
          {run.reason}
        </span>
      ),
    },
  ];

  return (
    <div className="h-full overflow-auto">
      <div className="px-4 py-6 sm:px-6 lg:px-8">
        <Breadcrumb
          homeHref="/schedules"
          items={[{ label: 'Schedules', href: '/schedules' }, { label: job?.name ?? 'Runs' }]}
        />

        {!job ? (
          <EmptyState
            title="Schedule not found"
            description="It may have been deleted, or you no longer hold schedules.manage on the stack of every target."
            variant="error"
          />
        ) : (
          <>
            <div className="mb-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <h1 className={cn('text-2xl font-bold sm:text-3xl', theme.text.strong)}>
                  {job.name}
                </h1>
                {job.can_operate && (
                  <RunNowAction job={job} className={actionButton} onError={setActionError} />
                )}
              </div>
              <p className={cn('mt-1 text-sm', theme.text.subtle)}>
                Runs at <span className="font-mono">{job.cron_expression}</span> ({job.timezone}
                {job.window_end ? `, no new target after ${job.window_end}` : ''}). Owner{' '}
                {job.owner.username}.
              </p>
              <ol className={cn('mt-2 space-y-2 text-sm', theme.text.standard)}>
                {job.targets.map((target, index) => (
                  <li key={index}>
                    <span className={cn('font-medium', theme.text.strong)}>
                      {index + 1}. {target.server_name}
                      {target.server_deleted ? ' (deleted)' : ''} /{' '}
                      <span className="font-mono">{target.stack_name}</span>
                    </span>
                    {target.continue_on_failure && (
                      <span className={cn('text-xs', theme.text.subtle)}>
                        {' '}
                        (carries on after a failure)
                      </span>
                    )}
                    <ol className="ml-5 list-inside list-decimal">
                      {target.steps.map((step, stepIndex) => (
                        <li key={stepIndex} className="break-all">
                          <span
                            className={
                              step.type === 'command' || step.type === 'compose'
                                ? 'font-mono text-xs'
                                : undefined
                            }
                          >
                            {stepTitle(step)}
                          </span>
                          {step.run_after_failure && (
                            <span className={cn('text-xs', theme.text.subtle)}>
                              {' '}
                              (runs after a failure)
                            </span>
                          )}
                        </li>
                      ))}
                    </ol>
                  </li>
                ))}
              </ol>
              <p className={cn('mt-1 text-sm', theme.text.subtle)}>
                {job.paused_at
                  ? pausedText(job, job.paused_at)
                  : job.next_runs[0]
                    ? `Next run ${formatDate(job.next_runs[0])}.`
                    : 'No next run.'}
              </p>
              {actionError && (
                <p className={cn('mt-2 text-sm', theme.intent.danger.textStrong)}>{actionError}</p>
              )}
            </div>

            <RecordList<JobRunSummary>
              records={runs}
              columns={columns}
              recordKey={(run) => run.id}
              renderCard={(run) => (
                <div className="space-y-1">
                  <RunOutcomeBadge outcome={run.outcome} />
                  <p className={cn('text-sm', theme.text.standard)}>
                    {formatDate(run.started_at)} · {startedBy(run)}
                  </p>
                  {run.reason && <p className={cn('text-xs', theme.text.muted)}>{run.reason}</p>}
                </div>
              )}
              onSelect={(run) => setSelectedRun(run.id)}
              selectedKey={selectedRun}
              isLoading={runsQuery.isLoading}
              emptyTitle="No runs yet"
              emptyDescription="Runs appear here from the first scheduled time onwards, or after Run now."
              page={runPage}
              pageSize={runPageSize}
              totalCount={runsQuery.data?.meta?.totalCount ?? 0}
              onPageChange={setRunPage}
              detail={selectedRun ? <RunDetailPanel jobId={job.id} runId={selectedRun} /> : null}
              onCloseDetail={() => setSelectedRun(null)}
            />
          </>
        )}
      </div>
    </div>
  );
}
