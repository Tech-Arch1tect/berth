import { useState } from 'react';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { FormModal } from '../../../shared/components/FormModal';
import { SelectField, TextField } from '../../../shared/components/TextField';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { useDebounced } from '../../../shared/hooks/useDebounced';
import { useGetApiV1NotificationDestinations } from '../../../api/generated/notifications/notifications';
import { useGetApiV1Servers } from '../../../api/generated/servers/servers';
import {
  getApiV1ServersServeridStacksStacknamePermissions,
  getGetApiV1ServersServeridStacksStacknamePermissionsQueryKey,
} from '../../../api/generated/stacks/stacks';
import {
  getGetApiV1SchedulesIdQueryKey,
  getGetApiV1SchedulesQueryKey,
  postApiV1Schedules,
  putApiV1SchedulesId,
  useGetApiV1SchedulesNextRuns,
} from '../../../api/generated/schedules/schedules';
import type { JobInfo } from '../../../api/generated/models';
import {
  emptyScheduleForm,
  formFromJob,
  isValidStackName,
  missingSchedulePermissions,
  permissionsForSteps,
  requestFromForm,
  validateScheduleForm,
  type ScheduleForm,
  type TargetForm,
} from '../scheduleForm';
import { NotifyField } from './NotifyField';
import { TargetListField } from './TargetListField';

interface ScheduleFormModalProps {
  job: JobInfo | null;
  onClose: () => void;
}

const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const supportedTimezones =
  typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];

function runTimeFormat(timezone: string): Intl.DateTimeFormat {
  const options: Intl.DateTimeFormatOptions = { dateStyle: 'full', timeStyle: 'short' };
  try {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone: timezone });
  } catch {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' });
  }
}

function useTargetIssues(targets: TargetForm[]): Record<number, string | null> {
  const checked = useDebounced(targets, 300).filter(
    (target) => target.serverId > 0 && isValidStackName(target.stackName.trim())
  );
  const permissions = useQueries({
    queries: checked.map(({ serverId, stackName }) => ({
      queryKey: getGetApiV1ServersServeridStacksStacknamePermissionsQueryKey(
        serverId,
        stackName.trim()
      ),
      queryFn: () => getApiV1ServersServeridStacksStacknamePermissions(serverId, stackName.trim()),
      retry: false,
    })),
  });
  return Object.fromEntries(
    checked.map((target, index) => {
      const { isLoading, isError, data } = permissions[index];
      if (isLoading) return [target.key, null];
      if (isError) return [target.key, 'No access to this stack on this server'];
      const missing = missingSchedulePermissions(
        data?.data?.permissions ?? [],
        permissionsForSteps(target.steps)
      );
      return [target.key, missing.length > 0 ? `Needs ${missing.join(', ')}` : null];
    })
  );
}

function NextRuns({ cronExpression, timezone }: { cronExpression: string; timezone: string }) {
  const expression = useDebounced(cronExpression.trim(), 300);
  const preview = useGetApiV1SchedulesNextRuns(
    { cron_expression: expression, timezone },
    { query: { enabled: expression !== '', retry: false } }
  );
  const format = runTimeFormat(timezone);
  return (
    <div className={cn('rounded-md p-3', theme.surface.muted)}>
      <p className={cn('text-xs font-semibold', theme.text.standard)}>Next runs</p>
      {preview.isError ? (
        <p className={cn('mt-1 text-sm', theme.text.danger)}>
          {messageFromApiError(preview.error, 'The schedule could not be checked')}
        </p>
      ) : (
        <ul className={cn('mt-1 space-y-0.5 text-sm', theme.text.standard)}>
          {(preview.data?.data?.next_runs ?? []).map((run) => (
            <li key={run}>{format.format(new Date(run))}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ScheduleFormModal({ job, onClose }: ScheduleFormModalProps) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ScheduleForm>(() =>
    job ? formFromJob(job) : emptyScheduleForm(browserTimezone)
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const servers = useGetApiV1Servers().data?.data?.servers ?? [];
  const destinations = useGetApiV1NotificationDestinations().data?.data ?? [];
  const targetIssues = useTargetIssues(form.targets);
  const deletedTargets = job?.targets.filter((target) => target.server_deleted) ?? [];

  const save = useMutation({
    mutationFn: () =>
      job
        ? putApiV1SchedulesId(job.id, requestFromForm(form))
        : postApiV1Schedules(requestFromForm(form)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: getGetApiV1SchedulesQueryKey() });
      if (job) {
        void queryClient.invalidateQueries({ queryKey: getGetApiV1SchedulesIdQueryKey(job.id) });
      }
      onClose();
    },
  });

  const problem =
    Object.keys(errors).length > 0
      ? 'The schedule was not saved. Correct the fields marked in the form.'
      : null;

  const update = (changes: Partial<ScheduleForm>) =>
    setForm((current) => ({ ...current, ...changes }));

  const submit = () => {
    const problems = validateScheduleForm(form);
    if (!problems.targets && form.targets.some((target) => targetIssues[target.key])) {
      problems.targets = 'Fix or remove the targets marked above';
    }
    setErrors(problems);
    if (Object.keys(problems).length === 0) save.mutate();
    else save.reset();
  };

  return (
    <FormModal
      isOpen
      onClose={onClose}
      closeOnOverlayClick={false}
      onSubmit={submit}
      pending={save.isPending}
      error={
        save.error ? messageFromApiError(save.error, 'Failed to save the scheduled job') : problem
      }
      title={job ? `Edit ${job.name}` : 'Create Schedule'}
      submitLabel={job ? 'Save' : 'Create Schedule'}
      size="xl"
      intro={
        job
          ? `Runs as ${job.owner.username}, with their permissions at the time of each run.`
          : 'Run steps on stacks on your servers, one target at a time. Runs use your permissions at the time of each run.'
      }
    >
      {deletedTargets.length > 0 && (
        <p className={cn('text-sm', theme.text.warning)}>
          Targets on deleted servers are dropped from this job when you save:{' '}
          {deletedTargets
            .map((target) => `${target.server_name} / ${target.stack_name}`)
            .join(', ')}
          .
        </p>
      )}

      <TextField
        label="Name"
        value={form.name}
        onChange={(name) => update({ name })}
        error={errors.name}
      />

      <TargetListField
        targets={form.targets}
        servers={servers}
        issues={targetIssues}
        onChange={(targets) => update({ targets })}
        errors={errors}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="Schedule (cron)"
          hint="Minute, hour, day of month, month, day of week."
          mono
          value={form.cronExpression}
          onChange={(cronExpression) => update({ cronExpression })}
        />
        <SelectField
          label="Timezone"
          value={form.timezone}
          onChange={(timezone) => update({ timezone })}
        >
          {[...new Set([...supportedTimezones, 'UTC', form.timezone])].sort().map((zone) => (
            <option key={zone} value={zone}>
              {zone}
            </option>
          ))}
        </SelectField>
      </div>

      <NextRuns cronExpression={form.cronExpression} timezone={form.timezone} />

      <TextField
        label="Window end (optional)"
        hint="No new target is started after the window end. A target already running finishes its steps."
        type="time"
        value={form.windowEnd}
        onChange={(windowEnd) => update({ windowEnd })}
        error={errors.windowEnd}
      />

      <NotifyField
        destinations={destinations}
        destinationIds={form.destinationIds}
        notifyOn={form.notifyOn}
        onChange={update}
      />
    </FormModal>
  );
}
