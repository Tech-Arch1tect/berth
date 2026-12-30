import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { TrashIcon, WrenchIcon } from '@heroicons/react/24/outline';
import { ApiError } from '../../../api/client';
import { postApiV1ServersServeridMaintenancePrune } from '../../../api/generated/maintenance/maintenance';
import type { MaintenanceInfo, ResponseMaintenanceInfo } from '../../../api/generated/models';
import { Banner } from '../../../shared/components/Banner';
import { Button } from '../../../shared/components/Button';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { Table, type Column } from '../../../shared/components/Table';
import { theme } from '../../../shared/theme';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { cn } from '../../../shared/utils/cn';
import { formatBytes, formatRelativeTime } from '../../../shared/utils/formatters';
import { showToast } from '../../../shared/utils/toast';
import {
  PRUNE_TYPES,
  allModeLabels,
  pruneDescription,
  pruneTypeLabels,
  removalRows,
  retainedCount,
  supportsAllMode,
  type PruneType,
  type RemovalRow,
} from '../pruneModes';
import { KIND_INFO } from '../resources';

const TAGLINES: Record<PruneType, string> = {
  images: 'Images no container uses',
  containers: 'Containers that are not running',
  volumes: 'Volumes no container mounts',
  networks: 'Networks with nothing attached',
  'build-cache': 'Cached build layers',
  system: 'Everything except volumes',
};

const items = (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`;

const lastUsed = ({ lastUsed: time }: RemovalRow) => {
  if (time === undefined) return '';
  return time === null ? 'never' : formatRelativeTime(time);
};

interface CleanupProps {
  serverid: number;
  info: MaintenanceInfo;
  query: { refetch: () => Promise<{ error: unknown; data?: ResponseMaintenanceInfo }> };
}

export function Cleanup({ serverid, info, query }: CleanupProps) {
  const [type, setType] = useState<PruneType>('images');
  const [allByType, setAllByType] = useState<Partial<Record<PruneType, boolean>>>({});
  const [question, setQuestion] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [notRead, setNotRead] = useState(false);
  const all = allByType[type] ?? false;
  const label = pruneTypeLabels[type];
  const rows = removalRows(info, type, all);
  const retained = retainedCount(info, type);

  const prune = useMutation({
    mutationFn: async () => {
      const { data } = await postApiV1ServersServeridMaintenancePrune(serverid, { type, all });
      if (data?.error) throw new ApiError(200, { error: { message: data.error } });
      return data?.items_deleted?.length ?? 0;
    },
    onSuccess: (removed) =>
      showToast.success(
        `${label} cleanup finished${removed === 0 ? ', nothing needed removing' : ''}`
      ),
    onSettled: () => {
      setQuestion(null);
      void query.refetch();
    },
  });

  const ask = async () => {
    prune.reset();
    setNotRead(false);
    setChecking(true);
    const fresh = await query.refetch();
    setChecking(false);
    if (fresh.error || !fresh.data?.data) {
      setNotRead(true);
      return;
    }
    const count = removalRows(fresh.data.data, type, all).length;
    if (count === 0) {
      showToast.success(`${label} cleanup not needed, nothing left to remove`);
      return;
    }
    const summary =
      count === rows.length
        ? `${items(count)} will be removed.`
        : `This changed since you last looked: ${count} will now be removed, not ${rows.length}.`;
    setQuestion(`${summary}\n\n${pruneDescription(type, all)}`);
  };

  const columns: Column<RemovalRow>[] = [
    ...(type === 'system'
      ? [{ key: 'kind', header: 'Kind', render: (row: RemovalRow) => row.category }]
      : []),
    {
      key: 'name',
      header: 'Name',
      render: ({ name, detail }) => (
        <div className="max-w-md whitespace-normal">
          <span className={cn('break-all', theme.text.strong)}>{name}</span>
          {detail && <span className={cn('ml-2 text-xs', theme.text.muted)}>{detail}</span>}
        </div>
      ),
    },
    {
      key: 'size',
      header: 'Size',
      render: ({ size }) => (size === undefined ? 'n/a' : formatBytes(size)),
    },
    ...(rows.some(({ uniqueSize }) => uniqueSize !== undefined)
      ? [
          {
            key: 'unique',
            header: 'Not shared',
            render: ({ uniqueSize }: RemovalRow) =>
              uniqueSize === undefined ? '' : formatBytes(uniqueSize),
          },
        ]
      : []),
    ...(rows.some((row) => row.lastUsed !== undefined)
      ? [{ key: 'used', header: 'Last used', render: lastUsed }]
      : []),
  ];

  return (
    <div className="space-y-4">
      {notRead && (
        <Banner tone="danger">
          Nothing was removed, because the Docker state could not be read again.
        </Banner>
      )}
      {prune.error && (
        <Banner tone="danger">
          <p className="font-semibold">{`The ${label.toLowerCase()} cleanup failed`}</p>
          <p>{messageFromApiError(prune.error, 'The server did not answer.')}</p>
        </Banner>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PRUNE_TYPES.map((option) => {
          const Icon = option === 'system' ? WrenchIcon : KIND_INFO[option].icon;
          const count = removalRows(info, option, allByType[option] ?? false).length;
          return (
            <button
              key={option}
              type="button"
              onClick={() => setType(option)}
              aria-pressed={option === type}
              className={cn(
                'flex items-start gap-3 rounded-lg border-2 p-4 text-left transition-colors',
                option === type ? theme.selection.tile.selected : theme.selection.tile.unselected
              )}
            >
              <Icon className={cn('h-6 w-6 shrink-0', theme.text.muted)} />
              <span className="min-w-0 text-sm">
                <span className={cn('block font-medium', theme.text.strong)}>
                  {pruneTypeLabels[option]}
                </span>
                <span className={cn('block', theme.text.muted)}>{TAGLINES[option]}</span>
                <span
                  className={cn('mt-1 block', count > 0 ? theme.text.strong : theme.text.muted)}
                >
                  {count > 0 ? `${count} to remove` : 'Nothing to remove'}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <Banner tone="info">{pruneDescription(type, all)}</Banner>

      {supportsAllMode(type) && (
        <label className={cn('flex min-h-[44px] items-center gap-3 text-sm', theme.text.strong)}>
          <input
            type="checkbox"
            checked={all}
            disabled={prune.isPending || checking}
            onChange={(event) => setAllByType({ ...allByType, [type]: event.target.checked })}
            className={theme.forms.checkbox}
          />
          {allModeLabels[type]}
        </label>
      )}

      <section className={theme.table.panel}>
        {rows.length > 0 && (
          <h2 className={cn('px-4 py-3 text-sm font-medium', theme.text.strong)}>
            {`${items(rows.length)} will be removed`}
          </h2>
        )}
        <div className="max-h-96 overflow-y-auto">
          <Table<RemovalRow>
            data={rows}
            keyExtractor={({ key }) => key}
            emptyMessage="Nothing would be removed"
            columns={columns}
          />
        </div>
        {retained > 0 && (
          <p
            className={cn(
              'border-t px-4 py-3 text-sm',
              theme.cards.sectionDivider,
              theme.text.muted
            )}
          >
            {`${items(retained)} cannot be removed by this cleanup`}
          </p>
        )}
      </section>

      <Button
        tone="danger"
        icon={TrashIcon}
        pending={checking || prune.isPending}
        pendingLabel={checking ? 'Reading the Docker state...' : 'Cleaning...'}
        disabled={rows.length === 0}
        onClick={() => void ask()}
      >
        {`Remove ${items(rows.length)}`}
      </Button>

      <ConfirmationModal
        isOpen={question !== null}
        onClose={() => setQuestion(null)}
        onConfirm={() => prune.mutate()}
        title={`Confirm ${label} Cleanup`}
        message={question ?? ''}
        variant="danger"
        isLoading={prune.isPending}
      />
    </div>
  );
}
