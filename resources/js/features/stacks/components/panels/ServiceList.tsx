import { ClockIcon } from '@heroicons/react/24/outline';
import type {
  ComposeService,
  Container,
  ContainerStats,
  ImageUpdate,
} from '../../../../api/generated/models';
import { cn } from '../../../../shared/utils/cn';
import { formatBytes, formatUptime } from '../../../../shared/utils/formatters';
import { theme } from '../../../../shared/theme';
import { UpdateAvailableBadge } from '../../../image-updates/components/UpdateAvailableBadge';
import { serviceUpdateCount } from '../../../image-updates/updateMatching';
import type { Loadable } from '../../hooks/stackQueries';
import { publishedPorts } from '../../utils/ports';
import { getServiceStateInfo, isRunning } from '../../utils/statusHelpers';
import { QuickActions, type QuickOperations } from '../QuickActions';

interface ServiceListProps {
  services: ComposeService[];
  stats: Loadable<ContainerStats[]>;
  imageUpdates?: ImageUpdate[];
  operations?: QuickOperations;
  onSelect: (service: string) => void;
}

const NEAR_LIMIT = 90;

const columns = (withActions: boolean) =>
  cn(
    'lg:grid lg:items-center lg:gap-4',
    withActions
      ? 'lg:grid-cols-[minmax(0,1fr)_8rem_4rem_5.5rem_5rem_13rem]'
      : 'lg:grid-cols-[minmax(0,1fr)_8rem_4rem_5.5rem_5rem]'
  );

const times = (count: number) => (count === 1 ? 'once' : `${count} times`);

const uptimeOf = (containers: Container[]) => {
  const starts = containers
    .filter(isRunning)
    .flatMap(({ started }) => (started ? [new Date(started).getTime()] : []));
  return starts.length > 0 ? formatUptime(Math.min(...starts)) : null;
};

const cpuText = (cores: number) => `${(cores * 100).toFixed(cores < 0.1 ? 1 : 0)}%`;

function usageOf(stats: Loadable<ContainerStats[]>, service: string, running: boolean) {
  const containers = (stats.data ?? []).filter(({ service_name }) => service_name === service);
  const sum = (
    pick: (container: ContainerStats) => number | null,
    format: (value: number) => string
  ) => {
    if (!running) return null;
    if (!stats.data) return stats.error ? 'unknown' : '...';
    const known = containers.map(pick).filter((value) => value !== null);
    return known.length > 0 ? format(known.reduce((total, value) => total + value, 0)) : 'n/a';
  };
  return {
    cpu: sum((container) => container.cpu_usage_cores, cpuText),
    memory: sum((container) => container.memory_working_set_bytes, formatBytes),
    killed: containers.reduce((total, { oom_kills }) => total + (oom_kills ?? 0), 0),
    nearLimit: containers.find(
      ({ memory_percent_of_limit: percent }) => (percent ?? 0) >= NEAR_LIMIT
    ),
  };
}

const Fact = ({ label, value, title }: { label: string; value: string | null; title?: string }) => (
  <span
    title={title}
    className={cn('text-sm tabular-nums', theme.text.standard, !value && 'hidden lg:inline')}
  >
    {value && <span className={cn('mr-1 text-xs lg:hidden', theme.text.subtle)}>{label}</span>}
    <span>{value}</span>
  </span>
);

export function ServiceList({
  services,
  stats,
  imageUpdates,
  operations,
  onSelect,
}: ServiceListProps) {
  if (services.length === 0) {
    return <p className={cn('p-4 text-sm italic', theme.text.subtle)}>No services defined.</p>;
  }

  const row = (service: ComposeService) => {
    const { name, image, one_shot: oneShot, optional } = service;
    const { icon: StateIcon, color, bg, label } = getServiceStateInfo(service);
    const containers = service.containers ?? [];
    const running = containers.filter(isRunning).length;
    const usage = usageOf(stats, name, running > 0);
    const ports = publishedPorts(containers);
    const labels = Object.keys(service.labels ?? {}).length;
    const restarts = containers.reduce((sum, item) => sum + (item.restart_count ?? 0), 0);
    const near = usage.nearLimit;

    return (
      <li
        key={name}
        className={cn(
          'relative flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50',
          columns(!!operations)
        )}
      >
        <div className="min-w-0 basis-full lg:basis-auto">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <StateIcon className={cn('h-5 w-5 shrink-0', color)} />
            <button
              type="button"
              onClick={() => onSelect(name)}
              className={cn(
                'min-w-0 truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-teal-500',
                theme.text.strong
              )}
            >
              {name}
            </button>
            <span className={cn('rounded px-1.5 py-0.5 text-xs', bg, color)}>{label}</span>
            {containers.length > 1 && (
              <span className={cn('text-xs', theme.text.muted)}>
                {`${running} of ${containers.length} containers`}
              </span>
            )}
            <UpdateAvailableBadge
              count={serviceUpdateCount(imageUpdates, service)}
              variant="compact"
            />
          </div>
          {image && (
            <p className={cn('truncate pl-8 font-mono text-xs', theme.text.subtle)} title={image}>
              {image}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-3 pl-8 text-xs empty:hidden">
            {restarts > 0 && (
              <span className={theme.text.warning}>{`restarted ${times(restarts)}`}</span>
            )}
            {usage.killed > 0 && (
              <span className={theme.text.danger}>
                {`killed ${times(usage.killed)} for lack of memory`}
              </span>
            )}
            {near && (
              <span className={theme.text.warning}>
                {`${Math.round(near.memory_percent_of_limit ?? 0)}% of its ${formatBytes(near.memory_limit_bytes ?? 0)} memory limit`}
              </span>
            )}
            {oneShot && <span className={theme.text.muted}>runs once</span>}
            {optional && <span className={theme.text.muted}>optional</span>}
            {labels > 0 && (
              <button
                type="button"
                onClick={() => onSelect(name)}
                className={cn(
                  'relative z-10 min-h-[44px] hover:underline pointer-fine:min-h-0',
                  theme.text.info
                )}
              >
                {`${labels} ${labels === 1 ? 'label' : 'labels'}`}
              </button>
            )}
          </div>
        </div>
        <div
          className={cn('text-sm tabular-nums empty:hidden lg:empty:block', theme.text.standard)}
        >
          {ports.reachable.length > 0 && (
            <p>
              <span className={cn('mr-1 text-xs lg:hidden', theme.text.subtle)}>
                {ports.reachable.length === 1 ? 'Port' : 'Ports'}
              </span>
              <span>{ports.reachable.join(', ')}</span>
            </p>
          )}
          {ports.local.length > 0 && (
            <p className={cn('text-xs', theme.text.muted)}>
              {`${ports.local.join(', ')} only on this server`}
            </p>
          )}
        </div>
        <Fact label="CPU" value={usage.cpu} title="100% is one processor core" />
        <Fact label="Memory" value={usage.memory} />
        <span className={cn('flex items-center gap-1 text-sm', theme.text.muted)}>
          {uptimeOf(containers) && (
            <>
              <ClockIcon className="h-4 w-4 lg:hidden" />
              {uptimeOf(containers)}
            </>
          )}
        </span>
        {operations && (
          <div className="relative z-10 basis-full lg:basis-auto">
            <QuickActions compact target={service} operations={operations} />
          </div>
        )}
      </li>
    );
  };

  return (
    <>
      <div
        className={cn(
          'hidden border-b border-zinc-200 px-4 py-2 text-xs font-semibold uppercase tracking-wider dark:border-zinc-800',
          theme.surface.muted,
          theme.text.muted,
          columns(!!operations)
        )}
      >
        <span>Service</span>
        <span>Ports</span>
        <span>CPU</span>
        <span>Memory</span>
        <span>Up for</span>
      </div>
      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">{services.map(row)}</ul>
    </>
  );
}
