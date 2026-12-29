import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  AbandonBackupStorageResult,
  DeleteAllResult,
  DeleteAllStackResult,
  HistoryState,
  ServerInfo,
} from '../../../../api/generated/models';
import {
  getGetApiV1AdminServersIdBackupStorageQueryKey,
  getGetApiV1BackupsQueryKey,
  postApiV1AdminServersIdBackupStorageAbandon,
  postApiV1AdminServersIdBackupStorageDeleteAll,
  useGetApiV1AdminServersIdBackupStorage,
} from '../../../../api/generated/backups/backups';
import { getGetApiV1AdminServersQueryKey } from '../../../../api/generated/admin/admin';
import { useGetApiV1AdminS3Buckets } from '../../../../api/generated/s3-buckets/s3-buckets';
import { Banner } from '../../../../shared/components/Banner';
import { Button } from '../../../../shared/components/Button';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { Modal } from '../../../../shared/components/Modal';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';

type Result = DeleteAllResult | AbandonBackupStorageResult;

interface Action {
  label: string;
  question: string;
  consequence: string;
  failure: string;
  run: (serverId: number) => Promise<{ data: Result }>;
}

const DELETE_ALL: Action = {
  label: 'Delete all backups',
  question: 'Delete all backups for',
  consequence:
    'Every represented stack repository is attempted. Successful deletions remain deleted if another stack fails. Successful stacks remove repository snapshots and corresponding agent-local history. Partial completion is possible.',
  failure: 'Failed to delete all backups',
  run: (serverId) => postApiV1AdminServersIdBackupStorageDeleteAll(serverId),
};

const ABANDON: Action = {
  label: 'Abandon backup storage',
  question: 'Abandon backup storage for',
  consequence:
    'Only agent-local backup history is removed. Repository data is not deleted, opened, or verified. Partial removal is possible.',
  failure: 'Failed to abandon backup storage',
  run: (serverId) => postApiV1AdminServersIdBackupStorageAbandon(serverId),
};

const countText = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;

const historyText = (status: HistoryState) =>
  `${countText(status.record_count, 'backup record')} across ${countText(status.stack_count, 'stack')}`;

function HistoryCounts({ status }: { status: HistoryState }) {
  const counts: [string, number][] = [
    ['Backup records', status.record_count],
    ['Stacks', status.stack_count],
  ];
  if (status.unreadable_record_count > 0) {
    counts.push(['Unreadable records', status.unreadable_record_count]);
  }
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {counts.map(([label, value]) => (
        <div
          key={label}
          className={cn(
            'rounded-lg border px-3 py-2',
            theme.surface.muted,
            theme.intent.neutral.border
          )}
        >
          <dd className={cn('text-lg font-semibold tabular-nums', theme.text.strong)}>{value}</dd>
          <dt className={cn('text-xs', theme.text.muted)}>{label}</dt>
        </div>
      ))}
    </dl>
  );
}

function Errors({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <ul className={cn('space-y-1 text-sm', theme.text.danger)}>
      {errors.map((error, index) => (
        <li key={index}>{error}</li>
      ))}
    </ul>
  );
}

function StackResult({ stack }: { stack: DeleteAllStackResult }) {
  const facts: [string, string | number][] = [
    ['Attempted', stack.attempted ? 'Yes' : 'No'],
    ['Records before', stack.records_before],
    ['Records deleted', stack.records_deleted],
    ['Records remaining', stack.records_remaining],
    ['Snapshots forgotten', stack.snapshots_forgotten],
    ['Prune status', stack.prune_status],
  ];
  return (
    <section className={cn('space-y-2', theme.containers.inset)}>
      <h4 className={cn('font-medium', theme.text.strong)}>{stack.stack_name}</h4>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className={theme.text.muted}>{label}: </dt>
            <dd className={cn('tabular-nums', theme.text.standard)}>{value}</dd>
          </div>
        ))}
      </dl>
      <Errors errors={stack.errors} />
    </section>
  );
}

function ResultSummary({ result }: { result: Result }) {
  const { before, after, complete, errors } = result;
  const counts = [
    `${before.record_count} before`,
    `${before.record_count - after.record_count} cleared`,
    `${after.record_count} remaining`,
    `${countText(before.stack_count, 'stack')} before`,
    `${countText(after.stack_count, 'stack')} remaining`,
  ];
  if (before.unreadable_record_count > 0) {
    counts.push(`${before.unreadable_record_count} unreadable before`);
  }
  if (after.unreadable_record_count > 0) {
    counts.push(`${after.unreadable_record_count} unreadable remaining`);
  }
  return (
    <div className="space-y-4">
      <p className={cn('text-sm font-medium', theme.text[complete ? 'success' : 'warning'])}>
        {complete ? 'Complete' : 'Partial completion'}
      </p>
      <ul className="flex flex-wrap gap-2">
        {counts.map((count) => (
          <li
            key={count}
            className={cn(
              'rounded-md border px-2.5 py-1.5 text-sm tabular-nums',
              theme.surface.muted,
              theme.intent.neutral.border,
              theme.text.standard
            )}
          >
            {count}
          </li>
        ))}
      </ul>
      <Errors errors={errors} />
      {'stacks' in result &&
        result.stacks.map((stack) => <StackResult key={stack.stack_name} stack={stack} />)}
    </div>
  );
}

interface BackupStorageLifecycleSectionProps {
  server: ServerInfo;
  value: number | null;
  onChange: (bucketId: number | null) => void;
}

export function BackupStorageLifecycleSection({
  server,
  value,
  onChange,
}: BackupStorageLifecycleSectionProps) {
  const lockedId = useId();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<{ action: Action; status: HistoryState } | null>(
    null
  );
  const bucketsQuery = useGetApiV1AdminS3Buckets();
  const buckets = bucketsQuery.data?.data ?? [];
  const statusQuery = useGetApiV1AdminServersIdBackupStorage(server.id);
  const status = statusQuery.error ? undefined : statusQuery.data?.data;

  const lifecycle = useMutation({
    mutationFn: (action: Action) => action.run(server.id),
    onSettled: () => {
      setConfirming(null);
      const stacks = `/api/v1/servers/${server.id}/stacks/`;
      const changed = [
        getGetApiV1AdminServersQueryKey(),
        getGetApiV1BackupsQueryKey(),
        getGetApiV1AdminServersIdBackupStorageQueryKey(server.id),
      ].map(([key]) => key as string);
      void queryClient.invalidateQueries({
        predicate: ({ queryKey: [key] }) =>
          typeof key === 'string' &&
          (changed.includes(key) || (key.startsWith(stacks) && key.endsWith('/backups'))),
      });
    },
  });

  const confirm = async (action: Action) => {
    lifecycle.reset();
    const { data, error } = await statusQuery.refetch();
    if (data && !error && !data.data.empty) setConfirming({ action, status: data.data });
  };

  const lockedReason = () => {
    if (bucketsQuery.error) return 'because the list of S3 buckets is unavailable';
    if (!bucketsQuery.data) return 'until the list of S3 buckets is loaded';
    if (lifecycle.isPending) return 'while a lifecycle action is in progress';
    if (statusQuery.isFetching) return 'until backup history is checked';
    if (!status) return 'because backup history is unavailable';
    if (!status.empty) {
      return `while ${countText(status.record_count, 'backup record')} remain across ${countText(status.stack_count, 'stack')}`;
    }
    return null;
  };
  const locked = lockedReason();
  const busy = statusQuery.isFetching || lifecycle.isPending;

  const failure =
    (lifecycle.error && messageFromApiError(lifecycle.error, lifecycle.variables.failure)) ??
    (bucketsQuery.error && messageFromApiError(bucketsQuery.error, 'Failed to load S3 buckets')) ??
    (statusQuery.error &&
      messageFromApiError(statusQuery.error, 'Failed to read backup storage status'));

  return (
    <section className={cn('space-y-3', theme.containers.inset)}>
      <div>
        <h3 className={cn('text-base font-medium', theme.text.strong)}>Backup storage lifecycle</h3>
        <p className={cn('mt-1 text-sm', theme.text.muted)}>
          Storage assignment can change only after the agent reports that its backup history is
          empty.
        </p>
      </div>

      {failure && <Banner tone="danger">{failure}</Banner>}
      {status && <HistoryCounts status={status} />}

      <div>
        <label className={theme.forms.label}>
          Backup storage
          <select
            aria-label={`Backup storage for ${server.name}`}
            aria-describedby={locked ? lockedId : undefined}
            value={value ?? ''}
            disabled={locked !== null}
            onChange={(event) =>
              onChange(event.target.value === '' ? null : Number(event.target.value))
            }
            className={cn('mt-1 min-h-[44px] font-normal disabled:opacity-50', theme.forms.select)}
          >
            <option value="">On the agent (local disk)</option>
            {value !== null && !buckets.some((bucket) => bucket.id === value) && (
              <option value={value}>Assigned bucket (ID {value}; label unavailable)</option>
            )}
            {buckets.map((bucket) => (
              <option key={bucket.id} value={bucket.id}>
                {bucket.label} ({bucket.bucket_name} at {bucket.endpoint})
              </option>
            ))}
          </select>
        </label>
        {locked && (
          <p id={lockedId} className={cn('text-sm', theme.text.muted)}>
            Backup storage cannot change {locked}.
          </p>
        )}
        <p className={cn('mt-2 text-sm', theme.text.subtle)}>
          Assigned buckets hold this server&apos;s backup repositories under servers/{server.id} in
          the bucket; each stack gets its own repository.
        </p>
      </div>

      {status && !status.empty && (
        <div className="flex flex-col gap-2 sm:flex-row">
          {[DELETE_ALL, ABANDON].map((action) => (
            <Button
              key={action.label}
              tone={action === DELETE_ALL ? 'danger' : 'secondary'}
              onClick={() => void confirm(action)}
              disabled={busy}
              aria-label={`${action.label} for ${server.name}`}
              className="flex-1"
            >
              {action.label}
            </Button>
          ))}
        </div>
      )}

      <ConfirmationModal
        isOpen={confirming !== null}
        onClose={() => setConfirming(null)}
        onConfirm={() => confirming && lifecycle.mutate(confirming.action)}
        title={confirming?.action.label ?? ''}
        message={
          confirming
            ? `${confirming.action.question} ${server.name}? The refreshed status contains ${historyText(confirming.status)}. ${confirming.action.consequence}`
            : ''
        }
        confirmText={confirming?.action.label}
        variant="danger"
        isLoading={lifecycle.isPending}
      />

      <Modal
        isOpen={lifecycle.isSuccess}
        onClose={lifecycle.reset}
        title={`${lifecycle.variables?.label} result`}
        size="lg"
        closeOnOverlayClick={false}
        footer={
          <Button tone="primary" onClick={lifecycle.reset}>
            Close
          </Button>
        }
      >
        {lifecycle.data && <ResultSummary result={lifecycle.data.data} />}
      </Modal>
    </section>
  );
}
