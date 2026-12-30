import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getApiV1ServersServeridStacksStacknameFiles,
  getApiV1ServersServeridStacksStacknameFilesDownload,
  getApiV1ServersServeridStacksStacknameFilesRead,
  getGetApiV1ServersServeridStacksStacknameFilesQueryKey,
  postApiV1ServersServeridStacksStacknameFilesWrite,
  postApiV1ServersServeridStacksStacknameFilesMkdir,
  deleteApiV1ServersServeridStacksStacknameFilesDelete,
  postApiV1ServersServeridStacksStacknameFilesRename,
  postApiV1ServersServeridStacksStacknameFilesCopy,
  postApiV1ServersServeridStacksStacknameFilesChmod,
  postApiV1ServersServeridStacksStacknameFilesChown,
  postApiV1ServersServeridStacksStacknameFilesUpload,
} from '../../../api/generated/files/files';
import type { FileEntry } from '../../../api/generated/models';
import { useServerStack } from '../../../shared/contexts/ServerStackContext';
import { downloadBlob } from '../../../shared/utils/download';

const foldersFirst = (a: FileEntry, b: FileEntry) =>
  Number(b.is_directory) - Number(a.is_directory) || a.name.localeCompare(b.name);

export const directoryQuery = (serverid: number, stackname: string, path: string) => {
  const params = path ? { filePath: path } : undefined;
  return {
    queryKey: getGetApiV1ServersServeridStacksStacknameFilesQueryKey(serverid, stackname, params),
    queryFn: async () => {
      const { data } = await getApiV1ServersServeridStacksStacknameFiles(
        serverid,
        stackname,
        params
      );
      return { ...data, entries: (data.entries ?? []).sort(foldersFirst) };
    },
    staleTime: 0,
  };
};

type FileRequest<Body> = (serverid: number, stackname: string, body: Body) => Promise<unknown>;

function useFileChange<Body>(send: FileRequest<Body>) {
  const { serverId, stackName } = useServerStack();
  const refresh = useRefreshListings();
  return useMutation({
    mutationFn: (body: Body) => send(serverId, stackName, body),
    onSuccess: refresh,
  });
}

export function useRefreshListings() {
  const { serverId, stackName } = useServerStack();
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({
      queryKey: getGetApiV1ServersServeridStacksStacknameFilesQueryKey(serverId, stackName),
    });
  };
}

export const useFileMutations = () => ({
  writeFile: useFileChange(postApiV1ServersServeridStacksStacknameFilesWrite),
  createDirectory: useFileChange(postApiV1ServersServeridStacksStacknameFilesMkdir),
  deleteFile: useFileChange(deleteApiV1ServersServeridStacksStacknameFilesDelete),
  renameFile: useFileChange(postApiV1ServersServeridStacksStacknameFilesRename),
  copyFile: useFileChange(postApiV1ServersServeridStacksStacknameFilesCopy),
  chmodFile: useFileChange(postApiV1ServersServeridStacksStacknameFilesChmod),
  chownFile: useFileChange(postApiV1ServersServeridStacksStacknameFilesChown),
  uploadFile: useFileChange(postApiV1ServersServeridStacksStacknameFilesUpload),
});

export function useFileReads() {
  const { serverId, stackName } = useServerStack();
  return {
    listDirectory: async (path: string) =>
      (await directoryQuery(serverId, stackName, path).queryFn()).entries,
    readFile: async (filePath: string) =>
      (await getApiV1ServersServeridStacksStacknameFilesRead(serverId, stackName, { filePath }))
        .data,
    downloadFile: async (filePath: string, filename: string) =>
      downloadBlob(
        await getApiV1ServersServeridStacksStacknameFilesDownload(serverId, stackName, {
          filePath,
          filename,
        }),
        filename
      ),
  };
}
