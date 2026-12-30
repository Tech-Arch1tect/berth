import { useMutation } from '@tanstack/react-query';
import type { FileEntry } from '../../../../api/generated/models';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { showToast } from '../../../../shared/utils/toast';

interface DeleteDialogProps {
  entry: FileEntry;
  unsavedFiles: string[];
  onDelete: () => Promise<void>;
  onClose: () => void;
}

export function DeleteDialog({ entry, unsavedFiles, onDelete, onClose }: DeleteDialogProps) {
  const deletion = useMutation({
    mutationFn: onDelete,
    onSuccess: onClose,
    onError: (error) =>
      showToast.error(messageFromApiError(error, `${entry.name} could not be deleted`)),
  });
  const target = entry.is_directory ? `${entry.path} and everything in it` : entry.path;
  const lost =
    unsavedFiles.length > 0
      ? ` Your unsaved changes to ${unsavedFiles.join(', ')} will be lost too.`
      : '';
  return (
    <ConfirmationModal
      isOpen
      onClose={onClose}
      onConfirm={() => deletion.mutate()}
      title={entry.is_directory ? 'Delete folder' : 'Delete file'}
      message={`Delete ${target}?${lost}`}
      confirmText="Delete"
      variant="danger"
      isLoading={deletion.isPending}
    />
  );
}
