import React, { useState, useEffect } from 'react';
import type {
  FileEntry,
  CreateDirectoryRequest,
  WriteFileRequest,
  RenameRequest,
  CopyRequest,
  DeleteRequest2,
  DirectoryStats,
} from '../../../../api/generated/models';
import { FileOperation } from '../../types';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { Modal } from '../../../../shared/components/Modal';

interface FileOperationModalProps {
  isOpen: boolean;
  operation: FileOperation | null;
  selectedFile: FileEntry | null;
  targetDirectory: string;
  unsavedFiles?: string[];
  onClose: () => void;
  onConfirm: (
    data: CreateDirectoryRequest | WriteFileRequest | RenameRequest | CopyRequest | DeleteRequest2
  ) => Promise<void>;
  getDirectoryStats?: (path?: string) => Promise<DirectoryStats>;
}

export const FileOperationModal: React.FC<FileOperationModalProps> = ({
  isOpen,
  operation,
  selectedFile,
  targetDirectory,
  unsavedFiles = [],
  onClose,
  onConfirm,
  getDirectoryStats,
}) => {
  const [inputValue, setInputValue] = useState('');
  const [targetValue, setTargetValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const openedWith = { isOpen, operation, selectedFile, targetDirectory, getDirectoryStats };
  const [fieldsSetFor, setFieldsSetFor] = useState<typeof openedWith | null>(null);

  if (
    fieldsSetFor === null ||
    fieldsSetFor.isOpen !== isOpen ||
    fieldsSetFor.operation !== operation ||
    fieldsSetFor.selectedFile !== selectedFile ||
    fieldsSetFor.targetDirectory !== targetDirectory ||
    fieldsSetFor.getDirectoryStats !== getDirectoryStats
  ) {
    setFieldsSetFor(openedWith);
    if (isOpen && operation) {
      const createsEntry = operation === 'mkdir' || operation === 'create';
      setInputValue(
        operation === 'rename'
          ? selectedFile?.name || ''
          : operation === 'copy'
            ? selectedFile?.path || ''
            : ''
      );
      setTargetValue('');
      setShowAdvanced(false);
      if (!createsEntry) {
        setMode('');
        setOwnerId('');
        setGroupId('');
      } else if (!getDirectoryStats) {
        setMode(operation === 'mkdir' ? '755' : '644');
        setOwnerId('');
        setGroupId('');
      }
    }
  }

  useEffect(() => {
    if (!isOpen || (operation !== 'mkdir' && operation !== 'create') || !getDirectoryStats) {
      return;
    }
    getDirectoryStats(targetDirectory || '.').then(
      (stats) => {
        const baseMode = stats.most_common_mode;
        setMode(
          operation === 'mkdir'
            ? (baseMode || '755')
                .split('')
                .map((digit) => {
                  const value = parseInt(digit, 10);
                  return isNaN(value) ? digit : (value & 4 ? value | 1 : value).toString();
                })
                .join('')
            : baseMode === '755'
              ? '644'
              : baseMode || '644'
        );
        setOwnerId(stats.most_common_owner?.toString() || '');
        setGroupId(stats.most_common_group?.toString() || '');
      },
      (error) => {
        console.warn('Failed to load directory stats, using basic defaults:', error);
        setMode(operation === 'mkdir' ? '755' : '644');
        setOwnerId('');
        setGroupId('');
      }
    );
  }, [isOpen, operation, selectedFile, targetDirectory, getDirectoryStats]);

  const handleConfirm = async () => {
    if (!operation) return;

    try {
      setLoading(true);

      switch (operation) {
        case 'mkdir': {
          const dirPath = targetDirectory ? `${targetDirectory}/${inputValue}` : inputValue;
          const request: CreateDirectoryRequest = { path: dirPath, create_only: true };
          if (mode.trim()) request.mode = mode.trim();
          if (ownerId.trim()) request.owner_id = parseInt(ownerId.trim());
          if (groupId.trim()) request.group_id = parseInt(groupId.trim());
          await onConfirm(request);
          break;
        }

        case 'create': {
          const filePath = targetDirectory ? `${targetDirectory}/${inputValue}` : inputValue;
          const request: WriteFileRequest = {
            path: filePath,
            content: '',
            encoding: 'utf-8',
            create_only: true,
          };
          if (mode.trim()) request.mode = mode.trim();
          if (ownerId.trim()) request.owner_id = parseInt(ownerId.trim());
          if (groupId.trim()) request.group_id = parseInt(groupId.trim());
          await onConfirm(request);
          break;
        }

        case 'rename': {
          if (!selectedFile) return;
          const parent = selectedFile.path.slice(0, selectedFile.path.lastIndexOf('/') + 1);
          await onConfirm({ old_path: selectedFile.path, new_path: parent + inputValue });
          break;
        }

        case 'copy': {
          if (!selectedFile) return;
          const copyTarget = targetValue || `${selectedFile.name}_copy`;
          const sourceDirectory = selectedFile.path.substring(
            0,
            selectedFile.path.lastIndexOf('/')
          );
          const copyPath = sourceDirectory ? `${sourceDirectory}/${copyTarget}` : copyTarget;
          await onConfirm({
            source_path: selectedFile.path,
            target_path: copyPath,
          } as CopyRequest);
          break;
        }

        case 'delete':
          if (!selectedFile) return;
          await onConfirm({ path: selectedFile.path });
          break;
      }

      onClose();
    } finally {
      setLoading(false);
    }
  };

  const getModalTitle = () => {
    switch (operation) {
      case 'mkdir':
        return 'Create New Directory';
      case 'create':
        return 'Create New File';
      case 'rename':
        return `Rename ${selectedFile?.is_directory ? 'Directory' : 'File'}`;
      case 'copy':
        return `Copy ${selectedFile?.is_directory ? 'Directory' : 'File'}`;
      case 'delete':
        return `Delete ${selectedFile?.is_directory ? 'Directory' : 'File'}`;
      default:
        return 'File Operation';
    }
  };

  const getConfirmButtonText = () => {
    switch (operation) {
      case 'mkdir':
        return 'Create Directory';
      case 'create':
        return 'Create File';
      case 'rename':
        return 'Rename';
      case 'copy':
        return 'Copy';
      case 'delete':
        return 'Delete';
      default:
        return 'Confirm';
    }
  };

  if (!isOpen || !operation) return null;

  const footer = (
    <>
      <button
        onClick={onClose}
        disabled={loading}
        className={cn(theme.buttons.secondary, 'disabled:opacity-50')}
      >
        Cancel
      </button>
      <button
        onClick={handleConfirm}
        disabled={loading || (operation !== 'delete' && !inputValue.trim())}
        className={cn(
          operation === 'delete' ? theme.buttons.danger : theme.buttons.primary,
          'disabled:opacity-50 disabled:cursor-not-allowed'
        )}
      >
        {loading ? (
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
            Processing...
          </>
        ) : (
          getConfirmButtonText()
        )}
      </button>
    </>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={getModalTitle()} size="sm" footer={footer}>
      <div className="space-y-4">
        {operation === 'delete' ? (
          <div>
            <p className={cn(theme.text.standard, 'mb-4')}>
              Are you sure you want to delete <strong>{selectedFile?.name}</strong>?
              {selectedFile?.is_directory && (
                <span className={cn('block text-sm mt-2', theme.text.danger)}>
                  This will permanently delete the directory and all its contents.
                </span>
              )}
              {unsavedFiles.length > 0 && (
                <span className={cn('block text-sm mt-2', theme.text.danger)}>
                  Your unsaved changes to {unsavedFiles.join(', ')} will be lost too.
                </span>
              )}
            </p>
          </div>
        ) : (
          <>
            <div>
              <label className={cn(theme.forms.label, 'mb-2')}>
                {operation === 'mkdir'
                  ? 'Directory Name'
                  : operation === 'create'
                    ? 'File Name'
                    : operation === 'rename'
                      ? 'New Name'
                      : 'Source'}
              </label>
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                className={cn(theme.forms.input, 'w-full')}
                placeholder={
                  operation === 'mkdir'
                    ? 'my-directory'
                    : operation === 'create'
                      ? 'my-file.txt'
                      : 'New name'
                }
                disabled={operation === 'copy'}
              />
            </div>

            {operation === 'copy' && (
              <div>
                <label className={cn(theme.forms.label, 'mb-2')}>Target Name</label>
                <input
                  type="text"
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  className={cn(theme.forms.input, 'w-full')}
                  placeholder={selectedFile ? `${selectedFile.name}_copy` : 'copy-name'}
                />
              </div>
            )}

            {targetDirectory && (
              <div className={cn('text-sm', theme.text.muted)}>
                <strong>Location:</strong> /{targetDirectory}
              </div>
            )}

            {(operation === 'mkdir' || operation === 'create') && (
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
                    className={cn(
                      'w-4 h-4 transform transition-transform',
                      showAdvanced && 'rotate-180'
                    )}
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
                        value={mode}
                        onChange={(e) => {
                          if (e.target.value.match(/^[0-7]{0,3}$/)) {
                            setMode(e.target.value);
                          }
                        }}
                        className={cn(theme.forms.input, 'w-full')}
                        placeholder={operation === 'mkdir' ? '755' : '644'}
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
                          value={ownerId}
                          onChange={(e) => setOwnerId(e.target.value)}
                          className={cn(theme.forms.input, 'w-full')}
                          placeholder="1000"
                        />
                      </div>
                      <div>
                        <label className={cn(theme.forms.label, 'mb-1')}>Group ID</label>
                        <input
                          type="number"
                          value={groupId}
                          onChange={(e) => setGroupId(e.target.value)}
                          className={cn(theme.forms.input, 'w-full')}
                          placeholder="1000"
                        />
                      </div>
                    </div>
                    <p className={cn('text-xs', theme.text.subtle)}>
                      Leave empty to use server defaults
                    </p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
};
