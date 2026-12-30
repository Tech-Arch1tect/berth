import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { DirectoryListing, FileEntry } from '../../../api/generated/models';
import { getApiV1ServersServeridStacksStacknameFiles } from '../../../api/generated/files/files';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { isWithin, movedPath } from '../utils/movedPath';
import { fileQueryKeys } from './useFileQueries';

interface UseNestedFileTreeOptions {
  serverid: number;
  stackname: string;
  onFileSelect: (entry: FileEntry) => void;
  enabled?: boolean;
}

export function useNestedFileTree({
  serverid,
  stackname,
  onFileSelect,
  enabled = true,
}: UseNestedFileTreeOptions) {
  const [expandedPaths, setExpandedPaths] = useState<string[]>([]);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  const paths = ['', ...expandedPaths];

  const queries = useQueries({
    queries: paths.map((path) => ({
      queryKey: fileQueryKeys.directory(serverid, stackname, path),
      queryFn: async (): Promise<DirectoryListing> => {
        const response = await getApiV1ServersServeridStacksStacknameFiles(
          serverid,
          stackname,
          path ? { filePath: path } : undefined
        );
        return response.data;
      },
      enabled,
      staleTime: 0,
      gcTime: 5 * 60 * 1000,
      refetchOnWindowFocus: true,
      refetchOnMount: true,
      retry: 1,
    })),
  });

  const [rootQuery] = queries;
  const queryFor = (path: string) => queries[paths.indexOf(path)];

  const selectEntry = (entry: FileEntry) => {
    setSelectedPath(entry.path);
    if (!entry.is_directory) {
      onFileSelect(entry);
      return;
    }
    setExpandedPaths((prev) =>
      prev.includes(entry.path) ? prev.filter((path) => path !== entry.path) : [...prev, entry.path]
    );
  };

  const movePath = (from: string, to: string) => {
    setExpandedPaths((prev) => [...new Set(prev.map((path) => movedPath(path, from, to)))]);
    setSelectedPath((prev) => prev && movedPath(prev, from, to));
  };

  const removePath = (removed: string) =>
    setExpandedPaths((prev) => prev.filter((path) => !isWithin(path, removed)));

  const getError = (path: string) => {
    const error = queryFor(path)?.error;
    return error ? messageFromApiError(error, 'the server did not answer') : undefined;
  };

  return {
    rootEntries: rootQuery.data?.entries || [],
    rootPath: rootQuery.data?.path || '',
    rootLoading: rootQuery.isLoading,
    selectedEntry:
      queries
        .flatMap((query) => query.data?.entries ?? [])
        .find((entry) => entry.path === selectedPath) ?? null,
    selectEntry,
    movePath,
    removePath,
    isExpanded: (path: string) => expandedPaths.includes(path),
    isLoading: (path: string) => queryFor(path)?.isFetching ?? false,
    isSelected: (path: string) => selectedPath === path,
    getChildren: (path: string) => queryFor(path)?.data?.entries ?? [],
    getError,
    reload: (path: string) => void queryFor(path)?.refetch(),
  };
}
