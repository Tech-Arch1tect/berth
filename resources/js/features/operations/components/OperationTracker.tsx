import { useEffect, useRef, useState } from 'react';
import { ChevronDownIcon, ChevronUpIcon, ClockIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { formatDuration } from '../../../shared/utils/formatters';
import { theme } from '../../../shared/theme';
import { formatOperationDuration } from '../../operation-logs/duration';
import { useOperationsContext, type TrackedOperation } from '../contexts/OperationsContext';

function RunningTime({ since }: { since: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  return formatDuration(Math.max(0, Math.floor((now - Date.parse(since)) / 1000)));
}

const dotOf = ({ running, succeeded }: TrackedOperation) => {
  if (running) return cn(theme.badges.dot.info, 'animate-pulse');
  if (succeeded === null) return theme.badges.dot.warning;
  return succeeded ? theme.badges.dot.success : theme.badges.dot.danger;
};

function Result({ operation: { running, succeeded, exitCode } }: { operation: TrackedOperation }) {
  if (running || succeeded === null) return null;
  const failure = exitCode ? `Failed with exit code ${exitCode}` : 'Failed';
  return (
    <div className={theme.logs.level[succeeded ? 'success' : 'error']}>
      {succeeded ? 'Complete' : failure}
    </div>
  );
}

function OperationTracker({ operation }: { operation: TrackedOperation }) {
  const { removeOperation } = useOperationsContext();
  const { id, stackName, command, startTime, running, lines, durationMs, summary } = operation;
  const [expanded, setExpanded] = useState(running);
  const cardRef = useRef<HTMLDivElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (expanded) cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [expanded]);

  useEffect(() => {
    if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [lines, running, expanded]);

  const iconButton = 'flex h-11 w-11 items-center justify-center rounded-lg transition-colors';
  const Chevron = expanded ? ChevronUpIcon : ChevronDownIcon;

  return (
    <div
      ref={cardRef}
      className="border-b border-zinc-200 p-3 last:border-b-0 dark:border-zinc-700"
    >
      <div className="flex items-center justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={cn('h-2 w-2 shrink-0 rounded-full', dotOf(operation))} />
            <span className={cn('truncate text-sm font-medium', theme.text.strong)}>
              {stackName}
            </span>
            <code
              className={cn('rounded px-2 py-1 text-xs', theme.surface.code, theme.text.strong)}
            >
              {command}
            </code>
          </div>
          <div className={cn('mt-1 flex items-center gap-3 text-xs', theme.text.muted)}>
            {(running || !!durationMs) && (
              <span className="flex items-center gap-1">
                <ClockIcon className="h-3 w-3" />
                {running ? (
                  <RunningTime since={startTime} />
                ) : (
                  <span>{formatOperationDuration(durationMs)}</span>
                )}
              </span>
            )}
            {lines.length > 0 && (
              <span>{`${lines.length} ${lines.length === 1 ? 'message' : 'messages'}`}</span>
            )}
            {summary && <span className="truncate italic">{summary}</span>}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          aria-label={expanded ? 'Collapse output' : 'Expand output'}
          className={cn(iconButton, theme.text.info, 'hover:bg-teal-100 dark:hover:bg-teal-900/30')}
        >
          <Chevron className="h-4 w-4" />
        </button>
        {!running && (
          <button
            type="button"
            onClick={() => removeOperation(id)}
            aria-label="Dismiss"
            className={cn(iconButton, theme.text.muted, 'hover:bg-zinc-100 dark:hover:bg-zinc-800')}
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      {expanded && (
        <div
          ref={outputRef}
          className="mt-3 max-h-64 space-y-1 overflow-y-auto rounded-lg bg-slate-950 p-3 font-mono text-xs text-slate-300"
        >
          {running && lines.length === 0 && <div>Waiting for output...</div>}
          {lines.map(({ type, data }, index) => (
            <div key={index} className={cn(type === 'error' && theme.logs.level.error)}>
              {data}
            </div>
          ))}
          <Result operation={operation} />
        </div>
      )}
    </div>
  );
}

export function OperationList() {
  const { operations } = useOperationsContext();
  return operations.map((operation) => (
    <OperationTracker key={operation.id} operation={operation} />
  ));
}
