import { useState } from 'react';
import {
  BoltSlashIcon,
  ChartBarIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleStackIcon,
  CpuChipIcon,
  FireIcon,
  ServerIcon,
} from '@heroicons/react/24/outline';
import { theme } from '../../../shared/theme';
import type { ContainerStats, StackStats as StackStatsData } from '../../../api/generated/models';
import { cn } from '../../../shared/utils/cn';
import { formatBytes, formatCpu, formatNumber } from '../../../shared/utils/formatters';
import { Rows, Section, Tag } from '../../../shared/components/Details';
import { EmptyState } from '../../../shared/components/EmptyState';
import { FilterChip } from '../../../shared/components/FilterChip';

interface StackStatsProps {
  stats?: StackStatsData;
  isLoading: boolean;
  onSelect: (service: string) => void;
}

type Tone = 'neutral' | 'ok' | 'warning' | 'danger';

const missing = 'n/a';

const toneText: Record<Tone, string> = {
  neutral: theme.text.strong,
  ok: theme.text.strong,
  warning: theme.text.warning,
  danger: theme.text.danger,
};

const toneBar: Record<Tone, string> = {
  neutral: 'bg-zinc-400 dark:bg-zinc-500',
  ok: 'bg-teal-500',
  warning: 'bg-amber-500',
  danger: 'bg-rose-500',
};

const toneFor = (percent: number | null | undefined): Tone => {
  if (percent === null || percent === undefined) return 'neutral';
  if (percent >= 90) return 'danger';
  if (percent >= 75) return 'warning';
  return 'ok';
};

const measured =
  (format: (value: number) => string) =>
  (value: number | null | undefined): string =>
    value === null || value === undefined ? missing : format(value);

const formatDecimal = measured((value) => value.toFixed(2));
const formatCores = measured(formatCpu);
const formatPercent = measured((value) => `${value.toFixed(0)}%`);
const formatExact = measured((value) => `${value.toFixed(1)}%`);
const formatRate = measured((value) => `${formatBytes(value)}/s`);
const formatSize = measured(formatBytes);
const formatCount = measured(formatNumber);
const formatSeconds = measured((value) => `${value.toFixed(2)} s`);

const isRunning = (container: ContainerStats) => container.state === 'running';

const sumKnown = (containers: ContainerStats[], pick: (c: ContainerStats) => number | null) => {
  const known = containers.map(pick).filter((value): value is number => value !== null);
  return known.length === 0 ? null : known.reduce((total, value) => total + value, 0);
};

const Meter = ({ percent, tone }: { percent: number; tone: Tone }) => (
  <div className="mt-1 h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-700">
    <div
      className={cn('h-full rounded-full transition-all duration-300', toneBar[tone])}
      style={{ width: `${Math.min(Math.max(percent, 0), 100)}%` }}
    />
  </div>
);

const StatTile = ({
  icon: Icon,
  label,
  value,
  detail,
  tone = 'neutral',
}: {
  icon: typeof CpuChipIcon;
  label: string;
  value: string;
  detail: string;
  tone?: Tone;
}) => (
  <div className={cn('rounded-xl p-4', theme.surface.panel)}>
    <div className="flex items-center gap-2">
      <Icon className={cn('h-4 w-4', theme.text.subtle)} />
      <p className={cn('text-xs font-medium', theme.text.subtle)}>{label}</p>
    </div>
    <p className={cn('mt-2 text-2xl font-semibold tabular-nums', toneText[tone])}>{value}</p>
    <p className={cn('mt-0.5 text-xs', theme.text.subtle)}>{detail}</p>
  </div>
);

const Metric = ({
  label,
  value,
  detail,
  tone = 'neutral',
  meter,
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: Tone;
  meter?: number | null;
}) => (
  <div className="min-w-0">
    <p className={cn('text-xs', theme.text.subtle)}>{label}</p>
    <p className={cn('truncate text-sm font-medium tabular-nums', toneText[tone])}>{value}</p>
    {meter !== null && meter !== undefined ? <Meter percent={meter} tone={tone} /> : null}
    {detail ? <p className={cn('mt-0.5 truncate text-xs', theme.text.subtle)}>{detail}</p> : null}
  </div>
);

const detailsOf = (c: ContainerStats): Record<string, Record<string, string>> => ({
  CPU: {
    'In use (100% is one core)': formatCores(c.cpu_usage_cores),
    Limit: limitText(
      c.cpu_limit_cores === null ? null : `${c.cpu_limit_cores} cores`,
      c.cpu_user_seconds !== null
    ),
    'Of limit': formatExact(c.cpu_percent_of_limit),
    'Of host': formatExact(c.cpu_percent_of_host),
    Throttled: formatExact(c.cpu_throttled_percent),
    'User time': formatSeconds(c.cpu_user_seconds),
    'System time': formatSeconds(c.cpu_system_seconds),
  },
  Memory: {
    'Working set': formatSize(c.memory_working_set_bytes),
    'Total in use': formatSize(c.memory_current_bytes),
    Anonymous: formatSize(c.memory_anon_bytes),
    'Page cache': formatSize(c.memory_file_bytes),
    'Reclaimable cache': formatSize(c.memory_inactive_file_bytes),
    Swap: formatSize(c.memory_swap_bytes),
    Peak: formatSize(c.memory_peak_bytes),
    Limit: limitText(
      c.memory_limit_bytes === null ? null : formatBytes(c.memory_limit_bytes),
      c.memory_working_set_bytes !== null
    ),
    'Limit reached': formatCount(c.memory_limit_hits),
    'OOM kills': formatCount(c.oom_kills),
  },
  Network: {
    In: formatRate(c.network_rx_bytes_per_second),
    Out: formatRate(c.network_tx_bytes_per_second),
    Received: formatSize(c.network_rx_bytes),
    Sent: formatSize(c.network_tx_bytes),
    'Packets in': formatCount(c.network_rx_packets),
    'Packets out': formatCount(c.network_tx_packets),
  },
  Disk: {
    Read: formatRate(c.block_read_bytes_per_second),
    Write: formatRate(c.block_write_bytes_per_second),
    'Read total': formatSize(c.block_read_bytes),
    'Written total': formatSize(c.block_write_bytes),
    'Read ops': formatCount(c.block_read_ops),
    'Write ops': formatCount(c.block_write_ops),
    'Page faults': formatCount(c.page_faults),
    'Major faults': formatCount(c.page_major_faults),
  },
});

const memoryDetail = (container: ContainerStats): string => {
  if (!isRunning(container)) return container.state;
  if (container.memory_working_set_bytes === null) return missing;
  if (container.memory_limit_bytes !== null) {
    return `${formatPercent(container.memory_percent_of_limit)} of ${formatBytes(container.memory_limit_bytes)}`;
  }
  return `no limit, ${formatExact(container.memory_percent_of_host)} of host`;
};

const cpuDetail = (container: ContainerStats): string => {
  if (!isRunning(container)) return container.state;
  if (container.cpu_user_seconds === null) return missing;
  if (container.cpu_limit_cores !== null) {
    return `${formatPercent(container.cpu_percent_of_limit)} of its ${container.cpu_limit_cores} core limit`;
  }
  return `no limit, ${formatExact(container.cpu_percent_of_host)} of host`;
};

const limitText = (limit: string | null, wasMeasured: boolean): string =>
  limit ?? (wasMeasured ? 'none set' : missing);

export function UsageMetrics({ container }: { container: ContainerStats }) {
  const running = isRunning(container);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Metric
        label="CPU"
        value={running ? formatCores(container.cpu_usage_cores) : missing}
        detail={cpuDetail(container)}
        tone={toneFor(container.cpu_percent_of_limit)}
        meter={container.cpu_percent_of_limit}
      />
      <Metric
        label="Memory"
        value={running ? formatSize(container.memory_working_set_bytes) : missing}
        detail={memoryDetail(container)}
        tone={toneFor(container.memory_percent_of_limit)}
        meter={container.memory_percent_of_limit}
      />
      <Metric
        label="Network"
        value={running ? formatRate(container.network_rx_bytes_per_second) : missing}
        detail={running ? `${formatRate(container.network_tx_bytes_per_second)} out` : undefined}
      />
      <Metric
        label="Disk"
        value={running ? formatRate(container.block_read_bytes_per_second) : missing}
        detail={running ? `${formatRate(container.block_write_bytes_per_second)} write` : undefined}
      />
    </div>
  );
}

const ContainerRow = ({
  container,
  isExpanded,
  onToggle,
  onSelect,
}: {
  container: ContainerStats;
  isExpanded: boolean;
  onToggle: () => void;
  onSelect: (service: string) => void;
}) => {
  const running = isRunning(container);
  const throttled = container.cpu_throttled_percent ?? 0;
  const oomKills = container.oom_kills ?? 0;
  const alarming = oomKills > 0 || throttled >= 1;

  return (
    <li
      className={cn(
        'rounded-xl border',
        alarming
          ? 'border-rose-300 bg-rose-50/40 dark:border-rose-900 dark:bg-rose-900/10'
          : 'border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900'
      )}
    >
      <div className="flex items-center gap-3 px-3 py-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isExpanded}
          aria-label={`Details of ${container.service_name}`}
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center',
            theme.buttons.ghost,
            theme.text.subtle
          )}
        >
          {isExpanded ? (
            <ChevronDownIcon className="h-5 w-5" />
          ) : (
            <ChevronRightIcon className="h-5 w-5" />
          )}
        </button>
        <span
          className={cn(
            'h-2.5 w-2.5 flex-shrink-0 rounded-full',
            running ? 'bg-emerald-500' : 'bg-zinc-400 dark:bg-zinc-600'
          )}
        />
        <span className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onSelect(container.service_name)}
            className={cn(
              'block max-w-full truncate text-sm font-medium hover:underline',
              theme.text.strong
            )}
          >
            {container.service_name}
          </button>
          <span className={cn('block truncate font-mono text-xs', theme.text.subtle)}>
            {container.name}
          </span>
        </span>
        <span className="flex flex-shrink-0 flex-wrap items-center justify-end gap-1">
          {!running && <Tag>{container.state}</Tag>}
          {oomKills > 0 && (
            <Tag tone="danger">{`${oomKills} OOM ${oomKills === 1 ? 'kill' : 'kills'}`}</Tag>
          )}
          {throttled >= 1 && <Tag tone="warning">{`throttled ${formatPercent(throttled)}`}</Tag>}
        </span>
      </div>

      <div className="px-3 pb-3">
        <UsageMetrics container={container} />
      </div>

      {isExpanded ? (
        <div className="grid gap-3 border-t border-zinc-100 px-3 py-3 sm:grid-cols-2 xl:grid-cols-4 dark:border-zinc-800">
          {Object.entries(detailsOf(container)).map(([title, values]) => (
            <div key={title} className={cn('rounded-lg p-3', theme.surface.subtle)}>
              <Section title={title}>
                <Rows values={values} />
              </Section>
            </div>
          ))}
        </div>
      ) : null}
    </li>
  );
};

const Summary = ({ stats }: { stats: StackStatsData }) => {
  const running = stats.containers.filter(isRunning);
  const cores = sumKnown(running, (c) => c.cpu_usage_cores);
  const memory = sumKnown(running, (c) => c.memory_working_set_bytes);
  const oomKills = sumKnown(stats.containers, (c) => c.oom_kills);
  const throttled = running.filter((c) => (c.cpu_throttled_percent ?? 0) >= 1).length;
  const unlimited = running.filter(
    (c) => c.memory_working_set_bytes !== null && c.memory_limit_bytes === null
  ).length;

  const hostCores = stats.host.cpu_cores;
  const hostMemory = stats.host.memory_total_bytes;

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatTile
        icon={CpuChipIcon}
        label="CPU in use"
        value={formatCores(cores)}
        detail={
          cores !== null && hostCores !== null && hostCores > 0
            ? `of one core, ${((cores / hostCores) * 100).toFixed(1)}% of all ${hostCores}`
            : 'of one core'
        }
      />
      <StatTile
        icon={CircleStackIcon}
        label="Memory in use"
        value={formatSize(memory)}
        detail={
          memory !== null && hostMemory !== null && hostMemory > 0
            ? `of ${formatBytes(hostMemory)} on the host (${((memory / hostMemory) * 100).toFixed(1)}%)`
            : 'working set'
        }
      />
      <StatTile
        icon={BoltSlashIcon}
        label="Throttled"
        value={throttled === 0 ? 'None' : `${throttled}`}
        detail={
          throttled === 0 ? 'nothing is hitting a CPU limit' : 'containers hitting a CPU limit'
        }
        tone={throttled === 0 ? 'neutral' : 'warning'}
      />
      <StatTile
        icon={FireIcon}
        label="OOM kills"
        value={formatCount(oomKills)}
        detail={
          oomKills === null
            ? 'not measured'
            : oomKills === 0
              ? 'no container has been killed'
              : 'since the containers started'
        }
        tone={oomKills ? 'danger' : 'neutral'}
      />
      <div className="col-span-2 lg:col-span-4">
        <div
          className={cn(
            'flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg px-3 py-2 text-xs',
            theme.surface.subtle,
            theme.text.subtle
          )}
        >
          <span className="flex items-center gap-1.5">
            <ServerIcon className="h-3.5 w-3.5" />
            {running.length} of {stats.containers.length} containers running
          </span>
          <span>
            host load {formatDecimal(stats.host.load_1)}, {formatDecimal(stats.host.load_5)},{' '}
            {formatDecimal(stats.host.load_15)}
          </span>
          {unlimited > 0 ? (
            <span>
              {unlimited} of {running.length} without a memory limit
            </span>
          ) : null}
          <span className="ml-auto flex items-center gap-1.5">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
            Live
          </span>
        </div>
      </div>
    </div>
  );
};

const LoadingSkeleton = () => (
  <div className="space-y-3">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-24 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
      ))}
    </div>
    {[0, 1, 2].map((i) => (
      <div key={i} className="h-28 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
    ))}
  </div>
);

type SortKey = 'Memory' | 'CPU' | 'Name';

const loadOf: Record<SortKey, (container: ContainerStats) => number> = {
  Memory: (container) => container.memory_working_set_bytes ?? -1,
  CPU: (container) => container.cpu_usage_cores ?? -1,
  Name: () => 0,
};

const namesInOrder = (containers: ContainerStats[], sort: SortKey) =>
  [...containers]
    .sort(
      (a, b) =>
        loadOf[sort](b) - loadOf[sort](a) ||
        a.service_name.localeCompare(b.service_name) ||
        a.name.localeCompare(b.name)
    )
    .map(({ name }) => name);

export const StackStats = ({ stats, isLoading, onSelect }: StackStatsProps) => {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<SortKey>('Memory');
  const [order, setOrder] = useState<string[]>([]);
  const measuredNow = stats?.containers ?? [];
  if (
    measuredNow.length !== order.length ||
    measuredNow.some(({ name }) => !order.includes(name))
  ) {
    setOrder(namesInOrder(measuredNow, sort));
  }

  const toggle = (name: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  };

  if (isLoading) {
    return <LoadingSkeleton />;
  }

  if (!stats || stats.containers.length === 0) {
    return (
      <EmptyState
        icon={ChartBarIcon}
        title="No containers to measure"
        description="Statistics appear once this stack has containers. Start your services to see live resource usage."
        variant="info"
        size="lg"
      />
    );
  }

  const containers = order.flatMap(
    (name) => stats.containers.find((container) => container.name === name) ?? []
  );

  return (
    <div className="space-y-4">
      <Summary stats={stats} />

      <div role="group" aria-label="Sort by" className="flex flex-wrap items-center gap-2">
        <span className={cn('text-sm', theme.text.muted)}>Sort by</span>
        {(Object.keys(loadOf) as SortKey[]).map((key) => (
          <FilterChip
            key={key}
            active={key === sort}
            onClick={() => {
              setSort(key);
              setOrder(namesInOrder(stats.containers, key));
            }}
          >
            {key}
          </FilterChip>
        ))}
      </div>

      <ul className="space-y-2">
        {containers.map((container) => (
          <ContainerRow
            key={container.name}
            container={container}
            isExpanded={expanded.has(container.name)}
            onToggle={() => toggle(container.name)}
            onSelect={onSelect}
          />
        ))}
      </ul>
    </div>
  );
};
