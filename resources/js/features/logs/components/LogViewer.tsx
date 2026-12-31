import { useEffect, useRef, useState } from 'react';
import {
  AdjustmentsHorizontalIcon,
  ArrowDownIcon,
  ArrowPathIcon,
  ClockIcon,
  DocumentDuplicateIcon,
} from '@heroicons/react/24/outline';
import type { LogEntry } from '../../../api/generated/models';
import { Button } from '../../../shared/components/Button';
import { FilterChip, type ChipTone } from '../../../shared/components/FilterChip';
import { LoadError } from '../../../shared/components/LoadError';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { useServerStack } from '../../../shared/contexts/ServerStackContext';
import { copyToClipboard } from '../../../shared/utils/clipboard';
import { cn } from '../../../shared/utils/cn';
import { showToast } from '../../../shared/utils/toast';
import { theme } from '../../../shared/theme';
import { useStackLogs } from '../hooks/useStackLogs';

const LEVELS: { value: string; label: string; tone: ChipTone }[] = [
  { value: 'error', label: 'err', tone: 'danger' },
  { value: 'warn', label: 'warn', tone: 'warning' },
  { value: 'info', label: 'info', tone: 'info' },
];

const DEFAULT_LINES = '100';

const LINES = {
  50: 'Last 50 lines',
  100: 'Last 100 lines',
  500: 'Last 500 lines',
  1000: 'Last 1000 lines',
};

const PERIODS = {
  '': 'All time',
  '5m': 'Last 5 minutes',
  '1h': 'Last hour',
  '24h': 'Last 24 hours',
};

const toneOf = (level?: string) =>
  theme.text[LEVELS.find(({ value }) => value === level)?.tone ?? 'muted'];

const timeOf = (timestamp: string) => {
  const date = new Date(timestamp);
  return `${date.toLocaleTimeString('en-GB')}.${String(date.getMilliseconds()).padStart(3, '0')}`;
};

const asText = ({ timestamp, level = 'log', source, message }: LogEntry) =>
  `${new Date(timestamp).toLocaleString('en-GB')} [${level.toUpperCase()}] ${source ? `[${source}] ` : ''}${message}`;

const field = cn('min-h-[44px] !w-auto min-w-0 !px-3 !py-1 text-xs', theme.forms.input);

const HALF_ON_PHONES = 'grow basis-[45%] sm:grow-0 sm:basis-auto';

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Record<string, string>;
  onChange: (value: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cn(field, HALF_ON_PHONES, 'sm:max-w-[16rem]')}
    >
      {Object.entries(options).map(([option, text]) => (
        <option key={option} value={option}>
          {text}
        </option>
      ))}
    </select>
  );
}

interface LogViewerProps {
  containers: { name: string }[];
  service?: string;
}

export default function LogViewer({ containers, service }: LogViewerProps) {
  const { serverId, stackName } = useServerStack();
  const [container, setContainer] = useState('');
  const [tail, setTail] = useState(DEFAULT_LINES);
  const [since, setSince] = useState('');
  const [live, setLive] = useState(false);
  const [timestamps, setTimestamps] = useState(true);
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState('');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const outputRef = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  const names = containers.map(({ name }) => name);
  const mixed = names.length > 1 && !container;
  const changed = [tail !== DEFAULT_LINES, since, container, !timestamps].filter(Boolean).length;
  const query = useStackLogs({
    serverid: serverId,
    stackname: stackName,
    containers: container ? [container] : service ? names : undefined,
    tail: Number(tail),
    since,
    live,
  });
  const logs = query.data ?? [];
  const shown = logs.filter(
    (entry) =>
      (!level || entry.level === level) &&
      entry.message.toLowerCase().includes(search.toLowerCase())
  );

  const jumpToEnd = () => {
    const output = outputRef.current;
    if (output) output.scrollTop = output.scrollHeight;
  };
  useEffect(() => {
    if (following.current) jumpToEnd();
  }, [shown.length, query.data]);

  const copy = async () => {
    if (await copyToClipboard(shown.map(asText).join('\n'))) {
      showToast.success('Logs copied to clipboard');
    }
  };

  const bar = cn('border-zinc-200 px-3 py-2 dark:border-zinc-800', theme.surface.muted);

  return (
    <div className="flex h-full flex-col">
      <div className={cn('space-y-2 border-b', bar)}>
        <div className="flex flex-wrap items-center gap-2">
          <FilterChip
            active={!level}
            onClick={() => setLevel('')}
          >{`${logs.length} all`}</FilterChip>
          {LEVELS.map(({ value, label, tone }) => {
            const count = logs.filter((entry) => entry.level === value).length;
            return (
              count > 0 && (
                <FilterChip
                  key={value}
                  tone={tone}
                  active={level === value}
                  onClick={() => setLevel(level === value ? '' : value)}
                >
                  {`${count} ${label}`}
                </FilterChip>
              )
            );
          })}
          <div className="ml-auto flex items-center gap-1.5">
            <Button
              tone={live ? 'primary' : 'secondary'}
              aria-pressed={live}
              title="Keep fetching new lines and follow them"
              onClick={() => {
                following.current = true;
                jumpToEnd();
                setLive(!live);
              }}
            >
              <span className={cn('h-2 w-2 rounded-full bg-current', live && 'animate-pulse')} />
              Live
            </Button>
            <Button
              icon={ArrowPathIcon}
              disabled={query.isFetching}
              title="Fetch new lines once"
              aria-label="Refresh"
              onClick={() => void query.refetch()}
            />
            <Button
              icon={DocumentDuplicateIcon}
              title="Copy logs"
              aria-label="Copy logs"
              onClick={() => void copy()}
            />
            <Button
              icon={ArrowDownIcon}
              title="Jump to the end"
              aria-label="Jump to the end"
              onClick={jumpToEnd}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="search"
            aria-label="Search logs"
            placeholder="Search logs..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className={cn(field, 'flex-1 sm:basis-full lg:max-w-md lg:basis-0')}
          />
          <Button
            icon={AdjustmentsHorizontalIcon}
            aria-expanded={optionsOpen}
            className="sm:hidden"
            onClick={() => setOptionsOpen(!optionsOpen)}
          >
            {changed > 0 ? `Options (${changed})` : 'Options'}
          </Button>
          <div
            className={cn(
              'basis-full flex-wrap gap-1.5 sm:contents',
              optionsOpen ? 'flex' : 'hidden'
            )}
          >
            <Choice label="Lines" value={tail} options={LINES} onChange={setTail} />
            <Choice label="Period" value={since} options={PERIODS} onChange={setSince} />
            {names.length > 1 && (
              <Choice
                label="Container"
                value={container}
                options={{ '': 'All containers', ...Object.fromEntries(names.map((n) => [n, n])) }}
                onChange={setContainer}
              />
            )}
            <Button
              tone={timestamps ? 'primary' : 'secondary'}
              icon={ClockIcon}
              aria-pressed={timestamps}
              className={HALF_ON_PHONES}
              onClick={() => setTimestamps(!timestamps)}
            >
              Timestamps
            </Button>
          </div>
        </div>
      </div>

      <LoadError what="logs" query={query} />

      <div
        ref={outputRef}
        onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => {
          following.current = scrollHeight - scrollTop <= clientHeight + 10;
        }}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-zinc-50 p-2 font-mono text-xs leading-tight dark:bg-zinc-950"
      >
        {query.isLoading && <LoadingSpinner size="md" text="Loading logs..." />}
        {query.data && shown.length === 0 && (
          <p className={cn('p-6 text-center', theme.text.muted)}>
            {logs.length > 0 ? 'No line matches your filters.' : 'No logs to display'}
          </p>
        )}
        {shown.map((entry, index) => (
          <div
            key={index}
            data-testid="log-line"
            className="flex flex-wrap items-start gap-x-2 px-1 py-1 hover:bg-zinc-200 sm:flex-nowrap sm:py-0.5 dark:hover:bg-zinc-900/50"
          >
            {timestamps && (
              <span
                className={cn('shrink-0 select-none', theme.text.subtle)}
                title={new Date(entry.timestamp).toLocaleString()}
              >
                {timeOf(entry.timestamp)}
              </span>
            )}
            {entry.level && (
              <span className={cn('shrink-0 select-none uppercase', toneOf(entry.level))}>
                {entry.level[0]}
              </span>
            )}
            {mixed && entry.source && (
              <span className={cn('min-w-0 select-none break-all sm:shrink-0', theme.text.subtle)}>
                {entry.source}
              </span>
            )}
            <span
              data-testid="log-message"
              className={cn(
                'min-w-0 basis-full whitespace-pre-wrap [overflow-wrap:anywhere] sm:flex-1 sm:basis-0',
                theme.text.standard
              )}
            >
              {entry.message}
            </span>
          </div>
        ))}
      </div>

      <div className={cn('border-t text-xs', bar, theme.text.muted)}>
        {`Showing ${shown.length} of ${logs.length}`}
      </div>
    </div>
  );
}
