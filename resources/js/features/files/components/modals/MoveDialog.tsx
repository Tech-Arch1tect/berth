import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUturnLeftIcon, FolderIcon } from '@heroicons/react/24/outline';
import type { FileEntry } from '../../../../api/generated/models';
import { Banner } from '../../../../shared/components/Banner';
import { FormModal } from '../../../../shared/components/FormModal';
import { LoadingSpinner } from '../../../../shared/components/LoadingSpinner';
import { useServerStack } from '../../../../shared/contexts/ServerStackContext';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { useDialogSubmit } from '../../hooks/useDialogSubmit';
import { directoryQuery } from '../../hooks/useFileQueries';
import { parentOf } from '../../utils/movedPath';

interface MoveDialogProps {
  entry: FileEntry;
  onMove: (directory: string) => Promise<void>;
  onClose: () => void;
}

const focusOnMount = (element: HTMLElement | null) => element?.focus();

export function MoveDialog({ entry, onMove, onClose }: MoveDialogProps) {
  const { serverId, stackName } = useServerStack();
  const current = parentOf(entry.path);
  const [directory, setDirectory] = useState(current);
  const [browsed, setBrowsed] = useState(false);
  const browse = (path: string) => {
    setBrowsed(true);
    setDirectory(path);
  };
  const listing = useQuery(directoryQuery(serverId, stackName, directory));
  const folders = (listing.data?.entries ?? [])
    .filter((item) => item.is_directory && item.path !== entry.path)
    .sort((a, b) => a.name.localeCompare(b.name));
  const modal = useDialogSubmit(
    () => onMove(directory),
    onClose,
    `${entry.name} could not be moved`
  );
  const row = cn(
    'flex min-h-[44px] w-full items-center gap-2 px-3 text-left text-sm',
    'hover:bg-zinc-100 disabled:opacity-50 dark:hover:bg-zinc-800',
    theme.text.standard
  );
  return (
    <FormModal
      {...modal}
      title={`Move ${entry.name}`}
      size="sm"
      invalid={directory === current || listing.isError}
      submitLabel="Move here"
      pendingLabel="Moving..."
    >
      <p
        key={directory}
        ref={browsed ? focusOnMount : undefined}
        tabIndex={-1}
        className={cn('break-all text-sm outline-none', theme.text.muted)}
      >
        Move to <strong className={theme.text.strong}>/{directory}</strong>
        {directory === current && ' (where it is now)'}
      </p>
      <div className="max-h-64 overflow-y-auto rounded-lg border border-zinc-200 dark:border-zinc-700">
        {directory && (
          <button
            type="button"
            className={row}
            disabled={modal.pending}
            onClick={() => browse(parentOf(directory))}
          >
            <ArrowUturnLeftIcon className="h-4 w-4 shrink-0" />
            Up to /{parentOf(directory)}
          </button>
        )}
        {folders.map((folder) => (
          <button
            key={folder.path}
            type="button"
            className={row}
            disabled={modal.pending}
            onClick={() => browse(folder.path)}
          >
            <FolderIcon className="h-4 w-4 shrink-0" />
            <span className="truncate">{folder.name}</span>
          </button>
        ))}
        {listing.isLoading && <LoadingSpinner size="sm" text="Loading folders..." />}
        {listing.isError && (
          <Banner tone="danger">
            {messageFromApiError(listing.error, 'This folder could not be loaded')}
          </Banner>
        )}
        {listing.isSuccess && folders.length === 0 && (
          <p className={cn('px-3 py-3 text-sm', theme.text.subtle)}>No folders in here</p>
        )}
      </div>
    </FormModal>
  );
}
