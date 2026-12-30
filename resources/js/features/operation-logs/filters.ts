import type { GetApiV1OperationLogsStatus } from '../../api/generated/models';

export const COMMANDS = ['up', 'start', 'stop', 'restart', 'down', 'pull'] as const;
export const STATUSES = ['success', 'failed', 'incomplete'] as const;
export const PERIODS = [1, 7] as const;

export interface OperationFilters {
  q?: string;
  status?: (typeof STATUSES)[number] & GetApiV1OperationLogsStatus;
  command?: (typeof COMMANDS)[number];
  days?: (typeof PERIODS)[number];
}

export const parseOperationFilters = (search: Record<string, unknown>): OperationFilters => ({
  q:
    typeof search.q === 'string' || typeof search.q === 'number'
      ? String(search.q) || undefined
      : undefined,
  status: STATUSES.find((status) => status === search.status),
  command: COMMANDS.find((command) => command === search.command),
  days: PERIODS.find((days) => days === search.days),
});
