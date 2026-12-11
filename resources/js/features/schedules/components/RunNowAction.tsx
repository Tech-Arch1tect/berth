import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { BoltIcon } from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import {
  getGetApiV1SchedulesIdQueryKey,
  getGetApiV1SchedulesIdRunsQueryKey,
  getGetApiV1SchedulesQueryKey,
  usePostApiV1SchedulesIdRuns,
} from '../../../api/generated/schedules/schedules';
import type { JobInfo } from '../../../api/generated/models';

interface RunNowActionProps {
  job: JobInfo;
  className: string;
  onError: (message: string) => void;
}

export function RunNowAction({ job, className, onError }: RunNowActionProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const runNow = usePostApiV1SchedulesIdRuns();

  const start = () => {
    runNow.mutate(
      { id: job.id },
      {
        onSuccess: (started) => {
          setConfirming(false);
          void queryClient.invalidateQueries({ queryKey: getGetApiV1SchedulesQueryKey() });
          void queryClient.invalidateQueries({ queryKey: getGetApiV1SchedulesIdQueryKey(job.id) });
          void queryClient.invalidateQueries({
            queryKey: getGetApiV1SchedulesIdRunsQueryKey(job.id),
          });
          void navigate({
            to: '/schedules/$jobid',
            params: { jobid: String(job.id) },
            search: { run: started.data.id },
          });
        },
        onError: (error) => {
          setConfirming(false);
          onError(messageFromApiError(error, `Failed to run ${job.name}`));
        },
      }
    );
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        aria-label={`Run ${job.name} now`}
        className={cn(className, theme.buttons.secondary)}
      >
        <BoltIcon className="h-4 w-4 mr-1.5" />
        Run now
      </button>
      <ConfirmationModal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={start}
        title="Run Schedule Now"
        message={`Run the ${job.steps.length === 1 ? 'step' : `${job.steps.length} steps`} of ${job.name} on ${job.stack_name} on ${job.servers.map((server) => server.server_name).join(', then ')} now, using your permissions? The run stops at the first server that fails. It ignores the window end${job.paused_at ? ' and the job stays paused' : ''}, and the next scheduled run does not change.`}
        confirmText="Run now"
        variant="warning"
        isLoading={runNow.isPending}
      />
    </>
  );
}
