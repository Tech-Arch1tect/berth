import { useQueries } from '@tanstack/react-query';
import type { Stack } from '../../../api/generated/models';
import type { Server } from '../../../shared/types/server';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { oldestUpdate } from '../../../shared/utils/oldestUpdate';
import { deriveServerStatus } from '../../../shared/utils/serverStatus';
import { serverStacksQuery } from './stackQueries';

export interface StackWithServer extends Stack {
  server: Server;
}

export const stacksError = (error: unknown) =>
  new Error(messageFromApiError(error, 'The server did not answer.'));

export function useAllStacks({ servers }: { servers: Server[] }) {
  const queries = useQueries({
    queries: servers.map((server) => ({
      ...serverStacksQuery(server.id),
      enabled: server.is_active,
    })),
  });
  const loaded = servers.map((server, index) => ({ server, query: queries[index] }));
  const loadingCount = queries.filter((query) => query.isLoading).length;

  return {
    stacks: loaded.flatMap(({ server, query }) =>
      (query.data ?? []).map((stack): StackWithServer => ({ ...stack, server }))
    ),
    serverStatus: new Map(
      loaded.map(({ server, query }) => [server.id, deriveServerStatus(server.is_active, query)])
    ),
    isLoading: loadingCount > 0,
    isFetching: queries.some((query) => query.isFetching),
    loadingCount,
    updatedAt: oldestUpdate(queries),
    errors: loaded
      .filter(({ query }) => query.error)
      .map(({ server, query }) => ({ server, error: stacksError(query.error) })),
    refetchAll: () => queries.forEach((query) => void query.refetch()),
  };
}
