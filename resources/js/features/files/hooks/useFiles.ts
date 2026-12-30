import { useCallback } from 'react';
import { downloadBlob } from '../../../shared/utils/download';
import {
  getApiV1ServersServeridStacksStacknameFilesRead,
  getApiV1ServersServeridStacksStacknameFilesDownload,
} from '../../../api/generated/files/files';

interface UseFilesOptions {
  serverid: number;
  stackname: string;
}

export const useFiles = ({ serverid, stackname }: UseFilesOptions) => {
  const readFile = useCallback(
    async (path: string) => {
      const response = await getApiV1ServersServeridStacksStacknameFilesRead(serverid, stackname, {
        filePath: path,
      });
      return response.data;
    },
    [serverid, stackname]
  );

  const downloadFile = useCallback(
    async (path: string, filename: string) => {
      const blob = await getApiV1ServersServeridStacksStacknameFilesDownload(serverid, stackname, {
        filePath: path,
        filename,
      });
      downloadBlob(blob, filename);
    },
    [serverid, stackname]
  );

  return { readFile, downloadFile };
};
