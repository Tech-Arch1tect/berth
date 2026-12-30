import { useState } from 'react';
import { ArrowDownTrayIcon, DocumentIcon } from '@heroicons/react/24/outline';
import { Button } from '../../../shared/components/Button';
import { EmptyState } from '../../../shared/components/EmptyState';
import type { OpenTab } from '../types';
import { fileType, type FileKind } from '../utils/fileTypes';

const REASONS: Partial<Record<FileKind, string>> = {
  image: 'This image could not be displayed.',
  archive: 'Archives cannot be previewed here.',
  pdf: 'PDF documents cannot be previewed here.',
  video: 'Videos cannot be previewed here.',
  audio: 'Audio files cannot be previewed here.',
  other: 'This is a binary file, so it cannot be shown or edited here.',
};
const NOT_UTF8 = 'This file is not UTF-8 text, so it cannot be shown or edited here.';

interface FileViewerProps {
  file: OpenTab;
  onDownload: () => void;
}

export function FileViewer({ file, onDownload }: FileViewerProps) {
  const [broken, setBroken] = useState(false);
  const { kind, mime } = fileType(file.name);

  if (mime && !broken) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-6 p-8">
        <img
          src={`data:${mime};base64,${file.content}`}
          alt={file.name}
          onError={() => setBroken(true)}
          className="max-h-[70vh] max-w-full rounded-lg border border-zinc-200 object-contain dark:border-zinc-800"
        />
        <Button icon={ArrowDownTrayIcon} onClick={onDownload}>
          Download
        </Button>
      </div>
    );
  }

  return (
    <EmptyState
      icon={DocumentIcon}
      title={file.name}
      description={REASONS[kind] ?? NOT_UTF8}
      action={{ label: 'Download', onClick: onDownload }}
    />
  );
}
