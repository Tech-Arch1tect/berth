import { useCallback } from 'react';
import { isApiError } from '../../../api/client';
import { downloadBlob } from '../../../shared/utils/download';
import {
  getApiV1ServersServeridStacksStacknameFilesRead,
  getApiV1ServersServeridStacksStacknameFilesDownload,
  getApiV1ServersServeridStacksStacknameFilesStats,
} from '../../../api/generated/files/files';
import type { FileContent, DirectoryStats } from '../../../api/generated/models';

interface UseFilesOptions {
  serverid: number;
  stackname: string;
  onError?: (error: string) => void;
}

export const useFiles = ({ serverid, stackname, onError }: UseFilesOptions) => {
  const handleError = useCallback(
    (error: unknown) => {
      const message =
        (isApiError<{ error?: string }>(error) ? error.data?.error : undefined) ||
        (error as { message?: string })?.message ||
        'An unknown error occurred';
      if (onError) {
        onError(message);
      }
      throw new Error(message);
    },
    [onError]
  );

  const readFile = useCallback(
    async (path: string): Promise<FileContent> => {
      try {
        const response = await getApiV1ServersServeridStacksStacknameFilesRead(
          serverid,
          stackname,
          { filePath: path }
        );
        return response.data;
      } catch (error) {
        handleError(error);
        throw error;
      }
    },
    [serverid, stackname, handleError]
  );

  const downloadFile = useCallback(
    async (path: string, filename?: string): Promise<void> => {
      try {
        const blob = await getApiV1ServersServeridStacksStacknameFilesDownload(
          serverid,
          stackname,
          { filePath: path, filename }
        );

        downloadBlob(blob, filename || path.split('/').pop() || 'download');
      } catch (error) {
        handleError(error);
      }
    },
    [serverid, stackname, handleError]
  );

  const getDirectoryStats = useCallback(
    async (path?: string): Promise<DirectoryStats> => {
      try {
        const response = await getApiV1ServersServeridStacksStacknameFilesStats(
          serverid,
          stackname,
          path ? { filePath: path } : undefined
        );
        return response.data;
      } catch (error) {
        handleError(error);
        throw error;
      }
    },
    [serverid, stackname, handleError]
  );

  return { readFile, downloadFile, getDirectoryStats };
};
