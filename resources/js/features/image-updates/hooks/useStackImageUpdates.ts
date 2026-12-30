import { useGetApiV1ServersServeridImageUpdates } from '../../../api/generated/image-updates/image-updates';
import type { ImageUpdate } from '../../../api/generated/models';
import type { ImageChecks } from '../imageState';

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
  const ofStack = (updates: ImageUpdate[] = []) =>
    updates.filter((update) => update.stack_name === stackname);
  const updates = ofStack(data?.data?.updates);
  const upToDate = ofStack(data?.data?.up_to_date);
  const checks: ImageChecks | undefined = data && {
    updates,
    upToDate,
    enabled: data.data?.checks_enabled ?? false,
    skippedRegistries: data.data?.skipped_registries ?? [],
  };
  const times = [...updates, ...upToDate]
    .flatMap(({ last_checked_at: time }) => (time ? [time] : []))
    .sort();

  return {
    query: { data: checks, error, refetch },
    updates,
    updateCount: updates.filter((update) => !update.check_error && update.update_available).length,
    lastChecked: times[times.length - 1] ?? null,
  };
}
