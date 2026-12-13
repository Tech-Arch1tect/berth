import type {
  JobInfo,
  JobRequest,
  JobStepInfo,
  StepRequest,
  TargetRequest,
} from '../../api/generated/models';
import {
  PERM_BACKUPS_MANAGE,
  PERM_SCHEDULES_MANAGE,
  PERM_STACKS_MANAGE,
  PERM_STACKS_READ,
} from '../../shared/constants/permissions';
import {
  draftFromOperation,
  draftHasInvalidValue,
  emptyOperationDraft,
  operationFromDraft,
  type ComposeCommand,
  type OperationDraft,
} from '../operations/utils/operationOptions';

const STACK_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const SERVICE_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const SHELL_SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/;

export const SCHEDULED_EXCLUDED_FLAGS = ['--volumes'];

export type StepType = 'pull' | 'up' | 'compose' | 'backup' | 'command' | 'wait_healthy';

export type NotifyOn = 'failures' | 'every_run';

export const STEP_LABELS: Record<StepType, string> = {
  pull: 'Pull images',
  up: 'Recreate containers (up)',
  compose: 'Docker Compose operation',
  backup: 'Back up the stack',
  command: 'Run a command',
  wait_healthy: 'Wait until healthy',
};

export interface StepForm {
  key: number;
  type: StepType;
  operation: OperationDraft;
  service: string;
  services: string[];
  arguments: string[];
  timeoutSeconds: string;
  settleSeconds: string;
  runAfterFailure: boolean;
}

export interface TargetForm {
  key: number;
  serverId: number;
  stackName: string;
  continueOnFailure: boolean;
  steps: StepForm[];
}

export interface ScheduleForm {
  name: string;
  targets: TargetForm[];
  cronExpression: string;
  timezone: string;
  windowEnd: string;
  notifyOn: NotifyOn;
  destinationIds: number[];
}

let nextKey = 1;

export function newStep(type: StepType): StepForm {
  return {
    key: nextKey++,
    type,
    operation: emptyOperationDraft(),
    service: '',
    services: [],
    arguments: type === 'command' ? [''] : [],
    timeoutSeconds: type === 'command' ? '300' : type === 'wait_healthy' ? '180' : '',
    settleSeconds: type === 'wait_healthy' ? '10' : '',
    runAfterFailure: false,
  };
}

export function copySteps(steps: StepForm[]): StepForm[] {
  return steps.map((step) => ({
    ...step,
    key: nextKey++,
    operation: structuredClone(step.operation),
    services: [...step.services],
    arguments: [...step.arguments],
  }));
}

export function newTarget(serverId: number, stackName: string, steps?: StepForm[]): TargetForm {
  return {
    key: nextKey++,
    serverId,
    stackName,
    continueOnFailure: false,
    steps: steps ? copySteps(steps) : [newStep('pull'), newStep('up'), newStep('wait_healthy')],
  };
}

export function emptyScheduleForm(timezone: string): ScheduleForm {
  return {
    name: '',
    targets: [],
    cronExpression: '0 3 * * 0',
    timezone,
    windowEnd: '',
    notifyOn: 'failures',
    destinationIds: [],
  };
}

function stepFromJob(step: JobStepInfo): StepForm {
  const type = step.type as StepType;
  return {
    ...newStep(type),
    operation:
      type === 'compose'
        ? draftFromOperation(step.operation as ComposeCommand, step.arguments, step.services)
        : emptyOperationDraft(),
    service: type === 'command' ? (step.services[0] ?? '') : '',
    services: type === 'wait_healthy' ? step.services : [],
    arguments: type === 'command' ? step.arguments : [],
    timeoutSeconds: step.timeout_seconds ? String(step.timeout_seconds) : '',
    settleSeconds: type === 'wait_healthy' ? String(step.settle_seconds) : '',
    runAfterFailure: step.run_after_failure,
  };
}

export function formFromJob(job: JobInfo): ScheduleForm {
  return {
    name: job.name,
    targets: job.targets
      .filter((target) => !target.server_deleted)
      .map((target) => ({
        key: nextKey++,
        serverId: target.server_id,
        stackName: target.stack_name,
        continueOnFailure: target.continue_on_failure,
        steps: target.steps.map(stepFromJob),
      })),
    cronExpression: job.cron_expression,
    timezone: job.timezone,
    windowEnd: job.window_end,
    notifyOn: job.notify_on === 'every_run' ? 'every_run' : 'failures',
    destinationIds: job.destinations.map((destination) => destination.id),
  };
}

function stepRequest(step: StepForm): StepRequest {
  const request: StepRequest = { type: step.type, run_after_failure: step.runAfterFailure };
  if (step.type === 'compose') {
    const operation = operationFromDraft(step.operation);
    request.operation = operation.command;
    if (operation.options.length > 0) request.arguments = operation.options;
    if (operation.services.length > 0) request.services = operation.services;
  }
  if (step.type === 'command') {
    request.services = [step.service.trim()];
    request.arguments = step.arguments;
  }
  if (step.type === 'wait_healthy' && step.services.length > 0) request.services = step.services;
  if (step.type === 'command' || step.type === 'wait_healthy') {
    request.timeout_seconds = Number(step.timeoutSeconds);
  }
  if (step.type === 'wait_healthy') request.settle_seconds = Number(step.settleSeconds);
  return request;
}

function targetRequest(target: TargetForm): TargetRequest {
  return {
    server_id: target.serverId,
    stack_name: target.stackName.trim(),
    continue_on_failure: target.continueOnFailure,
    steps: target.steps.map(stepRequest),
  };
}

export function requestFromForm(form: ScheduleForm): JobRequest {
  return {
    name: form.name.trim(),
    targets: form.targets.map(targetRequest),
    cron_expression: form.cronExpression.trim(),
    timezone: form.timezone,
    window_end: form.windowEnd,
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
  if (step.type === 'compose' && draftHasInvalidValue(step.operation)) {
    return 'Correct the option values marked above';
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

function targetProblem(target: TargetForm): string | null {
  if (!target.serverId) return 'Choose a server';
  if (!isValidStackName(target.stackName.trim())) {
    return 'Enter a stack name of letters, numbers, dots, dashes and underscores';
  }
  if (target.steps.length === 0) return 'Add at least one step';
  return null;
}

export function validateScheduleForm(form: ScheduleForm): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = form.name.trim();
  if (name === '') errors.name = 'Name is required';
  else if (name.length > 100) errors.name = 'Name must be at most 100 characters';
  if (form.targets.length === 0) errors.targets = 'Add at least one target';
  if (form.windowEnd !== '' && !CLOCK_TIME.test(form.windowEnd)) {
    errors.windowEnd = 'Use a time in HH:MM format';
  }
  for (const target of form.targets) {
    const problem = targetProblem(target);
    if (problem) errors[`target-${target.key}`] = problem;
    for (const step of target.steps) {
      const stepError = stepProblem(step);
      if (stepError) errors[`step-${step.key}`] = stepError;
    }
  }
  return errors;
}

export function permissionsForSteps(steps: StepForm[]): string[] {
  const required = [PERM_SCHEDULES_MANAGE, PERM_STACKS_READ];
  for (const step of steps) {
    if (step.type === 'wait_healthy') continue;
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

export function stepTitle(
  step: Pick<JobStepInfo, 'type' | 'operation' | 'services' | 'arguments'>
) {
  if (step.type === 'command') return `In ${step.services[0]}: ${commandLine(step.arguments)}`;
  if (step.type === 'compose') {
    return ['docker compose', step.operation, ...step.arguments, ...step.services].join(' ');
  }
  if (step.type === 'wait_healthy' && step.services.length > 0) {
    return `${STEP_LABELS.wait_healthy}: ${step.services.join(', ')}`;
  }
  return STEP_LABELS[step.type as StepType] ?? step.type;
}
