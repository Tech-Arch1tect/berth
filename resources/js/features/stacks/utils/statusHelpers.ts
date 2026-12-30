import type { ComponentType, SVGProps } from 'react';
import {
  ArrowPathIcon,
  CheckCircleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  PauseCircleIcon,
  StopIcon,
  XCircleIcon,
} from '@heroicons/react/24/solid';
import type {
  ComposeService,
  Container,
  HealthLog,
  HealthStatus,
} from '../../../api/generated/models';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;
type Severity = 'ok' | 'waiting' | 'bad' | 'idle';
type StateEntry = [icon: Icon, severity: Severity, label: string];

export interface StateDisplay {
  icon: Icon;
  color: string;
  bg: string;
  label: string;
}

const severityStyles: Record<Severity, { color: string; bg: string }> = {
  ok: { color: 'text-emerald-500', bg: 'bg-emerald-100 dark:bg-emerald-900/30' },
  waiting: { color: 'text-amber-500', bg: 'bg-amber-100 dark:bg-amber-900/30' },
  bad: { color: 'text-red-500', bg: 'bg-red-100 dark:bg-red-900/30' },
  idle: { color: 'text-zinc-500', bg: 'bg-zinc-100 dark:bg-zinc-800' },
};

const displayOf = ([icon, severity, label]: StateEntry): StateDisplay => ({
  icon,
  ...severityStyles[severity],
  label,
});

const STOPPED_EXIT_CODES = [0, 137, 143];

const containerStates = new Map<string, StateEntry>([
  ['running', [CheckCircleIcon, 'ok', 'Running']],
  ['paused', [PauseCircleIcon, 'waiting', 'Paused']],
  ['restarting', [ArrowPathIcon, 'waiting', 'Restarting']],
  ['created', [ClockIcon, 'idle', 'Created']],
  ['not created', [XCircleIcon, 'idle', 'Not Created']],
]);

const exitedState = (exitCode: number | null | undefined): StateEntry => {
  if (exitCode == null) return [ExclamationTriangleIcon, 'waiting', 'Exited (unknown)'];
  return STOPPED_EXIT_CODES.includes(exitCode)
    ? [StopIcon, 'idle', 'Stopped']
    : [XCircleIcon, 'bad', `Error (${exitCode})`];
};

const stateOf = (container: Container) => container.state?.toLowerCase() || 'unknown';

export const getContainerStatus = (container: Container): StateDisplay => {
  const state = stateOf(container);
  if (state === 'exited' || state === 'stopped') return displayOf(exitedState(container.exit_code));
  if (state === 'created' && container.exit_code) {
    return displayOf([XCircleIcon, 'bad', `Could not start (${container.exit_code})`]);
  }
  return displayOf(
    containerStates.get(state) ?? [
      ExclamationTriangleIcon,
      'idle',
      state.charAt(0).toUpperCase() + state.slice(1),
    ]
  );
};

export const isRunning = (container: Container) => stateOf(container) === 'running';

export const containerActivity = (containers: Container[]) => {
  const anyIn = (...states: string[]) =>
    containers.some((container) => states.includes(stateOf(container)));
  return {
    active: anyIn('running', 'restarting', 'paused'),
    stopped: anyIn('exited', 'stopped', 'created'),
    exists: containers.some((container) => stateOf(container) !== 'not created'),
  };
};

const healthStates = new Map<string, StateEntry>([
  ['healthy', [CheckCircleIcon, 'ok', 'Healthy']],
  ['unhealthy', [XCircleIcon, 'bad', 'Unhealthy']],
  ['starting', [ClockIcon, 'waiting', 'Starting']],
]);

export const getHealthDisplay = ({ status }: HealthStatus): StateDisplay =>
  displayOf(healthStates.get(status.toLowerCase()) ?? [CheckCircleIcon, 'idle', status]);

const serviceStates = new Map<string, StateEntry>([
  ['running', [CheckCircleIcon, 'ok', 'Running']],
  ['completed', [CheckCircleIcon, 'ok', 'Completed']],
  ['starting', [ClockIcon, 'waiting', 'Starting']],
  ['unhealthy', [XCircleIcon, 'bad', 'Unhealthy']],
  ['partial', [ExclamationTriangleIcon, 'bad', 'Partial']],
  ['failed', [XCircleIcon, 'bad', 'Failed']],
  ['stopped', [StopIcon, 'idle', 'Stopped']],
  ['missing', [XCircleIcon, 'idle', 'Not Created']],
]);

const unknownServiceState: StateEntry = [ExclamationTriangleIcon, 'bad', 'Unknown'];

const crashLoopOf = ({ containers }: ComposeService) =>
  (containers ?? []).find(
    (container) => stateOf(container) === 'restarting' && (container.restart_count ?? 0) > 0
  );

const serviceStateReason = (service: ComposeService): string => {
  const containers = service.containers ?? [];
  const crashLoop = crashLoopOf(service);
  if (crashLoop) return `Keeps restarting, last exit code ${crashLoop.exit_code ?? 'unknown'}`;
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
    case 'partial':
      return `${containers.filter(isRunning).length} of ${containers.length} containers running`;
    case 'failed': {
      const failed = containers.find(({ exit_code }) => exit_code);
      if (!failed) return 'Did not complete';
      return stateOf(failed) === 'created'
        ? `Could not start (code ${failed.exit_code})`
        : `Exited with code ${failed.exit_code}`;
    }
    case 'stopped': {
      const code = containers.find(({ exit_code }) => exit_code != null)?.exit_code;
      return code == null ? 'No container is running' : `Stopped with code ${code}`;
    }
    case 'missing':
      return 'Service has no containers';
    default:
      return service.state ? `Unknown state ${service.state}` : 'State not reported';
  }
};

export const getServiceStateInfo = (service: ComposeService) => {
  const entry: StateEntry = crashLoopOf(service)
    ? [ArrowPathIcon, 'bad', 'Restarting']
    : (serviceStates.get(service.state) ?? unknownServiceState);
  const severity = entry[1];
  return {
    ...displayOf(entry),
    reason: serviceStateReason(service),
    ready: severity === 'ok',
    problem: severity === 'bad' || (severity === 'idle' && !service.optional),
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

export const formatHealthLog = ({ start, end, exit_code }: HealthLog): string => {
  const started = new Date(start);
  const result = `[${started.toLocaleTimeString()}] Exit ${exit_code}`;
  if (!end) return result;
  return `${result} (${Math.round((new Date(end).getTime() - started.getTime()) / 1000)}s)`;
};
