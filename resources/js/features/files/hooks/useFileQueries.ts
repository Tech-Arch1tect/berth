import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getApiV1ServersServeridStacksStacknameFiles,
  getGetApiV1ServersServeridStacksStacknameFilesQueryKey,
  getGetApiV1ServersServeridStacksStacknameFilesReadQueryKey,
  postApiV1ServersServeridStacksStacknameFilesWrite,
  postApiV1ServersServeridStacksStacknameFilesMkdir,
  deleteApiV1ServersServeridStacksStacknameFilesDelete,
  postApiV1ServersServeridStacksStacknameFilesRename,
  postApiV1ServersServeridStacksStacknameFilesCopy,
  postApiV1ServersServeridStacksStacknameFilesChmod,
  postApiV1ServersServeridStacksStacknameFilesChown,
  postApiV1ServersServeridStacksStacknameFilesUpload,
} from '../../../api/generated/files/files';
import type {
  WriteFileRequest,
  CreateDirectoryRequest,
  DeleteRequest2,
  RenameRequest,
  CopyRequest,
  ChmodRequest,
  ChownRequest,
  PostApiV1ServersServeridStacksStacknameFilesUploadBody,
} from '../../../api/generated/models';

interface UseFileQueriesOptions {
  serverid: number;
  stackname: string;
}

const fileQueryKeys = {
  directory: (serverid: number, stackname: string, path: string) =>
    getGetApiV1ServersServeridStacksStacknameFilesQueryKey(
      serverid,
      stackname,
      path ? { filePath: path } : undefined
    ),
  content: (serverid: number, stackname: string, path: string) =>
    getGetApiV1ServersServeridStacksStacknameFilesReadQueryKey(serverid, stackname, {
      filePath: path,
    }),
};

export const directoryQuery = (serverid: number, stackname: string, path: string) => ({
  queryKey: fileQueryKeys.directory(serverid, stackname, path),
  queryFn: async () => {
    const response = await getApiV1ServersServeridStacksStacknameFiles(
      serverid,
      stackname,
      path ? { filePath: path } : undefined
    );
    return response.data;
  },
  staleTime: 0,
});

export function useFileMutations({ serverid, stackname }: UseFileQueriesOptions) {
  const queryClient = useQueryClient();

  const invalidateDirectory = (path: string) => {
    queryClient.invalidateQueries({
      queryKey: fileQueryKeys.directory(serverid, stackname, path),
    });
    const parentPath = path.split('/').slice(0, -1).join('/');
    if (parentPath !== path) {
      queryClient.invalidateQueries({
        queryKey: fileQueryKeys.directory(serverid, stackname, parentPath),
      });
    }
  };

  const writeFile = useMutation({
    mutationFn: async (request: WriteFileRequest) => {
      await postApiV1ServersServeridStacksStacknameFilesWrite(serverid, stackname, request);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: fileQueryKeys.content(serverid, stackname, variables.path),
      });
      const parentPath = variables.path.split('/').slice(0, -1).join('/');
      invalidateDirectory(parentPath);
    },
  });

  const createDirectory = useMutation({
    mutationFn: async (request: CreateDirectoryRequest) => {
      await postApiV1ServersServeridStacksStacknameFilesMkdir(serverid, stackname, request);
    },
    onSuccess: (_, variables) => {
      const parentPath = variables.path.split('/').slice(0, -1).join('/');
      invalidateDirectory(parentPath);
    },
  });

  const deleteFile = useMutation({
    mutationFn: async (request: DeleteRequest2) => {
      await deleteApiV1ServersServeridStacksStacknameFilesDelete(serverid, stackname, request);
    },
    onSuccess: (_, variables) => {
      const parentPath = variables.path.split('/').slice(0, -1).join('/');
      invalidateDirectory(parentPath);
      queryClient.removeQueries({
        queryKey: fileQueryKeys.content(serverid, stackname, variables.path),
      });
    },
  });

  const renameFile = useMutation({
    mutationFn: async (request: RenameRequest) => {
      await postApiV1ServersServeridStacksStacknameFilesRename(serverid, stackname, request);
    },
    onSuccess: (_, variables) => {
      const oldParent = variables.old_path.split('/').slice(0, -1).join('/');
      const newParent = variables.new_path.split('/').slice(0, -1).join('/');
      invalidateDirectory(oldParent);
      if (oldParent !== newParent) {
        invalidateDirectory(newParent);
      }
      queryClient.removeQueries({
        queryKey: fileQueryKeys.content(serverid, stackname, variables.old_path),
      });
    },
  });

  const copyFile = useMutation({
    mutationFn: async (request: CopyRequest) => {
      await postApiV1ServersServeridStacksStacknameFilesCopy(serverid, stackname, request);
    },
    onSuccess: (_, variables) => {
      const targetParent = variables.target_path.split('/').slice(0, -1).join('/');
      invalidateDirectory(targetParent);
    },
  });

  const chmodFile = useMutation({
    mutationFn: async (request: ChmodRequest) => {
      await postApiV1ServersServeridStacksStacknameFilesChmod(serverid, stackname, request);
    },
    onSuccess: (_, variables) => {
      const parentPath = variables.path.split('/').slice(0, -1).join('/');
      invalidateDirectory(parentPath);
    },
  });

  const chownFile = useMutation({
    mutationFn: async (request: ChownRequest) => {
      await postApiV1ServersServeridStacksStacknameFilesChown(serverid, stackname, request);
    },
    onSuccess: (_, variables) => {
      const parentPath = variables.path.split('/').slice(0, -1).join('/');
      invalidateDirectory(parentPath);
    },
  });

  const uploadFile = useMutation({
    mutationFn: async (
      request: PostApiV1ServersServeridStacksStacknameFilesUploadBody & { filePath: string }
    ) => {
      await postApiV1ServersServeridStacksStacknameFilesUpload(serverid, stackname, request);
    },
    onSuccess: (_, variables) => {
      const parentPath = variables.filePath.split('/').slice(0, -1).join('/');
      invalidateDirectory(parentPath);
    },
  });

  const listDirectory = async (path: string) => {
    const response = await getApiV1ServersServeridStacksStacknameFiles(
      serverid,
      stackname,
      path ? { filePath: path } : undefined
    );
    return response.data.entries ?? [];
  };

  return {
    writeFile,
    createDirectory,
    deleteFile,
    renameFile,
    copyFile,
    chmodFile,
    chownFile,
    uploadFile,
    listDirectory,
    invalidateDirectory,
  };
}
