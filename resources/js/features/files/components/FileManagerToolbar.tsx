import {
  ArrowUpTrayIcon,
  DocumentPlusIcon,
  FolderIcon,
  FolderPlusIcon,
} from '@heroicons/react/24/outline';
import { Button } from '../../../shared/components/Button';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';

interface FileManagerToolbarProps {
  canWrite: boolean;
  onCreate: (operation: 'create' | 'mkdir' | 'upload') => void;
}

export function FileManagerToolbar({ canWrite, onCreate }: FileManagerToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
      <div className={cn('flex items-center gap-2 text-sm font-medium', theme.text.muted)}>
        <FolderIcon className="h-4 w-4" />
        Stack Files
        <span className={cn(theme.badges.tag.base, theme.badges.tag.neutral)}>
          {canWrite ? 'Read + Write' : 'Read'}
        </span>
      </div>
      {canWrite && (
        <div className="flex flex-wrap gap-2">
          <Button icon={FolderPlusIcon} title="New Folder" onClick={() => onCreate('mkdir')}>
            Folder
          </Button>
          <Button icon={DocumentPlusIcon} title="New File" onClick={() => onCreate('create')}>
            File
          </Button>
          <Button tone="primary" icon={ArrowUpTrayIcon} onClick={() => onCreate('upload')}>
            Upload
          </Button>
        </div>
      )}
    </div>
  );
}
