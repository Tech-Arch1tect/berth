import { UpdatedAgo } from '../../../../shared/components/UpdatedAgo';
import { useServerStack } from '../../../../shared/contexts/ServerStackContext';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { startingText } from '../../../operations/utils/operationText';
import type { StackPage } from '../../hooks/useStackDetailsPage';
import { countReadyServices } from '../../utils/statusHelpers';

const CONNECTION = {
  connected: { dot: 'bg-emerald-500', text: 'Connected' },
  connecting: { dot: 'bg-amber-500 animate-pulse', text: 'Connecting...' },
  disconnected: { dot: 'bg-zinc-400', text: 'Disconnected' },
  error: { dot: 'bg-red-500', text: 'Error' },
};

const Dot = ({ className }: { className: string }) => (
  <span className={cn('h-2 w-2 shrink-0 rounded-full', className)} />
);

export function StackStatusBar({
  stack: { details, connectionStatus, operations },
}: {
  stack: StackPage;
}) {
  const { stackName } = useServerStack();
  const { ready, required } = countReadyServices(details.data?.services ?? []);
  const { dot, text } = CONNECTION[connectionStatus];
  const { running } = operations;

  return (
    <div
      className={cn(
        'flex h-6 shrink-0 items-center gap-4 whitespace-nowrap border-t border-zinc-200 px-3 text-xs dark:border-zinc-800',
        theme.surface.muted,
        theme.text.muted
      )}
    >
      <span className="flex items-center gap-1.5">
        <Dot className={dot} />
        {text}
      </span>
      <span>
        <span className={cn(ready === required && theme.text.success)}>{ready}</span>
        {`/${required} services ready`}
      </span>
      <span className="ml-auto flex min-w-0 items-center gap-1.5">
        {running && (
          <>
            <Dot className="animate-pulse bg-teal-500" />
            <span className="truncate text-teal-600 dark:text-teal-400">
              {startingText(running.command, running.service ?? `stack ${stackName}`)}
            </span>
          </>
        )}
      </span>
      <UpdatedAgo at={details.dataUpdatedAt} />
    </div>
  );
}
