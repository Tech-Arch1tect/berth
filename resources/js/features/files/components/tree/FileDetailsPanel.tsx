import { useState } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import type { FileEntry } from '../../../../api/generated/models';
import { cn } from '../../../../shared/utils/cn';
import { formatBytes, formatDate } from '../../../../shared/utils/formatters';
import { theme } from '../../../../shared/theme';
import { octalFromListing } from '../../utils/permissions';

const account = (name: string | undefined, id: number | undefined) =>
  name && id !== undefined ? `${name} (${id})` : (name || id)?.toString();

const detailsOf = (entry: FileEntry) => ({
  Name: entry.name,
  Path: entry.path,
  Type: entry.is_directory ? 'Directory' : 'File',
  Size: entry.is_directory ? undefined : formatBytes(entry.size),
  Modified: formatDate(entry.mod_time),
  Permissions: `${entry.mode} (${octalFromListing(entry.mode)})`,
  Owner: account(entry.owner, entry.owner_id),
  Group: account(entry.group, entry.group_id),
});

export function FileDetailsPanel({ entry }: { entry: FileEntry | null }) {
  const [isExpanded, setIsExpanded] = useState(true);
  const Chevron = isExpanded ? ChevronDownIcon : ChevronRightIcon;

  return (
    <div className="shrink-0 border-t border-zinc-200 dark:border-zinc-800">
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={() => setIsExpanded(!isExpanded)}
        className={cn(
          'flex min-h-[44px] w-full items-center justify-between px-3 text-xs font-bold uppercase tracking-wider pointer-fine:min-h-8',
          'transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50',
          theme.text.muted
        )}
      >
        Details
        <Chevron className="h-3.5 w-3.5" />
      </button>

      {isExpanded && !entry && (
        <p className={cn('px-3 pb-3 text-xs italic', theme.text.subtle)}>
          Select a file or folder to view details
        </p>
      )}
      {isExpanded && entry && (
        <dl className="space-y-2 px-3 pb-3">
          {Object.entries(detailsOf(entry)).map(
            ([label, value]) =>
              value !== undefined && (
                <div key={label}>
                  <dt
                    className={cn(
                      'text-[10px] font-semibold uppercase tracking-wider',
                      theme.text.subtle
                    )}
                  >
                    {label}
                  </dt>
                  <dd
                    title={value}
                    className={cn(
                      'truncate text-xs',
                      theme.text.standard,
                      label === 'Permissions' && 'font-mono'
                    )}
                  >
                    {value}
                  </dd>
                </div>
              )
          )}
        </dl>
      )}
    </div>
  );
}
