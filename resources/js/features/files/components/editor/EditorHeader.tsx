import { CheckIcon } from '@heroicons/react/24/outline';
import { Button } from '../../../../shared/components/Button';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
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
    <div
      className={cn(
        'flex flex-shrink-0 items-center gap-3 border-b border-zinc-200 px-4 py-2 dark:border-zinc-800',
        theme.surface.muted
      )}
    >
      <span className={cn('truncate text-sm font-medium', theme.text.standard)} title={tab.path}>
        {tab.path}
      </span>
      {tab.isDirty && (
        <span className={cn('text-xs font-medium', theme.text.warning)}>Modified</span>
      )}
      {!canWrite && (
        <span className={cn(theme.badges.tag.base, theme.badges.tag.neutral)}>Read-only</span>
      )}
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
