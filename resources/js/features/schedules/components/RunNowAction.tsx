import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BoltIcon } from '@heroicons/react/24/outline';
import { Button } from '../../../shared/components/Button';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import {
  getGetApiV1SchedulesIdQueryKey,
  getGetApiV1SchedulesIdRunsQueryKey,
  getGetApiV1SchedulesQueryKey,
  postApiV1SchedulesIdRuns,
} from '../../../api/generated/schedules/schedules';
import type { JobInfo } from '../../../api/generated/models';

interface RunNowActionProps {
  job: JobInfo;
  onError: (message: string | null) => void;
}

export function RunNowAction({ job, onError }: RunNowActionProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const runNow = useMutation({
    mutationFn: () => postApiV1SchedulesIdRuns(job.id),
    onMutate: () => onError(null),
    onSuccess: (started) => {
      for (const queryKey of [
        getGetApiV1SchedulesQueryKey(),
        getGetApiV1SchedulesIdQueryKey(job.id),
        getGetApiV1SchedulesIdRunsQueryKey(job.id),
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      void navigate({
        to: '/schedules/$jobid',
        params: { jobid: String(job.id) },
        search: { run: started.data.id },
      });
    },
    onError: (error) => onError(messageFromApiError(error, `Failed to run ${job.name}`)),
    onSettled: () => setConfirming(false),
  });

  return (
    <>
      <Button
        icon={BoltIcon}
        onClick={() => setConfirming(true)}
        aria-label={`Run ${job.name} now`}
      >
        Run now
      </Button>
      <ConfirmationModal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => runNow.mutate()}
        title="Run Schedule Now"
        message={`Run ${job.name} on ${job.targets.map((target) => `${target.server_name} / ${target.stack_name}`).join(', then ')} now, using your permissions? A failed target stops the run unless it is set to carry on. The run ignores the window end${job.paused_at ? ' and the job stays paused' : ''}, and the next scheduled run does not change.`}
        confirmText="Run now"
        variant="warning"
        isLoading={runNow.isPending}
      />
    </>
  );
}
