import { createFileRoute } from '@tanstack/react-router';
import ServerStacks from '../../features/stacks/pages/ServerStacks';
import { parseStackFilters, type StackFilters } from '../../features/stacks/utils/stackFilters';

export const Route = createFileRoute('/_app/servers/$serverid/stacks')({
  validateSearch: (search: Record<string, unknown>): StackFilters => ({
    ...parseStackFilters(search),
    server: undefined,
  }),
  component: ServerStacks,
});
