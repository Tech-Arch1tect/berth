import type { FileEntry } from '../../../../api/generated/models';
import { useServerStack } from '../../../../shared/contexts/ServerStackContext';
import { showToast } from '../../../../shared/utils/toast';
import { useOperations } from '../../../operations/hooks/useOperations';
import { useFileMutations, useFileReads, useRefreshListings } from '../../hooks/useFileQueries';
import type { FileDialog } from '../../types';
import { joinPath, parentOf } from '../../utils/movedPath';
import { attributesForRequest } from '../../utils/permissions';
import { CreateArchiveDialog, ExtractArchiveDialog } from './ArchiveDialogs';
import { CreateDialog } from './CreateDialog';
import { DeleteDialog } from './DeleteDialog';
import { MoveDialog } from './MoveDialog';
import { NameDialog } from './NameDialog';
import { OwnershipDialog } from './OwnershipDialog';
import { PermissionsDialog } from './PermissionsDialog';
import { UploadDialog } from './UploadDialog';

interface FileDialogsProps {
  dialog: FileDialog | null;
  unsavedFilesIn: (path: string) => string[];
  onMoved: (from: string, to: string) => void;
  onDeleted: (path: string) => void;
  onClose: () => void;
}

export function FileDialogs({
  dialog,
  unsavedFilesIn,
  onMoved,
  onDeleted,
  onClose,
}: FileDialogsProps) {
  const { serverId, stackName } = useServerStack();
  const files = useFileMutations();
  const { listDirectory } = useFileReads();
  const refreshListings = useRefreshListings();
  const { startOperation } = useOperations({
    serverid: String(serverId),
    stackname: stackName,
    onOperationComplete: (success, exitCode) => {
      refreshListings();
      if (success) {
        showToast.success('Archive operation completed successfully');
      } else {
        showToast.error(`Archive operation failed with exit code: ${exitCode}`);
      }
    },
    onError: showToast.error,
  });

  if (!dialog) return null;

  const move = async (entry: FileEntry, path: string) => {
    await files.renameFile.mutateAsync({ old_path: entry.path, new_path: path });
    onMoved(entry.path, path);
  };

  switch (dialog.operation) {
    case 'create':
    case 'mkdir': {
      const { directory, operation } = dialog;
      return (
        <CreateDialog
          isFolder={operation === 'mkdir'}
          directory={directory}
          onCreate={async (name, attributes) => {
            const request = {
              path: joinPath(directory, name),
              create_only: true,
              ...attributesForRequest(attributes),
            };
            if (operation === 'mkdir') {
              await files.createDirectory.mutateAsync(request);
            } else {
              await files.writeFile.mutateAsync({ ...request, content: '', encoding: 'utf-8' });
            }
            showToast.success(`Created ${name}`);
          }}
          onClose={onClose}
        />
      );
    }
    case 'upload': {
      const { directory } = dialog;
      return (
        <UploadDialog
          directory={directory}
          listDirectory={listDirectory}
          onUpload={async (file, options) => {
            await files.uploadFile.mutateAsync({
              file,
              filePath: joinPath(directory, file.name),
              ...options,
            });
            showToast.success(`Uploaded ${file.name}`);
          }}
          onClose={onClose}
        />
      );
    }
    case 'create_archive':
      return (
        <CreateArchiveDialog
          directory={dialog.directory}
          onStart={(options) =>
            startOperation({ command: 'create-archive', options, services: [] })
          }
          onClose={onClose}
        />
      );
  }

  const { entry } = dialog;
  switch (dialog.operation) {
    case 'rename':
      return (
        <NameDialog
          title={`Rename ${entry.name}`}
          initialName={entry.name}
          problem={(name) =>
            name.includes('/') ? 'Use "Move to..." to put it in another folder' : undefined
          }
          submitLabel="Rename"
          pendingLabel="Renaming..."
          failure={`${entry.name} could not be renamed`}
          onSubmit={async (name) => {
            await move(entry, joinPath(parentOf(entry.path), name));
            showToast.success(`Renamed ${entry.name} to ${name}`);
          }}
          onClose={onClose}
        />
      );
    case 'copy':
      return (
        <NameDialog
          title={`Duplicate ${entry.name}`}
          initialName={`${entry.name}_copy`}
          submitLabel="Duplicate"
          pendingLabel="Duplicating..."
          failure={`${entry.name} could not be duplicated`}
          onSubmit={async (name) => {
            await files.copyFile.mutateAsync({
              source_path: entry.path,
              target_path: joinPath(parentOf(entry.path), name),
            });
            showToast.success(`Duplicated ${entry.name} as ${name}`);
          }}
          onClose={onClose}
        />
      );
    case 'move':
      return (
        <MoveDialog
          entry={entry}
          onMove={async (directory) => {
            await move(entry, joinPath(directory, entry.name));
            showToast.success(`Moved ${entry.name} to /${directory}`);
          }}
          onClose={onClose}
        />
      );
    case 'chmod':
      return (
        <PermissionsDialog
          entry={entry}
          onChange={async (request) => {
            await files.chmodFile.mutateAsync(request);
            showToast.success(`Changed the permissions of ${entry.name}`);
          }}
          onClose={onClose}
        />
      );
    case 'chown':
      return (
        <OwnershipDialog
          entry={entry}
          onChange={async (request) => {
            await files.chownFile.mutateAsync(request);
            showToast.success(`Changed the owner of ${entry.name}`);
          }}
          onClose={onClose}
        />
      );
    case 'extract_archive':
      return (
        <ExtractArchiveDialog
          archive={entry}
          onStart={(options) =>
            startOperation({ command: 'extract-archive', options, services: [] })
          }
          onClose={onClose}
        />
      );
    case 'delete':
      return (
        <DeleteDialog
          entry={entry}
          unsavedFiles={unsavedFilesIn(entry.path)}
          onDelete={async () => {
            await files.deleteFile.mutateAsync({ path: entry.path });
            onDeleted(entry.path);
            showToast.success(`Deleted ${entry.name}`);
          }}
          onClose={onClose}
        />
      );
  }
}
