import { useState } from 'react';
import { useGetApiV1ServersServeridStacksStacknameFilesStats } from '../../../api/generated/files/files';
import type { DirectoryStats } from '../../../api/generated/models';
import { useServerStack } from '../../../shared/contexts/ServerStackContext';
import type { FileAttributes } from '../types';

const usualMode = ({ most_common_mode: mode }: DirectoryStats, isFolder: boolean) => {
  if (!isFolder) return !mode || mode === '755' ? '644' : mode;
  return (mode || '755').replace(/[4-7]/g, (digit) => String(Number(digit) | 1));
};

export function useNewEntryAttributes(directory: string, isFolder = false) {
  const { serverId, stackName } = useServerStack();
  const { data } = useGetApiV1ServersServeridStacksStacknameFilesStats(serverId, stackName, {
    filePath: directory || '.',
  });
  const [edited, setEdited] = useState<FileAttributes>({});
  const defaults: FileAttributes = data
    ? {
        mode: usualMode(data.data, isFolder),
        owner_id: String(data.data.most_common_owner),
        group_id: String(data.data.most_common_group),
      }
    : { mode: isFolder ? '755' : '644' };

  return {
    edited,
    attributes: { ...defaults, ...edited },
    edit: (change: FileAttributes) => setEdited((current) => ({ ...current, ...change })),
  };
}
