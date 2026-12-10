import { useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { Breadcrumb } from '../../../shared/components/Breadcrumb';
import { EmptyState } from '../../../shared/components/EmptyState';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { RecordList, type RecordListColumn } from '../../../shared/components/RecordList';
import { formatDate, formatRelativeTime } from '../../../shared/utils/formatters';
import {
  useGetApiV1SchedulesId,
  useGetApiV1SchedulesIdRunsRunid,
} from '../../../api/generated/schedules/schedules';
import type { JobRunSummary } from '../../../api/generated/models';
import { RunOutcomeBadge } from '../components/RunOutcomeBadge';

function RunDetailPanel({ jobId, runId }: { jobId: number; runId: number }) {
  const { data, isLoading, isError } = useGetApiV1SchedulesIdRunsRunid(jobId, runId);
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
          Scheduled for {formatDate(run.scheduled_for)}, started {formatDate(run.started_at)}
          {run.finished_at ? `, finished ${formatDate(run.finished_at)}` : ''}
        </p>
      </div>
      {run.targets.length > 0 && (
        <ol className="space-y-2">
          {run.targets.map((target) => (
            <li
              key={target.server_id}
              className={cn('rounded-md border p-3', theme.surface.panel, theme.text.standard)}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={cn('text-sm font-medium', theme.text.strong)}>
                  {target.position + 1}. {target.server_name || `Server #${target.server_id}`}
                </span>
                <RunOutcomeBadge outcome={target.state} />
              </div>
              {target.reason && <p className="mt-1 text-sm">{target.reason}</p>}
            </li>
          ))}
        </ol>
      )}
      <p className={cn('text-xs', theme.text.subtle)}>
        The output of each pull and up is in Activity, recorded under the job's owner.
      </p>
    </div>
  );
}

export default function ScheduleRuns() {
  const params = useParams({ strict: false }) as { jobid?: string };
  const jobId = Number(params.jobid);
  const { data, isLoading } = useGetApiV1SchedulesId(jobId, {
    query: { enabled: Number.isFinite(jobId) && jobId > 0, refetchInterval: 15_000 },
  });
  const job = data?.data;
  useDocumentTitle(job ? `${job.name} runs` : 'Schedule runs');
  const [selectedRun, setSelectedRun] = useState<number | null>(null);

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
      header: 'Scheduled for',
      render: (run) => (
        <span className={cn('text-sm', theme.text.standard)} title={run.scheduled_for}>
          {formatDate(run.scheduled_for)}
        </span>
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
            description="It may have been deleted, or you no longer hold schedules.manage on every server it updates."
            variant="error"
          />
        ) : (
          <>
            <div className="mb-6">
              <h1 className={cn('text-2xl font-bold sm:text-3xl', theme.text.strong)}>
                {job.name}
              </h1>
              <p className={cn('mt-1 text-sm', theme.text.subtle)}>
                Updates <span className="font-mono">{job.stack_name}</span> on{' '}
                {job.servers.map((server) => server.server_name).join(', then ')}, at{' '}
                <span className="font-mono">{job.cron_expression}</span> ({job.timezone}
                {job.window_end ? `, no new server after ${job.window_end}` : ''}). Owner{' '}
                {job.owner.username}.
              </p>
              <p className={cn('mt-1 text-sm', theme.text.subtle)}>
                {job.paused_at
                  ? `Paused by ${job.paused_by?.username ?? 'unknown'} ${formatRelativeTime(job.paused_at)}.`
                  : job.next_runs[0]
                    ? `Next run ${formatDate(job.next_runs[0])}.`
                    : 'No next run.'}
              </p>
            </div>

            <RecordList<JobRunSummary>
              records={job.recent_runs}
              columns={columns}
              recordKey={(run) => run.id}
              renderCard={(run) => (
                <div className="space-y-1">
                  <RunOutcomeBadge outcome={run.outcome} />
                  <p className={cn('text-sm', theme.text.standard)}>
                    {formatDate(run.scheduled_for)}
                  </p>
                  {run.reason && <p className={cn('text-xs', theme.text.muted)}>{run.reason}</p>}
                </div>
              )}
              onSelect={(run) => setSelectedRun(run.id)}
              selectedKey={selectedRun}
              isLoading={false}
              emptyTitle="No runs yet"
              emptyDescription="Runs appear here from the first scheduled time onwards."
              page={1}
              pageSize={job.recent_runs.length || 1}
              totalCount={job.recent_runs.length}
              onPageChange={() => undefined}
              detail={selectedRun ? <RunDetailPanel jobId={job.id} runId={selectedRun} /> : null}
              onCloseDetail={() => setSelectedRun(null)}
            />
            <p className={cn('mt-2 text-xs', theme.text.subtle)}>The 20 most recent runs.</p>
          </>
        )}
      </div>
    </div>
  );
}
