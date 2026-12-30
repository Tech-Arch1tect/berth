import { useGetApiV1ServersServeridStacksStacknameCompose } from '../../../api/generated/compose/compose';

interface UseComposeConfigOptions {
  serverId: number;
  stackName: string;
}

export const useComposeConfig = ({ serverId, stackName }: UseComposeConfigOptions) => {
  return useGetApiV1ServersServeridStacksStacknameCompose(serverId, stackName, {
    query: { refetchOnReconnect: false, staleTime: 30_000, select: ({ data }) => data },
  });
};
