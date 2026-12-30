import { useState } from 'react';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  DocumentTextIcon,
  ServerIcon,
} from '@heroicons/react/24/outline';
import type {
  ComposeService,
  Container,
  HealthStatus,
  ImageUpdate,
} from '../../../../api/generated/models';
import { EmptyState } from '../../../../shared/components/EmptyState';
import { ResizableDivider } from '../../../../shared/components/ResizableDivider';
import { useResizablePane } from '../../../../shared/hooks/useResizablePane';
import { cn } from '../../../../shared/utils/cn';
import { formatBytes, formatUptime } from '../../../../shared/utils/formatters';
import { theme } from '../../../../shared/theme';
import { UpdateAvailableBadge } from '../../../image-updates/components/UpdateAvailableBadge';
import { serviceUpdateCount } from '../../../image-updates/updateMatching';
import LogViewer from '../../../logs/components/LogViewer';
import { portLabels } from '../../utils/ports';
import {
  formatHealthLog,
  getContainerStatus,
  getHealthDisplay,
  getServiceStateInfo,
  isRunning,
} from '../../utils/statusHelpers';
import { QuickActions, type QuickOperations } from '../QuickActions';
import { KeyValueCard, Rows, Section, Tag } from '../../../../shared/components/Details';

interface ServiceDetailPanelProps {
  service: ComposeService;
  operations?: QuickOperations;
  canViewLogs: boolean;
  imageUpdates?: ImageUpdate[];
}

const code = cn('rounded px-2 py-1 font-mono text-xs', theme.surface.code, theme.text.standard);
const dateOf = (value?: string) => value && new Date(value).toLocaleString();
const bytesOf = (value?: number) => (value ? formatBytes(value) : undefined);

export function ServiceDetailPanel({
  service,
  operations,
  canViewLogs,
  imageUpdates,
}: ServiceDetailPanelProps) {
  const [logsExpanded, setLogsExpanded] = useState(true);
  const { setContainer, pane } = useResizablePane({
    storageKey: 'berth-service-logs-height',
    initial: 300,
    min: 150,
    share: 0.7,
    side: 'offsetHeight',
  });
  const containers = service.containers ?? [];
  const { label, bg, color } = getServiceStateInfo(service);
  const Chevron = logsExpanded ? ChevronDownIcon : ChevronRightIcon;

  return (
    <div ref={setContainer} className="flex h-full flex-col overflow-hidden">
      <div
        className={cn(
          'flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 border-b border-zinc-200 px-4 py-4 dark:border-zinc-800 sm:px-6',
          theme.surface.muted
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={cn('text-lg font-bold', theme.text.strong)}>{service.name}</h2>
            <span className={cn('rounded px-1.5 py-0.5 text-xs', bg, color)}>{label}</span>
            <UpdateAvailableBadge count={serviceUpdateCount(imageUpdates, service)} />
          </div>
          <p className={cn('break-all font-mono text-sm', theme.text.subtle)}>{service.image}</p>
        </div>
        <span className={cn('text-sm font-medium', theme.text.muted)}>
          {containers.filter(isRunning).length}/{containers.length} running
        </span>
        {operations && <QuickActions target={service} operations={operations} heading="Service" />}
      </div>

      <div className="flex-1 space-y-6 overflow-auto p-4 sm:p-6">
        {containers.map((container) => (
          <ContainerDetail key={container.name} container={container} />
        ))}
        {containers.length === 0 && (
          <EmptyState
            icon={ServerIcon}
            title="No containers"
            description="This service has no running or stopped containers."
          />
        )}
        <KeyValueCard title="Labels from the compose file" values={service.labels} />
      </div>

      {canViewLogs && containers.length > 0 && (
        <div
          className="flex shrink-0 flex-col"
          style={logsExpanded ? { height: pane.size } : undefined}
        >
          {logsExpanded && <ResizableDivider label="Resize the logs" edge="top" {...pane} />}
          <button
            type="button"
            aria-expanded={logsExpanded}
            onClick={() => setLogsExpanded(!logsExpanded)}
            className={cn(
              'flex min-h-11 w-full shrink-0 items-center gap-2 border-t border-zinc-200 px-4 text-sm font-medium transition-colors hover:bg-zinc-100 pointer-fine:min-h-9 dark:border-zinc-800 dark:hover:bg-zinc-800',
              theme.text.muted
            )}
          >
            <Chevron className="h-4 w-4" />
            <DocumentTextIcon className="h-4 w-4" />
            Service Logs
          </button>
          {logsExpanded && (
            <div className="min-h-0 flex-1 overflow-hidden">
              <LogViewer key={service.name} service={service.name} containers={containers} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function HealthCheck({ health }: { health: HealthStatus }) {
  const { icon: Icon, color, label } = getHealthDisplay(health);
  const streak = health.failing_streak ?? 0;
  const checks = health.log ?? [];
  return (
    <Section title="Health Check">
      <div className={cn('flex items-center gap-2 text-sm font-medium', color)}>
        <Icon className="h-4 w-4" />
        {label}
        {streak > 0 && ` (${streak} failed ${streak === 1 ? 'check' : 'checks'} in a row)`}
      </div>
      {checks.length > 0 && (
        <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
          {checks.slice(0, 10).map((check, index) => {
            const tone = theme.intent[check.exit_code === 0 ? 'success' : 'danger'];
            return (
              <div
                key={index}
                className={cn(
                  'break-all rounded p-2 font-mono text-xs',
                  tone.surface,
                  tone.textStrong
                )}
              >
                <div className="mb-1 font-medium">{formatHealthLog(check)}</div>
                <div className="truncate">{check.output}</div>
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

function ContainerDetail({ container }: { container: Container }) {
  const { icon: StatusIcon, color, bg, label } = getContainerStatus(container);
  const { health, resource_limits: limits, networks = [], mounts = [], command } = container;
  const ports = portLabels(container);
  const cores = limits?.cpu_cores;

  return (
    <section className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <StatusIcon className={cn('h-5 w-5', color)} />
        <span className={cn('break-all font-semibold', theme.text.strong)}>{container.name}</span>
        <span className={cn('rounded px-2 py-0.5 text-xs', bg, color)}>{label}</span>
        {isRunning(container) && container.started && (
          <span className={cn('ml-auto flex items-center gap-1 text-sm', theme.text.subtle)}>
            <ClockIcon className="h-4 w-4" />
            {formatUptime(container.started)}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 p-4 lg:grid-cols-2">
        <div className="space-y-4">
          {health && <HealthCheck health={health} />}
          {ports.length > 0 && (
            <Section title="Ports">
              <div className="flex flex-wrap gap-2">
                {ports.map((port) => (
                  <span key={port} className={code}>
                    {port}
                  </span>
                ))}
              </div>
            </Section>
          )}
          <Section title="Configuration">
            <Rows
              values={{
                Restart: container.restart_policy?.name,
                User: container.user,
                'Working Dir': container.working_dir,
                'CPU Limit': cores ? `${cores} ${cores === 1 ? 'core' : 'cores'}` : undefined,
                'Memory Limit': bytesOf(limits?.memory),
                'Memory Reservation': bytesOf(limits?.memory_reservation),
              }}
            />
          </Section>
          {networks.length > 0 && (
            <Section title="Networks">
              <Rows
                values={Object.fromEntries(
                  networks.map(({ name, ip_address }) => [name, ip_address || 'no address'])
                )}
              />
            </Section>
          )}
        </div>

        <div className="space-y-4">
          <Section title="Timestamps">
            <Rows
              values={{ Created: dateOf(container.created), Started: dateOf(container.started) }}
            />
          </Section>
          {mounts.length > 0 && (
            <Section title={`Mounts (${mounts.length})`}>
              <div className="max-h-48 space-y-2 overflow-y-auto">
                {mounts.map(({ type, rw, source, destination }) => (
                  <div key={destination} className="space-y-1">
                    <div className="flex gap-2">
                      <Tag>{type}</Tag>
                      <Tag>{rw ? 'read and write' : 'read-only'}</Tag>
                    </div>
                    <div className={cn('break-all font-mono text-xs', theme.text.subtle)}>
                      {`${source} → ${destination}`}
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}
          {command && command.length > 0 && (
            <Section title="Command">
              <div className={cn('break-all', code)}>{command.join(' ')}</div>
            </Section>
          )}
        </div>
      </div>
    </section>
  );
}
