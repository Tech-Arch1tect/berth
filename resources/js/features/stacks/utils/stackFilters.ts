import type { Stack } from '../../../api/generated/models';
import type { StackSort } from '../../../shared/utils/storage';
import { compareStackHealth, getStackHealth, type StackHealth } from './statusHelpers';

export interface StackFilters {
  q?: string;
  health?: StackHealth;
  server?: number;
  exclude?: string[];
}

export interface StackListPlace {
  scope: 'all' | 'one';
  filters: StackFilters;
}

declare module '@tanstack/react-router' {
  interface HistoryState {
    stackList?: StackListPlace;
  }
}

const HEALTHS: StackHealth[] = ['healthy', 'starting', 'unhealthy'];

export const parseStackFilters = (search: Record<string, unknown>): StackFilters => {
  const { q, health, server, exclude } = search;
  const words = Array.isArray(exclude) ? exclude.filter((word) => typeof word === 'string') : [];
  return {
    q: typeof q === 'string' || typeof q === 'number' ? String(q) || undefined : undefined,
    health: HEALTHS.find((known) => known === health),
    server: typeof server === 'number' ? server : undefined,
    exclude: words.length > 0 ? words : undefined,
  };
};

export const countFilters = ({ q, health, server, exclude = [] }: StackFilters) =>
  [q, health, server].filter((value) => value !== undefined).length + exclude.length;

const matches = (stack: Stack, text: string) =>
  [stack.name, stack.server_name, stack.compose_file, stack.path].some((value) =>
    value.toLowerCase().includes(text.toLowerCase())
  );

const SORTS: Record<StackSort, (a: Stack, b: Stack) => number> = {
  'name-asc': (a, b) => a.name.localeCompare(b.name),
  'name-desc': (a, b) => b.name.localeCompare(a.name),
  'health-asc': (a, b) => compareStackHealth(a.status, b.status),
  'health-desc': (a, b) => compareStackHealth(b.status, a.status),
  'containers-asc': (a, b) => a.running_containers - b.running_containers,
  'containers-desc': (a, b) => b.running_containers - a.running_containers,
};

export const filterStacks = (
  stacks: Stack[],
  { q = '', health, server, exclude = [] }: StackFilters,
  sort: StackSort
) =>
  stacks
    .filter(
      (stack) =>
        matches(stack, q) &&
        (!health || getStackHealth(stack.status) === health) &&
        (!server || stack.server_id === server) &&
        !exclude.some((word) => matches(stack, word))
    )
    .sort(SORTS[sort]);
