import { useGetApiV1ServersServeridImageUpdates } from '../../../api/generated/image-updates/image-updates';

export function useStackImageUpdates({
  serverid,
  stackname,
}: {
  serverid: number;
  stackname: string;
}) {
  const { data, error, refetch } = useGetApiV1ServersServeridImageUpdates(serverid, {
    query: {
      enabled: !!serverid,
      staleTime: 30 * 1000,
      gcTime: 30 * 60 * 1000,
      refetchOnWindowFocus: true,
    },
  });
  const updates = (data?.data?.updates ?? []).filter((update) => update.stack_name === stackname);
  const checks = updates.flatMap(({ last_checked_at: time }) => (time ? [time] : [])).sort();

  return {
    query: { data: data && updates, error, refetch },
    updates,
    updateCount: updates.filter((update) => !update.check_error && update.update_available).length,
    lastChecked: checks[checks.length - 1] ?? null,
  };
}
