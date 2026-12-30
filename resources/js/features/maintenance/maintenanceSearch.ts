export const KINDS = ['images', 'containers', 'volumes', 'networks', 'build-cache'] as const;
export type Kind = (typeof KINDS)[number];

export const STATE_LABELS = {
  running: 'running',
  stopped: 'not running',
  restarting: 'restarting',
  unhealthy: 'unhealthy',
  used: 'in use',
  unused: 'unused',
};
export type State = keyof typeof STATE_LABELS;

export interface MaintenanceSearch {
  tab?: Kind | 'cleanup';
  show?: State;
  item?: string;
}

export const parseMaintenanceSearch = (search: Record<string, unknown>): MaintenanceSearch => {
  const kind = KINDS.find((tab) => tab === search.tab);
  if (!kind) return search.tab === 'cleanup' ? { tab: 'cleanup' } : {};
  return {
    tab: kind,
    show: (Object.keys(STATE_LABELS) as State[]).find((state) => state === search.show),
    item: typeof search.item === 'string' ? search.item : undefined,
  };
};
