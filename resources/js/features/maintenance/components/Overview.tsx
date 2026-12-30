import { Link, type LinkProps } from '@tanstack/react-router';
import { ChevronRightIcon } from '@heroicons/react/24/outline';
import type { MaintenanceInfo } from '../../../api/generated/models';
import { Card } from '../../../shared/components/Details';
import { theme } from '../../../shared/theme';
import { cn } from '../../../shared/utils/cn';
import { formatBytes } from '../../../shared/utils/formatters';
import {
  KINDS,
  STATE_LABELS,
  type Kind,
  type MaintenanceSearch,
  type State,
} from '../maintenanceSearch';
import { totalDiskUsage } from '../pruneModes';
import { KIND_INFO } from '../resources';

const NOTABLE: Partial<Record<State, string>> = {
  unhealthy: theme.text.danger,
  restarting: theme.text.warning,
  stopped: theme.text.info,
  unused: theme.text.info,
};

function Facts({ values }: { values: Record<string, string> }) {
  return (
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Object.entries(values).map(([label, value]) => (
        <div key={label}>
          <dt className={cn('text-xs', theme.text.muted)}>{label}</dt>
          <dd className={cn('break-all text-sm', theme.text.strong)}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface OverviewProps {
  info: MaintenanceInfo;
  linkTo: (search: MaintenanceSearch) => LinkProps;
}

export function Overview({ info, linkTo }: OverviewProps) {
  const system = info.system_info;
  const unmeasured = info.volume_summary.volumes.filter(({ size }) => size < 0).length;

  const row = (kind: Kind) => {
    const { label, icon: Icon, count, size, unusedSize, entries } = KIND_INFO[kind];
    const all = entries(info);
    const notes = (Object.keys(NOTABLE) as State[])
      .map((state) => ({
        state,
        found: all.filter(({ states }) => states.includes(state)).length,
      }))
      .filter(({ found }) => found > 0);
    return (
      <li
        key={kind}
        className="relative flex min-h-14 flex-wrap items-center gap-x-4 px-4 py-1 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
      >
        <Icon className={cn('h-5 w-5 shrink-0', theme.text.muted)} />
        <Link
          {...linkTo({ tab: kind })}
          className={cn(
            'w-24 font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-teal-500',
            theme.text.strong
          )}
        >
          {label}
        </Link>
        <span className={cn('w-10 text-right', theme.text.strong)}>{count(info)}</span>
        <span className={cn('w-20 text-right text-sm', theme.text.muted)}>
          {size && formatBytes(size(info))}
        </span>
        <span className="order-last flex basis-full flex-wrap gap-x-4 pl-9 sm:order-none sm:flex-1 sm:basis-0 sm:pl-4">
          {notes.map(({ state, found }) => (
            <Link
              key={state}
              {...linkTo({ tab: kind, show: state })}
              className={cn(
                'relative z-10 flex min-h-[44px] items-center text-sm hover:underline',
                NOTABLE[state]
              )}
            >
              {`${found} ${STATE_LABELS[state]}${unusedSize && state === 'unused' ? ` · ${formatBytes(unusedSize(info))}` : ''}`}
            </Link>
          ))}
        </span>
        <ChevronRightIcon className={cn('ml-auto h-4 w-4 shrink-0', theme.text.muted)} />
      </li>
    );
  };

  return (
    <div className="space-y-6">
      <section className={theme.table.panel}>
        <h2 className={cn('px-4 py-3 text-sm', theme.text.muted)}>
          <span className={cn('mr-2 text-2xl font-bold', theme.text.strong)}>
            {formatBytes(totalDiskUsage(info))}
          </span>
          used by Docker
          {unmeasured > 0 &&
            `, without ${unmeasured} ${unmeasured === 1 ? 'volume' : 'volumes'} Docker cannot measure`}
        </h2>
        <ul className="divide-y divide-zinc-200 border-t border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {KINDS.map(row)}
        </ul>
      </section>
      <Card title="Docker Engine">
        <Facts
          values={{
            'Docker version': system.version,
            'Operating system': system.os,
            'Storage driver': system.storage_driver,
            'CPU cores': String(system.ncpu),
            Memory: formatBytes(system.total_memory),
            'Data directory': system.docker_root_dir,
          }}
        />
        <details className="mt-2">
          <summary className={cn('cursor-pointer py-3 text-sm', theme.text.muted)}>More</summary>
          <Facts
            values={{
              'API version': system.api_version,
              Kernel: system.kernel_version,
              Architecture: system.architecture,
            }}
          />
        </details>
      </Card>
    </div>
  );
}
