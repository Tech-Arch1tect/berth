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
] as const;

export type StackSection = (typeof stackSections)[number];

export const Route = createFileRoute('/_app/servers/$serverid/stacks_/$stackname')({
  validateSearch: (search: Record<string, unknown>): { tab?: StackSection; service?: string } => {
    const tab = stackSections.find((section) => section === search.tab);
    const { service } = search;
    const named = typeof service === 'string' || typeof service === 'number';
    return { tab, service: !tab && named ? String(service) : undefined };
  },
  component: StackDetails,
});
