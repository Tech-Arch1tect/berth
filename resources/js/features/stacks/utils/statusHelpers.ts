import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import type { Container, ComposeService, HealthLog } from '../../../api/generated/models';
import type { ComponentType, SVGProps } from 'react';
import {
  CheckCircleIcon,
  XCircleIcon,
  StopIcon,
  PauseCircleIcon,
  ExclamationTriangleIcon,
  ClockIcon,
  ArrowPathIcon,
} from '@heroicons/react/24/solid';

const STOPPED_EXIT_CODES = [0, 137, 143];

type ExitCodeStatus = 'stopped' | 'error' | 'unknown';

const getExitCodeStatus = (exitCode: number | null | undefined): ExitCodeStatus => {
  if (exitCode === undefined || exitCode === null) return 'unknown';
  if (STOPPED_EXIT_CODES.includes(exitCode)) return 'stopped';
  return 'error';
};

export type ContainerState =
  | 'running'
  | 'exited'
  | 'stopped'
  | 'created'
  | 'paused'
  | 'restarting'
  | 'removing'
  | 'dead'
  | 'not created'
  | 'unknown';

export type ContainerDisplayStatus =
  'running' | 'stopped' | 'error' | 'paused' | 'restarting' | 'not-created' | 'unknown';

export interface ContainerStatusInfo {
  status: ContainerDisplayStatus;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  color: string;
  bg: string;
  label: string;
}

export const getContainerStatus = (container: Container): ContainerStatusInfo => {
  const state = container.state?.toLowerCase() || 'unknown';

  switch (state) {
    case 'running':
      return {
        status: 'running',
        icon: CheckCircleIcon,
        color: 'text-emerald-500',
        bg: 'bg-emerald-50 dark:bg-emerald-900/20',
        label: 'Running',
      };

    case 'stopped':
    case 'exited': {
      const exitStatus = getExitCodeStatus(container.exit_code);
      if (exitStatus === 'stopped') {
        return {
          status: 'stopped',
          icon: StopIcon,
          color: 'text-zinc-500',
          bg: 'bg-zinc-50 dark:bg-zinc-800',
          label: 'Stopped',
        };
      }
      if (exitStatus === 'error') {
        return {
          status: 'error',
          icon: XCircleIcon,
          color: 'text-red-500',
          bg: 'bg-red-50 dark:bg-red-900/20',
          label: `Error (${container.exit_code})`,
        };
      }

      return {
        status: 'unknown',
        icon: ExclamationTriangleIcon,
        color: 'text-amber-500',
        bg: 'bg-amber-50 dark:bg-amber-900/20',
        label: 'Exited (unknown)',
      };
    }

    case 'paused':
      return {
        status: 'paused',
        icon: PauseCircleIcon,
        color: 'text-amber-500',
        bg: 'bg-amber-50 dark:bg-amber-900/20',
        label: 'Paused',
      };

    case 'restarting':
      return {
        status: 'restarting',
        icon: ArrowPathIcon,
        color: 'text-blue-500',
        bg: 'bg-blue-50 dark:bg-blue-900/20',
        label: 'Restarting',
      };

    case 'not created':
      return {
        status: 'not-created',
        icon: XCircleIcon,
        color: 'text-zinc-400',
        bg: 'bg-zinc-100 dark:bg-zinc-800',
        label: 'Not Created',
      };

    case 'created':
      return {
        status: 'stopped',
        icon: ClockIcon,
        color: 'text-zinc-500',
        bg: 'bg-zinc-50 dark:bg-zinc-800',
        label: 'Created',
      };

    case 'removing':
    case 'dead':
    default:
      return {
        status: 'unknown',
        icon: ExclamationTriangleIcon,
        color: 'text-zinc-400',
        bg: 'bg-zinc-50 dark:bg-zinc-800',
        label: state.charAt(0).toUpperCase() + state.slice(1),
      };
  }
};

export type ActionState =
  | 'no-containers'
  | 'all-running'
  | 'all-stopped'
  | 'all-not-created'
  | 'mixed-running'
  | 'mixed-not-created'
  | 'other';

const containerActionState = (containers: Container[]): ActionState => {
  if (containers.length === 0) {
    return 'no-containers';
  }

  const total = containers.length;
  const running = containers.filter((c) => c.state?.toLowerCase() === 'running').length;
  const stopped = containers.filter((c) =>
    ['stopped', 'exited'].includes(c.state?.toLowerCase() ?? '')
  ).length;
  const notCreated = containers.filter((c) => c.state?.toLowerCase() === 'not created').length;

  if (running === total) return 'all-running';
  if (stopped === total) return 'all-stopped';
  if (notCreated === total) return 'all-not-created';
  if (running > 0) return 'mixed-running';
  if (notCreated > 0) return 'mixed-not-created';
  return 'other';
};

export const getServiceActionState = (service: ComposeService): ActionState =>
  containerActionState(service.containers ?? []);

export const getStackActionState = (services: ComposeService[]): ActionState =>
  containerActionState(services.flatMap((service) => service.containers ?? []));

export const hasStoppedContainers = (service: ComposeService): boolean => {
  return (
    service.containers?.some((c) => ['stopped', 'exited'].includes(c.state?.toLowerCase() ?? '')) ??
    false
  );
};

export const hasCreatedContainers = (service: ComposeService): boolean => {
  return service.containers?.some((c) => c.state?.toLowerCase() !== 'not created') ?? false;
};

export const stackHasStoppedContainers = (services: ComposeService[]): boolean => {
  return services.some((service) => hasStoppedContainers(service));
};

export type ResourceStatus = 'active' | 'unused' | 'dangling';

export interface StatusBadgeInfo {
  className: string;
  label: string;
}

export const getContainerStatusBadge = (status: string): StatusBadgeInfo => {
  const statusMap: Record<string, StatusBadgeInfo> = {
    running: {
      className: cn(theme.badges.tag.base, theme.badges.tag.success),
      label: 'Running',
    },
    exited: {
      className: cn(theme.badges.tag.base, theme.badges.tag.danger),
      label: 'Exited',
    },
    created: {
      className: cn(theme.badges.tag.base, theme.badges.tag.info),
      label: 'Created',
    },
    paused: {
      className: cn(theme.badges.tag.base, theme.badges.tag.warning),
      label: 'Paused',
    },
    restarting: {
      className: cn(theme.badges.tag.base, theme.badges.tag.info),
      label: 'Restarting',
    },
    removing: {
      className: cn(theme.badges.tag.base, theme.badges.tag.warning),
      label: 'Removing',
    },
    dead: {
      className: cn(theme.badges.tag.base, theme.badges.tag.neutral),
      label: 'Dead',
    },
  };

  const statusInfo = statusMap[status.toLowerCase()] || {
    className: cn(theme.badges.tag.base, theme.badges.tag.neutral),
    label: status,
  };

  return statusInfo;
};

export const getResourceStatusBadge = (
  status: string,
  isUnused?: boolean,
  isDangling?: boolean
): StatusBadgeInfo => {
  if (isDangling) {
    return {
      className: cn(theme.badges.tag.base, theme.badges.tag.warning),
      label: 'Dangling',
    };
  }
  if (isUnused) {
    return {
      className: cn(theme.badges.tag.base, theme.badges.tag.danger),
      label: 'Unused',
    };
  }
  return {
    className: cn(theme.badges.tag.base, theme.badges.tag.success),
    label: 'Active',
  };
};

export interface ContainerHealthInfo {
  status: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  color: string;
  bg: string;
  label: string;
  reason: string;
}

export interface ServiceStateInfo {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  color: string;
  bg: string;
  label: string;
  reason: string;
  ready: boolean;
  problem: boolean;
}

export const getContainerHealthStatus = (container: Container): ContainerHealthInfo => {
  const health = container.health;

  if (!health || !health.status) {
    return {
      status: 'none',
      icon: CheckCircleIcon,
      color: 'text-zinc-400',
      bg: 'bg-zinc-50 dark:bg-zinc-800',
      label: 'No Health Check',
      reason: 'Container has no health check configured',
    };
  }

  switch (health.status.toLowerCase()) {
    case 'healthy':
      return {
        status: 'healthy',
        icon: CheckCircleIcon,
        color: 'text-emerald-500',
        bg: 'bg-emerald-50 dark:bg-emerald-900/20',
        label: 'Healthy',
        reason: 'Health check passing',
      };

    case 'unhealthy':
      return {
        status: 'unhealthy',
        icon: XCircleIcon,
        color: 'text-red-500',
        bg: 'bg-red-50 dark:bg-red-900/20',
        label: 'Unhealthy',
        reason:
          health.failing_streak && health.failing_streak > 0
            ? `Health check failing (${health.failing_streak} consecutive failures)`
            : 'Health check failing',
      };

    case 'starting':
      return {
        status: 'starting',
        icon: ClockIcon,
        color: 'text-amber-500',
        bg: 'bg-amber-50 dark:bg-amber-900/20',
        label: 'Starting',
        reason: 'Health check initializing (grace period)',
      };

    default:
      return {
        status: 'none',
        icon: CheckCircleIcon,
        color: 'text-zinc-400',
        bg: 'bg-zinc-50 dark:bg-zinc-800',
        label: health.status,
        reason: `Health status: ${health.status}`,
      };
  }
};

type ServiceSeverity = 'ok' | 'waiting' | 'bad' | 'idle';

const serviceSeverityStyles: Record<ServiceSeverity, { color: string; bg: string }> = {
  ok: { color: 'text-emerald-500', bg: 'bg-emerald-100 dark:bg-emerald-900/30' },
  waiting: { color: 'text-amber-500', bg: 'bg-amber-100 dark:bg-amber-900/30' },
  bad: { color: 'text-red-500', bg: 'bg-red-100 dark:bg-red-900/30' },
  idle: { color: 'text-zinc-500', bg: 'bg-zinc-100 dark:bg-zinc-800' },
};

interface ServiceStateDisplay {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  severity: ServiceSeverity;
  label: string;
}

const serviceStateDisplays = new Map<string, ServiceStateDisplay>([
  ['running', { icon: CheckCircleIcon, severity: 'ok', label: 'Running' }],
  ['completed', { icon: CheckCircleIcon, severity: 'ok', label: 'Completed' }],
  ['starting', { icon: ClockIcon, severity: 'waiting', label: 'Starting' }],
  ['unhealthy', { icon: XCircleIcon, severity: 'bad', label: 'Unhealthy' }],
  ['partial', { icon: ExclamationTriangleIcon, severity: 'bad', label: 'Partial' }],
  ['failed', { icon: XCircleIcon, severity: 'bad', label: 'Failed' }],
  ['stopped', { icon: StopIcon, severity: 'idle', label: 'Stopped' }],
  ['missing', { icon: XCircleIcon, severity: 'idle', label: 'Not Created' }],
]);

const unknownServiceState: ServiceStateDisplay = {
  icon: ExclamationTriangleIcon,
  severity: 'bad',
  label: 'Unknown',
};

const serviceStateReason = (service: ComposeService): string => {
  const containers = service.containers ?? [];
  switch (service.state) {
    case 'running':
      return 'Every container is running';
    case 'completed':
      return 'Finished successfully';
    case 'starting':
      return service.one_shot
        ? 'Still running'
        : 'Waiting for containers to start or pass their health check';
    case 'unhealthy':
      return 'Failing its health check';
    case 'partial': {
      const running = containers.filter((c) => c.state?.toLowerCase() === 'running').length;
      return `${running} of ${containers.length} containers running`;
    }
    case 'failed': {
      const exitCode = containers.find((c) => c.exit_code != null && c.exit_code !== 0)?.exit_code;
      return exitCode != null ? `Exited with code ${exitCode}` : 'Did not complete';
    }
    case 'stopped':
      return 'No container is running';
    case 'missing':
      return 'Service has no containers';
    default:
      return service.state ? `Unknown state ${service.state}` : 'State not reported';
  }
};

export const getServiceStateInfo = (service: ComposeService): ServiceStateInfo => {
  const display = serviceStateDisplays.get(service.state) ?? unknownServiceState;
  return {
    icon: display.icon,
    ...serviceSeverityStyles[display.severity],
    label: display.label,
    reason: serviceStateReason(service),
    ready: display.severity === 'ok',
    problem: display.severity === 'bad' || (display.severity === 'idle' && !service.optional),
  };
};

export const countReadyServices = (services: ComposeService[]) => {
  const required = services.filter((s) => !s.optional);
  return {
    ready: required.filter((s) => getServiceStateInfo(s).ready).length,
    required: required.length,
  };
};

export type StackTone = 'success' | 'warning' | 'danger';

export const getStackStatusInfo = (status: string): { tone: StackTone; label: string } => {
  switch (status) {
    case 'healthy':
      return { tone: 'success', label: 'Healthy' };
    case 'starting':
      return { tone: 'warning', label: 'Starting' };
    case 'down':
      return { tone: 'danger', label: 'Down' };
    default:
      return { tone: 'danger', label: 'Unhealthy' };
  }
};

export type StackHealth = 'healthy' | 'starting' | 'unhealthy';
export type StackHealthFilter = 'all' | StackHealth;

const stackHealthByTone: Record<StackTone, StackHealth> = {
  success: 'healthy',
  warning: 'starting',
  danger: 'unhealthy',
};

const stackHealthRank: Record<StackHealth, number> = { healthy: 0, starting: 1, unhealthy: 2 };

export const getStackHealth = (status: string): StackHealth =>
  stackHealthByTone[getStackStatusInfo(status).tone];

export const compareStackHealth = (a: string, b: string): number =>
  stackHealthRank[getStackHealth(a)] - stackHealthRank[getStackHealth(b)];

export const countStackHealth = (stacks: { status: string }[]): Record<StackHealth, number> => {
  const counts: Record<StackHealth, number> = { healthy: 0, starting: 0, unhealthy: 0 };
  for (const stack of stacks) {
    counts[getStackHealth(stack.status)]++;
  }
  return counts;
};

export const formatHealthLog = (log: HealthLog): string => {
  const start = new Date(log.start);
  const end = log.end ? new Date(log.end) : null;

  const duration = end ? Math.round((end.getTime() - start.getTime()) / 1000) : null;

  let result = `[${start.toLocaleTimeString()}] Exit ${log.exit_code}`;

  if (duration !== null) {
    result += ` (${duration}s)`;
  }

  return result;
};
