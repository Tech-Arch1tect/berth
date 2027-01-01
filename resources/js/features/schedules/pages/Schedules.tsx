import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarDaysIcon, ClockIcon, PauseIcon, PlayIcon } from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { AdminPage } from '../../../shared/components/AdminPage';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { Table } from '../../../shared/components/Table';
import { useDeleteConfirm } from '../../../shared/hooks/useDeleteConfirm';
import { formatDate, formatRelativeTime } from '../../../shared/utils/formatters';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { deleteAction, editAction } from '../../../shared/utils/rowActions';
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

  const nextRun = (job: JobInfo) => {
    if (!job.paused_at) return job.next_runs[0] && formatDate(job.next_runs[0]);
    return (
      <span className={theme.text.warning}>
        {job.paused_reason
          ? `Paused: ${job.paused_reason}`
          : `Paused by ${job.paused_by?.username ?? 'unknown'}`}
      </span>
    );
  };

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
        <Table<JobInfo>
          data={query.data?.data ?? []}
          keyExtractor={(job) => job.id.toString()}
          emptyMessage="No scheduled jobs you can see"
          emptyIcon={CalendarDaysIcon}
          defaultSortKey="Name"
          searchValue={(job) =>
            `${job.name} ${job.owner.username} ${job.targets.map((t) => `${t.server_name} ${t.stack_name}`).join(' ')}`
          }
          searchPlaceholder="Search by name, stack, server or owner"
          columns={[
            {
              header: 'Name',
              value: (job) => job.name,
              note: (job) => `Owner ${job.owner.username}`,
            },
            { header: 'Targets', value: targetSummary },
            {
              header: 'Schedule',
              mono: true,
              value: (job) => job.cron_expression,
              note: (job) => `${job.timezone}${job.window_end ? `, until ${job.window_end}` : ''}`,
            },
            {
              header: 'Next run',
              value: (job) => (job.paused_at ? '' : (job.next_runs[0] ?? '')),
              render: nextRun,
            },
            {
              header: 'Last run',
              value: (job) => job.last_run?.started_at ?? '',
              render: ({ last_run }) =>
                last_run ? <RunOutcomeBadge outcome={last_run.outcome} /> : 'Not run yet',
              note: ({ last_run }) => last_run && formatRelativeTime(last_run.started_at),
            },
          ]}
          actions={(job) => [
            <Link
              key="runs"
              to="/schedules/$jobid"
              params={{ jobid: String(job.id) }}
              aria-label={`Runs of ${job.name}`}
              className={cn('min-h-[44px]', theme.buttons.secondary)}
            >
              <ClockIcon className="h-4 w-4" />
              Runs
            </Link>,
            job.can_operate && <RunNowAction key="run" job={job} onError={setActionError} />,
            (!job.paused_at || job.can_operate) && {
              label: job.paused_at ? 'Resume' : 'Pause',
              icon: job.paused_at ? PlayIcon : PauseIcon,
              onClick: () => {
                clearErrors();
                togglePause.mutate(job);
              },
              disabled: togglePause.isPending,
            },
            job.can_edit && editAction(() => setFormJob(job)),
            job.can_edit &&
              deleteAction(() => {
                clearErrors();
                deletion.ask(job);
              }),
          ]}
        />
      </AdminPage>

      {formJob !== undefined && (
        <ScheduleFormModal job={formJob} onClose={() => setFormJob(undefined)} />
      )}
      <ConfirmationModal {...deletion.dialog} />
    </>
  );
}
