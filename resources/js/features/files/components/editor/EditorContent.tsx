import type { OpenTab } from '../../types';
import { isText } from '../../utils/openTab';
import { FileViewer } from '../FileViewer';
import { MonacoEditor } from './MonacoEditor';

interface EditorContentProps {
  tab: OpenTab;
  canWrite: boolean;
  onContentChange: (content: string) => void;
  onSave: () => void;
  onDownload: () => void;
}

export function EditorContent({
  tab,
  canWrite,
  onContentChange,
  onSave,
  onDownload,
}: EditorContentProps) {
  return isText(tab) ? (
    <div className="min-h-0 flex-1">
      <MonacoEditor
        key={tab.id}
        value={tab.content}
        path={tab.path}
        readOnly={!canWrite}
        onChange={onContentChange}
        onSave={onSave}
      />
    </div>
  ) : (
    <div className="flex-1 overflow-auto">
      <FileViewer key={tab.id} file={tab} onDownload={onDownload} />
    </div>
  );
}
