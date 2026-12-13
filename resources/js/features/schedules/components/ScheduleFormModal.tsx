import React, { useEffect, useMemo, useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { Modal } from '../../../shared/components/Modal';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { useGetApiV1Servers } from '../../../api/generated/servers/servers';
import {
  getApiV1ServersServeridStacksStacknamePermissions,
  getGetApiV1ServersServeridStacksStacknamePermissionsQueryKey,
} from '../../../api/generated/stacks/stacks';
import {
  getGetApiV1SchedulesIdQueryKey,
  getGetApiV1SchedulesQueryKey,
  useGetApiV1SchedulesNextRuns,
  usePostApiV1Schedules,
  usePutApiV1SchedulesId,
} from '../../../api/generated/schedules/schedules';
import type { JobInfo } from '../../../api/generated/models';
import {
  emptyScheduleForm,
  formFromJob,
  isValidStackName,
  missingSchedulePermissions,
  permissionsForServer,
  requestFromForm,
  validateScheduleForm,
  withoutRemovedServers,
  type ScheduleForm,
} from '../scheduleForm';
import { useGetApiV1NotificationDestinations } from '../../../api/generated/notifications/notifications';
import { ServerOrderField, type ServerChoice } from './ServerOrderField';
import { StepListField } from './StepListField';
import { NotifyField } from './NotifyField';

interface ScheduleFormModalProps {
  isOpen: boolean;
  job: JobInfo | null;
  onClose: () => void;
}

const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const supportedTimezones =
  typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];

function timezoneOptions(current: string): string[] {
  return [...new Set([...supportedTimezones, 'UTC', current])].sort();
}

function runTimeFormat(timezone: string): Intl.DateTimeFormat {
  const options: Intl.DateTimeFormatOptions = { dateStyle: 'full', timeStyle: 'short' };
  try {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone: timezone });
  } catch {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' });
  }
}

function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export function ScheduleFormModal({ isOpen, job, onClose }: ScheduleFormModalProps) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ScheduleForm>(() =>
    job ? formFromJob(job) : emptyScheduleForm(browserTimezone)
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const createJob = usePostApiV1Schedules();
  const updateJob = usePutApiV1SchedulesId();
  const isSaving = createJob.isPending || updateJob.isPending;

  const { data: serversResponse } = useGetApiV1Servers({ query: { enabled: isOpen } });
  const servers = useMemo(() => serversResponse?.data?.servers ?? [], [serversResponse]);
  const { data: destinationsResponse } = useGetApiV1NotificationDestinations({
    query: { enabled: isOpen },
  });
  const destinations = destinationsResponse?.data ?? [];

  const stackName = useDebounced(form.stackName.trim(), 300);
  const stackNameValid = isValidStackName(stackName);
  const permissionQueries = useQueries({
    queries: servers.map((server) => ({
      queryKey: getGetApiV1ServersServeridStacksStacknamePermissionsQueryKey(server.id, stackName),
      queryFn: () => getApiV1ServersServeridStacksStacknamePermissions(server.id, stackName),
      enabled: isOpen && stackNameValid,
      retry: false,
    })),
  });

  const serverChoices: ServerChoice[] = servers.map((server, index) => {
    const query = permissionQueries[index];
    let unavailableReason: string | null = null;
    if (!stackNameValid) unavailableReason = 'enter the stack name first';
    else if (query.isLoading) unavailableReason = 'checking permissions';
    else if (query.isError) unavailableReason = 'no access to this stack';
    else {
      const missing = missingSchedulePermissions(
        query.data?.data?.permissions ?? [],
        permissionsForServer(form.steps, server.id)
      );
      if (missing.length > 0) unavailableReason = `needs ${missing.join(', ')}`;
    }
    return { id: server.id, name: server.name, unavailableReason };
  });
  const chosenServers = form.serverIds.map((id) => ({
    id,
    name: servers.find((server) => server.id === id)?.name ?? `Server #${id}`,
  }));
  const deletedServers = job?.servers.filter((server) => server.deleted) ?? [];

  const cronExpression = useDebounced(form.cronExpression.trim(), 300);
  const preview = useGetApiV1SchedulesNextRuns(
    { cron_expression: cronExpression, timezone: form.timezone },
    { query: { enabled: isOpen && cronExpression !== '', retry: false } }
  );
  const previewFormat = runTimeFormat(form.timezone);

  const update = (changes: Partial<ScheduleForm>) => setForm({ ...form, ...changes });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateScheduleForm(form);
    if (
      !validation.servers &&
      serverChoices.some(
        (server) => form.serverIds.includes(server.id) && server.unavailableReason !== null
      )
    ) {
      validation.servers = 'Remove the servers marked above, or change the steps that need more';
    }
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    const onSuccess = () => {
      queryClient.invalidateQueries({ queryKey: getGetApiV1SchedulesQueryKey() });
      if (job) queryClient.invalidateQueries({ queryKey: getGetApiV1SchedulesIdQueryKey(job.id) });
      onClose();
    };
    const onError = (error: unknown) =>
      setErrors({ general: messageFromApiError(error, 'Failed to save the scheduled job') });

    const data = requestFromForm(form);
    if (job) updateJob.mutate({ id: job.id, data }, { onSuccess, onError });
    else createJob.mutate({ data }, { onSuccess, onError });
  };

  const fieldError = (key: string) =>
    errors[key] ? <p className={cn('mt-1 text-sm', theme.text.danger)}>{errors[key]}</p> : null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={job ? `Edit ${job.name}` : 'Create Schedule'}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className={cn('text-sm', theme.text.muted)}>
          {job
            ? `Runs as ${job.owner.username}, with their permissions at the time of each run.`
            : 'Run steps on a stack on each chosen server in turn. Runs use your permissions at the time of each run and stop at the first server that fails.'}
        </p>
        {deletedServers.length > 0 && (
          <p className={cn('text-sm', theme.text.warning)}>
            Deleted servers are dropped from this job when you save:{' '}
            {deletedServers.map((server) => server.server_name).join(', ')}.
          </p>
        )}

        {errors.general && (
          <div
            className={cn(
              'p-4 rounded-md border',
              theme.intent.danger.surface,
              theme.intent.danger.border
            )}
          >
            <p className={cn('text-sm', theme.intent.danger.textStrong)}>{errors.general}</p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="schedule-name" className={theme.forms.label}>
              Name
            </label>
            <input
              type="text"
              id="schedule-name"
              value={form.name}
              onChange={(e) => update({ name: e.target.value })}
              className={cn('mt-1', theme.forms.input)}
            />
            {fieldError('name')}
          </div>
          <div>
            <label htmlFor="schedule-stack" className={theme.forms.label}>
              Stack
            </label>
            <input
              type="text"
              id="schedule-stack"
              value={form.stackName}
              onChange={(e) => update({ stackName: e.target.value })}
              className={cn('mt-1 font-mono text-sm', theme.forms.input)}
            />
            {fieldError('stackName')}
          </div>
        </div>

        <ServerOrderField
          servers={serverChoices}
          value={form.serverIds}
          onChange={(serverIds) =>
            update({ serverIds, steps: withoutRemovedServers(form.steps, serverIds) })
          }
          error={errors.servers}
        />

        <StepListField
          steps={form.steps}
          servers={chosenServers}
          onChange={(steps) => update({ steps })}
          errors={errors}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="schedule-cron" className={theme.forms.label}>
              Schedule (cron)
            </label>
            <input
              type="text"
              id="schedule-cron"
              value={form.cronExpression}
              onChange={(e) => update({ cronExpression: e.target.value })}
              className={cn('mt-1 font-mono text-sm', theme.forms.input)}
            />
            <p className={cn('mt-1 text-xs', theme.text.subtle)}>
              Minute, hour, day of month, month, day of week.
            </p>
          </div>
          <div>
            <label htmlFor="schedule-timezone" className={theme.forms.label}>
              Timezone
            </label>
            <select
              id="schedule-timezone"
              value={form.timezone}
              onChange={(e) => update({ timezone: e.target.value })}
              className={cn('mt-1', theme.forms.select)}
            >
              {timezoneOptions(form.timezone).map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={cn('rounded-md p-3', theme.surface.muted)}>
          <p className={cn('text-xs font-semibold', theme.text.standard)}>Next runs</p>
          {preview.isError ? (
            <p className={cn('mt-1 text-sm', theme.text.danger)}>
              {messageFromApiError(preview.error, 'The schedule could not be checked')}
            </p>
          ) : (
            <ul className={cn('mt-1 space-y-0.5 text-sm', theme.text.standard)}>
              {(preview.data?.data?.next_runs ?? []).map((run) => (
                <li key={run}>{previewFormat.format(new Date(run))}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="schedule-window-end" className={theme.forms.label}>
              Window end (optional)
            </label>
            <input
              type="time"
              id="schedule-window-end"
              value={form.windowEnd}
              onChange={(e) => update({ windowEnd: e.target.value })}
              className={cn('mt-1', theme.forms.input)}
            />
            {fieldError('windowEnd')}
          </div>
          <p className={cn('text-xs sm:col-span-2 sm:self-end', theme.text.subtle)}>
            No new server is started after the window end. A server already being updated finishes
            its steps.
          </p>
        </div>

        <NotifyField
          destinations={destinations}
          destinationIds={form.destinationIds}
          notifyOn={form.notifyOn}
          onChange={update}
        />

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className={theme.buttons.secondary}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className={cn(theme.buttons.primary, isSaving && 'disabled:opacity-50')}
          >
            {isSaving ? 'Saving...' : job ? 'Save' : 'Create Schedule'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
