import { createFileRoute } from '@tanstack/react-router';
import StackDetails from '../../features/stacks/pages/StackDetails';

const stackSections = [
  'overview',
  'logs',
  'files',
  'secrets',
  'stats',
  'security',
  'images',
  'backups',
  'resources',
  'environment',
] as const;

export type StackSection = (typeof stackSections)[number];

export interface StackSearch {
  tab?: StackSection;
  service?: string;
  network?: string;
  volume?: string;
}

const nameFrom = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;

export const Route = createFileRoute('/_app/servers/$serverid/stacks_/$stackname')({
  validateSearch: (search: Record<string, unknown>): StackSearch => {
    const tab = stackSections.find((section) => section === search.tab);
    const inResources = tab === 'resources';
    return {
      tab,
      service: tab ? undefined : nameFrom(search.service),
      network: inResources ? nameFrom(search.network) : undefined,
      volume: inResources ? nameFrom(search.volume) : undefined,
    };
  },
  component: StackDetails,
});
