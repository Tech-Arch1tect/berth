import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  CalendarDaysIcon,
  ClockIcon,
  PauseIcon,
  PencilSquareIcon,
  PlayIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { Table } from '../../../shared/components/Table';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { useDocumentTitle } from '../../../shared/hooks/useDocumentTitle';
import { formatDate, formatRelativeTime } from '../../../shared/utils/formatters';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import {
  getGetApiV1SchedulesQueryKey,
  useDeleteApiV1SchedulesId,
  useGetApiV1Schedules,
  usePostApiV1SchedulesIdPause,
  usePostApiV1SchedulesIdResume,
} from '../../../api/generated/schedules/schedules';
import type { JobInfo } from '../../../api/generated/models';
import { ScheduleFormModal } from '../components/ScheduleFormModal';
import { RunOutcomeBadge } from '../components/RunOutcomeBadge';
import { RunNowAction } from '../components/RunNowAction';

const rowButton = 'inline-flex min-h-[44px] items-center text-sm';

export default function Schedules() {
  useDocumentTitle('Schedules');
  const queryClient = useQueryClient();
  const { data: jobsResponse, isLoading } = useGetApiV1Schedules();
  const jobs = jobsResponse?.data ?? [];

  const [formJob, setFormJob] = useState<JobInfo | null | undefined>(undefined);
  const [jobToDelete, setJobToDelete] = useState<JobInfo | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const pauseJob = usePostApiV1SchedulesIdPause();
  const resumeJob = usePostApiV1SchedulesIdResume();
  const deleteJob = useDeleteApiV1SchedulesId();

  const invalidateJobs = () =>
    queryClient.invalidateQueries({ queryKey: getGetApiV1SchedulesQueryKey() });

  const togglePause = (job: JobInfo) => {
    setActionError(null);
    const mutation = job.paused_at ? resumeJob : pauseJob;
    mutation.mutate(
      { id: job.id },
      {
        onSuccess: invalidateJobs,
        onError: (error) =>
          setActionError(messageFromApiError(error, `Failed to change ${job.name}`)),
      }
    );
  };

  const confirmDelete = () => {
    if (!jobToDelete) return;
    setActionError(null);
    deleteJob.mutate(
      { id: jobToDelete.id },
      {
        onSuccess: () => {
          invalidateJobs();
          setJobToDelete(null);
        },
        onError: (error) => {
          setActionError(messageFromApiError(error, `Failed to delete ${jobToDelete.name}`));
          setJobToDelete(null);
        },
      }
    );
  };

  const jobActions = (job: JobInfo) => (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Link
        to="/schedules/$jobid"
        params={{ jobid: String(job.id) }}
        aria-label={`Runs of ${job.name}`}
        className={cn(rowButton, theme.buttons.secondary)}
      >
        <ClockIcon className="h-4 w-4 mr-1.5" />
        Runs
      </Link>
      {job.can_operate && <RunNowAction job={job} className={rowButton} onError={setActionError} />}
      {(!job.paused_at || job.can_operate) && (
        <button
          type="button"
          onClick={() => togglePause(job)}
          disabled={pauseJob.isPending || resumeJob.isPending}
          aria-label={`${job.paused_at ? 'Resume' : 'Pause'} ${job.name}`}
          className={cn(rowButton, theme.buttons.secondary)}
        >
          {job.paused_at ? (
            <PlayIcon className="h-4 w-4 mr-1.5" />
          ) : (
            <PauseIcon className="h-4 w-4 mr-1.5" />
          )}
          {job.paused_at ? 'Resume' : 'Pause'}
        </button>
      )}
      {job.can_edit && (
        <>
          <button
            type="button"
            onClick={() => setFormJob(job)}
            aria-label={`Edit ${job.name}`}
            className={cn(rowButton, theme.buttons.secondary)}
          >
            <PencilSquareIcon className="h-4 w-4 mr-1.5" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setJobToDelete(job)}
            aria-label={`Delete ${job.name}`}
            className={cn(rowButton, theme.buttons.danger)}
          >
            <TrashIcon className="h-4 w-4 mr-1.5" />
            Delete
          </button>
        </>
      )}
    </div>
  );

  const nextRun = (job: JobInfo) =>
    job.paused_at ? (
      <span className={cn('text-sm', theme.text.warning)}>
        {job.paused_reason
          ? `Paused: ${job.paused_reason}`
          : `Paused by ${job.paused_by?.username ?? 'unknown'}`}
      </span>
    ) : job.next_runs[0] ? (
      <span className={cn('text-sm', theme.text.standard)} title={job.next_runs[0]}>
        {formatDate(job.next_runs[0])}
      </span>
    ) : (
      <span className={cn('text-sm', theme.text.subtle)}>n/a</span>
    );

  const lastRun = (job: JobInfo) =>
    job.last_run ? (
      <div>
        <RunOutcomeBadge outcome={job.last_run.outcome} />
        <div className={cn('text-xs', theme.text.subtle)} title={job.last_run.started_at}>
          {formatRelativeTime(job.last_run.started_at)}
        </div>
      </div>
    ) : (
      <span className={cn('text-sm', theme.text.subtle)}>Not run yet</span>
    );

  const serverSummary = (job: JobInfo) => {
    const [canary, ...rest] = job.servers;
    if (!canary) return 'n/a';
    return rest.length === 0
      ? canary.server_name
      : `${canary.server_name}, then ${rest.length} more`;
  };

  if (isLoading) {
    return <LoadingSpinner size="lg" text="Loading schedules..." fullScreen />;
  }

  return (
    <div className="h-full overflow-auto">
      <div className="px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className={cn('text-2xl font-bold sm:text-3xl', theme.text.strong)}>Schedules</h1>
          <button
            type="button"
            onClick={() => setFormJob(null)}
            className={cn('inline-flex items-center', theme.buttons.primary)}
          >
            <PlusIcon className="h-5 w-5 mr-2" />
            Create Schedule
          </button>
        </div>

        {actionError && (
          <div
            className={cn(
              'mb-4 p-4 rounded-md border',
              theme.intent.danger.surface,
              theme.intent.danger.border
            )}
          >
            <p className={cn('text-sm', theme.intent.danger.textStrong)}>{actionError}</p>
          </div>
        )}

        <div className={theme.table.panel}>
          <Table<JobInfo>
            data={jobs}
            keyExtractor={(job) => job.id.toString()}
            emptyMessage="No scheduled jobs you can see"
            emptyIcon={<CalendarDaysIcon className={cn('h-12 w-12 mx-auto', theme.text.info)} />}
            defaultSortKey="name"
            searchValue={(job) =>
              `${job.name} ${job.stack_name} ${job.owner.username} ${job.servers.map((s) => s.server_name).join(' ')}`
            }
            searchPlaceholder="Search by name, stack, server or owner"
            columns={[
              {
                key: 'name',
                header: 'Name',
                sortValue: (job) => job.name,
                render: (job) => (
                  <div>
                    <div className={cn('text-sm font-medium', theme.text.strong)}>{job.name}</div>
                    <div className={cn('text-xs', theme.text.subtle)}>
                      Owner {job.owner.username}
                    </div>
                  </div>
                ),
              },
              {
                key: 'stack',
                header: 'Stack',
                sortValue: (job) => job.stack_name,
                render: (job) => (
                  <div>
                    <div className={cn('font-mono text-xs', theme.text.standard)}>
                      {job.stack_name}
                    </div>
                    <div className={cn('text-xs', theme.text.subtle)}>{serverSummary(job)}</div>
                  </div>
                ),
              },
              {
                key: 'schedule',
                header: 'Schedule',
                sortValue: (job) => job.cron_expression,
                render: (job) => (
                  <div>
                    <div className={cn('font-mono text-xs', theme.text.standard)}>
                      {job.cron_expression}
                    </div>
                    <div className={cn('text-xs', theme.text.subtle)}>
                      {job.timezone}
                      {job.window_end ? `, until ${job.window_end}` : ''}
                    </div>
                  </div>
                ),
              },
              {
                key: 'next',
                header: 'Next run',
                sortValue: (job) => (job.paused_at ? '' : (job.next_runs[0] ?? '')),
                render: nextRun,
              },
              {
                key: 'last',
                header: 'Last run',
                sortValue: (job) => job.last_run?.started_at ?? '',
                render: lastRun,
              },
              { key: 'actions', header: '', className: 'text-right', render: jobActions },
            ]}
            renderCard={(job) => (
              <div className="space-y-2">
                <div>
                  <p className={cn('text-sm font-medium', theme.text.strong)}>{job.name}</p>
                  <p className={cn('font-mono text-xs', theme.text.muted)}>
                    {job.stack_name} · {job.cron_expression} · {job.timezone}
                  </p>
                  <p className={cn('text-xs', theme.text.subtle)}>
                    {serverSummary(job)} · Owner {job.owner.username}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  {nextRun(job)}
                  {lastRun(job)}
                </div>
                {jobActions(job)}
              </div>
            )}
          />
        </div>
      </div>

      {formJob !== undefined && (
        <ScheduleFormModal
          key={formJob?.id ?? 'new'}
          isOpen
          job={formJob}
          onClose={() => setFormJob(undefined)}
        />
      )}

      <ConfirmationModal
        isOpen={!!jobToDelete}
        onClose={() => setJobToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete Schedule"
        message={`Are you sure you want to delete the schedule "${jobToDelete?.name}"? No further runs start. The stack and its containers are not touched, and the operations of past runs stay in the activity log.`}
        confirmText="Delete"
        variant="danger"
        isLoading={deleteJob.isPending}
      />
    </div>
  );
}
