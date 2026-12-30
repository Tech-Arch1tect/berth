import { ExclamationCircleIcon } from '@heroicons/react/24/outline';
import type {
  ComposeService,
  ImageUpdate,
  Network,
  Volume,
} from '../../../../api/generated/models';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { Loadable } from '../../hooks/stackQueries';
import { countReadyServices, getServiceStateInfo, isRunning } from '../../utils/statusHelpers';
import { isMount } from '../../utils/volumes';
import type { QuickOperations } from '../QuickActions';
import { Card, DetailPage, Rows } from '../../../../shared/components/Details';
import { ServiceList } from './ServiceList';

interface OverviewPanelProps {
  stackPath: string;
  composeFile: string;
  services: ComposeService[];
  networks: Loadable<Network[]>;
  volumes: Loadable<Volume[]>;
  operations?: QuickOperations;
  imageUpdates?: ImageUpdate[];
  onSelectService: (service: string) => void;
}

const activeCount = (items: { exists: boolean }[] | undefined, error: unknown) => {
  if (items) return `${items.filter(({ exists }) => exists).length}/${items.length}`;
  return error ? 'unknown' : '...';
};

function HealthIssues({ services }: { services: ComposeService[] }) {
  const problems = services
    .map((service) => ({ name: service.name, ...getServiceStateInfo(service) }))
    .filter(({ problem }) => problem);
  if (problems.length === 0) return null;
  return (
    <section
      className={cn(
        'rounded-lg border p-4',
        theme.intent.danger.surface,
        theme.intent.danger.border
      )}
    >
      <h3 className={cn('mb-3 flex items-center gap-2 font-semibold', theme.text.strong)}>
        <ExclamationCircleIcon className={cn('h-5 w-5', theme.text.danger)} />
        Health Issues
        <span className={cn(theme.badges.tag.base, theme.badges.tag.danger)}>
          {problems.length}
        </span>
      </h3>
      <ul className="space-y-2">
        {problems.map(({ name, icon: Icon, color, reason }) => (
          <li
            key={name}
            className="flex items-start gap-2 rounded bg-white p-2 text-sm dark:bg-zinc-800"
          >
            <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', color)} />
            <div className="min-w-0">
              <div className={cn('font-medium', theme.text.standard)}>{name}</div>
              <div className={cn('text-xs', theme.text.subtle)}>{reason}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function OverviewPanel({
  stackPath,
  composeFile,
  services,
  networks,
  volumes,
  operations,
  imageUpdates,
  onSelectService,
}: OverviewPanelProps) {
  const { ready, required } = countReadyServices(services);
  const containers = services.flatMap((service) => service.containers ?? []);
  const realVolumes = volumes.data?.filter((volume) => !isMount(volume));
  const stats = [
    { value: `${ready}/${required}`, label: 'services ready', alert: ready !== required },
    {
      value: `${containers.filter(isRunning).length}/${containers.length}`,
      label: 'containers running',
    },
    {
      value: activeCount(networks.data, networks.error),
      label: 'networks active',
      alert: !networks.data,
    },
    {
      value: activeCount(realVolumes, volumes.error),
      label: 'volumes active',
      alert: !realVolumes,
    },
  ];

  return (
    <DetailPage title="Overview" subtitle="Stack dashboard and service status">
      <Card>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
          {stats.map(({ value, label, alert }) => (
            <span key={label} className="whitespace-nowrap">
              <span
                className={cn(
                  'font-semibold tabular-nums',
                  theme.text[alert ? 'warning' : 'success']
                )}
              >
                {value}
              </span>
              <span className={cn('ml-1.5', theme.text.muted)}>{label}</span>
            </span>
          ))}
        </div>
      </Card>

      <HealthIssues services={services} />

      <section className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <h3
          className={cn(
            'border-b border-zinc-200 px-4 py-3 text-sm font-semibold dark:border-zinc-800',
            theme.surface.muted,
            theme.text.strong
          )}
        >
          Services
        </h3>
        <ServiceList
          services={services}
          imageUpdates={imageUpdates}
          operations={operations}
          onSelect={onSelectService}
        />
      </section>

      <Card title="Stack Information">
        <Rows values={{ 'Stack Path': stackPath, 'Compose File': composeFile }} />
      </Card>
    </DetailPage>
  );
}
