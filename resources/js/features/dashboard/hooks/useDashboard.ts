import { useQueries } from '@tanstack/react-query';
import type { StackStatistics } from '../../../api/generated/models';
import { useGetApiV1OperationLogs } from '../../../api/generated/operation-logs/operation-logs';
import {
  getApiV1ServersServeridStatistics,
  getGetApiV1ServersServeridStatisticsQueryKey,
  useGetApiV1Servers,
} from '../../../api/generated/servers/servers';
import type { Server } from '../../../shared/types/server';
import { oldestUpdate } from '../../../shared/utils/oldestUpdate';
import { deriveServerStatus, type ServerStatus } from '../../../shared/utils/serverStatus';

export const FAILED_DAYS = 7;
const refreshing = { refetchInterval: 60 * 1000 };

export interface DashboardServer {
  server: Server;
  status: ServerStatus;
  stats?: StackStatistics;
}

export function useDashboard() {
  const serversQuery = useGetApiV1Servers({ query: refreshing });
  const list = [...(serversQuery.data?.data?.servers ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const active = list.filter((server) => server.is_active);
  const statistics = useQueries({
    queries: active.map(({ id }) => ({
      queryKey: getGetApiV1ServersServeridStatisticsQueryKey(id),
      queryFn: () => getApiV1ServersServeridStatistics(id),
      staleTime: 30 * 1000,
      ...refreshing,
    })),
  });
  const recent = useGetApiV1OperationLogs(
    { page: 1, page_size: 8, days_back: 7 },
    { query: refreshing }
  );
  const failed = useGetApiV1OperationLogs(
    { page: 1, page_size: 5, status: 'failed', days_back: FAILED_DAYS },
    { query: refreshing }
  );

  const servers: DashboardServer[] = list.map((server) => {
    if (!server.is_active) return { server, status: 'disabled' };
    const query = statistics[active.indexOf(server)];
    const status = deriveServerStatus(true, query);
    return {
      server,
      status,
      stats: status === 'online' ? query.data?.data?.statistics : undefined,
    };
  });
  const sum = (count: (stats: StackStatistics) => number) =>
    servers.reduce((total, { stats }) => total + (stats ? count(stats) : 0), 0);

  const unreachable = servers.filter(({ status }) => status === 'offline');
  const unhealthyStacks = sum((stats) => stats.unhealthy_stacks);
  const failedCount = failed.data?.meta?.totalCount ?? failed.data?.data?.length ?? 0;
  const queries = [serversQuery, recent, failed, ...statistics];

  return {
    serversQuery,
    servers,
    recent,
    failed,
    failedCount,
    unreachable,
    attentionCount: unreachable.length + unhealthyStacks + failedCount,
    checking: failed.isLoading || servers.some(({ status }) => status === 'checking'),
    totals: {
      online: servers.filter(({ status }) => status === 'online').length,
      active: active.length,
      stacks: sum((stats) => stats.total_stacks),
      healthy: sum((stats) => stats.healthy_stacks),
      starting: sum((stats) => stats.starting_stacks),
      unhealthy: unhealthyStacks,
    },
    updatedAt: oldestUpdate(queries),
    isFetching: queries.some((query) => query.isFetching),
    refetch: () => queries.forEach((query) => void query.refetch()),
  };
}

export type DashboardData = ReturnType<typeof useDashboard>;
