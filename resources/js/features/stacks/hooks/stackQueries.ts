import { useQuery } from '@tanstack/react-query';
import {
  getApiV1ServersServeridStacks,
  getGetApiV1ServersServeridStacksQueryKey,
  getGetApiV1ServersServeridStacksStacknameEnvironmentQueryKey,
  getGetApiV1ServersServeridStacksStacknameImagesQueryKey,
  getGetApiV1ServersServeridStacksStacknameNetworksQueryKey,
  getGetApiV1ServersServeridStacksStacknameQueryKey,
  getGetApiV1ServersServeridStacksStacknameVolumesQueryKey,
  useGetApiV1ServersServeridStacksCanCreate,
  useGetApiV1ServersServeridStacksStacknameEnvironment,
  useGetApiV1ServersServeridStacksStacknameImages,
  useGetApiV1ServersServeridStacksStacknameNetworks,
  useGetApiV1ServersServeridStacksStacknamePermissions,
  useGetApiV1ServersServeridStacksStacknameStats,
  useGetApiV1ServersServeridStacksStacknameVolumes,
} from '../../../api/generated/stacks/stacks';

const HALF_A_MINUTE = 30 * 1000;
const FIVE_MINUTES = 5 * 60 * 1000;

export interface Loadable<T> {
  data?: T;
  error: unknown;
  refetch: () => unknown;
}

const stacksByName = ({ data }: Awaited<ReturnType<typeof getApiV1ServersServeridStacks>>) =>
  [...(data?.stacks ?? [])].sort((a, b) => a.name.localeCompare(b.name));

export const serverStacksQuery = (serverid: number) => ({
  queryKey: getGetApiV1ServersServeridStacksQueryKey(serverid),
  queryFn: () => getApiV1ServersServeridStacks(serverid),
  select: stacksByName,
  gcTime: 15 * 60 * 1000,
  refetchInterval: 60 * 1000,
  refetchOnWindowFocus: true,
});

export const useServerStacks = (serverid: number) => useQuery(serverStacksQuery(serverid));

export const useCanCreateStack = (serverid: number) =>
  useGetApiV1ServersServeridStacksCanCreate(serverid, {
    query: { staleTime: FIVE_MINUTES, select: ({ data }) => data?.canCreate ?? false },
  });

export const useStackPermissions = (serverid: number, stackname: string) =>
  useGetApiV1ServersServeridStacksStacknamePermissions(serverid, stackname, {
    query: { staleTime: FIVE_MINUTES, select: ({ data }) => data?.permissions ?? [] },
  });

export const useStackNetworks = (serverid: number, stackname: string) =>
  useGetApiV1ServersServeridStacksStacknameNetworks(serverid, stackname, {
    query: { staleTime: HALF_A_MINUTE, select: ({ data }) => data?.networks ?? [] },
  });

export const useStackVolumes = (serverid: number, stackname: string) =>
  useGetApiV1ServersServeridStacksStacknameVolumes(serverid, stackname, {
    query: { staleTime: HALF_A_MINUTE, select: ({ data }) => data?.volumes ?? [] },
  });

export const useStackImages = (serverid: number, stackname: string) =>
  useGetApiV1ServersServeridStacksStacknameImages(serverid, stackname, {
    query: { staleTime: HALF_A_MINUTE, select: ({ data }) => data?.images ?? [] },
  });

export const useStackEnvironment = (serverid: number, stackname: string) =>
  useGetApiV1ServersServeridStacksStacknameEnvironment(serverid, stackname, undefined, {
    query: { staleTime: HALF_A_MINUTE, select: ({ data }) => data?.services ?? {} },
  });

export const useStackStats = (serverid: number, stackname: string, enabled: boolean) =>
  useGetApiV1ServersServeridStacksStacknameStats(serverid, stackname, {
    query: { enabled, refetchInterval: 1000, select: ({ data }) => data },
  });

export const keysChangedByContainers = (serverid: number, stackname: string) => [
  getGetApiV1ServersServeridStacksQueryKey(serverid),
  getGetApiV1ServersServeridStacksStacknameQueryKey(serverid, stackname),
  getGetApiV1ServersServeridStacksStacknameNetworksQueryKey(serverid, stackname),
  getGetApiV1ServersServeridStacksStacknameVolumesQueryKey(serverid, stackname),
  getGetApiV1ServersServeridStacksStacknameEnvironmentQueryKey(serverid, stackname),
  getGetApiV1ServersServeridStacksStacknameImagesQueryKey(serverid, stackname),
];
