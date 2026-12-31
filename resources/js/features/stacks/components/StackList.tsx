import { useState, type ReactNode } from 'react';
import {
  ArrowPathIcon,
  CheckCircleIcon,
  CircleStackIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  ListBulletIcon,
  MagnifyingGlassIcon,
  ServerIcon,
  Squares2X2Icon,
} from '@heroicons/react/24/outline';
import type { Stack } from '../../../api/generated/models';
import { Button } from '../../../shared/components/Button';
import { EmptyState } from '../../../shared/components/EmptyState';
import { FilterLayout } from '../../../shared/components/FilterLayout';
import { LoadError } from '../../../shared/components/LoadError';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { UpdatedAgo } from '../../../shared/components/UpdatedAgo';
import { useAddressState } from '../../../shared/hooks/useAddressState';
import type { Server } from '../../../shared/types/server';
import { cn } from '../../../shared/utils/cn';
import { StorageManager } from '../../../shared/utils/storage';
import { theme } from '../../../shared/theme';
import { useStacks } from '../hooks/useStacks';
import { countFilters, filterStacks, type StackFilters } from '../utils/stackFilters';
import { countStackHealth } from '../utils/statusHelpers';
import { StackCard } from './StackCard';
import { StackFiltersPanel } from './StackFiltersPanel';

const total = (stacks: Stack[], field: 'running_containers' | 'total_containers') =>
  stacks.reduce((sum, stack) => sum + stack[field], 0);

function Statistics({ stacks }: { stacks: Stack[] }) {
  const { healthy, starting, unhealthy } = countStackHealth(stacks);
  const containers = `${total(stacks, 'running_containers')}/${total(stacks, 'total_containers')}`;
  const figures = [
    { label: 'Total', value: stacks.length, icon: CircleStackIcon, tone: 'info' },
    { label: 'Healthy', value: healthy, icon: CheckCircleIcon, tone: 'success' },
    { label: 'Starting', value: starting, icon: ClockIcon, tone: 'warning' },
    { label: 'Unhealthy', value: unhealthy, icon: ExclamationTriangleIcon, tone: 'danger' },
    { label: 'Containers', value: containers, icon: ServerIcon, tone: 'info' },
  ] as const;
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-4 rounded-xl border border-zinc-200 px-4 py-3 dark:border-zinc-800',
        theme.surface.panel
      )}
    >
      {figures.map(({ label, value, icon: Icon, tone }) => (
        <div key={label} className="flex items-center gap-2">
          <div className={cn('rounded-lg p-2', theme.intent[tone].surface)}>
            <Icon className={cn('h-4 w-4', theme.text[tone])} />
          </div>
          <div>
            <div className={cn('text-xs font-medium', theme.text.subtle)}>{label}</div>
            <div className={cn('text-lg font-bold tabular-nums', theme.text.strong)}>{value}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

interface StackListProps {
  title: string;
  servers: Server[];
  scope: 'all' | 'one';
  loadingServers?: boolean;
  serversError?: { error: unknown; refetch: () => unknown };
  actions?: ReactNode;
}

export function StackList({
  title,
  servers,
  scope,
  loadingServers = false,
  serversError,
  actions,
}: StackListProps) {
  const [filters, change] = useAddressState<StackFilters>();
  const [sort, setSort] = useState(StorageManager.stacksSort.get);
  const [layout, setLayout] = useState(StorageManager.stacksLayout.get);
  const { stacks, statuses, failed, loadingCount, isFetching, updatedAt, refetch } = useStacks(
    servers,
    scope === 'one'
  );
  const shown = filterStacks(stacks, filters, sort);
  const filterCount = countFilters(filters);
  const compact = layout === 'compact';
  const place = scope === 'all' ? 'any server' : servers[0].name;
  const incomplete = failed.length > 0 || Boolean(serversError?.error);

  const toggleLayout = () => {
    const next = compact ? 'normal' : 'compact';
    StorageManager.stacksLayout.set(next);
    setLayout(next);
  };

  const list = () => {
    if (stacks.length === 0 && (loadingServers || loadingCount > 0)) {
      return (
        <LoadingSpinner
          size="lg"
          text={`Loading stacks from ${scope === 'all' ? 'all servers' : place}...`}
        />
      );
    }
    if (shown.length > 0) {
      return (
        <div
          className={cn('grid gap-6 md:grid-cols-2 lg:grid-cols-3', compact && 'xl:grid-cols-4')}
        >
          {shown.map((stack) => (
            <StackCard
              key={`${stack.server_id}-${stack.name}`}
              stack={stack}
              compact={compact}
              list={{ scope, filters }}
            />
          ))}
        </div>
      );
    }
    if (filterCount > 0) {
      return (
        <EmptyState
          icon={MagnifyingGlassIcon}
          title="No stacks found"
          description="Try adjusting your search or filter criteria."
        />
      );
    }
    return incomplete ? null : (
      <EmptyState
        icon={CircleStackIcon}
        title="No stacks found"
        description={`There are no Docker Compose stacks on ${place}.`}
      />
    );
  };

  return (
    <FilterLayout
      activeFilterCount={filterCount}
      toolbar={
        <div
          className={cn('flex items-center justify-between gap-4 px-4 py-3', theme.surface.muted)}
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className={cn('shrink-0 rounded-lg p-1.5', theme.brand.accent)}>
              <CircleStackIcon className="h-5 w-5" />
            </div>
            <h1 className={cn('text-lg font-bold', theme.brand.titleColor)}>{title}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {actions}
            <Button
              icon={compact ? Squares2X2Icon : ListBulletIcon}
              onClick={toggleLayout}
              title={`Switch to ${compact ? 'normal' : 'compact'} view`}
              aria-label={`Switch to ${compact ? 'normal' : 'compact'} view`}
            >
              <span className="hidden sm:inline">{compact ? 'Normal' : 'Compact'}</span>
            </Button>
            <Button
              icon={ArrowPathIcon}
              onClick={refetch}
              disabled={isFetching}
              title="Refresh all stacks"
              aria-label="Refresh all stacks"
            />
          </div>
        </div>
      }
      filters={
        <StackFiltersPanel
          filters={filters}
          onChange={change}
          sort={sort}
          onSortChange={(next) => {
            StorageManager.stacksSort.set(next);
            setSort(next);
          }}
          stacks={stacks}
          servers={scope === 'all' ? statuses : undefined}
        />
      }
      content={
        <div className="space-y-6 p-4 sm:p-6">
          <Statistics stacks={stacks} />
          {serversError && <LoadError what="servers" query={serversError} />}
          {failed.map(({ server, query }) => (
            <LoadError key={server.id} what={`stacks of ${server.name}`} query={query} />
          ))}
          {loadingCount > 0 && stacks.length > 0 && (
            <p className={cn('flex items-center gap-2 text-sm', theme.text.muted)}>
              <span className={cn(theme.effects.spinnerSm, 'h-4 w-4')} />
              {`Loading stacks from ${loadingCount} more ${loadingCount === 1 ? 'server' : 'servers'}...`}
            </p>
          )}
          {list()}
        </div>
      }
      statusBar={
        <div
          className={cn(
            'flex h-6 items-center gap-4 px-3 text-xs',
            theme.surface.muted,
            theme.text.muted
          )}
        >
          <span>
            {`Showing ${shown.length}${shown.length === stacks.length ? '' : ` of ${stacks.length}`} ${shown.length === 1 ? 'stack' : 'stacks'}`}
          </span>
          {filterCount > 0 && (
            <span className="text-teal-600 dark:text-teal-400">
              {`${filterCount} ${filterCount === 1 ? 'filter' : 'filters'} active`}
            </span>
          )}
          <span className="ml-auto">
            <UpdatedAgo at={updatedAt} />
          </span>
        </div>
      }
    />
  );
}
