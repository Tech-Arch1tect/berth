import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { FileEntry } from '../../../api/generated/models';
import { useServerStack } from '../../../shared/contexts/ServerStackContext';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { isWithin, movedPath } from '../utils/movedPath';
import { directoryQuery } from './useFileQueries';

export function useNestedFileTree(onFileSelect: (entry: FileEntry) => void, enabled: boolean) {
  const { serverId, stackName } = useServerStack();
  const [expandedPaths, setExpandedPaths] = useState<string[]>([]);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  const paths = ['', ...expandedPaths];
  const queries = useQueries({
    queries: paths.map((path) => ({
      ...directoryQuery(serverId, stackName, path),
      enabled,
      gcTime: 5 * 60 * 1000,
      refetchOnWindowFocus: true,
      refetchOnMount: true,
      retry: 1,
    })),
  });
  const queryFor = (path: string) => queries[paths.indexOf(path)];

  return {
    rootPath: queries[0].data?.path,
    selectedPath,
    selectedEntry:
      queries
        .flatMap((query) => query.data?.entries ?? [])
        .find((entry) => entry.path === selectedPath) ?? null,
    selectEntry: (entry: FileEntry) => {
      setSelectedPath(entry.path);
      if (!entry.is_directory) {
        onFileSelect(entry);
        return;
      }
      setExpandedPaths((prev) =>
        prev.includes(entry.path)
          ? prev.filter((path) => path !== entry.path)
          : [...prev, entry.path]
      );
    },
    movePath: (from: string, to: string) => {
      setExpandedPaths((prev) => [...new Set(prev.map((path) => movedPath(path, from, to)))]);
      setSelectedPath((prev) => prev && movedPath(prev, from, to));
    },
    removePath: (removed: string) =>
      setExpandedPaths((prev) => prev.filter((path) => !isWithin(path, removed))),
    isExpanded: (path: string) => expandedPaths.includes(path),
    isSelected: (path: string) => selectedPath === path,
    isLoading: (path: string) => queryFor(path)?.isFetching ?? false,
    getChildren: (path: string) => queryFor(path)?.data?.entries,
    getError: (path: string) => {
      const error = queryFor(path)?.error;
      return error ? messageFromApiError(error, 'the server did not answer') : undefined;
    },
    reload: (path: string) => void queryFor(path)?.refetch(),
  };
}
