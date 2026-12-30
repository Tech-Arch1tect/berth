import { useQueries } from '@tanstack/react-query';
import type { Server } from '../../../shared/types/server';
import { oldestUpdate } from '../../../shared/utils/oldestUpdate';
import { deriveServerStatus } from '../../../shared/utils/serverStatus';
import { serverStacksQuery } from './stackQueries';

export function useStacks(servers: Server[], includeInactive: boolean) {
  const queries = useQueries({
    queries: servers.map((server) => ({
      ...serverStacksQuery(server.id),
      enabled: includeInactive || server.is_active,
    })),
  });
  const loaded = servers.map((server, index) => ({ server, query: queries[index] }));

  return {
    stacks: queries.flatMap((query) => query.data ?? []),
    statuses: loaded.map(({ server, query }) => ({
      server,
      status: deriveServerStatus(server.is_active, query),
    })),
    failed: loaded.filter(({ query }) => query.error),
    loadingCount: queries.filter((query) => query.isLoading).length,
    isFetching: queries.some((query) => query.isFetching),
    updatedAt: oldestUpdate(queries),
    refetch: () => queries.forEach((query) => void query.refetch()),
  };
}
