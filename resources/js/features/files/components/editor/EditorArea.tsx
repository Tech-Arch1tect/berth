import { DocumentTextIcon } from '@heroicons/react/24/outline';
import { EmptyState } from '../../../../shared/components/EmptyState';
import type { OpenTab } from '../../types';
import { EditorContent } from './EditorContent';
import { EditorHeader } from './EditorHeader';

interface EditorAreaProps {
  activeTab: OpenTab | null;
  canWrite: boolean;
  isSaving: boolean;
  onSave: () => void;
  onContentChange: (content: string) => void;
  onDownload: (tab: OpenTab) => void;
}

export function EditorArea({
  activeTab,
  canWrite,
  isSaving,
  onSave,
  onContentChange,
  onDownload,
}: EditorAreaProps) {
  if (!activeTab) {
    return (
      <div className="flex flex-1 flex-col justify-center">
        <EmptyState
          icon={DocumentTextIcon}
          title="No file is open"
          description="Select a file from the tree to view or edit"
        />
      </div>
    );
  }

  return (
    <div
      role="tabpanel"
      aria-label={activeTab.name}
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <EditorHeader tab={activeTab} canWrite={canWrite} isSaving={isSaving} onSave={onSave} />
      <EditorContent
        tab={activeTab}
        canWrite={canWrite}
        onContentChange={onContentChange}
        onSave={onSave}
        onDownload={() => onDownload(activeTab)}
      />
    </div>
  );
}
