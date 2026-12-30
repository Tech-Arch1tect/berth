import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  deleteApiV1ServersServeridStacksStacknameBackupsBackupid,
  getGetApiV1BackupsQueryKey,
  getGetApiV1ServersServeridStacksStacknameBackupsQueryKey as listKey,
  useGetApiV1ServersServeridStacksStacknameBackups,
  useGetApiV1ServersServeridStacksStacknameBackupsBackupid,
} from '../../../api/generated/backups/backups';
import type { Run } from '../../../api/generated/models';
import { useDeleteConfirm } from '../../../shared/hooks/useDeleteConfirm';
import { formatDate } from '../../../shared/utils/formatters';

export const PAGE_SIZE = 20;
const WHILE_RUNNING = 5000;

const isRunning = ({ status }: { status: string }) => status === 'running';

function useBackupPage(serverid: number, stackname: string, page: number, working: boolean) {
  return useGetApiV1ServersServeridStacksStacknameBackups(
    serverid,
    stackname,
    { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE },
    {
      query: {
        select: ({ data }) => data,
        refetchInterval: ({ state }) =>
          working || state.data?.data?.runs.some(isRunning) ? WHILE_RUNNING : false,
      },
    }
  );
}

export function useBackups(serverid: number, stackname: string, working = false) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const newest = useBackupPage(serverid, stackname, 1, working);
  const list = useBackupPage(serverid, stackname, page, working);
  const detail = useGetApiV1ServersServeridStacksStacknameBackupsBackupid(
    serverid,
    stackname,
    selectedId ?? '',
    {
      query: {
        enabled: selectedId !== null,
        select: ({ data }) => data,
        refetchInterval: ({ state }) =>
          state.data?.data && isRunning(state.data.data) ? WHILE_RUNNING : false,
      },
    }
  );

  const wasWorking = useRef(false);
  useEffect(() => {
    if (wasWorking.current && !working) {
      void queryClient.invalidateQueries({ queryKey: listKey(serverid, stackname) });
    }
    wasWorking.current = working;
  }, [working, queryClient, serverid, stackname]);

  const total = newest.data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (newest.data && page > lastPage) setPage(lastPage);

  const deletion = useDeleteConfirm<Run>({
    title: 'Delete backup',
    message: (run) =>
      `Delete the backup${run.label ? ` "${run.label}"` : ''} of ${stackname} from ${formatDate(run.started_at)}? Its snapshots are removed from the repository and cannot be restored afterwards.`,
    confirmText: 'Delete backup',
    remove: async (run) => {
      await deleteApiV1ServersServeridStacksStacknameBackupsBackupid(serverid, stackname, run.id);
      setSelectedId(null);
    },
    invalidate: [listKey(serverid, stackname), getGetApiV1BackupsQueryKey()],
    failure: 'Failed to delete the backup',
  });

  return {
    page,
    setPage,
    total,
    list,
    newestRuns: newest.data?.runs,
    backingUp: newest.data?.runs.some(isRunning) ?? false,
    selectedId,
    select: setSelectedId,
    detail,
    deletion,
    refetch: () => {
      void newest.refetch();
      if (page > 1) void list.refetch();
      if (selectedId) void detail.refetch();
    },
  };
}

export type Backups = ReturnType<typeof useBackups>;
