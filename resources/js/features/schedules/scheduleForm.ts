import type { JobInfo, JobRequest } from '../../api/generated/models';
import {
  PERM_SCHEDULES_MANAGE,
  PERM_STACKS_MANAGE,
  PERM_STACKS_READ,
} from '../../shared/constants/permissions';

export const SCHEDULE_PERMISSIONS = [PERM_STACKS_READ, PERM_STACKS_MANAGE, PERM_SCHEDULES_MANAGE];

const STACK_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface ScheduleForm {
  name: string;
  stackName: string;
  serverIds: number[];
  cronExpression: string;
  timezone: string;
  windowEnd: string;
  settleSeconds: string;
  timeoutSeconds: string;
}

export function emptyScheduleForm(timezone: string): ScheduleForm {
  return {
    name: '',
    stackName: '',
    serverIds: [],
    cronExpression: '0 3 * * 0',
    timezone,
    windowEnd: '',
    settleSeconds: '10',
    timeoutSeconds: '180',
  };
}

export function formFromJob(job: JobInfo): ScheduleForm {
  return {
    name: job.name,
    stackName: job.stack_name,
    serverIds: job.servers.map((server) => server.server_id),
    cronExpression: job.cron_expression,
    timezone: job.timezone,
    windowEnd: job.window_end,
    settleSeconds: String(job.settle_seconds),
    timeoutSeconds: String(job.timeout_seconds),
  };
}

export function requestFromForm(form: ScheduleForm): JobRequest {
  return {
    name: form.name.trim(),
    stack_name: form.stackName.trim(),
    server_ids: form.serverIds,
    cron_expression: form.cronExpression.trim(),
    timezone: form.timezone,
    window_end: form.windowEnd,
    settle_seconds: Number(form.settleSeconds),
    timeout_seconds: Number(form.timeoutSeconds),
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
  if (!wholeNumberBetween(form.settleSeconds, 0, 600)) {
    errors.settleSeconds = 'Between 0 and 600 seconds';
  }
  if (!wholeNumberBetween(form.timeoutSeconds, 10, 3600)) {
    errors.timeoutSeconds = 'Between 10 and 3600 seconds';
  }
  return errors;
}

export function missingSchedulePermissions(granted: readonly string[]): string[] {
  return SCHEDULE_PERMISSIONS.filter((permission) => !granted.includes(permission));
}

export function moveServer(serverIds: number[], index: number, offset: -1 | 1): number[] {
  const target = index + offset;
  if (target < 0 || target >= serverIds.length) return serverIds;
  const moved = [...serverIds];
  [moved[index], moved[target]] = [moved[target], moved[index]];
  return moved;
}
