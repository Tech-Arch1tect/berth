import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDaysIcon,
  ClockIcon,
  PauseIcon,
  PencilSquareIcon,
  PlayIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { AdminPage } from '../../../shared/components/AdminPage';
import { Button } from '../../../shared/components/Button';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { Table } from '../../../shared/components/Table';
import { useDeleteConfirm } from '../../../shared/hooks/useDeleteConfirm';
import { formatDate, formatRelativeTime } from '../../../shared/utils/formatters';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import {
  deleteApiV1SchedulesId,
  getGetApiV1SchedulesQueryKey,
  postApiV1SchedulesIdPause,
  postApiV1SchedulesIdResume,
  useGetApiV1Schedules,
} from '../../../api/generated/schedules/schedules';
import type { JobInfo } from '../../../api/generated/models';
import { ScheduleFormModal } from '../components/ScheduleFormModal';
import { RunOutcomeBadge } from '../components/RunOutcomeBadge';
import { RunNowAction } from '../components/RunNowAction';

export default function Schedules() {
  const queryClient = useQueryClient();
  const query = useGetApiV1Schedules();
  const [formJob, setFormJob] = useState<JobInfo | null | undefined>(undefined);
  const [actionError, setActionError] = useState<string | null>(null);

  const invalidate = [getGetApiV1SchedulesQueryKey()];
  const togglePause = useMutation({
    mutationFn: (job: JobInfo) =>
      job.paused_at ? postApiV1SchedulesIdResume(job.id) : postApiV1SchedulesIdPause(job.id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: invalidate[0] }),
    onError: (error, job) =>
      setActionError(messageFromApiError(error, `Failed to change ${job.name}`)),
  });
  const deletion = useDeleteConfirm<JobInfo>({
    title: 'Delete Schedule',
    message: (job) =>
      `Are you sure you want to delete the schedule "${job.name}"? No further runs start. The stack and its containers are not touched, and the operations of past runs stay in the activity log.`,
    remove: (job) => deleteApiV1SchedulesId(job.id),
    invalidate,
    failure: 'Failed to delete the schedule',
  });
  const clearErrors = () => {
    setActionError(null);
    deletion.clearError();
  };

  const jobActions = (job: JobInfo) => (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Link
        to="/schedules/$jobid"
        params={{ jobid: String(job.id) }}
        aria-label={`Runs of ${job.name}`}
        className={cn('min-h-[44px]', theme.buttons.secondary)}
      >
        <ClockIcon className="h-4 w-4" />
        Runs
      </Link>
      {job.can_operate && <RunNowAction job={job} onError={setActionError} />}
      {(!job.paused_at || job.can_operate) && (
        <Button
          icon={job.paused_at ? PlayIcon : PauseIcon}
          onClick={() => {
            clearErrors();
            togglePause.mutate(job);
          }}
          disabled={togglePause.isPending}
          aria-label={`${job.paused_at ? 'Resume' : 'Pause'} ${job.name}`}
        >
          {job.paused_at ? 'Resume' : 'Pause'}
        </Button>
      )}
      {job.can_edit && (
        <>
          <Button
            icon={PencilSquareIcon}
            onClick={() => setFormJob(job)}
            aria-label={`Edit ${job.name}`}
          >
            Edit
          </Button>
          <Button
            tone="danger"
            icon={TrashIcon}
            onClick={() => {
              clearErrors();
              deletion.ask(job);
            }}
            aria-label={`Delete ${job.name}`}
          >
            Delete
          </Button>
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

  const targetSummary = (job: JobInfo) => {
    const [first, ...rest] = job.targets;
    if (!first) return 'n/a';
    const name = `${first.server_name} / ${first.stack_name}`;
    return rest.length === 0 ? name : `${name}, then ${rest.length} more`;
  };

  return (
    <>
      <AdminPage
        title="Schedules"
        action={{ label: 'Create Schedule', onClick: () => setFormJob(null) }}
        query={query}
        error={actionError ?? deletion.error}
      >
        <div className={theme.table.panel}>
          <Table<JobInfo>
            data={query.data?.data ?? []}
            keyExtractor={(job) => job.id.toString()}
            emptyMessage="No scheduled jobs you can see"
            emptyIcon={<CalendarDaysIcon className={cn('h-12 w-12 mx-auto', theme.text.info)} />}
            defaultSortKey="name"
            searchValue={(job) =>
              `${job.name} ${job.owner.username} ${job.targets.map((t) => `${t.server_name} ${t.stack_name}`).join(' ')}`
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
                key: 'targets',
                header: 'Targets',
                sortValue: (job) => targetSummary(job),
                render: (job) => (
                  <span className={cn('text-xs', theme.text.standard)}>{targetSummary(job)}</span>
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
                    {job.cron_expression} · {job.timezone}
                  </p>
                  <p className={cn('text-xs', theme.text.subtle)}>
                    {targetSummary(job)} · Owner {job.owner.username}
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
      </AdminPage>

      {formJob !== undefined && (
        <ScheduleFormModal job={formJob} onClose={() => setFormJob(undefined)} />
      )}
      <ConfirmationModal {...deletion.dialog} />
    </>
  );
}
