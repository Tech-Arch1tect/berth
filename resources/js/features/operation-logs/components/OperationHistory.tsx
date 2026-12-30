import type { ReactNode } from 'react';
import type { Meta, OperationLogInfo, OperationLogStatsData } from '../../../api/generated/models';
import { FilterOptions } from '../../../shared/components/FilterOptions';
import { LogBrowser } from '../../../shared/components/LogBrowser';
import type { RecordListColumn } from '../../../shared/components/RecordList';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { operationDuration } from '../duration';
import { COMMANDS, PERIODS, type OperationFilters } from '../filters';
import { PAGE_SIZE, type useOperationFilters } from '../hooks/useOperationFilters';
import { StatusBadge, TriggerBadge } from './badges';

const text = (value: ReactNode) => <span className={theme.text.standard}>{value}</span>;
const muted = (value: ReactNode) => (
  <span className={cn('text-sm', theme.text.muted)}>{value}</span>
);

const columns: RecordListColumn<OperationLogInfo>[] = [
  {
    key: 'operation',
    header: 'Operation',
    render: (log) => (
      <>
        <div className={cn('font-medium', theme.text.strong)}>{log.command}</div>
        <div className={cn('font-mono text-xs', theme.text.muted)}>
          {log.operation_id.slice(-8)}
        </div>
      </>
    ),
  },
  { key: 'stack', header: 'Stack', render: (log) => text(log.stack_name) },
  {
    key: 'trigger',
    header: 'Trigger',
    render: (log) => <TriggerBadge source={log.trigger_source} />,
  },
  { key: 'user', header: 'User', render: (log) => text(log.user_name) },
  { key: 'server', header: 'Server', render: (log) => text(log.server_name) },
  { key: 'status', header: 'Status', render: (log) => <StatusBadge log={log} /> },
  { key: 'duration', header: 'Duration', render: (log) => muted(operationDuration(log)) },
  {
    key: 'summary',
    header: 'Summary',
    className: 'max-w-xs',
    render: (log) => (
      <span className={cn('block truncate text-sm italic', theme.text.muted)} title={log.summary}>
        {log.summary || '-'}
      </span>
    ),
  },
  { key: 'started', header: 'Started', render: (log) => muted(log.formatted_date) },
];

const card = (log: OperationLogInfo, showUser: boolean) => (
  <div className="space-y-1">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className={cn('font-medium', theme.text.strong)}>{log.command}</span>
      <StatusBadge log={log} />
    </div>
    <div className={cn('text-sm', theme.text.standard)}>
      {[log.stack_name, log.server_name, showUser && log.user_name].filter(Boolean).join(' · ')}
    </div>
    {log.summary && (
      <div className={cn('truncate text-sm italic', theme.text.muted)}>{log.summary}</div>
    )}
    <div className={cn('flex flex-wrap items-center gap-x-2 text-xs', theme.text.subtle)}>
      {`${operationDuration(log)} · ${log.formatted_date}`}
      {log.trigger_source !== 'manual' && <TriggerBadge source={log.trigger_source} />}
    </div>
  </div>
);

const chips = (stats: OperationLogStatsData) => [
  { value: '', label: 'all', count: stats.total_operations },
  { value: 'success', label: 'ok', count: stats.successful_operations, tone: 'success' as const },
  { value: 'failed', label: 'failed', count: stats.failed_operations, tone: 'danger' as const },
  {
    value: 'incomplete',
    label: 'incomplete',
    count: stats.incomplete_operations,
    tone: 'warning' as const,
  },
];

interface OperationHistoryProps {
  title: string;
  subtitle: string;
  showUser?: boolean;
  banner?: ReactNode;
  state: ReturnType<typeof useOperationFilters>;
  query: {
    data?: { data?: OperationLogInfo[]; meta?: Meta | null };
    error: unknown;
    isLoading: boolean;
    isFetching: boolean;
    dataUpdatedAt: number;
    refetch: () => unknown;
  };
  statsQuery: { data?: { data?: OperationLogStatsData }; refetch: () => unknown };
  renderDetail: (log: OperationLogInfo) => ReactNode;
}

export function OperationHistory({
  title,
  subtitle,
  showUser = false,
  banner,
  state: { filters, change, page, setPage },
  query,
  statsQuery,
  renderDetail,
}: OperationHistoryProps) {
  const stats = statsQuery.data?.data;
  return (
    <LogBrowser
      title={title}
      subtitle={subtitle}
      noun="operations"
      emptyDescription="Stack operations will appear here once they run."
      query={{ ...query, data: query.data && { ...query.data, data: query.data.data ?? [] } }}
      onRefresh={() => {
        void query.refetch();
        void statsQuery.refetch();
      }}
      banner={banner}
      search={filters.q ?? ''}
      onSearchChange={(q) => change({ q: q || undefined })}
      chips={stats && chips(stats)}
      selectedChip={filters.status ?? ''}
      onChipChange={(status) =>
        change({ status: (status || undefined) as OperationFilters['status'] })
      }
      activeFilterCount={Object.values(filters).filter(Boolean).length}
      onClearFilters={() =>
        change({ q: undefined, status: undefined, command: undefined, days: undefined })
      }
      page={page}
      pageSize={PAGE_SIZE}
      onPageChange={setPage}
      columns={showUser ? columns : columns.filter(({ key }) => key !== 'user')}
      renderCard={(log) => card(log, showUser)}
      detailTitle="Operation Details"
      renderDetail={renderDetail}
      filters={
        <>
          <FilterOptions
            title="Time"
            options={[
              { value: undefined, label: 'All time' },
              ...PERIODS.map((value) => ({
                value,
                label: value === 1 ? 'Last 24 hours' : `Last ${value} days`,
              })),
            ]}
            selected={filters.days}
            onSelect={(days) => change({ days })}
          />
          <FilterOptions
            title="Command"
            options={[
              { value: undefined, label: 'All commands' },
              ...COMMANDS.map((value) => ({
                value,
                label: value.charAt(0).toUpperCase() + value.slice(1),
              })),
            ]}
            selected={filters.command}
            onSelect={(command) => change({ command })}
          />
        </>
      }
    />
  );
}
