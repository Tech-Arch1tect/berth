import { createFileRoute } from '@tanstack/react-router';
import Stacks from '../../features/stacks/pages/Stacks';
import { parseStackFilters } from '../../features/stacks/utils/stackFilters';

export const Route = createFileRoute('/_app/stacks')({
  validateSearch: parseStackFilters,
  component: Stacks,
});
