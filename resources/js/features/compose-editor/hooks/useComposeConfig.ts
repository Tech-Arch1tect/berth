import { useQuery } from '@tanstack/react-query';
import { StackService } from '../../stacks/services/stackService';
import { RawComposeConfig } from '../types';

interface UseComposeConfigOptions {
  serverId: number;
  stackName: string;
}

export const useComposeConfig = ({ serverId, stackName }: UseComposeConfigOptions) => {
  return useQuery<RawComposeConfig, Error>({
    queryKey: ['composeConfig', serverId, stackName],
    queryFn: () => StackService.getComposeConfig(serverId, stackName),
    refetchOnReconnect: false,
    staleTime: 30000,
    gcTime: 300000,
  });
};
