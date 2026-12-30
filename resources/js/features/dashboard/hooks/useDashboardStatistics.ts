import { useQueries } from '@tanstack/react-query';
import { HealthSummary, DashboardServer } from '../types';
import { oldestUpdate } from '../../../shared/utils/oldestUpdate';
import { ServerStatus, deriveServerStatus } from '../../../shared/utils/serverStatus';
import {
  getApiV1ServersServeridStatistics,
  getGetApiV1ServersServeridStatisticsQueryKey,
} from '../../../api/generated/servers/servers';

export interface ServerStat {
  total: number;
  healthy: number;
  starting: number;
  unhealthy: number;
}

export interface DashboardStatistics {
  serverStats: Map<number, ServerStat>;
  serverStatus: Map<number, ServerStatus>;
  healthSummary: HealthSummary;
  isLoading: boolean;
  isFetching: boolean;
  updatedAt: number;
  refetch: () => void;
}

export const useDashboardStatistics = (servers: DashboardServer[]): DashboardStatistics => {
  const activeServers = servers.filter((server) => server.is_active);

  const statisticsQueries = useQueries({
    queries: activeServers.map((server) => ({
      queryKey: getGetApiV1ServersServeridStatisticsQueryKey(server.id),
      queryFn: () => getApiV1ServersServeridStatistics(server.id),
      staleTime: 30 * 1000,
      gcTime: 5 * 60 * 1000,
    })),
  });

  const serverStats = new Map<number, ServerStat>();
  const serverStatus = new Map<number, ServerStatus>();
  let totalStacks = 0;
  let healthyStacks = 0;
  let startingStacks = 0;
  let unhealthyStacks = 0;
  let serversWithErrors = 0;
  let serversLoading = 0;
  let serversOnline = 0;

  statisticsQueries.forEach((query, index) => {
    const server = activeServers[index];
    serverStatus.set(server.id, deriveServerStatus(true, query));
    if (query.isLoading) {
      serversLoading++;
    } else if (query.error) {
      serversWithErrors++;
    } else if (query.data?.data?.statistics) {
      const stats = query.data.data.statistics;
      serversOnline++;
      totalStacks += stats.total_stacks;
      healthyStacks += stats.healthy_stacks;
      startingStacks += stats.starting_stacks;
      unhealthyStacks += stats.unhealthy_stacks;
      serverStats.set(server.id, {
        total: stats.total_stacks,
        healthy: stats.healthy_stacks,
        starting: stats.starting_stacks,
        unhealthy: stats.unhealthy_stacks,
      });
    }
  });

  servers.forEach((server) => {
    if (!server.is_active) {
      serverStatus.set(server.id, 'disabled');
    }
  });

  const totalActiveServers = activeServers.length;

  const healthSummary: HealthSummary = {
    totalStacks,
    healthyStacks,
    startingStacks,
    unhealthyStacks,
    serversWithErrors,
    serversLoading,
    serversOnline,
    totalActiveServers,
  };

  const refetch = () => {
    statisticsQueries.forEach((query) => query.refetch());
  };

  return {
    serverStats,
    serverStatus,
    healthSummary,
    isLoading: serversLoading > 0,
    isFetching: statisticsQueries.some((query) => query.isFetching),
    updatedAt: oldestUpdate(statisticsQueries),
    refetch,
  };
};
