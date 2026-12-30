import { useState, type ReactNode } from 'react';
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
  ContainerStats,
  HealthStatus,
  ImageUpdate,
} from '../../../../api/generated/models';
import { Banner } from '../../../../shared/components/Banner';
import { Button } from '../../../../shared/components/Button';
import { DetailPane, DetailPanel } from '../../../../shared/components/DetailPane';
import { Card, KeyValueCard, Rows, Section, Tag } from '../../../../shared/components/Details';
import { EmptyState } from '../../../../shared/components/EmptyState';
import { LoadError } from '../../../../shared/components/LoadError';
import { ResizableDivider } from '../../../../shared/components/ResizableDivider';
import { useIsDesktop } from '../../../../shared/hooks/useMediaQuery';
import { useResizablePane } from '../../../../shared/hooks/useResizablePane';
import { cn } from '../../../../shared/utils/cn';
import { formatBytes, formatRelativeTime, formatUptime } from '../../../../shared/utils/formatters';
import { theme } from '../../../../shared/theme';
import { UpdateAvailableBadge } from '../../../image-updates/components/UpdateAvailableBadge';
import { serviceUpdateCount } from '../../../image-updates/updateMatching';
import LogViewer from '../../../logs/components/LogViewer';
import type { StackPage } from '../../hooks/useStackDetailsPage';
import { portLabels } from '../../utils/ports';
import { volumeLabel } from '../../utils/volumes';
import {
  formatHealthLog,
  getContainerStatus,
  getHealthDisplay,
  getServiceStateInfo,
  isRunning,
} from '../../utils/statusHelpers';
import { QuickActions } from '../QuickActions';
import type { SidebarSelection } from '../sidebar/types';
import { UsageMetrics } from '../StackStats';
import { VariableList } from './EnvironmentPanel';

interface ServiceDetailPanelProps {
  service: ComposeService;
  stack: StackPage;
  imageUpdates?: ImageUpdate[];
  onSelect: (selection: SidebarSelection) => void;
}

const COMPOSE_LABEL = 'com.docker.compose.';
const IMAGE_VERSION = 'org.opencontainers.image.version';

const code = cn('rounded px-2 py-1 font-mono text-xs', theme.surface.code, theme.text.standard);
const dateOf = (value?: string) => value && new Date(value).toLocaleString();
const bytesOf = (value?: number) => (value ? formatBytes(value) : undefined);
const times = (count: number) => (count === 1 ? 'once' : `${count} times`);

const Folded = ({ summary, children }: { summary: string; children: ReactNode }) => (
  <details>
    <summary className={cn('cursor-pointer py-3 text-sm', theme.text.muted)}>{summary}</summary>
    {children}
  </details>
);

export function ServiceDetailPanel({
  service,
  stack,
  imageUpdates,
  onSelect,
}: ServiceDetailPanelProps) {
  const isDesktop = useIsDesktop();
  const [logsExpanded, setLogsExpanded] = useState(true);
  const [logsOpen, setLogsOpen] = useState(false);
  const { setContainer, pane } = useResizablePane({
    storageKey: 'berth-service-logs-height',
    initial: 300,
    min: 150,
    share: 0.7,
    side: 'offsetHeight',
  });
  const { permissions, stats } = stack;
  const containers = service.containers ?? [];
  const { label, bg, color, problem, reason } = getServiceStateInfo(service);
  const Chevron = logsExpanded ? ChevronDownIcon : ChevronRightIcon;
  const hasLogs = permissions.canViewLogs && containers.length > 0;
  const version = containers[0]?.labels?.[IMAGE_VERSION];
  const logs = <LogViewer key={service.name} service={service.name} containers={containers} />;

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
          {version && (
            <p className={cn('text-xs', theme.text.subtle)}>
              <span>The image says</span> <span className="font-mono">{version}</span>
            </p>
          )}
        </div>
        {containers.length > 1 && (
          <span className={cn('text-sm font-medium', theme.text.muted)}>
            {`${containers.filter(isRunning).length} of ${containers.length} running`}
          </span>
        )}
        {permissions.canManage && (
          <QuickActions target={service} operations={stack.operations} heading="Service" />
        )}
        {hasLogs && !isDesktop && (
          <Button icon={DocumentTextIcon} onClick={() => setLogsOpen(true)} className="w-full">
            Logs
          </Button>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4 sm:p-6">
        {problem && <Banner tone="danger">{reason}</Banner>}
        {containers.map((container) => (
          <ContainerDetail
            key={container.name}
            container={container}
            usage={stats.data?.containers?.find(({ name }) => name === container.name)}
            stack={stack}
            onSelect={onSelect}
          />
        ))}
        {containers.length === 0 && (
          <EmptyState
            icon={ServerIcon}
            title="No containers"
            description="This service has no running or stopped containers."
          />
        )}
        <Variables service={service.name} environment={stack.environment} />
        <Labels service={service} />
      </div>

      {hasLogs && isDesktop && (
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
          {logsExpanded && <div className="min-h-0 flex-1 overflow-hidden">{logs}</div>}
        </div>
      )}
      {hasLogs && !isDesktop && logsOpen && (
        <DetailPane onClose={() => setLogsOpen(false)}>
          <DetailPanel title={`Logs of ${service.name}`} onClose={() => setLogsOpen(false)}>
            {logs}
          </DetailPanel>
        </DetailPane>
      )}
    </div>
  );
}

function Variables({
  service,
  environment,
}: {
  service: string;
  environment: StackPage['environment'];
}) {
  const variables = environment.data?.[service]?.[0]?.variables ?? [];
  const own = variables.filter(({ source }) => source === 'compose');
  const others = variables.filter(({ source }) => source !== 'compose');
  if (environment.data && variables.length === 0) return null;
  return (
    <Card title="Environment variables">
      <LoadError what="environment variables" query={environment} />
      {!environment.data && !environment.error && (
        <p className={cn('text-sm', theme.text.subtle)}>Loading...</p>
      )}
      <VariableList variables={own} />
      {others.length > 0 && (
        <Folded summary={`${others.length}${own.length > 0 ? ' more' : ''} in the container`}>
          <VariableList variables={others} />
        </Folded>
      )}
    </Card>
  );
}

function Labels({ service }: { service: ComposeService }) {
  const own = service.labels ?? {};
  const others = Object.entries(service.containers?.[0]?.labels ?? {}).filter(
    ([name]) => !(name in own)
  );
  if (Object.keys(own).length + others.length === 0) return null;
  const folded = (origin: string, entries: [string, string][]) =>
    entries.length > 0 && (
      <Folded summary={`${entries.length} ${origin}`}>
        <KeyValueCard values={Object.fromEntries(entries)} />
      </Folded>
    );
  return (
    <Card title="Labels">
      <KeyValueCard values={own} />
      {folded(
        'in the container',
        others.filter(([name]) => !name.startsWith(COMPOSE_LABEL))
      )}
      {folded(
        'from Compose',
        others.filter(([name]) => name.startsWith(COMPOSE_LABEL))
      )}
    </Card>
  );
}

function HealthCheck({ health }: { health: HealthStatus }) {
  const { icon: Icon, color, label } = getHealthDisplay(health);
  const streak = health.failing_streak ?? 0;
  const checks = [...(health.log ?? [])].reverse();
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

function ContainerDetail({
  container,
  usage,
  stack: { networks, volumes },
  onSelect,
}: {
  container: Container;
  usage?: ContainerStats;
  stack: StackPage;
  onSelect: (selection: SidebarSelection) => void;
}) {
  const { icon: StatusIcon, color, bg, label } = getContainerStatus(container);
  const { health, resource_limits: limits, command, finished, restart_count: restarts } = container;
  const ports = portLabels(container);
  const cores = limits?.cpu_cores;
  const running = isRunning(container);
  const project = container.labels?.[`${COMPOSE_LABEL}project`];

  const link = (text: string, selection: SidebarSelection) => (
    <button
      type="button"
      onClick={() => onSelect(selection)}
      className={cn('min-h-[44px] text-left hover:underline pointer-fine:min-h-0', theme.text.info)}
    >
      {text}
    </button>
  );
  const volumeAt = (destination: string) =>
    volumes.data?.find(({ used_by: users }) =>
      users?.some(
        ({ container_name, mounts }) =>
          container_name === container.name && mounts?.some(({ target }) => target === destination)
      )
    )?.name;
  const networkFor = (name: string) =>
    networks.data?.find((network) => [network.name, `${project}_${network.name}`].includes(name))
      ?.name;

  const settings = {
    User: container.user,
    'Working directory': container.working_dir,
    Command: command?.join(' '),
    Created: dateOf(container.created),
  };

  return (
    <section className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <StatusIcon className={cn('h-5 w-5', color)} />
        <span className={cn('break-all font-semibold', theme.text.strong)}>{container.name}</span>
        <span className={cn('rounded px-2 py-0.5 text-xs', bg, color)}>{label}</span>
        {running && container.started && (
          <span className={cn('ml-auto flex items-center gap-1 text-sm', theme.text.subtle)}>
            <ClockIcon className="h-4 w-4" />
            {formatUptime(container.started)}
          </span>
        )}
      </div>

      <div className="space-y-6 p-4">
        {running && usage && <UsageMetrics container={usage} />}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-6">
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
            <Section title="Running">
              <Rows
                values={{
                  Started: dateOf(container.started),
                  'Last ended':
                    finished &&
                    `${formatRelativeTime(finished)}${running || container.exit_code == null ? '' : `, with code ${container.exit_code}`}`,
                  Restarted: restarts ? times(restarts) : undefined,
                  'Restart policy': container.restart_policy?.name,
                  'CPU limit': cores ? `${cores} ${cores === 1 ? 'core' : 'cores'}` : undefined,
                  'Memory limit': bytesOf(limits?.memory),
                  'Memory reservation': bytesOf(limits?.memory_reservation),
                }}
              />
            </Section>
          </div>

          <div className="space-y-6">
            {!!container.mounts?.length && (
              <Section title="Storage">
                <ul className="space-y-3">
                  {container.mounts.map(({ type, rw, source, destination }) => {
                    const volume = type === 'volume' ? volumeAt(destination) : undefined;
                    return (
                      <li key={destination} className="text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="break-all">
                            {volume
                              ? link(volumeLabel(volume), { type: 'volume', volumeName: volume })
                              : source}
                          </span>
                          {type !== 'volume' && <Tag>{type}</Tag>}
                          {!rw && <Tag>read-only</Tag>}
                        </div>
                        <p className={cn('break-all font-mono text-xs', theme.text.subtle)}>
                          {`at ${destination}`}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </Section>
            )}
            {!!container.networks?.length && (
              <Section title="Networks">
                <ul className="space-y-3">
                  {container.networks.map(({ name, ip_address: address, aliases = [] }) => {
                    const network = networkFor(name);
                    return (
                      <li key={name} className="text-sm">
                        {network ? link(name, { type: 'network', networkName: network }) : name}
                        <p className={cn('break-all font-mono text-xs', theme.text.subtle)}>
                          {[
                            address || 'no address',
                            aliases.length > 0 && `reachable as ${aliases.join(', ')}`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </Section>
            )}
          </div>
        </div>

        {Object.values(settings).some(Boolean) && (
          <Folded summary="More settings">
            <Rows values={settings} />
          </Folded>
        )}
      </div>
    </section>
  );
}
