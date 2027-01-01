import { CheckIcon } from '@heroicons/react/24/outline';
import { Button } from '../../../../shared/components/Button';
import { Tag } from '../../../../shared/components/Details';
import type { OpenTab } from '../../types';
import { isText } from '../../utils/openTab';

interface EditorHeaderProps {
  tab: OpenTab;
  canWrite: boolean;
  isSaving: boolean;
  onSave: () => void;
}

export function EditorHeader({ tab, canWrite, isSaving, onSave }: EditorHeaderProps) {
  return (
    <div className="flex flex-shrink-0 items-center gap-3 border-b border-zinc-200 px-4 py-2 dark:border-zinc-800 surface-muted">
      <span className="truncate text-sm font-medium text-standard" title={tab.path}>
        {tab.path}
      </span>
      {tab.isDirty && <span className="text-xs font-medium text-warning">Modified</span>}
      {!canWrite && <Tag>Read-only</Tag>}
      {canWrite && isText(tab) && (
        <Button
          tone="primary"
          icon={CheckIcon}
          onClick={onSave}
          disabled={!tab.isDirty}
          pending={isSaving}
          className="ml-auto lg:min-h-9"
        >
          Save
        </Button>
      )}
    </div>
  );
}
