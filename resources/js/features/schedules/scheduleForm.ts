import type { JobInfo, JobRequest, StepRequest } from '../../api/generated/models';
import {
  PERM_BACKUPS_MANAGE,
  PERM_SCHEDULES_MANAGE,
  PERM_STACKS_MANAGE,
  PERM_STACKS_READ,
} from '../../shared/constants/permissions';

const STACK_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const SERVICE_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const SHELL_SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/;

export type StepType = 'pull' | 'up' | 'backup' | 'command' | 'wait_healthy';

export type NotifyOn = 'failures' | 'every_run';

export const STEP_LABELS: Record<StepType, string> = {
  pull: 'Pull images',
  up: 'Recreate containers (up)',
  backup: 'Back up the stack',
  command: 'Run a command',
  wait_healthy: 'Wait until healthy',
};

export interface StepForm {
  key: number;
  type: StepType;
  service: string;
  arguments: string[];
  timeoutSeconds: string;
  settleSeconds: string;
  runAfterFailure: boolean;
  onlySomeServers: boolean;
  serverIds: number[];
}

export interface ScheduleForm {
  name: string;
  stackName: string;
  serverIds: number[];
  cronExpression: string;
  timezone: string;
  windowEnd: string;
  steps: StepForm[];
  notifyOn: NotifyOn;
  destinationIds: number[];
}

let nextStepKey = 1;

export function newStep(type: StepType): StepForm {
  return {
    key: nextStepKey++,
    type,
    service: '',
    arguments: type === 'command' ? [''] : [],
    timeoutSeconds: type === 'command' ? '300' : type === 'wait_healthy' ? '180' : '',
    settleSeconds: type === 'wait_healthy' ? '10' : '',
    runAfterFailure: false,
    onlySomeServers: false,
    serverIds: [],
  };
}

export function emptyScheduleForm(timezone: string): ScheduleForm {
  return {
    name: '',
    stackName: '',
    serverIds: [],
    cronExpression: '0 3 * * 0',
    timezone,
    windowEnd: '',
    steps: [newStep('pull'), newStep('up'), newStep('wait_healthy')],
    notifyOn: 'failures',
    destinationIds: [],
  };
}

export function formFromJob(job: JobInfo): ScheduleForm {
  const serverIds = job.servers
    .filter((server) => !server.deleted)
    .map((server) => server.server_id);
  return {
    name: job.name,
    stackName: job.stack_name,
    serverIds,
    cronExpression: job.cron_expression,
    timezone: job.timezone,
    windowEnd: job.window_end,
    steps: job.steps.map((step) => ({
      ...newStep(step.type as StepType),
      service: step.service,
      arguments: step.arguments,
      timeoutSeconds: step.timeout_seconds ? String(step.timeout_seconds) : '',
      settleSeconds: step.type === 'wait_healthy' ? String(step.settle_seconds) : '',
      runAfterFailure: step.run_after_failure,
      onlySomeServers: step.server_ids.length > 0,
      serverIds: step.server_ids.filter((id) => serverIds.includes(id)),
    })),
    notifyOn: job.notify_on === 'every_run' ? 'every_run' : 'failures',
    destinationIds: job.destinations.map((destination) => destination.id),
  };
}

function stepRequest(step: StepForm): StepRequest {
  const request: StepRequest = { type: step.type, run_after_failure: step.runAfterFailure };
  if (step.type === 'command') {
    request.service = step.service.trim();
    request.arguments = step.arguments;
  }
  if (step.type === 'command' || step.type === 'wait_healthy') {
    request.timeout_seconds = Number(step.timeoutSeconds);
  }
  if (step.type === 'wait_healthy') request.settle_seconds = Number(step.settleSeconds);
  if (step.onlySomeServers) request.server_ids = step.serverIds;
  return request;
}

export function requestFromForm(form: ScheduleForm): JobRequest {
  return {
    name: form.name.trim(),
    stack_name: form.stackName.trim(),
    server_ids: form.serverIds,
    cron_expression: form.cronExpression.trim(),
    timezone: form.timezone,
    window_end: form.windowEnd,
    steps: form.steps.map(stepRequest),
    notify_on: form.notifyOn,
    destination_ids: form.destinationIds,
  };
}

export function isValidStackName(name: string): boolean {
  return name.length > 0 && name.length <= 64 && STACK_NAME.test(name) && !name.includes('..');
}

function wholeNumberBetween(value: string, min: number, max: number): boolean {
  if (!/^\d+$/.test(value)) return false;
  const parsed = Number(value);
  return parsed >= min && parsed <= max;
}

function stepProblem(step: StepForm): string | null {
  if (step.onlySomeServers && step.serverIds.length === 0) {
    return 'Choose at least one server, or let the step run on every server';
  }
  if (step.type === 'command') {
    if (!SERVICE_NAME.test(step.service.trim())) return 'Enter the service the command runs in';
    if (step.arguments.length === 0 || step.arguments[0] === '') return 'Enter the command to run';
    if (!wholeNumberBetween(step.timeoutSeconds, 1, 86400)) {
      return 'The timeout must be between 1 and 86400 seconds';
    }
  }
  if (step.type === 'wait_healthy') {
    if (!wholeNumberBetween(step.settleSeconds, 0, 600)) {
      return 'The settle time must be between 0 and 600 seconds';
    }
    if (!wholeNumberBetween(step.timeoutSeconds, 10, 3600)) {
      return 'The timeout must be between 10 and 3600 seconds';
    }
  }
  return null;
}

export function validateScheduleForm(form: ScheduleForm): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = form.name.trim();
  if (name === '') errors.name = 'Name is required';
  else if (name.length > 100) errors.name = 'Name must be at most 100 characters';
  if (!isValidStackName(form.stackName.trim())) {
    errors.stackName = 'Use letters, numbers, dots, dashes and underscores';
  }
  if (form.serverIds.length === 0) errors.servers = 'Choose at least one server';
  if (form.windowEnd !== '' && !CLOCK_TIME.test(form.windowEnd)) {
    errors.windowEnd = 'Use a time in HH:MM format';
  }
  if (form.steps.length === 0) errors.steps = 'Add at least one step';
  form.steps.forEach((step) => {
    const problem = stepProblem(step);
    if (problem) errors[`step-${step.key}`] = problem;
  });
  return errors;
}

export function permissionsForServer(steps: StepForm[], serverId: number): string[] {
  const required = [PERM_SCHEDULES_MANAGE, PERM_STACKS_READ];
  for (const step of steps) {
    if (step.type === 'wait_healthy') continue;
    if (step.onlySomeServers && !step.serverIds.includes(serverId)) continue;
    const permission = step.type === 'backup' ? PERM_BACKUPS_MANAGE : PERM_STACKS_MANAGE;
    if (!required.includes(permission)) required.push(permission);
  }
  return required;
}

export function missingSchedulePermissions(
  granted: readonly string[],
  required: readonly string[]
): string[] {
  return required.filter((permission) => !granted.includes(permission));
}

export function withoutRemovedServers(steps: StepForm[], serverIds: number[]): StepForm[] {
  return steps.map((step) => ({
    ...step,
    serverIds: step.serverIds.filter((id) => serverIds.includes(id)),
  }));
}

export function moveItem<T>(items: T[], index: number, offset: -1 | 1): T[] {
  const target = index + offset;
  if (target < 0 || target >= items.length) return items;
  const moved = [...items];
  [moved[index], moved[target]] = [moved[target], moved[index]];
  return moved;
}

export function shellQuote(argument: string): string {
  if (SHELL_SAFE.test(argument)) return argument;
  return `'${argument.split("'").join(`'\\''`)}'`;
}

export function commandLine(argumentsList: string[]): string {
  return argumentsList.map(shellQuote).join(' ');
}

export function wrapInShell(argumentsList: string[]): string[] {
  return ['sh', '-c', argumentsList.filter((argument) => argument !== '').join(' ')];
}
