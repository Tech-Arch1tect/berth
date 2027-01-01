import { countOf, formatBytes } from '../../../shared/utils/formatters';
import type { OpenTab } from '../types';
import { fileType } from '../utils/fileTypes';
import { isText } from '../utils/openTab';

const countLines = (content: string) => (content ? content.split('\n').length : 0);

export function StatusBar({ activeTab }: { activeTab: OpenTab | null }) {
  const bar = 'flex flex-shrink-0 items-center gap-4 px-4 py-1.5 text-xs surface-muted text-muted';
  if (!activeTab) return <div className={bar}>No file open</div>;

  const { kind, label } = fileType(activeTab.name);
  return (
    <div className={bar}>
      {isText(activeTab) ? (
        <>
          <span className="mr-auto">{countOf(countLines(activeTab.content), 'line')}</span>
          <span className="uppercase">{activeTab.encoding}</span>
          <span>{label}</span>
        </>
      ) : (
        <span className="mr-auto">{kind === 'other' ? 'Binary' : label}</span>
      )}
      <span>{formatBytes(activeTab.size)}</span>
    </div>
  );
}
