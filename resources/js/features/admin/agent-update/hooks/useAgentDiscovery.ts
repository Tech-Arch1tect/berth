import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ServerWithAgentStack } from '../types';
import { AgentUpdateService } from '../services/agentUpdateService';

interface UseAgentDiscoveryOptions {
  autoDiscover?: boolean;
}

interface UseAgentDiscoveryReturn {
  servers: ServerWithAgentStack[];
  loading: boolean;
  error: string | null;
  discover: () => Promise<void>;
  agentServers: ServerWithAgentStack[];
}

async function discoverServers(): Promise<ServerWithAgentStack[]> {
  const serversList = await AgentUpdateService.getServers();
  const serversWithAgent: ServerWithAgentStack[] = [];

  for (const server of serversList) {
    if (!server.is_active) {
      serversWithAgent.push({
        serverId: server.id,
        serverName: server.name,
        serverHost: server.host,
        hasAgentStack: false,
      });
      continue;
    }

    try {
      const stacks = await AgentUpdateService.getServerStacks(server.id);
      const agentStack = stacks.find((s) => s.name === 'berth-agent');

      let currentImages: ServerWithAgentStack['currentImages'];

      if (agentStack) {
        try {
          const details = await AgentUpdateService.getStackDetails(server.id, 'berth-agent');
          const services = details.services || [];
          const images: Record<string, string> = {};
          for (const svc of services) {
            if (svc.name && svc.image) {
              images[svc.name] = svc.image;
            }
          }
          if (Object.keys(images).length > 0) {
            currentImages = images as ServerWithAgentStack['currentImages'];
          }
        } catch {
          console.log('Failed to get details, continuing without images');
        }
      }

      serversWithAgent.push({
        serverId: server.id,
        serverName: server.name,
        serverHost: server.host,
        hasAgentStack: !!agentStack,
        currentImages,
      });
    } catch {
      serversWithAgent.push({
        serverId: server.id,
        serverName: server.name,
        serverHost: server.host,
        hasAgentStack: false,
      });
    }
  }

  return serversWithAgent;
}

export function useAgentDiscovery({
  autoDiscover = true,
}: UseAgentDiscoveryOptions = {}): UseAgentDiscoveryReturn {
  const query = useQuery({
    queryKey: ['agent-discovery'],
    queryFn: discoverServers,
    enabled: autoDiscover,
  });
  const { refetch } = query;

  const discover = useCallback(async () => {
    await refetch();
  }, [refetch]);

  const servers = query.data ?? [];

  return {
    servers,
    loading: query.isPending || query.isFetching,
    error: query.error
      ? query.error instanceof Error
        ? query.error.message
        : 'Failed to discover servers'
      : null,
    discover,
    agentServers: servers.filter((s) => s.hasAgentStack),
  };
}
