import { ChevronRightIcon, ClockIcon } from '@heroicons/react/24/outline';
import type { ComposeService, Container, ImageUpdate } from '../../../../api/generated/models';
import { cn } from '../../../../shared/utils/cn';
import { formatUptime } from '../../../../shared/utils/formatters';
import { theme } from '../../../../shared/theme';
import { UpdateAvailableBadge } from '../../../image-updates/components/UpdateAvailableBadge';
import { serviceUpdateCount } from '../../../image-updates/updateMatching';
import { getServiceStateInfo, isRunning } from '../../utils/statusHelpers';
import { QuickActions, type QuickOperations } from '../QuickActions';

interface ServiceListProps {
  services: ComposeService[];
  imageUpdates?: ImageUpdate[];
  operations?: QuickOperations;
  onSelect: (service: string) => void;
}

const uptimeOf = (running: Container[]) => {
  const starts = running.flatMap(({ started }) => (started ? [new Date(started).getTime()] : []));
  return starts.length > 0 ? formatUptime(Math.min(...starts)) : null;
};

export function ServiceList({ services, imageUpdates, operations, onSelect }: ServiceListProps) {
  if (services.length === 0) {
    return <p className={cn('p-4 text-sm italic', theme.text.subtle)}>No services defined.</p>;
  }
  return (
    <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
      {services.map((service) => {
        const { icon: StateIcon, color, bg, label, ready } = getServiceStateInfo(service);
        const containers = service.containers ?? [];
        const running = containers.filter(isRunning);
        const uptime = uptimeOf(running);
        return (
          <div
            key={service.name}
            className="relative flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <StateIcon className={cn('h-5 w-5 shrink-0', color)} />
              <button
                type="button"
                onClick={() => onSelect(service.name)}
                className={cn(
                  'truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-teal-500',
                  theme.text.strong
                )}
              >
                {service.name}
              </button>
              <span className={cn('rounded px-1.5 py-0.5 text-xs', bg, color)}>{label}</span>
              <UpdateAvailableBadge
                count={serviceUpdateCount(imageUpdates, service)}
                variant="compact"
              />
            </div>
            {operations && (
              <div className="relative z-10 order-last w-full lg:order-none lg:w-auto">
                <QuickActions target={service} operations={operations} />
              </div>
            )}
            <div className={cn('flex shrink-0 items-center gap-4 text-sm', theme.text.muted)}>
              {uptime && (
                <span className="hidden items-center gap-1.5 md:flex">
                  <ClockIcon className="h-4 w-4" />
                  {uptime}
                </span>
              )}
              <span className="tabular-nums" title="Containers running">
                <span className={cn(ready && theme.text.success)}>{running.length}</span>
                {`/${containers.length}`}
              </span>
              <ChevronRightIcon className="h-4 w-4" />
            </div>
          </div>
        );
      })}
    </div>
  );
}
