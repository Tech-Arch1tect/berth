import type { ReactNode } from 'react';
import { DocumentTextIcon, ExclamationCircleIcon } from '@heroicons/react/24/outline';
import type { ComposeService } from '../../../../api/generated/models';
import { Button } from '../../../../shared/components/Button';
import { CopyButton } from '../../../../shared/components/CopyButton';
import { cn } from '../../../../shared/utils/cn';
import { formatRelativeTime } from '../../../../shared/utils/formatters';
import type { ImageChecks } from '../../../image-updates/imageState';
import type { Loadable } from '../../hooks/stackQueries';
import type { StackPage } from '../../hooks/useStackDetailsPage';
import {
  countReadyServices,
  getServiceStateInfo,
  getStackStatusInfo,
  isRunning,
} from '../../utils/statusHelpers';
import { isMount } from '../../utils/volumes';
import type { SidebarSelection } from '../sidebar/types';
import { OverviewCards } from './OverviewCards';
import { ServiceList } from './ServiceList';

interface OverviewPanelProps {
  stack: StackPage;
  imageUpdates: Loadable<ImageChecks>;
  lastChecked: string | null;
  onSelect: (selection: SidebarSelection) => void;
}

const countOf = (noun: string, { data, error }: Loadable<{ exists: boolean }[]>) => {
  if (!data) return `${error ? 'unknown' : '...'} ${noun}s`;
  const existing = data.filter(({ exists }) => exists).length;
  const amount = existing === data.length ? `${existing}` : `${existing} of ${data.length}`;
  return `${amount} ${noun}${data.length === 1 ? '' : 's'}`;
};

const endOf = ({ containers }: ComposeService) => {
  const ends = (containers ?? [])
    .filter((container) => !isRunning(container))
    .flatMap(({ finished }) => (finished ? [finished] : []))
    .sort();
  return ends.length > 0 ? `, ${formatRelativeTime(ends[ends.length - 1])}` : '';
};

const failedCheckOf = ({ containers }: ComposeService) => {
  const checks = (containers ?? [])
    .filter(({ health }) => health?.status === 'unhealthy')
    .flatMap(({ health }) => health?.log ?? [])
    .filter(({ exit_code }) => exit_code !== 0);
  return checks[checks.length - 1]?.output.trim();
};

function Problems({
  services,
  canViewLogs,
  onSelect,
}: {
  services: ComposeService[];
  canViewLogs: boolean;
  onSelect: (service: string) => void;
}) {
  const problems = services.flatMap((service) => {
    const { problem, icon, color, reason } = getServiceStateInfo(service);
    return problem ? [{ service, icon, color, reason }] : [];
  });
  if (problems.length === 0) return null;
  return (
    <section
      aria-label="Problems"
      className="overflow-hidden rounded-lg border surface-danger border-danger"
    >
      <h2 className="flex items-center gap-2 px-4 py-3 text-sm font-semibold text-danger">
        <ExclamationCircleIcon className="h-5 w-5" />
        {`${problems.length} ${problems.length === 1 ? 'service needs' : 'services need'} attention`}
      </h2>
      <ul className="divide-y divide-zinc-200 bg-white dark:divide-zinc-800 dark:bg-zinc-900">
        {problems.map(({ service, icon: Icon, color, reason }) => {
          const output = failedCheckOf(service);
          return (
            <li key={service.name} className="flex flex-wrap items-center gap-3 px-4 py-2">
              <Icon className={cn('h-5 w-5 shrink-0', color)} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-strong">{service.name}</p>
                <p className="text-sm text-muted">{`${reason}${endOf(service)}`}</p>
                {output && (
                  <p className="mt-1 line-clamp-3 break-words font-mono text-xs text-danger">
                    {output}
                  </p>
                )}
              </div>
              {canViewLogs && (
                <Button
                  icon={DocumentTextIcon}
                  aria-label={`Logs of ${service.name}`}
                  onClick={() => onSelect(service.name)}
                >
                  Logs
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function OverviewPanel({ stack, imageUpdates, lastChecked, onSelect }: OverviewPanelProps) {
  const { details, networks, volumes, stats, permissions, operations } = stack;
  const services = details.data?.services ?? [];
  const { ready, required } = countReadyServices(services);
  const { tone, label } = getStackStatusInfo(details.data?.status ?? '');
  const selectService = (serviceName: string) => onSelect({ type: 'service', serviceName });
  const realVolumes = {
    ...volumes,
    data: volumes.data?.filter((volume) => !isMount(volume)),
  };
  const link = (text: ReactNode, selection: SidebarSelection) => (
    <button
      type="button"
      onClick={() => onSelect(selection)}
      className="min-h-[44px] text-sm hover:underline text-info"
    >
      {text}
    </button>
  );

  return (
    <div className="h-full overflow-auto p-4 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <p className="text-sm text-muted">
          <span className={`mr-3 text-lg font-semibold text-${tone}`}>{label}</span>
          {`${ready} of ${required} services ready`}
        </p>

        <Problems
          services={services}
          canViewLogs={permissions.canViewLogs}
          onSelect={selectService}
        />

        <section className="table-panel shadow-none">
          <ServiceList
            services={services}
            stats={{ ...stats, data: stats.data?.containers }}
            imageUpdates={imageUpdates.data?.updates}
            operations={permissions.canManage ? operations : undefined}
            onSelect={selectService}
          />
        </section>

        <OverviewCards
          services={services}
          imageUpdates={imageUpdates}
          lastChecked={lastChecked}
          canViewBackups={permissions.canViewBackups}
          onSelect={onSelect}
        />

        <div className="flex flex-wrap items-center gap-x-6">
          <span className="flex min-w-0 items-center">
            <span className="break-all font-mono text-xs text-muted">{details.data?.path}</span>
            <CopyButton text={details.data?.path ?? ''} label="Copy the path" />
          </span>
          {permissions.canViewFiles ? (
            link(details.data?.compose_file, { type: 'files' })
          ) : (
            <span className="text-sm text-muted">{details.data?.compose_file}</span>
          )}
          {link(`${countOf('network', networks)}, ${countOf('volume', realVolumes)}`, {
            type: 'resources',
          })}
          {link('Environment variables', { type: 'environment' })}
        </div>
      </div>
    </div>
  );
}
