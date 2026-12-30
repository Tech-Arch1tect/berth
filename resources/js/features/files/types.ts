import type {
  FileEntry,
  PostApiV1ServersServeridStacksStacknameFilesUploadBody,
} from '../../api/generated/models';

export type UploadOptions = Omit<
  PostApiV1ServersServeridStacksStacknameFilesUploadBody,
  'file' | 'filePath'
>;

export type FileAttributes = Omit<UploadOptions, 'create_only'>;

export type FileDialog =
  | { operation: 'create' | 'mkdir' | 'upload' | 'create_archive'; directory: string }
  | {
      operation: 'rename' | 'copy' | 'move' | 'chmod' | 'chown' | 'extract_archive' | 'delete';
      entry: FileEntry;
    };

export interface OpenTab {
  id: string;
  path: string;
  name: string;
  content: string;
  encoding: string;
  size: number;
  isDirty: boolean;
  originalContent: string;
}
