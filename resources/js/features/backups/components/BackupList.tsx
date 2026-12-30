import type { ReactNode } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import type { Run, RunSummary } from '../../../api/generated/models';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { LoadError } from '../../../shared/components/LoadError';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { RecordList, type RecordListColumn } from '../../../shared/components/RecordList';
import { theme } from '../../../shared/theme';
import { cn } from '../../../shared/utils/cn';
import { formatBytes, formatRelativeTime } from '../../../shared/utils/formatters';
import { PAGE_SIZE, type Backups } from '../hooks/useBackups';
import { BackupRunDetail } from './BackupRunDetail';
import { BackupStatusBadge } from './BackupStatusBadge';

const text = (value: ReactNode, title?: string) => (
  <span className={cn('block truncate text-sm', theme.text.standard)} title={title}>
    {value}
  </span>
);

const columns: RecordListColumn<RunSummary>[] = [
  {
    key: 'status',
    header: 'Status',
    render: (run) => (
      <>
        <BackupStatusBadge status={run.status} />
        {run.components_with_errors > 0 && run.status === 'completed' && (
          <div className={cn('mt-1 text-xs', theme.text.warning)}>with component errors</div>
        )}
      </>
    ),
  },
  {
    key: 'label',
    header: 'Description',
    className: 'max-w-[16rem]',
    render: (run) => run.label && text(run.label, run.label),
  },
  {
    key: 'started',
    header: 'Started',
    render: (run) => text(formatRelativeTime(run.started_at), run.started_at),
  },
  { key: 'components', header: 'Components', render: (run) => text(run.component_count) },
  { key: 'size', header: 'Size', render: (run) => text(formatBytes(run.size_bytes)) },
  { key: 'added', header: 'Added', render: (run) => text(formatBytes(run.added_bytes)) },
  {
    key: 'id',
    header: 'Backup',
    render: (run) => (
      <span className={cn('font-mono text-xs', theme.text.subtle)}>{run.id.slice(0, 8)}</span>
    ),
  },
];

const card = (run: RunSummary) => (
  <div className={cn('space-y-1 text-xs', theme.text.muted)}>
    <div className="flex items-center justify-between gap-2">
      <BackupStatusBadge status={run.status} />
      {formatRelativeTime(run.started_at)}
    </div>
    {run.label && <div className={cn('truncate text-sm', theme.text.strong)}>{run.label}</div>}
    <div>
      {`${run.component_count} ${run.component_count === 1 ? 'component' : 'components'} · ${formatBytes(run.size_bytes)} · ${formatBytes(run.added_bytes)} added`}
    </div>
  </div>
);

interface BackupListProps {
  backups: Backups;
  emptyDescription: string;
  locked?: boolean;
  onDelete?: (run: Run) => void;
  onRestore?: (run: Run) => void;
  onBrowse?: (run: Run, componentId: string, label: string) => void;
}

export function BackupList({
  backups: { page, setPage, total, list, selectedId, select, detail, deletion },
  emptyDescription,
  ...actions
}: BackupListProps) {
  const close = () => select(null);
  return (
    <>
      <RecordList
        records={list.data?.runs ?? []}
        columns={columns}
        recordKey={(run) => run.id}
        renderCard={card}
        onSelect={(run) => select(run.id)}
        selectedKey={selectedId}
        isLoading={list.isLoading}
        emptyTitle="No backups yet"
        emptyDescription={emptyDescription}
        page={page}
        pageSize={PAGE_SIZE}
        totalCount={total}
        onPageChange={setPage}
        onCloseDetail={close}
        detail={
          selectedId && (
            <div className="flex h-full flex-col border-l border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
              <div className="flex shrink-0 items-center justify-between border-b border-zinc-200 px-4 dark:border-zinc-700">
                <h4 className={cn('text-sm font-semibold', theme.text.strong)}>Backup Details</h4>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close"
                  className={cn(
                    'flex h-11 w-11 items-center justify-center',
                    theme.buttons.ghost,
                    theme.text.muted
                  )}
                >
                  <XMarkIcon className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 space-y-4 overflow-auto p-4">
                <LoadError what="details of this backup" query={detail} />
                {detail.isLoading && <LoadingSpinner size="md" text="Loading details..." />}
                {detail.data && <BackupRunDetail run={detail.data} {...actions} />}
              </div>
            </div>
          )
        }
      />
      <ConfirmationModal {...deletion.dialog} />
    </>
  );
}
