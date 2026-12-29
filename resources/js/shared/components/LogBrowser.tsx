import { useState, type ReactNode } from 'react';
import {
  ArrowPathIcon,
  ClockIcon,
  FunnelIcon,
  MagnifyingGlassIcon,
  XCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import type { Meta } from '../../api/generated/models';
import { messageFromApiError } from '../utils/api-errors';
import { cn } from '../utils/cn';
import { theme } from '../theme';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { FilterLayout } from './FilterLayout';
import { RecordList, type RecordListColumn } from './RecordList';

interface StatusChip {
  value: string;
  label: string;
  count: number;
  tone?: 'success' | 'danger' | 'warning';
}

interface LogBrowserProps<T> {
  title: string;
  subtitle: string;
  noun: string;
  emptyDescription: string;
  query: {
    data?: { data: T[]; meta?: Meta | null };
    error: unknown;
    isLoading: boolean;
    isFetching: boolean;
    dataUpdatedAt: number;
  };
  onRefresh: () => void;
  search: string;
  onSearchChange: (search: string) => void;
  chips?: StatusChip[];
  selectedChip: string;
  onChipChange: (value: string) => void;
  filters: ReactNode;
  activeFilterCount: number;
  onClearFilters: () => void;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  columns: RecordListColumn<T>[];
  renderCard: (record: T) => ReactNode;
  detailTitle: string;
  renderDetail: (record: T) => ReactNode;
}

export function LogBrowser<T extends { id: number }>({
  title,
  subtitle,
  noun,
  emptyDescription,
  query,
  onRefresh,
  search,
  onSearchChange,
  chips = [],
  selectedChip,
  onChipChange,
  filters,
  activeFilterCount,
  onClearFilters,
  page,
  pageSize,
  onPageChange,
  columns,
  renderCard,
  detailTitle,
  renderDetail,
}: LogBrowserProps<T>) {
  const [selected, setSelected] = useState<T | null>(null);
  const total = query.data?.meta?.totalCount ?? 0;
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;

  const toolbar = (
    <div className="flex flex-wrap items-center gap-3 bg-white px-4 py-3 dark:bg-zinc-900">
      <div className="min-w-0">
        <h1 className={cn('text-lg font-semibold', theme.text.strong)}>{title}</h1>
        <p className={cn('text-xs', theme.text.muted)}>{subtitle}</p>
      </div>
      <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
        <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
          <MagnifyingGlassIcon
            className={cn('absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2', theme.text.muted)}
          />
          <input
            type="search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={`Search ${noun}...`}
            aria-label={`Search ${noun}`}
            className={cn(
              'min-h-[44px] w-full rounded-lg border border-zinc-300 bg-white pl-9 pr-3 text-sm dark:border-zinc-600 dark:bg-zinc-800',
              'placeholder:text-zinc-400 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-teal-500 dark:placeholder:text-zinc-500',
              theme.text.standard
            )}
          />
        </div>
        <Button
          icon={ArrowPathIcon}
          onClick={onRefresh}
          pending={query.isFetching}
          pendingLabel="Refreshing..."
        >
          Refresh
        </Button>
      </div>
    </div>
  );

  const statusChips = chips.length > 0 && (
    <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-white px-4 py-2 dark:border-zinc-800 dark:bg-zinc-900">
      {chips
        .filter(({ value, count }) => value === '' || count > 0)
        .map(({ value, label, count, tone }) => {
          const active = selectedChip === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              onClick={() => onChipChange(active ? '' : value)}
              className={cn(
                'min-h-[44px] rounded-full border px-3 font-mono text-xs transition-colors',
                theme.text[tone ?? 'muted'],
                active
                  ? 'border-teal-500 bg-teal-50 dark:bg-teal-900/30'
                  : 'border-zinc-200 hover:border-zinc-400 dark:border-zinc-700 dark:hover:border-zinc-500'
              )}
            >
              {count.toLocaleString()} {label}
            </button>
          );
        })}
    </div>
  );

  const detail = selected && (
    <div className="flex h-full flex-col border-l border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
      <div className="flex flex-shrink-0 items-center justify-between border-b border-zinc-200 bg-zinc-50 px-4 py-1 dark:border-zinc-700 dark:bg-zinc-800/50">
        <h2 className={cn('text-sm font-semibold', theme.text.strong)}>{detailTitle}</h2>
        <button
          type="button"
          onClick={() => setSelected(null)}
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
      <div className="flex-1 overflow-auto p-4">{renderDetail(selected)}</div>
    </div>
  );

  const records =
    query.error && !query.data ? (
      <EmptyState
        variant="error"
        title={`The ${noun} could not be loaded`}
        description={messageFromApiError(query.error, 'The server did not answer.')}
        action={{ label: 'Try Again', onClick: onRefresh }}
      />
    ) : (
      <RecordList
        records={query.data?.data ?? []}
        columns={columns}
        recordKey={(record) => record.id}
        renderCard={renderCard}
        onSelect={(record) => setSelected(selected?.id === record.id ? null : record)}
        selectedKey={selected?.id ?? null}
        isLoading={query.isLoading}
        emptyTitle={`No ${noun} found`}
        emptyDescription={
          activeFilterCount > 0 ? `No ${noun} match the current filters.` : emptyDescription
        }
        page={page}
        pageSize={pageSize}
        totalCount={total}
        onPageChange={onPageChange}
        detail={detail}
        onCloseDetail={() => setSelected(null)}
      />
    );

  return (
    <FilterLayout
      toolbar={toolbar}
      activeFilterCount={activeFilterCount}
      filters={
        <div className="space-y-6 p-3">
          {filters}
          {activeFilterCount > 0 && (
            <Button icon={XCircleIcon} onClick={onClearFilters} className="w-full">
              Clear all filters
            </Button>
          )}
        </div>
      }
      content={
        <div className="flex h-full min-h-0 flex-col">
          {statusChips}
          <div className="min-h-0 flex-1">{records}</div>
        </div>
      }
      statusBar={
        query.data && (
          <div
            className={cn(
              'flex flex-wrap items-center gap-x-4 gap-y-1 bg-zinc-50 px-4 py-2 text-xs dark:bg-zinc-800/50',
              theme.text.muted
            )}
          >
            <span>
              Showing {first.toLocaleString()} - {Math.min(page * pageSize, total).toLocaleString()}{' '}
              of {total.toLocaleString()} {noun}
            </span>
            {activeFilterCount > 0 && (
              <span className="flex items-center gap-1.5 rounded-full bg-teal-100 px-2 py-0.5 font-medium text-teal-700 dark:bg-teal-900/30 dark:text-teal-300">
                <FunnelIcon className="h-3 w-3" />
                <span>
                  {`${activeFilterCount} ${activeFilterCount === 1 ? 'filter' : 'filters'} active`}
                </span>
              </span>
            )}
            <span className="ml-auto flex items-center gap-1.5">
              <ClockIcon className="h-3.5 w-3.5" />
              Updated {new Date(query.dataUpdatedAt).toLocaleTimeString()}
            </span>
          </div>
        )
      }
    />
  );
}
