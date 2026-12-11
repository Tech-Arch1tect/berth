import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import type { OperationLogMessage } from '../../../api/generated/models';

export function OperationOutput({ messages }: { messages: OperationLogMessage[] }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className={cn('text-xs font-semibold uppercase tracking-wider', theme.text.muted)}>
          Log Output
        </h4>
        <span className={cn('text-xs', theme.text.muted)}>
          {messages.length} {messages.length === 1 ? 'entry' : 'entries'}
        </span>
      </div>
      <div className="rounded-lg bg-zinc-950 p-4 max-h-64 overflow-auto">
        {messages.length === 0 ? (
          <p className="text-zinc-500 text-xs">No log messages recorded.</p>
        ) : (
          <div className="space-y-1 font-mono text-xs text-zinc-200">
            {messages.map((message) => (
              <div key={message.id}>{message.message_data || message.message_type}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
