import { useState, type ReactNode } from 'react';
import { ChevronRightIcon, XMarkIcon } from '@heroicons/react/24/outline';
import type { Stack } from '../../../api/generated/models';
import { ServerStatusDot } from '../../../shared/components/ServerStatusBadge';
import { SelectField, TextField } from '../../../shared/components/TextField';
import type { Server } from '../../../shared/types/server';
import { cn } from '../../../shared/utils/cn';
import type { ServerStatus } from '../../../shared/utils/serverStatus';
import { StorageManager, type StackSort } from '../../../shared/utils/storage';
import { theme } from '../../../shared/theme';
import type { StackFilters } from '../utils/stackFilters';
import type { StackHealth } from '../utils/statusHelpers';

const SORT_LABELS: Record<StackSort, string> = {
  'name-asc': 'Name (A-Z)',
  'name-desc': 'Name (Z-A)',
  'health-asc': 'Health (Healthy First)',
  'health-desc': 'Health (Unhealthy First)',
  'containers-asc': 'Containers (Low-High)',
  'containers-desc': 'Containers (High-Low)',
};

function ExcludeField({
  words,
  onChange,
}: {
  words: string[];
  onChange: (words: string[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const suggestions = StorageManager.negativeFilters
    .getHistory()
    .filter((word) => !words.includes(word));

  const add = () => {
    const word = draft.trim().toLowerCase();
    if (!word) return;
    setDraft('');
    StorageManager.negativeFilters.addToHistory(word);
    if (!words.includes(word)) onChange([...words, word]);
  };

  return (
    <div className="space-y-2">
      <TextField
        label="Exclude"
        hint="Press Enter to hide stacks containing this."
        list="excluded-before"
        value={draft}
        onChange={setDraft}
        onKeyDown={(event) => event.key === 'Enter' && add()}
      />
      <datalist id="excluded-before">
        {suggestions.map((word) => (
          <option key={word} value={word} />
        ))}
      </datalist>
      <div className="flex flex-wrap gap-2">
        {words.map((word) => (
          <button
            key={word}
            type="button"
            aria-label={`Stop excluding ${word}`}
            onClick={() => onChange(words.filter((other) => other !== word))}
            className={cn(
              theme.badges.tag.base,
              theme.badges.tag.neutral,
              'min-h-11 max-w-full hover:bg-zinc-200 pointer-fine:min-h-7 dark:hover:bg-zinc-700'
            )}
          >
            <span className="truncate font-mono">{word}</span>
            <XMarkIcon className="h-3.5 w-3.5 shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
}

function ServerRow({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean;
  count?: string | number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800',
        active
          ? 'bg-teal-50 text-teal-700 dark:bg-teal-950/30 dark:text-teal-400'
          : theme.text.strong
      )}
    >
      <span className="flex min-w-0 items-center gap-2">{children}</span>
      {count !== undefined && (
        <span className={cn(theme.badges.tag.base, theme.badges.tag[active ? 'info' : 'neutral'])}>
          {count}
        </span>
      )}
    </button>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <details open className="group border-b border-zinc-200 last:border-b-0 dark:border-zinc-800">
    <summary
      className={cn(
        'flex min-h-11 cursor-pointer items-center gap-2 px-3 text-xs font-semibold uppercase tracking-wider hover:bg-zinc-100 dark:hover:bg-zinc-800',
        theme.text.muted
      )}
    >
      <ChevronRightIcon className="h-4 w-4 transition-transform group-open:rotate-90" />
      {title}
    </summary>
    {children}
  </details>
);

interface StackFiltersPanelProps {
  filters: StackFilters;
  onChange: (filters: Partial<StackFilters>) => void;
  sort: StackSort;
  onSortChange: (sort: StackSort) => void;
  stacks: Stack[];
  servers?: { server: Server; status: ServerStatus }[];
}

export function StackFiltersPanel({
  filters,
  onChange,
  sort,
  onSortChange,
  stacks,
  servers,
}: StackFiltersPanelProps) {
  return (
    <>
      {servers && (
        <Group title="Servers">
          <ServerRow
            active={!filters.server}
            count={stacks.length}
            onClick={() => onChange({ server: undefined })}
          >
            All Servers
          </ServerRow>
          {servers.map(({ server, status }) => {
            const own = stacks.filter((stack) => stack.server_id === server.id);
            const healthy = own.filter((stack) => stack.is_healthy).length;
            return (
              <ServerRow
                key={server.id}
                active={filters.server === server.id}
                count={own.length > 0 ? `${healthy}/${own.length}` : undefined}
                onClick={() => onChange({ server: server.id })}
              >
                <ServerStatusDot status={status} />
                <span className="min-w-0">
                  <span className="block truncate">{server.name}</span>
                  <span className={cn('block truncate text-xs font-normal', theme.text.subtle)}>
                    {`${server.host}:${server.port}`}
                  </span>
                </span>
              </ServerRow>
            );
          })}
        </Group>
      )}
      <Group title="Filters">
        <div className="space-y-4 px-3 pb-3 pt-1">
          <TextField
            label="Search"
            type="search"
            placeholder="Search stacks..."
            value={filters.q ?? ''}
            onChange={(q) => onChange({ q: q || undefined })}
          />
          <SelectField
            label="Health"
            value={filters.health ?? 'all'}
            onChange={(health) =>
              onChange({ health: health === 'all' ? undefined : (health as StackHealth) })
            }
          >
            <option value="all">All</option>
            <option value="healthy">Healthy Only</option>
            <option value="starting">Starting Only</option>
            <option value="unhealthy">Unhealthy Only</option>
          </SelectField>
          <SelectField
            label="Sort by"
            value={sort}
            onChange={(value) => onSortChange(value as StackSort)}
          >
            {Object.entries(SORT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
          <ExcludeField
            words={filters.exclude ?? []}
            onChange={(words) => onChange({ exclude: words.length > 0 ? words : undefined })}
          />
        </div>
      </Group>
    </>
  );
}
