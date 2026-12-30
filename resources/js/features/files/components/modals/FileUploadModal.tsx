import React, { useState, useRef, useCallback, useEffect } from 'react';
import type { DirectoryStats, FileEntry } from '../../../../api/generated/models';
import type { UploadOptions } from '../../hooks/useFileManager';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { messageFromApiError } from '../../../../shared/utils/api-errors';
import { formatBytes } from '../../../../shared/utils/formatters';
import { Banner } from '../../../../shared/components/Banner';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { Modal } from '../../../../shared/components/Modal';

type Attributes = Omit<UploadOptions, 'create_only'>;

const withoutEmpty = (attributes: Attributes): Attributes =>
  Object.fromEntries(Object.entries(attributes).filter(([, value]) => value));

interface FileUploadModalProps {
  isOpen: boolean;
  targetDirectory: string;
  onClose: () => void;
  onUpload: (file: File, path: string, options: UploadOptions) => Promise<void>;
  listDirectory: (path: string) => Promise<FileEntry[]>;
  getDirectoryStats?: (path?: string) => Promise<DirectoryStats>;
}

export const FileUploadModal: React.FC<FileUploadModalProps> = ({
  isOpen,
  targetDirectory,
  onClose,
  onUpload,
  listDirectory,
  getDirectoryStats,
}) => {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [defaults, setDefaults] = useState<Attributes>({ mode: '644' });
  const [edited, setEdited] = useState<Attributes>({});
  const [replacing, setReplacing] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const attributes = { ...defaults, ...edited };
  const fileInputRef = useRef<HTMLInputElement>(null);

  const openedWith = { isOpen, targetDirectory, getDirectoryStats };
  const [defaultsSetFor, setDefaultsSetFor] = useState<typeof openedWith | null>(null);

  if (
    defaultsSetFor === null ||
    defaultsSetFor.isOpen !== isOpen ||
    defaultsSetFor.targetDirectory !== targetDirectory ||
    defaultsSetFor.getDirectoryStats !== getDirectoryStats
  ) {
    setDefaultsSetFor(openedWith);
    if (isOpen) {
      setShowAdvanced(false);
      setEdited({});
      setReplacing([]);
      setError(null);
      if (!getDirectoryStats) setDefaults({ mode: '644' });
    }
  }

  useEffect(() => {
    if (!isOpen || !getDirectoryStats) {
      return;
    }
    getDirectoryStats(targetDirectory || '.').then(
      (stats) => {
        setDefaults({
          mode: stats.most_common_mode === '755' ? '644' : stats.most_common_mode || '644',
          owner_id: stats.most_common_owner?.toString(),
          group_id: stats.most_common_group?.toString(),
        });
      },
      (error) => {
        console.warn('Failed to load directory stats, using basic defaults:', error);
        setDefaults({ mode: '644' });
      }
    );
  }, [isOpen, targetDirectory, getDirectoryStats]);

  const handleFileSelect = useCallback((files: FileList | null) => {
    if (files) {
      const fileArray = Array.from(files);
      setSelectedFiles(fileArray);
      setError(null);
    }
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleFileSelect(e.target.files);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    handleFileSelect(e.dataTransfer.files);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = () => {
    setDragOver(false);
  };

  const sendFiles = async (replaced: string[]) => {
    setReplacing([]);
    setUploading(true);
    for (const file of selectedFiles) {
      const filePath = targetDirectory ? `${targetDirectory}/${file.name}` : file.name;
      try {
        await onUpload(
          file,
          filePath,
          replaced.includes(file.name)
            ? withoutEmpty(edited)
            : { ...withoutEmpty(attributes), create_only: 'true' }
        );
      } catch (failure) {
        setError(`${file.name}: ${messageFromApiError(failure, 'the upload failed')}`);
        setUploading(false);
        return;
      }
      setSelectedFiles((files) => files.filter((other) => other !== file));
    }
    setUploading(false);
    onClose();
  };

  const handleUpload = async () => {
    setError(null);
    setUploading(true);
    let entries: FileEntry[];
    try {
      entries = await listDirectory(targetDirectory);
    } catch (failure) {
      setError(messageFromApiError(failure, 'Could not check which files already exist'));
      setUploading(false);
      return;
    }
    const names = new Set(selectedFiles.map((file) => file.name));
    const inUse = entries.filter((entry) => names.has(entry.name));
    const folder = inUse.find((entry) => entry.is_directory);
    if (folder) {
      setError(`${folder.name} is a folder, so a file with that name cannot be uploaded here`);
      setUploading(false);
    } else if (inUse.length > 0) {
      setReplacing(inUse.map((entry) => entry.name));
      setUploading(false);
    } else {
      await sendFiles([]);
    }
  };

  const removeFile = (index: number) => {
    setSelectedFiles((files) => files.filter((_, i) => i !== index));
    setError(null);
  };

  if (!isOpen) return null;

  const footer = (
    <>
      <button
        onClick={onClose}
        disabled={uploading}
        className={cn(theme.buttons.secondary, 'disabled:opacity-50')}
      >
        Cancel
      </button>
      <button
        onClick={handleUpload}
        disabled={uploading || selectedFiles.length === 0}
        className={cn(theme.buttons.primary, 'disabled:opacity-50 disabled:cursor-not-allowed')}
      >
        {uploading ? (
          <>
            <svg className="animate-spin -ml-1 mr-2 h-4 w-4" fill="none" viewBox="0 0 24 24">
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
            Uploading...
          </>
        ) : (
          `Upload ${selectedFiles.length} file${selectedFiles.length === 1 ? '' : 's'}`
        )}
      </button>
    </>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Upload Files"
      subtitle={`Add files to ${targetDirectory || 'root directory'}`}
      size="lg"
      showCloseButton={!uploading}
      closeOnOverlayClick={!uploading}
      footer={footer}
    >
      <ConfirmationModal
        isOpen={replacing.length > 0}
        onClose={() => setReplacing([])}
        onConfirm={() => sendFiles(replacing)}
        title={
          replacing.length === 1 ? `Replace ${replacing[0]}?` : `Replace ${replacing.length} files?`
        }
        message={
          replacing.length === 1
            ? `This file already exists in /${targetDirectory}. Its contents will be replaced.`
            : `These files already exist in /${targetDirectory}: ${replacing.join(', ')}. Their contents will be replaced.`
        }
        confirmText="Replace"
        variant="danger"
      />
      <div className="space-y-4">
        {error && <Banner tone="danger">{error}</Banner>}
        <div
          className={cn(
            'border-2 border-dashed rounded-lg p-8 text-center transition-colors',
            dragOver
              ? cn(theme.intent.info.border, theme.intent.info.surface)
              : 'border-zinc-300 dark:border-zinc-600'
          )}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
        >
          <div className="space-y-4">
            <div className="mx-auto flex justify-center">
              <svg
                className={cn('w-12 h-12', theme.text.subtle)}
                stroke="currentColor"
                fill="none"
                viewBox="0 0 48 48"
              >
                <path
                  d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div>
              <p className={cn('text-lg', theme.text.muted)}>
                Drop files here, or{' '}
                <button
                  type="button"
                  className={cn('font-medium', theme.text.info, 'hover:opacity-80')}
                  onClick={() => fileInputRef.current?.click()}
                >
                  browse
                </button>
              </p>
              <p className={cn('text-sm mt-2', theme.text.subtle)}>Maximum file size: 100MB</p>
            </div>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={handleInputChange}
          />
        </div>

        {selectedFiles.length > 0 && (
          <div className="space-y-2">
            <h4 className={cn('font-medium', theme.text.strong)}>Selected Files:</h4>
            <div className="max-h-48 overflow-y-auto space-y-2">
              {selectedFiles.map((file, index) => (
                <div
                  key={`${file.name}-${index}`}
                  className={cn(
                    theme.surface.muted,
                    'flex items-center justify-between p-3 rounded-md'
                  )}
                >
                  <div className="flex items-center space-x-3">
                    <svg
                      className={cn('w-5 h-5', theme.text.subtle)}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                      />
                    </svg>
                    <div>
                      <p className={cn('text-sm font-medium', theme.text.strong)}>{file.name}</p>
                      <p className={cn('text-xs', theme.text.subtle)}>{formatBytes(file.size)}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    disabled={uploading}
                    onClick={() => removeFile(index)}
                    className={cn(theme.text.danger, 'hover:opacity-80 p-1')}
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {targetDirectory && (
          <div className={cn('text-sm', theme.text.muted)}>
            <strong>Upload to:</strong> /{targetDirectory}
          </div>
        )}

        <div className="space-y-4 pt-4 border-t border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className={cn(
              'flex items-center space-x-2 text-sm',
              theme.text.info,
              'hover:opacity-80'
            )}
          >
            <svg
              className={cn('w-4 h-4 transform transition-transform', showAdvanced && 'rotate-180')}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 9l-7 7-7-7"
              />
            </svg>
            <span>Permissions & Ownership</span>
          </button>

          {showAdvanced && (
            <div className={cn(theme.surface.muted, 'space-y-3 p-4 rounded-md')}>
              <div>
                <label className={cn(theme.forms.label, 'mb-1')}>Permissions (octal)</label>
                <input
                  type="text"
                  value={attributes.mode ?? ''}
                  onChange={(e) => {
                    if (e.target.value.match(/^[0-7]{0,3}$/)) {
                      setEdited({ ...edited, mode: e.target.value });
                    }
                  }}
                  className={cn(theme.forms.input, 'w-full')}
                  placeholder="644"
                  maxLength={3}
                />
                <p className={cn('text-xs mt-1', theme.text.subtle)}>
                  3-digit octal (0-7), e.g. 644, 755. Leave empty for default.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={cn(theme.forms.label, 'mb-1')}>Owner ID</label>
                  <input
                    type="number"
                    value={attributes.owner_id ?? ''}
                    onChange={(e) => setEdited({ ...edited, owner_id: e.target.value })}
                    className={cn(theme.forms.input, 'w-full')}
                    placeholder="1000"
                  />
                </div>
                <div>
                  <label className={cn(theme.forms.label, 'mb-1')}>Group ID</label>
                  <input
                    type="number"
                    value={attributes.group_id ?? ''}
                    onChange={(e) => setEdited({ ...edited, group_id: e.target.value })}
                    className={cn(theme.forms.input, 'w-full')}
                    placeholder="1000"
                  />
                </div>
              </div>
              <p className={cn('text-xs', theme.text.subtle)}>
                Leave empty to use server defaults. Replaced files keep their own permissions and
                owner, except for the fields you change here.
              </p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
