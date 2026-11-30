import { createFileRoute } from '@tanstack/react-router';
import StackDetails from '../../features/stacks/pages/StackDetails';

const stackSections = [
  'overview',
  'services',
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
  validateSearch: (search: Record<string, unknown>): { tab?: StackSection } => ({
    tab: stackSections.find((tab) => tab === search.tab),
  }),
  component: StackDetails,
});
