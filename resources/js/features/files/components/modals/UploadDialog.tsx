import { useRef, useState } from 'react';
import { ArrowUpTrayIcon, DocumentIcon, XMarkIcon } from '@heroicons/react/24/outline';
import type { FileEntry } from '../../../../api/generated/models';
import { Button } from '../../../../shared/components/Button';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { FormModal } from '../../../../shared/components/FormModal';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { cn } from '../../../../shared/utils/cn';
import { formatBytes } from '../../../../shared/utils/formatters';
import { theme } from '../../../../shared/theme';
import { useNewEntryAttributes } from '../../hooks/useNewEntryAttributes';
import type { UploadOptions } from '../../types';
import { filledIn, modeProblem } from '../../utils/permissions';
import { AttributeFields } from './AttributeFields';

interface UploadDialogProps {
  directory: string;
  listDirectory: (path: string) => Promise<FileEntry[]>;
  onUpload: (file: File, options: UploadOptions) => Promise<void>;
  onClose: () => void;
}

export function UploadDialog({ directory, listDirectory, onUpload, onClose }: UploadDialogProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { attributes, edited, edit } = useNewEntryAttributes(directory);

  const choose = (chosen: File[]) => {
    if (pending || chosen.length === 0) return;
    setFiles(chosen);
    setError(null);
  };

  const fail = (message: string) => {
    setError(message);
    setPending(false);
  };

  const send = async (replaced: string[]) => {
    setReplacing([]);
    setPending(true);
    for (const file of files) {
      try {
        await onUpload(
          file,
          replaced.includes(file.name)
            ? filledIn(edited)
            : { ...filledIn(attributes), create_only: 'true' }
        );
      } catch (failure) {
        fail(`${file.name}: ${messageFromApiError(failure, 'the upload failed')}`);
        return;
      }
      setFiles((left) => left.filter((other) => other !== file));
    }
    onClose();
  };

  const submit = async () => {
    setError(null);
    setPending(true);
    let entries: FileEntry[];
    try {
      entries = await listDirectory(directory);
    } catch (failure) {
      fail(messageFromApiError(failure, 'Could not check which files already exist'));
      return;
    }
    const inUse = entries.filter((entry) => files.some((file) => file.name === entry.name));
    const folder = inUse.find((entry) => entry.is_directory);
    if (folder) {
      fail(`${folder.name} is a folder, so a file with that name cannot be uploaded here`);
    } else if (inUse.length > 0) {
      setReplacing(inUse.map((entry) => entry.name));
      setPending(false);
    } else {
      await send([]);
    }
  };

  return (
    <>
      <FormModal
        isOpen
        onClose={onClose}
        onSubmit={submit}
        pending={pending}
        error={error}
        invalid={files.length === 0 || Boolean(modeProblem(attributes.mode))}
        closeOnOverlayClick={files.length === 0}
        title="Upload Files"
        size="lg"
        intro={`To /${directory}`}
        submitLabel={`Upload ${files.length} file${files.length === 1 ? '' : 's'}`}
        pendingLabel="Uploading..."
      >
        <div
          className={cn(
            'flex flex-col items-center gap-3 rounded-lg border-2 border-dashed p-6 text-sm',
            theme.text.muted,
            dragOver
              ? cn(theme.intent.info.border, theme.intent.info.surface)
              : 'border-zinc-300 dark:border-zinc-600'
          )}
          onDragOver={(event) => {
            event.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragOver(false);
            choose(Array.from(event.dataTransfer.files));
          }}
        >
          <ArrowUpTrayIcon className="h-8 w-8" />
          <p>Drop files here, up to 100 MB each, or</p>
          <Button onClick={() => input.current?.click()} disabled={pending}>
            Choose files
          </Button>
          <input
            ref={input}
            type="file"
            multiple
            className="hidden"
            onChange={(event) => choose(Array.from(event.target.files ?? []))}
          />
        </div>
        {files.length > 0 && (
          <ul className="max-h-48 space-y-2 overflow-y-auto">
            {files.map((file, index) => (
              <li
                key={`${file.name}-${index}`}
                className={cn(theme.surface.muted, 'flex items-center gap-3 rounded-md px-3 py-1')}
              >
                <DocumentIcon className={cn('h-5 w-5 shrink-0', theme.text.subtle)} />
                <span className={cn('min-w-0 flex-1 truncate text-sm', theme.text.strong)}>
                  {file.name}
                </span>
                <span className={cn('text-xs', theme.text.subtle)}>{formatBytes(file.size)}</span>
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  disabled={pending}
                  onClick={() => {
                    setFiles(files.filter((_, at) => at !== index));
                    setError(null);
                  }}
                  className={theme.forms.compact.removeButton}
                >
                  <XMarkIcon className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <AttributeFields
          value={attributes}
          onChange={edit}
          hint="Replaced files keep their own permissions and owner, except for the fields you change here."
        />
      </FormModal>
      <ConfirmationModal
        isOpen={replacing.length > 0}
        onClose={() => setReplacing([])}
        onConfirm={() => void send(replacing)}
        title={
          replacing.length === 1 ? `Replace ${replacing[0]}?` : `Replace ${replacing.length} files?`
        }
        message={
          replacing.length === 1
            ? `This file already exists in /${directory}. Its contents will be replaced.`
            : `These files already exist in /${directory}: ${replacing.join(', ')}. Their contents will be replaced.`
        }
        confirmText="Replace"
        variant="danger"
      />
    </>
  );
}
